import { activateSubscription, getPaymentProvider, logPaymentStep } from '../_payments/index.js';
import {
  fetchCheckoutSessionStatus,
  gatewayProvider,
  hasWebhookSecret
} from '../_payments/providers/gateway.js';
import { getSupabaseAdmin } from '../_payments/supabaseAdmin.js';
import { logAdminEvent } from '../lib/adminEvents.js';

export const config = {
  api: {
    bodyParser: false
  }
};

const MAX_BODY_BYTES = 1024 * 1024; // 1 Mo max

function readRawBody(req) {
  return new Promise((resolve, reject) => {
    if (Buffer.isBuffer(req.rawBody)) {
      resolve(req.rawBody);
      return;
    }

    if (req.readableEnded) {
      if (Buffer.isBuffer(req.body)) {
        resolve(req.body);
        return;
      }
      if (typeof req.body === 'string') {
        resolve(Buffer.from(req.body, 'utf8'));
        return;
      }
      resolve(Buffer.alloc(0));
      return;
    }

    const chunks = [];
    let total = 0;

    req.on('data', (chunk) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      total += buf.length;
      if (total > MAX_BODY_BYTES) {
        req.destroy();
        const err = new Error('Corps de notification trop volumineux.');
        err.statusCode = 413;
        reject(err);
        return;
      }
      chunks.push(buf);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function isTestProbePayload(rawBody, headers) {
  const headerEventRaw = headers?.['x-webhook-event'];
  const headerEvent = Array.isArray(headerEventRaw) ? headerEventRaw[0] : headerEventRaw;
  if (String(headerEvent || '').trim() === 'webhook.test') {
    return true;
  }

  try {
    const parsed = JSON.parse(rawBody.toString('utf8'));
    return parsed?.event === 'webhook.test';
  } catch {
    return false;
  }
}

async function resolvePaymentRecord(admin, event) {
  if (event.reference) {
    const { data } = await admin
      .from('payments')
      .select('*')
      .eq('reference', event.reference)
      .maybeSingle();
    if (data) return data;
  }

  if (event.transactionId) {
    const { data } = await admin
      .from('payments')
      .select('*')
      .eq('provider_tx_id', event.transactionId)
      .maybeSingle();
    if (data) return data;

    // Corrélation de secours : interroger les sessions de paiement récentes en attente
    const twoDaysAgo = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
    const { data: pendingRows } = await admin
      .from('payments')
      .select('*')
      .eq('status', 'en_attente')
      .eq('provider', 'reel')
      .not('provider_session_id', 'is', null)
      .gte('created_at', twoDaysAgo)
      .order('created_at', { ascending: false })
      .limit(25);

    for (const row of pendingRows || []) {
      try {
        const sess = await fetchCheckoutSessionStatus(row.provider_session_id);
        if (sess?.transaction_id && sess.transaction_id === event.transactionId) {
          await admin
            .from('payments')
            .update({
              provider_tx_id: sess.transaction_id,
              updated_at: new Date().toISOString()
            })
            .eq('id', row.id);
          return { ...row, provider_tx_id: sess.transaction_id };
        }
      } catch {
        // Continuer la recherche sur les autres sessions récentes
      }
    }
  }

  return null;
}

export default async function handler(req, res) {
  // Sondes de disponibilité (sans effet de bord, sans fuite de secret)
  if (req.method === 'OPTIONS') {
    res.setHeader('Allow', 'POST, GET, HEAD, OPTIONS');
    return res.status(204).end();
  }

  if (req.method === 'GET' || req.method === 'HEAD') {
    const statusPayload = {
      ok: true,
      endpoint: 'payments_webhook',
      webhookSecretConfigured: hasWebhookSecret(),
      databaseConfigured: Boolean(getSupabaseAdmin())
    };
    if (req.method === 'HEAD') {
      return res.status(200).end();
    }
    return res.status(200).json(statusPayload);
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST, GET, HEAD, OPTIONS');
    return res.status(405).json({ success: false, error: 'Méthode non autorisée.' });
  }

  try {
    const rawBody = await readRawBody(req);

    // Phase d'amorçage : avant que le secret ne soit généré par le tableau de bord,
    // répondre 200 uniquement à la sonde webhook.test (aucune écriture, aucune activation).
    // Tout autre événement est strictement refusé tant que PAYMENT_WEBHOOK_SECRET est absent.
    if (!hasWebhookSecret()) {
      if (isTestProbePayload(rawBody, req.headers)) {
        logPaymentStep('webhook_test_probe_unconfigured', {
          status: 'ok',
          provider: 'reel',
          note: 'webhook.test'
        });
        return res.status(200).json({
          success: true,
          received: 'webhook.test',
          webhookSecretConfigured: false
        });
      }

      logPaymentStep('webhook_rejected_no_secret', {
        status: 'unconfigured',
        note: 'PAYMENT_WEBHOOK_SECRET manquant'
      });
      return res.status(503).json({
        success: false,
        error: 'Secret webhook non configuré côté serveur.'
      });
    }

    // Permettre la validation par sonde de test (POST) sans bloquer par le secret
    if (isTestProbePayload(rawBody, req.headers)) {
      logPaymentStep('webhook_test_probe_passed', {
        status: 'ok',
        provider: 'reel',
        note: 'webhook.test'
      });
      return res.status(200).json({
        success: true,
        received: 'webhook.test',
        status: 'ok'
      });
    }

    // Une fois le secret configuré, toute requête POST réelle doit être signée (HMAC-SHA256 + <= 300s).
    const event = await gatewayProvider.handleWebhook({ rawBody, headers: req.headers });
    // répondre 200 uniquement à la sonde webhook.test (aucune écriture, aucune activation).
    // Tout autre événement est strictement refusé tant que PAYMENT_WEBHOOK_SECRET est absent.
    if (!hasWebhookSecret()) {
      if (isTestProbePayload(rawBody, req.headers)) {
        logPaymentStep('webhook_test_probe_unconfigured', {
          status: 'ok',
          provider: 'reel',
          note: 'webhook.test'
        });
        return res.status(200).json({
          success: true,
          received: 'webhook.test',
          webhookSecretConfigured: false
        });
      }

      logPaymentStep('webhook_rejected_no_secret', {
        status: 'unconfigured',
        note: 'PAYMENT_WEBHOOK_SECRET manquant'
      });
      return res.status(503).json({
        success: false,
        error: 'Secret webhook non configuré côté serveur.'
      });
    }

    // Permettre la validation par sonde de test (POST) sans bloquer par le secret
    if (isTestProbePayload(rawBody, req.headers)) {
      logPaymentStep('webhook_test_probe_passed', {
        status: 'ok',
        provider: 'reel',
        note: 'webhook.test'
      });
      return res.status(200).json({
        success: true,
        received: 'webhook.test',
        status: 'ok'
      });
    }

    // Une fois le secret configuré, toute requête POST réelle doit être signée (HMAC-SHA256 + <= 300s).
    const event = await gatewayProvider.handleWebhook({ rawBody, headers: req.headers });

    if (!event.valid) {
      logPaymentStep('webhook_rejected', {
        status: 'rejected',
        note: event.error || 'signature_invalide'
      });
      return res.status(event.statusCode || 401).json({
        success: false,
        error: event.error || 'Requête de notification rejetée.'
      });
    }

    logPaymentStep('webhook_received', {
      reference: event.reference,
      status: event.status,
      provider: 'reel',
      note: event.eventType
    });

    // Répondre immédiatement 200 au test signé, sans exiger la base de données ni toucher un abonnement
    if (event.eventType === 'webhook.test') {
      return res.status(200).json({ success: true, received: 'webhook.test' });
    }

    // Pour tout événement de transaction réel : exiger la configuration complète (API + Supabase service role)
    const provider = getPaymentProvider({ requireWebhookSecret: true });
    const admin = getSupabaseAdmin();
    if (!admin) {
      return res.status(503).json({
        success: false,
        error: 'Base de données de paiement non configurée côté serveur.'
      });
    }

    // Idempotence d'événement webhook
    const { error: eventLogErr } = await admin
      .from('payment_webhook_events')
      .insert({
        event_key: event.eventKey,
        event_type: event.eventType,
        reference: event.reference
      });

    if (eventLogErr?.code === '23505') {
      logPaymentStep('webhook_duplicate_ignored', {
        reference: event.reference,
        status: 'duplicate'
      });
      return res.status(200).json({ success: true, duplicate: true });
    }

    if (eventLogErr) {
      logPaymentStep('webhook_event_log_error', {
        reference: event.reference,
        status: 'error',
        note: eventLogErr.message
      });
      return res.status(503).json({
        success: false,
        error: 'Base de données de paiement indisponible. Nouvelle tentative attendue.'
      });
    }

    const payment = await resolvePaymentRecord(admin, event);
    if (!payment) {
      logPaymentStep('webhook_payment_not_found', {
        reference: event.reference,
        status: 'ignored',
        note: event.transactionId || 'no_tx_id'
      });
      return res.status(200).json({ success: true, ignored: 'payment_not_found' });
    }

    // Recoupement obligatoire côté serveur via GET /payments/{id}/verify/
    const verification = await provider.verifyPayment({
      transactionId: event.transactionId || payment.provider_tx_id,
      sessionId: payment.provider_session_id,
      payment
    });

    if (verification.status === 'reussi') {
      const activation = await activateSubscription(admin, { payment, verification });
      if (!activation.ok) {
        logPaymentStep('webhook_activation_failed', {
          reference: payment.reference,
          status: 'rejected',
          note: activation.reason
        });
        await logAdminEvent(admin, {
          type: 'payment_failed',
          eventKey: `payment_${payment.reference}_activation_failed`,
          accountId: payment.user_id,
          accountType: 'user',
          detail: {
            reference: payment.reference,
            plan: payment.plan,
            amount: payment.expected_amount,
            reason: activation.reason
          },
          severity: 'error'
        });
        return res.status(500).json({
          success: false,
          error: 'Activation impossible pour le moment.'
        });
      }

      // Événement plateforme : paiement réussi + activation
      await logAdminEvent(admin, {
        type: 'payment_success',
        eventKey: `payment_${payment.reference}`,
        accountId: payment.user_id,
        accountType: 'user',
        detail: {
          reference: payment.reference,
          plan: payment.plan,
          amount: payment.expected_amount,
          currency: payment.currency,
          paymentMethod: payment.payment_method,
          planActivated: activation.plan,
          durationMonths: activation.durationMonths
        },
        severity: 'info'
      });
    } else if (['echoue', 'annule', 'expire'].includes(verification.status)) {
      await admin
        .from('payments')
        .update({
          status: verification.status,
          provider_tx_id: verification.transactionId || payment.provider_tx_id,
          verified_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        })
        .eq('id', payment.id)
        .eq('status', 'en_attente');

      // Événement plateforme : paiement échoué
      await logAdminEvent(admin, {
        type: 'payment_failed',
        eventKey: `payment_${payment.reference}_${verification.status}`,
        accountId: payment.user_id,
        accountType: 'user',
        detail: {
          reference: payment.reference,
          plan: payment.plan,
          amount: payment.expected_amount,
          status: verification.status
        },
        severity: 'warning'
      });
    }

    return res.status(200).json({ success: true, status: verification.status });
  } catch (err) {
    return res.status(err.statusCode || 500).json({
      success: false,
      error: err.message || 'Erreur interne lors du traitement de la notification.'
    });
  }
}
