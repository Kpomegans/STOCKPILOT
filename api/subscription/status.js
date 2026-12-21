import { GRACE_DAYS, PLANS, REMINDER_DAYS, TRIAL_DAYS, getPlanConfig } from '../../plans.config.js';
import { getSupabaseAdmin, getUserCompanyId, verifyUserFromRequest } from '../_payments/supabaseAdmin.js';

function daysRemaining(targetDate) {
  if (!targetDate) return 0;
  const diffMs = new Date(targetDate).getTime() - Date.now();
  return Math.max(0, Math.ceil(diffMs / 86400000));
}

export function buildSubscriptionSnapshot(subRow, userCreatedAt) {
  const nowMs = Date.now();

  if (subRow && subRow.plan !== 'essai' && subRow.status === 'actif' && subRow.current_period_ends_at) {
    const planConfig = getPlanConfig(subRow.plan);
    const endMs = new Date(subRow.current_period_ends_at).getTime();
    const graceEndMs = subRow.grace_until
      ? new Date(subRow.grace_until).getTime()
      : endMs + GRACE_DAYS * 86400000;

    if (endMs > nowMs) {
      const days = daysRemaining(subRow.current_period_ends_at);
      return {
        state: 'actif',
        plan: planConfig.id,
        planName: planConfig.name,
        daysRemaining: days,
        reminderLevel: REMINDER_DAYS.includes(days) ? `J-${days}` : days <= 1 ? 'J-1' : days <= 3 ? 'J-3' : null,
        startsAt: subRow.starts_at || subRow.created_at,
        endsAt: subRow.current_period_ends_at,
        graceUntil: new Date(graceEndMs).toISOString(),
        readOnly: false
      };
    }

    if (graceEndMs > nowMs) {
      return {
        state: 'grace',
        plan: planConfig.id,
        planName: planConfig.name,
        daysRemaining: daysRemaining(graceEndMs),
        reminderLevel: null,
        startsAt: subRow.starts_at || subRow.created_at,
        endsAt: subRow.current_period_ends_at,
        graceUntil: new Date(graceEndMs).toISOString(),
        readOnly: false
      };
    }

    return {
      state: 'lecture_seule',
      plan: planConfig.id,
      planName: planConfig.name,
      daysRemaining: 0,
      reminderLevel: null,
      startsAt: subRow.starts_at || subRow.created_at,
      endsAt: subRow.current_period_ends_at,
      graceUntil: new Date(graceEndMs).toISOString(),
      readOnly: true
    };
  }

  // Essai gratuit de 30 jours avec accès complet au plan Business
  const createdMs = userCreatedAt ? new Date(userCreatedAt).getTime() : nowMs;
  const trialEndMs = subRow?.trial_ends_at
    ? new Date(subRow.trial_ends_at).getTime()
    : createdMs + TRIAL_DAYS * 86400000;
  const graceEndMs = trialEndMs + GRACE_DAYS * 86400000;

  if (trialEndMs > nowMs) {
    const days = daysRemaining(trialEndMs);
    return {
      state: 'essai',
      plan: 'essai',
      effectivePlan: 'business',
      planName: `Essai gratuit ${TRIAL_DAYS} jours`,
      daysRemaining: days,
      reminderLevel: days <= 1 ? 'J-1' : days <= 3 ? 'J-3' : null,
      startsAt: new Date(createdMs).toISOString(),
      endsAt: new Date(trialEndMs).toISOString(),
      graceUntil: new Date(graceEndMs).toISOString(),
      readOnly: false
    };
  }

  if (graceEndMs > nowMs) {
    return {
      state: 'grace',
      plan: 'essai',
      effectivePlan: 'business',
      planName: 'Fin d’essai (période de grâce)',
      daysRemaining: daysRemaining(graceEndMs),
      reminderLevel: null,
      startsAt: new Date(createdMs).toISOString(),
      endsAt: new Date(trialEndMs).toISOString(),
      graceUntil: new Date(graceEndMs).toISOString(),
      readOnly: false
    };
  }

  return {
    state: 'lecture_seule',
    plan: 'essai',
    effectivePlan: 'starter',
    planName: 'Essai expiré',
    daysRemaining: 0,
    reminderLevel: null,
    startsAt: new Date(createdMs).toISOString(),
    endsAt: new Date(trialEndMs).toISOString(),
    graceUntil: new Date(graceEndMs).toISOString(),
    readOnly: true
  };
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
        .select('id, reference, plan, duration_months, payment_method, expected_amount, currency, status, paid_at, created_at')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(25);

      paymentsRows = payList || [];
    }

    const subscription = buildSubscriptionSnapshot(subRow, user.created_at);
    const activePlanConfig = subscription.state === 'essai' ? PLANS.business : getPlanConfig(subscription.plan);

    return res.status(200).json({
      success: true,
      subscription,
      limits: activePlanConfig.limits,
      features: activePlanConfig.features,
      payments: paymentsRows
    });
  } catch {
    return res.status(500).json({
      success: false,
      error: 'Impossible de récupérer le statut de l’abonnement.'
    });
  }
}
