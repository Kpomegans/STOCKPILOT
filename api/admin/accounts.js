import { withAdminAuth } from '../lib/adminAuth.js';
import { getSupabaseAdmin } from '../_payments/supabaseAdmin.js';

/**
 * GET /api/admin/accounts
 * Liste tous les comptes utilisateurs (profils + abonnement) pour la console admin.
 * Réservé au super administrateur.
 */
const handler = async (req, res) => {
  const admin = getSupabaseAdmin();
  if (!admin) {
    res.setHeader('Content-Type', 'application/json');
    return res.status(503).json({ success: false, error: 'Base de données non configurée côté serveur.' });
  }

  try {
    // Récupérer les profils (avec is_super_admin)
    const { data: profiles, error: profErr } = await admin
      .from('profiles')
      .select('id, email, full_name, is_super_admin, created_at, updated_at')
      .order('created_at', { ascending: false })
      .limit(200);

    if (profErr) {
      res.setHeader('Content-Type', 'application/json');
      return res.status(500).json({ success: false, error: profErr.message });
    }

    // Récupérer les abonnements actifs pour enrichir les comptes
    const { data: subs, error: subErr } = await admin
      .from('subscriptions')
      .select('user_id, plan, status, current_period_ends_at, grace_until, trial_ends_at')
      .order('updated_at', { ascending: false });

    if (subErr) {
      res.setHeader('Content-Type', 'application/json');
      return res.status(500).json({ success: false, error: subErr.message });
    }

    const subByUser = {};
    (subs || []).forEach((s) => {
      subByUser[s.user_id] = s;
    });

    const accounts = (profiles || []).map((p) => {
      const sub = subByUser[p.id];
      return {
        id: p.id,
        email: p.email,
        full_name: p.full_name,
        is_super_admin: Boolean(p.is_super_admin),
        created_at: p.created_at,
        updated_at: p.updated_at,
        subscription: sub ? {
          plan: sub.plan,
          status: sub.status,
          current_period_ends_at: sub.current_period_ends_at,
          grace_until: sub.grace_until,
          trial_ends_at: sub.trial_ends_at
        } : null
      };
    });

    res.setHeader('Content-Type', 'application/json');
    return res.status(200).json({ success: true, accounts });
  } catch (err) {
    res.setHeader('Content-Type', 'application/json');
    return res.status(500).json({ success: false, error: err.message || 'Erreur interne.' });
  }
};

export default withAdminAuth(handler);

export const config = {
  api: {
    bodyParser: false
  }
};
