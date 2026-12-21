import crypto from 'node:crypto';

const DEFAULT_API_BASE_URL = 'https://api.saspay.me/api/v1';
const WEBHOOK_TOLERANCE_SECONDS = 300;

function getApiBaseUrl() {
  return (process.env.PAYMENT_API_URL || DEFAULT_API_BASE_URL).trim().replace(/\/+$/, '');
}

function getApiKey() {
  return (process.env.PAYMENT_API_KEY || process.env.SASPAY_API_KEY || '').trim();
}

function getWebhookSecret() {
  return (process.env.PAYMENT_WEBHOOK_SECRET || process.env.SASPAY_WEBHOOK_SECRET || '').trim();
}

function sanitizeGatewayError(statusCode) {
  if (statusCode === 401 || statusCode === 403) {
    return 'Service de paiement temporairement indisponible. Veuillez réessayer plus tard.';
  }
  if (statusCode === 409) {
    return 'Une vérification de paiement est déjà en cours. Patientez quelques instants.';
  }
  if (statusCode === 410) {
    return 'La session de paiement a expiré. Veuillez relancer le paiement.';
  }
  if (statusCode === 429) {
    return 'Trop de tentatives simultanées. Veuillez patienter quelques secondes puis réessayer.';
  }
  if (statusCode === 400 || statusCode === 422) {
    return 'Les informations du paiement sont invalides. Veuillez vérifier et réessayer.';
  }
  return 'Le service de paiement sécurisé est momentanément indisponible. Veuillez réessayer.';
}

async function callPaymentApi(path, { method = 'GET', body, idempotencyKey } = {}) {
  const apiKey = getApiKey();
  if (!apiKey) {
    const err = new Error('Configuration du paiement sécurisé manquante côté serveur.');
    err.statusCode = 500;
    throw err;
  }

  const headers = {
    Accept: 'application/json',
    Authorization: `Bearer ${apiKey}`
  };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (idempotencyKey) {
    headers['Idempotency-Key'] = idempotencyKey;
  }

  const response = await fetch(`${getApiBaseUrl()}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });

  const text = await response.text();
  let parsed = {};
  try {
    parsed = text ? JSON.parse(text) : {};
  } catch {
    parsed = {};
  }

  if (!response.ok) {
    const err = new Error(sanitizeGatewayError(response.status));
    err.statusCode = response.status;
    throw err;
  }

  return parsed;
}

function mapStatus(rawStatus, sessionStatus) {
  const tx = String(rawStatus || '').toUpperCase();
  const sess = String(sessionStatus || '').toUpperCase();

  if (tx === 'SUCCESS') return 'reussi';
  if (tx === 'FAILED') return 'echoue';
  if (tx === 'CANCELLED' || sess === 'CANCELLED') return 'annule';
  if (sess === 'EXPIRED') return 'expire';
  return 'en_attente';
}

/**
 * Implémentation serveur du fournisseur réel de paiement.
 * Aucun nom de service ou d'opérateur n'est renvoyé au navigateur.
 */
export const gatewayProvider = {
  name: 'reel',

  async createPayment({
    plan,
    durationMonths,
    amountDecimal,
    currency,
    paymentMethod,
    user,
    companyName,
    reference,
    returnUrl,
    metadata
  }) {
    const customerEmail = user?.email || `${user?.id || 'client'}@stockpilot.local`;
    const customerName = user?.user_metadata?.full_name?.trim() || companyName || 'Client StockPilot';
    const customerPhone = String(user?.user_metadata?.phone || '').trim();
    const description = `Abonnement StockPilot ${plan.name} (${durationMonths} mois) - ${companyName || 'Boutique'}`;

    const payload = await callPaymentApi('/checkout-sessions/', {
      method: 'POST',
      body: {
        amount: amountDecimal,
        currency,
        description,
        customer_email: customerEmail,
        customer_name: customerName,
        ...(customerPhone ? { customer_phone: customerPhone } : {}),
        ...(returnUrl ? { return_url: returnUrl } : {}),
        metadata: {
          ...metadata,
          stockpilot_reference: reference,
          payment_method: paymentMethod
        }
      }
    });

    const data = payload?.data || payload;
    const paymentUrl = data?.checkout_url || '';
    const sessionId = data?.id || '';

    if (!paymentUrl || !sessionId) {
      throw new Error('Impossible d’initialiser le lien de paiement sécurisé.');
    }

    return {
      provider: 'reel',
      transactionId: data?.transaction || sessionId,
      sessionId,
      paymentUrl,
      status: 'en_attente'
    };
  },

  async verifyPayment({ transactionId, sessionId, payment }) {
    const resolvedSessionId = sessionId || payment?.provider_session_id;
    let txId = transactionId || payment?.provider_tx_id || null;
    let sessionStatus = null;

    if (resolvedSessionId) {
      const sessionData = await callPaymentApi(`/checkout-sessions/${encodeURIComponent(resolvedSessionId)}/status/`);
      sessionStatus = sessionData?.status || null;
      if (sessionData?.transaction_id) {
        txId = sessionData.transaction_id;
      }

      if (!txId) {
        return {
          status: mapStatus(sessionData?.transaction_status, sessionStatus),
          transactionId: null,
          chargedAmount: null,
          netAmount: null,
          currency: payment?.currency || 'XOF'
        };
      }
    }

    if (!txId || txId === resolvedSessionId) {
      return {
        status: 'en_attente',
        transactionId: null,
        chargedAmount: null,
        netAmount: null,
        currency: payment?.currency || 'XOF'
      };
    }

    const txData = await callPaymentApi(`/payments/${encodeURIComponent(txId)}/verify/`);
    const tx = txData?.data || txData;
    const netAmount = tx?.net_amount !== undefined && tx?.net_amount !== null ? Number(tx.net_amount) : null;
    const chargedAmount =
      tx?.debited_amount !== undefined && tx?.debited_amount !== null
        ? Number(tx.debited_amount)
        : tx?.charged !== undefined && tx?.charged !== null
          ? Number(tx.charged)
          : netAmount;

    return {
      status: mapStatus(tx?.status, sessionStatus),
      transactionId: tx?.id || txId,
      chargedAmount,
      netAmount,
      requestedAmount: tx?.requested_amount !== undefined ? Number(tx.requested_amount) : null,
      currency: tx?.currency || payment?.currency || 'XOF'
    };
  },

  async handleWebhook({ rawBody, headers }) {
    const secret = getWebhookSecret();
    if (!secret) {
      return { valid: false, statusCode: 500, error: 'Secret webhook non configuré côté serveur.' };
    }

    const signature = headers['x-webhook-signature'];
    const timestamp = headers['x-webhook-timestamp'];
    const eventHeader = headers['x-webhook-event'];

    if (!signature || !timestamp) {
      return { valid: false, statusCode: 401, error: 'En-têtes de signature manquants.' };
    }

    const tsNum = Number(timestamp);
    if (!Number.isFinite(tsNum) || Math.abs(Math.floor(Date.now() / 1000) - tsNum) > WEBHOOK_TOLERANCE_SECONDS) {
      return { valid: false, statusCode: 401, error: 'Horodatage de notification expiré.' };
    }

    const signed = Buffer.concat([Buffer.from(`${timestamp}.`, 'utf8'), rawBody]);
    const expectedHex = crypto.createHmac('sha256', secret).update(signed).digest('hex');

    const sigBuf = Buffer.from(String(signature).trim().toLowerCase(), 'utf8');
    const expBuf = Buffer.from(expectedHex, 'utf8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return { valid: false, statusCode: 401, error: 'Signature de notification invalide.' };
    }

    let payload;
    try {
      payload = JSON.parse(rawBody.toString('utf8'));
    } catch {
      return { valid: false, statusCode: 400, error: 'Corps JSON invalide.' };
    }

    const eventType = payload?.event || eventHeader || 'unknown';
    const data = payload?.data || {};
    const statusMap = {
      'transaction.success': 'reussi',
      'transaction.failed': 'echoue',
      'transaction.cancelled': 'annule'
    };

    return {
      valid: true,
      eventType,
      eventKey: `${eventType}:${data?.id || timestamp}:${expectedHex.slice(0, 16)}`,
      reference: data?.metadata?.stockpilot_reference || null,
      transactionId: data?.id || null,
      status: statusMap[eventType] || mapStatus(data?.status, null),
      chargedAmount: data?.charged !== undefined ? Number(data.charged) : null,
      netAmount: data?.net_amount !== undefined ? Number(data.net_amount) : null,
      currency: data?.currency || 'XOF'
    };
  }
};
