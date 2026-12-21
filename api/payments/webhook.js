import { activateSubscription, getPaymentProvider, logPaymentStep } from '../_payments/index.js';
import { fetchCheckoutSessionStatus } from '../_payments/providers/gateway.js';
import { getSupabaseAdmin } from '../_payments/supabaseAdmin.js';

export const config = {
  api: {
    bodyParser: false
  }
};

function readRawBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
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
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'Méthode non autorisée.' });
  }

  try {
    const provider = getPaymentProvider({ requireWebhookSecret: true });
    const admin = getSupabaseAdmin();
    if (!admin) {
      return res.status(503).json({
        success: false,
        error: 'Base de données de paiement non configurée côté serveur.'
      });
    }

    const rawBody = await readRawBody(req);
    const event = await provider.handleWebhook({ rawBody, headers: req.headers });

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

    if (event.eventType === 'webhook.test') {
      return res.status(200).json({ success: true, received: 'webhook.test' });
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
      await activateSubscription(admin, { payment, verification });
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
    }

    return res.status(200).json({ success: true, status: verification.status });
  } catch (err) {
    return res.status(err.statusCode || 500).json({
      success: false,
      error: err.message || 'Erreur interne lors du traitement de la notification.'
    });
  }
}
