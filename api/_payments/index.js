import { gatewayProvider } from './providers/gateway.js';

/**
 * Interface du fournisseur de paiement (PaymentProvider) :
 * - createPayment(...) -> { transactionId, sessionId, paymentUrl, provider, status }
 * - verifyPayment(...) -> { status, transactionId, chargedAmount, netAmount, requestedAmount, currency }
 * - handleWebhook(...) -> { valid, statusCode?, error?, eventType, eventKey, reference, transactionId, status, chargedAmount, netAmount, currency }
 */

/**
 * Vérifie que toute la configuration serveur requise pour les paiements réels est présente.
 */
export function assertPaymentServerConfigured({ requireWebhookSecret = false } = {}) {
  const hasApiKey = Boolean((process.env.PAYMENT_API_KEY || process.env.SASPAY_API_KEY || '').trim());
  if (!hasApiKey) {
    const err = new Error('Le paiement sécurisé n’est pas encore configuré sur le serveur.');
    err.statusCode = 503;
    err.missingVar = 'PAYMENT_API_KEY';
    throw err;
  }

  const hasSupabaseUrl = Boolean((process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim());
  const hasServiceRole = Boolean((process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim());
  if (!hasSupabaseUrl || !hasServiceRole) {
    const err = new Error('La base de données de paiement n’est pas encore configurée sur le serveur.');
    err.statusCode = 503;
    err.missingVar = 'SUPABASE_SERVICE_ROLE_KEY';
    throw err;
  }

  if (requireWebhookSecret) {
    const hasSecret = Boolean((process.env.PAYMENT_WEBHOOK_SECRET || process.env.SASPAY_WEBHOOK_SECRET || '').trim());
    if (!hasSecret) {
      const err = new Error('La clé de vérification des notifications n’est pas configurée sur le serveur.');
      err.statusCode = 503;
      err.missingVar = 'PAYMENT_WEBHOOK_SECRET';
      throw err;
    }
  }
}

/**
 * Retourne exclusivement le fournisseur réel vérifié côté serveur.
 * Aucune simulation n'est autorisée.
 */
export function getPaymentProvider({ requireWebhookSecret = false } = {}) {
  assertPaymentServerConfigured({ requireWebhookSecret });
  return gatewayProvider;
}

/**
 * Journalisation serveur sans aucune clé API ni donnée sensible.
 */
export function logPaymentStep(step, details = {}) {
  const safeEntry = {
    ts: new Date().toISOString(),
    step,
    reference: details.reference || null,
    status: details.status || null,
    plan: details.plan || null,
    durationMonths: details.durationMonths || null,
    paymentMethod: details.paymentMethod || null,
    provider: details.provider || null,
    note: details.note || null
  };
  console.info('[StockPilot Payment]', JSON.stringify(safeEntry));
}

/**
 * Active ou prolonge l'abonnement UNIQUEMENT après confirmation réelle en base via RPC atomique.
 */
export async function activateSubscription(admin, { payment, verification }) {
  if (!admin) {
    return { ok: false, reason: 'database_admin_missing' };
  }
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
    verification.requestedAmount ?? verification.netAmount ?? verification.chargedAmount ?? 0;
  if (!Number.isFinite(Number(amountToCheck)) || Number(amountToCheck) < expectedAmount) {
    logPaymentStep('activation_rejected_amount', {
      reference: payment.reference,
      status: 'rejected',
      note: `${amountToCheck} < ${expectedAmount}`
    });
    return { ok: false, reason: 'amount_mismatch' };
  }

  const { data, error } = await admin.rpc('activate_subscription_from_payment', {
    p_reference: payment.reference,
    p_provider_tx_id: verification.transactionId || '',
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
    startsAt: data.starts_at,
    currentPeriodEndsAt: data.current_period_ends_at,
    graceUntil: data.grace_until
  };
}
