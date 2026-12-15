import { formatDecimalAmount, parseJsonBody, saspayRequest } from './_client.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: { message: 'Méthode non autorisée.' } });
  }

  try {
    const body = parseJsonBody(req);
    const {
      amount,
      currency = 'XOF',
      description,
      country,
      customer_email,
      customer_name,
      customer_phone,
      return_url,
      metadata,
      fee_charge_mode,
      expires_at
    } = body;

    if (!customer_email || !customer_name) {
      return res.status(400).json({
        success: false,
        error: { message: 'Champs requis manquants : customer_email et customer_name.' }
      });
    }

    const appUrl = (process.env.APP_URL || '').replace(/\/+$/, '');
    const resolvedReturnUrl = return_url || (appUrl ? `${appUrl}/` : undefined);

    const saspayBody = {
      amount: formatDecimalAmount(amount),
      currency,
      customer_email,
      customer_name,
      ...(description ? { description } : {}),
      ...(country ? { country } : {}),
      ...(customer_phone ? { customer_phone } : {}),
      ...(resolvedReturnUrl ? { return_url: resolvedReturnUrl } : {}),
      ...(metadata ? { metadata } : {}),
      ...(fee_charge_mode ? { fee_charge_mode } : {}),
      ...(expires_at ? { expires_at } : {})
    };

    const result = await saspayRequest('/checkout-sessions/', {
      method: 'POST',
      body: saspayBody
    });

    return res.status(result.status).json(result.payload);
  } catch (err) {
    return res.status(400).json({
      success: false,
      error: { message: err.message || 'Paramètres de checkout invalides.' }
    });
  }
}
