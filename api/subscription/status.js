import { GRACE_DAYS, PLANS, TRIAL_DAYS } from '../_payments/plans.js';
import { getSupabaseAdmin, getUserCompanyId, verifyUserFromRequest } from '../_payments/supabaseAdmin.js';

function daysRemaining(targetDate) {
  if (!targetDate) return 0;
  const diffMs = new Date(targetDate).getTime() - Date.now();
  return Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ success: false, error: 'Méthode non autorisée.' });
  }

  try {
    const { user, error: authErr } = await verifyUserFromRequest(req);
    if (!user) {
      return res.status(401).json({ success: false, error: authErr || 'Session invalide.' });
    }

    const admin = getSupabaseAdmin();
    const companyId = await getUserCompanyId(admin, user.id);

    let subRow = null;
    let paymentsRows = [];

    if (admin) {
      const { data: subByUser } = await admin
        .from('subscriptions')
        .select('*')
        .eq('user_id', user.id)
        .order('updated_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      subRow = subByUser;

      if (!subRow && companyId) {
        const { data: subByCompany } = await admin
          .from('subscriptions')
          .select('*')
          .eq('company_id', companyId)
          .order('updated_at', { ascending: false })
          .limit(1)
          .maybeSingle();
        subRow = subByCompany;
      }

      const { data: payList } = await admin
        .from('payments')
        .select('id, reference, plan, duration_months, expected_amount, currency, status, paid_at, created_at')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(20);

      paymentsRows = payList || [];
    }

    const nowMs = Date.now();

    // Calcul de l'état de l'abonnement (actif -> essai -> grâce -> lecture seule)
    if (subRow && subRow.plan !== 'essai' && subRow.status === 'actif' && subRow.current_period_ends_at) {
      const endMs = new Date(subRow.current_period_ends_at).getTime();
      const graceEndMs = subRow.grace_until
        ? new Date(subRow.grace_until).getTime()
        : endMs + GRACE_DAYS * 86400000;

      if (endMs > nowMs) {
        return res.status(200).json({
          success: true,
          subscription: {
            state: 'actif',
            plan: subRow.plan,
            planName: PLANS[subRow.plan]?.name || subRow.plan,
            daysRemaining: daysRemaining(subRow.current_period_ends_at),
            endsAt: subRow.current_period_ends_at,
            graceUntil: new Date(graceEndMs).toISOString(),
            readOnly: false
          },
          payments: paymentsRows
        });
      }

      if (graceEndMs > nowMs) {
        return res.status(200).json({
          success: true,
          subscription: {
            state: 'grace',
            plan: subRow.plan,
            planName: PLANS[subRow.plan]?.name || subRow.plan,
            daysRemaining: daysRemaining(graceEndMs),
            endsAt: subRow.current_period_ends_at,
            graceUntil: new Date(graceEndMs).toISOString(),
            readOnly: false
          },
          payments: paymentsRows
        });
      }

      return res.status(200).json({
        success: true,
        subscription: {
          state: 'lecture_seule',
          plan: subRow.plan,
          planName: PLANS[subRow.plan]?.name || subRow.plan,
          daysRemaining: 0,
          endsAt: subRow.current_period_ends_at,
          graceUntil: new Date(graceEndMs).toISOString(),
          readOnly: true
        },
        payments: paymentsRows
      });
    }

    // Essai gratuit 30 jours basé sur trial_ends_at ou created_at utilisateur
    const createdMs = user.created_at ? new Date(user.created_at).getTime() : nowMs;
    const trialEndMs = subRow?.trial_ends_at
      ? new Date(subRow.trial_ends_at).getTime()
      : createdMs + TRIAL_DAYS * 86400000;
    const graceEndMs = trialEndMs + GRACE_DAYS * 86400000;

    if (trialEndMs > nowMs) {
      return res.status(200).json({
        success: true,
        subscription: {
          state: 'essai',
          plan: 'essai',
          planName: `Essai gratuit ${TRIAL_DAYS} jours`,
          daysRemaining: daysRemaining(trialEndMs),
          endsAt: new Date(trialEndMs).toISOString(),
          graceUntil: new Date(graceEndMs).toISOString(),
          readOnly: false
        },
        payments: paymentsRows
      });
    }

    if (graceEndMs > nowMs) {
      return res.status(200).json({
        success: true,
        subscription: {
          state: 'grace',
          plan: 'essai',
          planName: 'Fin d’essai (période de grâce)',
          daysRemaining: daysRemaining(graceEndMs),
          endsAt: new Date(trialEndMs).toISOString(),
          graceUntil: new Date(graceEndMs).toISOString(),
          readOnly: false
        },
        payments: paymentsRows
      });
    }

    return res.status(200).json({
      success: true,
      subscription: {
        state: 'lecture_seule',
        plan: 'essai',
        planName: 'Essai expiré',
        daysRemaining: 0,
        endsAt: new Date(trialEndMs).toISOString(),
        graceUntil: new Date(graceEndMs).toISOString(),
        readOnly: true
      },
      payments: paymentsRows
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: 'Impossible de récupérer le statut de l’abonnement.'
    });
  }
}
