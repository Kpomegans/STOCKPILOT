import { saspayRequest } from './_client.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ success: false, error: { message: 'Méthode non autorisée.' } });
  }

  const apiKey = process.env.SASPAY_API_KEY?.trim() || '';
  const hasApiKey = Boolean(apiKey);
  const hasWebhookSecret = Boolean(process.env.SASPAY_WEBHOOK_SECRET?.trim());
  const hasAppUrl = Boolean(process.env.APP_URL?.trim());

  const keyMode = apiKey.startsWith('sk_live_')
    ? 'live'
    : apiKey.startsWith('sk_test_')
      ? 'test'
      : hasApiKey
        ? 'unknown'
        : 'missing';

  const countriesRes = await saspayRequest('/countries/', { requireAuth: false });
  const ratesRes = hasApiKey
    ? await saspayRequest('/pricing/my-rates/', { requireAuth: true })
    : { ok: false, status: 401 };

  return res.status(200).json({
    success: hasApiKey && hasWebhookSecret && ratesRes.ok,
    config: {
      hasApiKey,
      keyMode,
      hasWebhookSecret,
      hasAppUrl
    },
    connectivity: {
      countriesOk: countriesRes.ok,
      myRatesOk: ratesRes.ok,
      myRatesStatus: ratesRes.status
    }
  });
}
