import { callPaymentApi } from '../_payments/providers/gateway.js';
import { getSupabaseAdmin } from '../_payments/supabaseAdmin.js';

/**
 * Diagnostic non sensible de la configuration serveur des paiements.
 * N'expose jamais aucune clé, URL privée ni nom de prestataire.
 */
export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ success: false, error: 'Méthode non autorisée.' });
  }

  const hasApiKey = Boolean((process.env.PAYMENT_API_KEY || process.env.SASPAY_API_KEY || '').trim());
  const hasWebhookSecret = Boolean(
    (process.env.PAYMENT_WEBHOOK_SECRET || process.env.SASPAY_WEBHOOK_SECRET || '').trim()
  );
  const hasSupabaseServiceRole = Boolean((process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim());
  const hasAppUrl = Boolean((process.env.APP_URL || '').trim());

  let gatewayReachable = false;
  let webhooksRegistered = 0;
  if (hasApiKey) {
    try {
      const rates = await callPaymentApi('/pricing/my-rates/');
      gatewayReachable = Boolean(rates?.success);
      const hooks = await callPaymentApi('/merchant-webhooks/');
      webhooksRegistered = Number(hooks?.data?.count ?? hooks?.data?.results?.length ?? 0);
    } catch {
      gatewayReachable = false;
    }
  }

  let dbTablesReady = false;
  const admin = getSupabaseAdmin();
  if (admin) {
    try {
      const [p1, p2, p3, p4] = await Promise.all([
        admin.from('plans').select('id', { count: 'exact', head: true }),
        admin.from('subscriptions').select('id', { count: 'exact', head: true }),
        admin.from('payments').select('id', { count: 'exact', head: true }),
        admin.from('payment_webhook_events').select('id', { count: 'exact', head: true })
      ]);
      dbTablesReady = !p1.error && !p2.error && !p3.error && !p4.error;
    } catch {
      dbTablesReady = false;
    }
  }

  const ready =
    hasApiKey &&
    hasWebhookSecret &&
    hasSupabaseServiceRole &&
    gatewayReachable &&
    dbTablesReady &&
    webhooksRegistered > 0;

  return res.status(ready ? 200 : 503).json({
    ready,
    checks: {
      hasApiKey,
      hasWebhookSecret,
      hasSupabaseServiceRole,
      hasAppUrl,
      gatewayReachable,
      dbTablesReady,
      webhooksRegistered
    }
  });
}
