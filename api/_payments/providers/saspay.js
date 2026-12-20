import crypto from 'node:crypto';
import { SASPAY_BASE_URL } from '../../saspay/_client.js';

const WEBHOOK_TOLERANCE_SECONDS = 300;

function sanitizeGatewayError(statusCode) {
  if (statusCode === 401 || statusCode === 403) {
    return 'Service de paiement temporairement indisponible. Veuillez réessayer plus tard.';
  }
  if (statusCode === 409) {
    return 'Une vérification de paiement est déjà en cours. Patientez quelques instants.';
  }
  if (statusCode === 410) {
    return 'La session de paiement a expiré. Veuillez lancer un nouveau paiement.';
  }
  if (statusCode === 429) {
    return 'Trop de tentatives simultanées. Veuillez patienter quelques secondes puis réessayer.';
  }
  if (statusCode === 400 || statusCode === 422) {
    return 'Les informations du paiement sont invalides. Veuillez vérifier et réessayer.';
  }
  return 'Le service de paiement sécurisé est momentanément indisponible. Veuillez réessayer.';
}

async function callGateway(path, { method = 'GET', body, idempotencyKey } = {}) {
  const apiKey = (process.env.SASPAY_API_KEY || '').trim();
  if (!apiKey) {
    const err = new Error('Configuration du paiement sécurisé incomplète côté serveur.');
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

  const response = await fetch(`${SASPAY_BASE_URL}${path}`, {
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

function mapGatewayStatus(rawStatus, sessionStatus) {
  const tx = String(rawStatus || '').toUpperCase();
  const sess = String(sessionStatus || '').toUpperCase();

  if (tx === 'SUCCESS') return 'reussi';
  if (tx === 'FAILED') return 'echoue';
  if (tx === 'CANCELLED' || sess === 'CANCELLED') return 'annule';
  if (sess === 'EXPIRED') return 'expire';
  return 'en_attente';
}

/**
 * Fournisseur réel conforme à la spécification OpenAPI SasPay (sans jamais exposer son nom au client).
 */
export const saspayProvider = {
  name: 'reel',

  async createPayment({
    reference,
    amountDecimal,
    currency,
    description,
    customerEmail,
    customerName,
    customerPhone,
    returnUrl,
    metadata
  }) {
    const payload = await callGateway('/checkout-sessions/', {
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
          stockpilot_reference: reference
        }
      }
    });

    const data = payload?.data || payload;
    const checkoutUrl = data?.checkout_url || '';
    const sessionId = data?.id || '';

    if (!checkoutUrl || !sessionId) {
      throw new Error('Impossible d’initialiser le lien de paiement sécurisé.');
    }

    return {
      provider: 'reel',
      providerSessionId: sessionId,
      providerTxId: data?.transaction || null,
      checkoutUrl,
      status: 'en_attente',
      amountDecimal,
      currency
    };
  },

  async verifyPayment({ payment, providerSessionId }) {
    const sessionId = providerSessionId || payment?.provider_session_id;
    let txId = payment?.provider_tx_id || null;
    let sessionStatus = null;

    if (sessionId) {
      const sessionData = await callGateway(`/checkout-sessions/${encodeURIComponent(sessionId)}/status/`);
      sessionStatus = sessionData?.status || null;
      if (sessionData?.transaction_id) {
        txId = sessionData.transaction_id;
      }

      // Si aucune transaction n'est encore créée sur la session, on retourne l'état de session
      if (!txId) {
        return {
          status: mapGatewayStatus(sessionData?.transaction_status, sessionStatus),
          providerTxId: null,
          chargedAmount: null,
          netAmount: null,
          currency: payment?.currency || 'XOF'
        };
      }
    }

    if (!txId) {
      return {
        status: 'en_attente',
        providerTxId: null,
        chargedAmount: null,
        netAmount: null,
        currency: payment?.currency || 'XOF'
      };
    }

    // Recoupement strict via GET /payments/{payment_id}/verify/
    const txData = await callGateway(`/payments/${encodeURIComponent(txId)}/verify/`);
    const tx = txData?.data || txData;

    const status = mapGatewayStatus(tx?.status, sessionStatus);
    const netAmount = tx?.net_amount !== undefined && tx?.net_amount !== null ? Number(tx.net_amount) : null;
    const chargedAmount =
      tx?.debited_amount !== undefined && tx?.debited_amount !== null
        ? Number(tx.debited_amount)
        : tx?.charged !== undefined && tx?.charged !== null
          ? Number(tx.charged)
          : netAmount;

    return {
      status,
      providerTxId: tx?.id || txId,
      chargedAmount,
      netAmount,
      requestedAmount: tx?.requested_amount !== undefined ? Number(tx.requested_amount) : null,
      currency: tx?.currency || payment?.currency || 'XOF'
    };
  },

  async handleWebhook({ rawBody, headers }) {
    const secret = (process.env.SASPAY_WEBHOOK_SECRET || '').trim();
    if (!secret) {
      return { valid: false, statusCode: 500, error: 'Secret webhook non configuré.' };
    }

    const signature = headers['x-webhook-signature'];
    const timestamp = headers['x-webhook-timestamp'];
    const eventHeader = headers['x-webhook-event'];

    if (!signature || !timestamp) {
      return { valid: false, statusCode: 401, error: 'En-têtes de sécurité webhook manquants.' };
    }

    const tsNum = Number(timestamp);
    if (!Number.isFinite(tsNum) || Math.abs(Math.floor(Date.now() / 1000) - tsNum) > WEBHOOK_TOLERANCE_SECONDS) {
      return { valid: false, statusCode: 401, error: 'Horodatage webhook expiré ou invalide.' };
    }

    const signed = Buffer.concat([Buffer.from(`${timestamp}.`, 'utf8'), rawBody]);
    const expectedHex = crypto.createHmac('sha256', secret).update(signed).digest('hex');

    const sigBuf = Buffer.from(String(signature).trim().toLowerCase(), 'utf8');
    const expBuf = Buffer.from(expectedHex, 'utf8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return { valid: false, statusCode: 401, error: 'Signature webhook invalide.' };
    }

    let payload;
    try {
      payload = JSON.parse(rawBody.toString('utf8'));
    } catch {
      return { valid: false, statusCode: 400, error: 'Corps JSON webhook invalide.' };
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
      providerTxId: data?.id || null,
      status: statusMap[eventType] || mapGatewayStatus(data?.status, null),
      chargedAmount: data?.charged !== undefined ? Number(data.charged) : null,
      netAmount: data?.net_amount !== undefined ? Number(data.net_amount) : null,
      currency: data?.currency || 'XOF'
    };
  }
};
