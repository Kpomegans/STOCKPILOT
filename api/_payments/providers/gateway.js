import crypto from 'node:crypto';

const DEFAULT_API_BASE_URL = 'https://api.saspay.me/api/v1';
const WEBHOOK_TOLERANCE_SECONDS = 300;

const PHONE_PREFIX_COUNTRY = [
  ['+228', 'TG'],
  ['+229', 'BJ'],
  ['+225', 'CI'],
  ['+221', 'SN'],
  ['+226', 'BF'],
  ['+223', 'ML'],
  ['+227', 'NE']
];

function getApiBaseUrl() {
  return (process.env.PAYMENT_API_URL || DEFAULT_API_BASE_URL).trim().replace(/\/+$/, '');
}

function getApiKey() {
  return (process.env.PAYMENT_API_KEY || process.env.SASPAY_API_KEY || '').trim();
}

function getWebhookSecret() {
  return (process.env.PAYMENT_WEBHOOK_SECRET || process.env.SASPAY_WEBHOOK_SECRET || '').trim();
}

export function hasWebhookSecret() {
  return Boolean(getWebhookSecret());
}

function getHeaderValue(headers, name) {
  const val = headers?.[name];
  if (Array.isArray(val)) return String(val[0] || '').trim();
  return String(val || '').trim();
}

function normalizePhoneAndCountry(rawPhone) {
  const cleaned = String(rawPhone || '').replace(/[\s\-().]/g, '');
  if (!cleaned) return { phone: '', country: 'TG' };

  if (cleaned.startsWith('+')) {
    const matched = PHONE_PREFIX_COUNTRY.find(([prefix]) => cleaned.startsWith(prefix));
    return {
      phone: cleaned.length >= 10 ? cleaned : '',
      country: matched ? matched[1] : undefined
    };
  }

  // Numéro local à 8 chiffres (ex. Togo)
  if (/^\d{8}$/.test(cleaned)) {
    return { phone: `+228${cleaned}`, country: 'TG' };
  }

  return { phone: '', country: undefined };
}

function sanitizeGatewayError(statusCode) {
  if (statusCode === 401 || statusCode === 403) {
    return 'Service de paiement temporairement indisponible. Vérifiez la configuration serveur.';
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

export async function callPaymentApi(path, { method = 'GET', body, idempotencyKey } = {}) {
  const apiKey = getApiKey();
  if (!apiKey) {
    const err = new Error('Le paiement sécurisé n’est pas encore configuré sur le serveur.');
    err.statusCode = 503;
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

export async function fetchCheckoutSessionStatus(sessionId) {
  if (!sessionId) return null;
  return callPaymentApi(`/checkout-sessions/${encodeURIComponent(sessionId)}/status/`);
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
    customerPhone,
    reference,
    returnUrl,
    metadata
  }) {
    const customerEmail = user?.email || `${user?.id || 'client'}@stockpilot.local`;
    const customerName = user?.user_metadata?.full_name?.trim() || companyName || 'Client StockPilot';
    const { phone, country } = normalizePhoneAndCountry(customerPhone || user?.user_metadata?.phone || '');
    const description = `Abonnement StockPilot ${plan.name} (${durationMonths} mois) [${reference}]`;

    const payload = await callPaymentApi('/checkout-sessions/', {
      method: 'POST',
      body: {
        amount: amountDecimal,
        currency,
        description,
        customer_email: customerEmail,
        customer_name: customerName,
        ...(country ? { country } : {}),
        ...(phone ? { customer_phone: phone } : {}),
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
      transactionId: data?.transaction || null,
      sessionId,
      paymentUrl,
      status: 'en_attente'
    };
  },

  async verifyPayment({ transactionId, sessionId, payment }) {
    const resolvedSessionId = sessionId || payment?.provider_session_id;
    let txId = transactionId || payment?.provider_tx_id || null;
    if (txId && txId === resolvedSessionId) {
      txId = null;
    }
    let sessionStatus = null;

    if (resolvedSessionId) {
      const sessionData = await fetchCheckoutSessionStatus(resolvedSessionId);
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
          requestedAmount: null,
          currency: payment?.currency || 'XOF'
        };
      }
    }

    if (!txId) {
      return {
        status: 'en_attente',
        transactionId: null,
        chargedAmount: null,
        netAmount: null,
        requestedAmount: null,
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
      return { valid: false, statusCode: 503, error: 'Secret webhook non configuré côté serveur.' };
    }

    const signature = getHeaderValue(headers, 'x-webhook-signature').toLowerCase();
    const timestamp = getHeaderValue(headers, 'x-webhook-timestamp');
    const eventHeader = getHeaderValue(headers, 'x-webhook-event');

    if (!signature || !timestamp) {
      return { valid: false, statusCode: 401, error: 'En-têtes de signature manquants.' };
    }

    if (!/^\d+$/.test(timestamp)) {
      return { valid: false, statusCode: 401, error: 'Horodatage de notification invalide.' };
    }

    const tsNum = Number(timestamp);
    if (!Number.isFinite(tsNum) || Math.abs(Math.floor(Date.now() / 1000) - tsNum) > WEBHOOK_TOLERANCE_SECONDS) {
      return { valid: false, statusCode: 401, error: 'Horodatage de notification expiré.' };
    }

    if (!/^[0-9a-f]{64}$/.test(signature)) {
      return { valid: false, statusCode: 401, error: 'Format de signature invalide.' };
    }

    const signed = Buffer.concat([Buffer.from(`${timestamp}.`, 'utf8'), rawBody]);
    const expectedHex = crypto.createHmac('sha256', secret).update(signed).digest('hex');

    const sigBuf = Buffer.from(signature, 'utf8');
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

    const dedupeKey = data?.id
      ? `${eventType}:${data.id}`
      : `${eventType}:${timestamp}:${expectedHex.slice(0, 16)}`;

    return {
      valid: true,
      eventType,
      eventKey: dedupeKey,
      reference: data?.metadata?.stockpilot_reference || null,
      transactionId: data?.id || null,
      status: statusMap[eventType] || mapStatus(data?.status, null),
      chargedAmount: data?.charged !== undefined ? Number(data.charged) : null,
      netAmount: data?.net_amount !== undefined ? Number(data.net_amount) : null,
      currency: data?.currency || 'XOF'
    };
  }
};
