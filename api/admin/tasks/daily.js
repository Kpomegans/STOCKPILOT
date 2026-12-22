import { withAdminAuth } from '../../lib/adminAuth.js';
import { getSupabaseAdmin } from '../../_payments/supabaseAdmin.js';
import { buildSubscriptionSnapshot } from '../../subscription/status.js';

/**
 * POST /api/admin/tasks/daily
 * Tâche planifiée quotidienne (à déclencher via un cron externe, ex: Vercel Cron).
 *
 * Génère les événements temporels dans admin_events :
 *  - Fin d'essai J-3 et J-1 (rappel)
 * * - Entrée en période de grâce
 * - Passage en mode lecture seule (essai expiré)
 * - Abonnements arrivant à échéance (J-3, J-1)
 *
 * Réservé au super administrateur.
 */
const handler = async (req, res) => {
  const admin = getSupabaseAdmin();
  if (!admin) {
    res.setHeader('Content-Type', 'application/json');
    return res.status(503).json({ success: false, error: 'Base de données non configurée côté serveur.' });
  }

  const now = new Date();
  const results = {
    trial_reminders: 0,
    grace_entered: 0,
    read_only: 0,
    subscription_expiring: 0,
    errors: []
  };

  try {
    // 1. Récupérer tous les abonnements en état essai ou actif
    const { data: subs, error: subErr } = await admin
      .from('subscriptions')
      .select('id, user_id, plan, status, trial_ends_at, current_period_ends_at, grace_until, created_at')
      .order('updated_at', { ascending: false });

    if (subErr) throw subErr;

    // 2. Récupérer les profils pour enrichir les événements
    const userIds = [...new Set((subs || []).map((s) => s.user_id))];
    const { data: profiles } = await admin
      .from('profiles')
      .select('id, email, full_name')
      .in('id', userIds);

    const profileById = {};
    (profiles || []).forEach((p) => { profileById[p.id] = p; });

    // 3. Traiter chaque abonnement
    for (const sub of subs || []) {
      const profile = profileById[sub.user_id] || {};
      const accountId = sub.user_id;
      const accountType = 'user';

      const trialEndsAt = sub.trial_ends_at ? new Date(sub.trial_ends_at) : null;
      const periodEndsAt = sub.current_period_ends_at ? new Date(sub.current_period_ends_at) : null;
      const graceUntil = sub.grace_until ? new Date(sub.grace_until) : null;

      // --- CAS ESSAI ---
      if (sub.plan === 'essai' && trialEndsAt) {
        const trialDaysLeft = Math.ceil((trialEndsAt - now) / 86400000);

        // J-3 et J-1 avant fin d'essai
        if (trialDaysLeft === 3 || trialDaysLeft === 1) {
          try {
            await admin.rpc('log_admin_event', {
              p_type: 'trial_reminder',
              p_event_key: `user_${accountId}_trial_${trialDaysLeft}d_${now.toISOString().slice(0, 10)}`,
              p_account_id: accountId,
              p_account_type: accountType,
              p_detail: {
                action: 'rappel_fin_essai',
                days_remaining: trialDaysLeft,
                target_email: profile.email,
                trial_ends_at: sub.trial_ends_at
              },
              p_severity: trialDaysLeft <= 1 ? 'warning' : 'info'
            });
            results.trial_reminders++;
          } catch (e) {
            results.errors.push({ user_id: accountId, error: e.message });
          }
        }

        // Entrée en période de grâce (essai terminé mais grâce active)
        const graceEndMs = trialEndsAt.getTime() + 7 * 86400000;
        if (trialEndsAt <= now && graceEndMs > now) {
          try {
            await admin.rpc('log_admin_event', {
              p_type: 'trial_grace',
              p_event_key: `user_${accountId}_trial_grace_${now.toISOString().slice(0, 10)}`,
              p_account_id: accountId,
              p_account_type: accountType,
              p_detail: {
                action: 'entree_periode_grace',
                days_remaining: Math.ceil((graceEndMs - now) / 86400000),
                target_email: profile.email
              },
              p_severity: 'warning'
            });
            results.grace_entered++;
          } catch (e) {
            results.errors.push({ user_id: accountId, error: e.message });
          }
        }

        // Passage en lecture seule (essai + grâce expirés)
        if (graceEndMs <= now) {
          try {
            await admin.rpc('log_admin_event', {
              p_type: 'trial_expired_readonly',
              p_event_key: `user_${accountId}_trial_expired_${now.toISOString().slice(0, 10)}`,
              p_account_id: accountId,
              p_account_type: accountType,
              p_detail: {
                action: 'essai_expire_lecture_seule',
                target_email: profile.email
              },
              p_severity: 'error'
            });
            results.read_only++;
          } catch (e) {
            results.errors.push({ user_id: accountId, error: e.message });
          }
        }
      }

      // --- CAS ABONNEMENT PAYANT (actif) ---
      if (sub.status === 'actif' && periodEndsAt) {
        const daysLeft = Math.ceil((periodEndsAt - now) / 86400000);

        // Rappel J-3 et J-1 avant fin de période
        if (daysLeft === 3 || daysLeft === 1) {
          try {
            await admin.rpc('log_admin_event', {
              p_type: 'subscription_expiring',
              p_event_key: `user_${accountId}_sub_${daysLeft}d_${now.toISOString().slice(0, 10)}`,
              p_account_id: accountId,
              p_account_type: accountType,
              p_detail: {
                action: 'rappel_fin_abonnement',
                plan: sub.plan,
                days_remaining: daysLeft,
                target_email: profile.email,
                period_ends_at: sub.current_period_ends_at
              },
              p_severity: daysLeft <= 1 ? 'warning' : 'info'
            });
            results.subscription_expiring++;
          } catch (e) {
            results.errors.push({ user_id: accountId, error: e.message });
          }
        }
      }
    }

    res.setHeader('Content-Type', 'application/json');
    return res.status(200).json({
      success: true,
      message: 'Tâche quotidienne exécutée ✓',
      executed_at: now.toISOString(),
      results
    });
  } catch (err) {
    res.setHeader('Content-Type', 'application/json');
    return res.status(500).json({
      success: false,
      error: err.message || 'Erreur lors de la tâche quotidienne.',
      results
    });
  }
};

export default withAdminAuth(handler);

export const config = {
  api: {
    bodyParser: false
  }
};
