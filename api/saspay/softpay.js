import { formatDecimalAmount, parseJsonBody, resolveIdempotencyKey, saspayRequest } from './_client.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: { message: 'Méthode non autorisée.' } });
  }

  try {
    const body = parseJsonBody(req);
    const { amount, currency = 'XOF', country, network, description, customer, fee_charge_mode, metadata, otp } = body;

    if (!country || !network || !customer?.email || !customer?.phone) {
      return res.status(400).json({
        success: false,
        error: { message: 'Champs requis manquants : country, network, customer.email et customer.phone.' }
      });
    }

    const saspayBody = {
      amount: formatDecimalAmount(amount),
      currency,
      country,
      network,
      customer,
      ...(description ? { description } : {}),
      ...(fee_charge_mode ? { fee_charge_mode } : {}),
      ...(metadata ? { metadata } : {}),
      ...(otp ? { otp } : {})
    };

    const idempotencyKey = resolveIdempotencyKey(req);
    const result = await saspayRequest('/payments/softpay/', {
      method: 'POST',
      body: saspayBody,
      idempotencyKey
    });

    if (!result.ok) {
      return res.status(result.status).json(result.payload);
    }

    const paymentData = result.payload?.data || result.payload;
    const checkoutUrl = paymentData?.checkout_url || '';

    return res.status(result.status).json({
      ...result.payload,
      requiresRedirect: Boolean(checkoutUrl),
      checkout_url: checkoutUrl
    });
  } catch (err) {
    return res.status(400).json({
      success: false,
      error: { message: err.message || 'Paramètres de paiement invalides.' }
    });
  }
}
