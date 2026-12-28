import { TRIAL_DAYS } from '../../plans.config.js';
import { getSupabaseAdmin, getUserCompanyId } from '../_payments/supabaseAdmin.js';
import { logAdminAction, withAdminAuth } from '../lib/adminAuth.js';
import { logAdminEvent } from '../lib/adminEvents.js';

const MS_DAY = 24 * 60 * 60 * 1000;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'Méthode non autorisée.' });
  }

  const admin = getSupabaseAdmin();
  if (!admin) {
    return res.status(503).json({ success: false, error: 'Base de données non configurée.' });
  }

  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
    const { accountId, days = 7 } = body;
    const addDays = Math.min(30, Math.max(1, Math.floor(Number(days || 7))));

    if (!accountId || !UUID_RE.test(String(accountId))) {
      return res.status(400).json({ success: false, error: 'Identifiant du compte invalide.' });
    }

    const { data: userRes, error: userErr } = await admin.auth.admin.getUserById(accountId);
    if (userErr || !userRes?.user) {
      return res.status(404).json({ success: false, error: 'Compte utilisateur introuvable.' });
    }

    const createdMs = userRes.user.created_at
      ? new Date(userRes.user.created_at).getTime()
      : Date.now();

    const companyId = await getUserCompanyId(admin, accountId);

    // Rechercher un abonnement existant par user_id ou company_id
    let existingSub = null;
    const { data: subByUser } = await admin
      .from('subscriptions')
      .select('*')
      .eq('user_id', accountId)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    existingSub = subByUser;

    if (!existingSub && companyId) {
      const { data: subByCompany } = await admin
        .from('subscriptions')
        .select('*')
        .eq('company_id', companyId)
        .order('updated_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      existingSub = subByCompany;
    }

    const baseEndMs = existingSub?.trial_ends_at
      ? Math.max(Date.now(), new Date(existingSub.trial_ends_at).getTime())
      : Math.max(Date.now(), createdMs + TRIAL_DAYS * MS_DAY);

    const newTrialEndsAt = new Date(baseEndMs + addDays * MS_DAY).toISOString();

    if (existingSub?.id) {
      const { error: updErr } = await admin
        .from('subscriptions')
        .update({
          user_id: existingSub.user_id || accountId,
          trial_ends_at: newTrialEndsAt,
          updated_at: new Date().toISOString()
        })
        .eq('id', existingSub.id);
      if (updErr) {
        return res.status(500).json({ success: false, error: updErr.message });
      }
    } else {
      // status='actif' requis par la contrainte CHECK ('actif', 'expire', 'en_attente', 'annule')
      const { error: insErr } = await admin.from('subscriptions').insert({
        user_id: accountId,
        company_id: companyId || null,
        plan: 'essai',
        status: 'actif',
        trial_ends_at: newTrialEndsAt
      });
      if (insErr) {
        return res.status(500).json({ success: false, error: insErr.message });
      }
    }

    await Promise.allSettled([
      logAdminAction(req.adminUser.id, accountId, 'prolonger_essai', {
        addedDays: addDays,
        newTrialEndsAt
      }),
      logAdminEvent(admin, {
        type: 'essai_prolonge',
        eventKey: `extend_${accountId}_${newTrialEndsAt}`,
        accountId,
        accountType: 'user',
        detail: { addedDays: addDays, newTrialEndsAt, adminUserId: req.adminUser.id },
        severity: 'info'
      })
    ]);

    return res.status(200).json({
      success: true,
      accountId,
      trialEndsAt: newTrialEndsAt
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: err?.message || 'Impossible de prolonger l’essai.'
    });
  }
}

export default withAdminAuth(handler);
