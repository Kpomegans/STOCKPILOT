import { simulationProvider } from './providers/simulation.js';
import { saspayProvider } from './providers/saspay.js';

export function isProductionEnvironment() {
  return process.env.VERCEL_ENV === 'production' || (process.env.NODE_ENV === 'production' && !process.env.ALLOW_PAYMENT_SIMULATION);
}

/**
 * Sélectionne le PaymentProvider selon la configuration et l'environnement.
 * En production, seul le fournisseur réel est autorisé.
 */
export function getPaymentProvider() {
  const configured = (process.env.PAYMENT_PROVIDER || 'reel').trim().toLowerCase();
  const isProd = isProductionEnvironment();

  if (configured === 'simulation') {
    if (isProd) {
      const err = new Error('Le fournisseur de simulation est strictement interdit en production.');
      err.statusCode = 500;
      throw err;
    }
    return simulationProvider;
  }

  if (configured !== 'reel') {
    const err = new Error('Configuration PAYMENT_PROVIDER invalide côté serveur.');
    err.statusCode = 500;
    throw err;
  }

  if (!(process.env.SASPAY_API_KEY || '').trim()) {
    const err = new Error('Le paiement sécurisé n’est pas encore configuré sur le serveur.');
    err.statusCode = 503;
    throw err;
  }

  return saspayProvider;
}

/**
 * Journalisation serveur sûre (n'écrit jamais de clé secrète ni de numéro sensible).
 */
export function logPaymentStep(step, details = {}) {
  const safeEntry = {
    ts: new Date().toISOString(),
    step,
    reference: details.reference || null,
    status: details.status || null,
    plan: details.plan || null,
    durationMonths: details.durationMonths || null,
    provider: details.provider || null,
    note: details.note || null
  };
  console.info('[StockPilot Payment]', JSON.stringify(safeEntry));
}

/**
 * Active ou prolonge l'abonnement de manière strictement idempotente après vérification serveur.
 */
export async function activateSubscription(admin, { payment, verification }) {
  if (!payment || verification?.status !== 'reussi') {
    return { ok: false, reason: 'not_verified_success' };
  }

  const expectedAmount = Number(payment.expected_amount);
  const verifiedCurrency = String(verification.currency || '').toUpperCase();
  const expectedCurrency = String(payment.currency || 'XOF').toUpperCase();

  if (verifiedCurrency !== expectedCurrency) {
    logPaymentStep('activation_rejected_currency', {
      reference: payment.reference,
      status: 'rejected',
      note: `${verifiedCurrency} != ${expectedCurrency}`
    });
    return { ok: false, reason: 'currency_mismatch' };
  }

  const amountToCheck =
    verification.requestedAmount ?? verification.netAmount ?? verification.chargedAmount ?? expectedAmount;
  if (Number(amountToCheck) < expectedAmount) {
    logPaymentStep('activation_rejected_amount', {
      reference: payment.reference,
      status: 'rejected',
      note: `${amountToCheck} < ${expectedAmount}`
    });
    return { ok: false, reason: 'amount_mismatch' };
  }

  if (!admin) {
    logPaymentStep('activation_no_db', {
      reference: payment.reference,
      status: 'reussi',
      plan: payment.plan,
      durationMonths: payment.duration_months
    });
    return {
      ok: true,
      persisted: false,
      plan: payment.plan,
      duration_months: payment.duration_months
    };
  }

  const { data, error } = await admin.rpc('activate_subscription_from_payment', {
    p_reference: payment.reference,
    p_provider_tx_id: verification.providerTxId || '',
    p_charged_amount: verification.chargedAmount ?? expectedAmount,
    p_net_amount: verification.netAmount ?? expectedAmount,
    p_currency: expectedCurrency
  });

  if (error || !data?.ok) {
    logPaymentStep('activation_rpc_error', {
      reference: payment.reference,
      status: 'error',
      note: error?.message || data?.error || 'rpc_failed'
    });
    return { ok: false, reason: error?.message || data?.error || 'rpc_failed' };
  }

  logPaymentStep(data.already_activated ? 'activation_idempotent_hit' : 'activation_completed', {
    reference: payment.reference,
    status: 'reussi',
    plan: data.plan,
    durationMonths: data.duration_months
  });

  return {
    ok: true,
    persisted: true,
    alreadyActivated: Boolean(data.already_activated),
    plan: data.plan,
    durationMonths: data.duration_months,
    currentPeriodEndsAt: data.current_period_ends_at,
    graceUntil: data.grace_until
  };
}
