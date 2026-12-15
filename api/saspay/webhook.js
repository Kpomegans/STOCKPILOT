import crypto from 'node:crypto';

export const config = {
  api: {
    bodyParser: false
  }
};

// Déduplication en mémoire des événements déjà traités sur l'instance courante
// (en production multi-instances, compléter avec un contrôle d'unicité en base Supabase)
const processedWebhooks = new Set();

function readRawBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function isValidWebhookSignature(rawBody, signature, timestamp, secret) {
  if (!signature || !timestamp || !secret) return false;
  const parsedTs = Number(timestamp);
  if (!Number.isFinite(parsedTs)) return false;

  const nowSeconds = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSeconds - parsedTs) > 300) {
    return false;
  }

  const signedPayload = Buffer.concat([Buffer.from(`${timestamp}.`, 'utf8'), rawBody]);
  const expectedHex = crypto.createHmac('sha256', secret).update(signedPayload).digest('hex');

  const sigBuf = Buffer.from(String(signature).toLowerCase(), 'utf8');
  const expBuf = Buffer.from(expectedHex, 'utf8');
  if (sigBuf.length !== expBuf.length) return false;

  return crypto.timingSafeEqual(sigBuf, expBuf);
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: { message: 'Méthode non autorisée.' } });
  }

  const secret = process.env.SASPAY_WEBHOOK_SECRET?.trim();
  if (!secret) {
    return res.status(500).json({
      success: false,
      error: { message: 'SASPAY_WEBHOOK_SECRET manquant côté serveur.' }
    });
  }

  const rawBody = await readRawBody(req);
  const signature = req.headers['x-webhook-signature'];
  const timestamp = req.headers['x-webhook-timestamp'];
  const eventHeader = req.headers['x-webhook-event'];

  if (!isValidWebhookSignature(rawBody, signature, timestamp, secret)) {
    return res.status(401).json({
      success: false,
      error: { message: 'Signature ou horodatage webhook invalide.' }
    });
  }

  let payload;
  try {
    payload = JSON.parse(rawBody.toString('utf8'));
  } catch {
    return res.status(400).json({ success: false, error: { message: 'JSON webhook invalide.' } });
  }

  const eventName = payload?.event || eventHeader || 'unknown';
  const eventId = payload?.data?.id || `${eventName}:${timestamp}:${signature}`;

  if (processedWebhooks.has(eventId)) {
    return res.status(200).json({ success: true, duplicate: true });
  }
  processedWebhooks.add(eventId);

  // Traitement idempotent par événement (ex: transaction.success, transaction.failed, webhook.test)
  // Répondre rapidement 2xx comme recommandé par SasPay.
  return res.status(200).json({
    success: true,
    received: eventName
  });
}
