import { saspayRequest } from './_client.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ success: false, error: { message: 'Méthode non autorisée.' } });
  }

  const paymentId = req.query?.id;
  if (!paymentId || typeof paymentId !== 'string') {
    return res.status(400).json({
      success: false,
      error: { message: 'Paramètre "id" (payment_id) requis.' }
    });
  }

  const result = await saspayRequest(`/payments/${encodeURIComponent(paymentId.trim())}/verify/`);
  if (!result.ok) {
    return res.status(result.status).json(result.payload);
  }

  const paymentData = result.payload?.data || result.payload;
  const status = paymentData?.status;

  return res.status(200).json({
    success: true,
    authorizedToDeliver: status === 'SUCCESS',
    data: {
      status,
      charged: paymentData?.charged,
      net_amount: paymentData?.net_amount,
      currency: paymentData?.currency
    }
  });
}
