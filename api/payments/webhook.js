import { activateSubscription, getPaymentProvider, logPaymentStep } from '../_payments/index.js';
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

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'Méthode non autorisée.' });
  }

  try {
    const rawBody = await readRawBody(req);
    const provider = getPaymentProvider();
    const event = await provider.handleWebhook({ rawBody, headers: req.headers });

    if (!event.valid) {
      logPaymentStep('webhook_rejected', {
        status: 'rejected',
        note: event.error || 'signature_invalide'
      });
      return res.status(event.statusCode || 401).json({
        success: false,
        error: event.error || 'Requête webhook rejetée.'
      });
    }

    logPaymentStep('webhook_received', {
      reference: event.reference,
      status: event.status,
      provider: provider.name,
      note: event.eventType
    });

    if (event.eventType === 'webhook.test') {
      return res.status(200).json({ success: true, received: 'webhook.test' });
    }

    const admin = getSupabaseAdmin();
    if (!admin) {
      return res.status(200).json({
        success: true,
        received: event.eventType,
        note: 'Base de données serveur non configurée.'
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

    // Retrouver la transaction par référence ou provider_tx_id
    let payment = null;
    if (event.reference) {
      const { data } = await admin
        .from('payments')
        .select('*')
        .eq('reference', event.reference)
        .maybeSingle();
      payment = data;
    }
    if (!payment && event.providerTxId) {
      const { data } = await admin
        .from('payments')
        .select('*')
        .eq('provider_tx_id', event.providerTxId)
        .maybeSingle();
      payment = data;
    }

    if (!payment) {
      return res.status(200).json({ success: true, ignored: 'payment_not_found' });
    }

    // Recoupement obligatoire via verifyPayment côté serveur
    const verification = await provider.verifyPayment({
      payment: {
        ...payment,
        provider_tx_id: event.providerTxId || payment.provider_tx_id
      },
      providerSessionId: payment.provider_session_id
    });

    if (verification.status === 'reussi') {
      await activateSubscription(admin, { payment, verification });
    } else if (['echoue', 'annule', 'expire'].includes(verification.status)) {
      await admin
        .from('payments')
        .update({
          status: verification.status,
          provider_tx_id: verification.providerTxId || payment.provider_tx_id,
          verified_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        })
        .eq('id', payment.id)
        .eq('status', 'en_attente');
    }

    return res.status(200).json({ success: true, status: verification.status });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: 'Erreur interne lors du traitement de la notification.'
    });
  }
}
