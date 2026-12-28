import { TRIAL_DAYS } from '../../plans.config.js';
import { getSupabaseAdmin } from '../_payments/supabaseAdmin.js';
import { logAdminAction, withAdminAuth } from '../lib/adminAuth.js';

const MS_DAY = 24 * 60 * 60 * 1000;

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
    const addDays = Math.min(30, Math.max(1, Number(days || 7)));

    if (!accountId) {
      return res.status(400).json({ success: false, error: 'Identifiant du compte requis.' });
    }

    const { data: userRes } = await admin.auth.admin.getUserById(accountId);
    const createdMs = userRes?.user?.created_at
      ? new Date(userRes.user.created_at).getTime()
      : Date.now();

    const { data: existingSub } = await admin
      .from('subscriptions')
      .select('*')
      .eq('user_id', accountId)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    const baseEndMs = existingSub?.trial_ends_at
      ? Math.max(Date.now(), new Date(existingSub.trial_ends_at).getTime())
      : Math.max(Date.now(), createdMs + TRIAL_DAYS * MS_DAY);

    const newTrialEndsAt = new Date(baseEndMs + addDays * MS_DAY).toISOString();

    if (existingSub?.id) {
      const { error: updErr } = await admin
        .from('subscriptions')
        .update({ trial_ends_at: newTrialEndsAt, updated_at: new Date().toISOString() })
        .eq('id', existingSub.id);
      if (updErr) {
        return res.status(500).json({ success: false, error: updErr.message });
      }
    } else {
      const { error: insErr } = await admin.from('subscriptions').insert({
        user_id: accountId,
        plan: 'essai',
        status: 'essai',
        trial_ends_at: newTrialEndsAt
      });
      if (insErr) {
        return res.status(500).json({ success: false, error: insErr.message });
      }
    }

    await logAdminAction(req.adminUser.id, accountId, 'prolonger_essai', {
      addedDays: addDays,
      newTrialEndsAt
    });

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
