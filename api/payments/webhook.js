import { Buffer } from 'node:buffer';
import { gatewayProvider } from '../_payments/providers/gateway.js';
import { getSupabaseAdmin } from '../_payments/supabaseAdmin.js';
import { activateSubscription, logPaymentStep } from '../_payments/index.js';
import { logAdminEvent } from '../lib/adminEvents.js';

// Désactive le parsing automatique du corps par Vercel : la vérification HMAC
// nécessite les octets bruts tels qu'envoyés par saspay (signature calculée dessus).
export const config = {
  api: {
    bodyParser: false,
  },
};

function getRawBody(req) {
  return new Promise((resolve, reject) => {
    if (req.rawBody) {
      resolve(Buffer.isBuffer(req.rawBody) ? req.rawBody : Buffer.from(req.rawBody));
      return;
    }
    const chunks = [];
    req.on('data', (chunk) =>
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
    );
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'Méthode non autorisée.' });
  }

  let rawBody;
  try {
    rawBody = await getRawBody(req);
  } catch {
    return res.status(400).json({ success: false, error: 'Corps de requête illisible.' });
  }

  const result = await gatewayProvider.handleWebhook({ rawBody, headers: req.headers });

  // Événement non valide (signature manquante/invalide, horodatage expiré, JSON invalide,
  // ou secret webhook non configuré) : on ne traite pas, on signale l'erreur.
  if (!result.valid) {
    logPaymentStep('webhook_rejected', {
      status: 'rejected',
      note: result.error || 'signature invalide',
      eventType: result.eventType || null
    });
    return res.status(result.statusCode || 400).json({
      success: false,
      received: false,
      reason: result.error || 'Événement de notification invalide.'
    });
  }

  const admin = getSupabaseAdmin();
  if (!admin) {
    return res.status(503).json({
      success: false,
      error: 'La base de données de paiement n’est pas configurée sur le serveur.'
    });
  }

  // Idempotence : un événement déjà traité n’est jamais retraité.
  const { data: already } = await admin
    .from('payment_webhook_events')
    .select('event_key')
    .eq('event_key', result.eventKey)
    .maybeSingle();

  if (already) {
    logPaymentStep('webhook_dedupe_hit', {
      reference: result.reference || null,
      status: result.status,
      eventType: result.eventType
    });
    return res.status(200).json({ success: true, received: true, duplicate: true });
  }

  // Paiement réussi : activation de l’abonnement UNIQUEMENT côté serveur, jamais sur le frontend.
  if (result.status === 'reussi' && result.reference) {
    const { data: payment, error: fetchErr } = await admin
      .from('payments')
      .select('*')
      .eq('reference', result.reference)
      .maybeSingle();

    if (fetchErr || !payment) {
      logPaymentStep('webhook_payment_not_found', {
        reference: result.reference,
        status: 'error',
        note: fetchErr?.message || 'paiement introuvable'
      });
      // Accusé de réception malgré tout pour éviter les relances saspay.
      return res.status(200).json({ success: false, received: true, reason: 'payment_not_found' });
    }

    const verification = {
      status: result.status,
      transactionId: result.transactionId || payment.provider_tx_id || null,
      chargedAmount: result.chargedAmount ?? null,
      netAmount: result.netAmount ?? null,
      requestedAmount: null,
      currency: result.currency || payment.currency || 'XOF'
    };

    const activation = await activateSubscription(admin, { payment, verification });

    if (!activation.ok) {
      logPaymentStep('webhook_activation_failed', {
        reference: result.reference,
        status: 'error',
        note: activation.reason
      });
      return res.status(200).json({ success: false, received: true, reason: activation.reason });
    }

    await logAdminEvent(admin, {
      type: 'subscription_activated',
      eventKey: `sub_${result.eventKey}`,
      accountId: payment.user_id,
      accountType: 'user',
      detail: {
        reference: result.reference,
        plan: payment.plan,
        amount: Number(payment.expected_amount),
        currency: payment.currency,
        alreadyActivated: activation.alreadyActivated
      },
      severity: 'info'
    });
  }

  // Enregistre l’événement comme traité (après traitement, pour autoriser un retry en cas d’échec).
  await admin.from('payment_webhook_events').insert({
    event_key: result.eventKey,
    event_type: result.eventType,
    reference: result.reference || null
  });

  logPaymentStep('webhook_received', {
    reference: result.reference || null,
    status: result.status,
    eventType: result.eventType,
    transactionId: result.transactionId || null,
    provider: 'reel'
  });

  // Accusé de réception systématique auprès de saspay pour les événements valides.
  return res.status(200).json({ success: true, received: true });
}
