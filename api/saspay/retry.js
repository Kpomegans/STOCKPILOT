import { parseJsonBody, resolveIdempotencyKey, saspayRequest } from './_client.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: { message: 'Méthode non autorisée.' } });
  }

  const body = parseJsonBody(req);
  const paymentId = req.query?.id || body?.paymentId;

  if (!paymentId || typeof paymentId !== 'string') {
    return res.status(400).json({
      success: false,
      error: { message: 'Paramètre "paymentId" requis.' }
    });
  }

  const idempotencyKey = resolveIdempotencyKey(req);
  const result = await saspayRequest(
    `/payments/${encodeURIComponent(paymentId.trim())}/retry/`,
    {
      method: 'POST',
      idempotencyKey
    }
  );

  return res.status(result.status).json(result.payload);
}
