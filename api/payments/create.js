import crypto from 'node:crypto';
import { computeServerAmount } from '../_payments/plans.js';
import { getPaymentProvider, logPaymentStep } from '../_payments/index.js';
import { getSupabaseAdmin, getUserCompanyId, verifyUserFromRequest } from '../_payments/supabaseAdmin.js';

function parseBody(req) {
  if (!req.body) return {};
  if (typeof req.body === 'string') return JSON.parse(req.body);
  return req.body;
}

function resolveAppUrl(req) {
  const configured = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (configured) return configured;
  const host = req.headers['x-forwarded-host'] || req.headers.host || '';
  const proto = req.headers['x-forwarded-proto'] || 'https';
  return host ? `${proto}://${host}` : '';
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'Méthode non autorisée.' });
  }

  try {
    const { user, error: authErr } = await verifyUserFromRequest(req);
    if (!user) {
      return res.status(401).json({ success: false, error: authErr || 'Session invalide.' });
    }

    const body = parseBody(req);
    const { plan, durationMonths = 1, phone = '' } = body;

    // Montant strictement calculé côté serveur
    const pricing = computeServerAmount(plan, durationMonths);
    const provider = getPaymentProvider();
    const admin = getSupabaseAdmin();
    const companyId = await getUserCompanyId(admin, user.id);
    const companyName = user.user_metadata?.company_name?.trim() || 'Ma Boutique';
    const customerName = user.user_metadata?.full_name?.trim() || companyName;
    const customerEmail = user.email || `${user.id}@stockpilot.local`;

    // Anti double-clic : réutiliser une transaction en_attente récente (< 15 min)
    if (admin) {
      const fifteenMinutesAgo = new Date(Date.now() - 15 * 60 * 1000).toISOString();
      const { data: existingPending } = await admin
        .from('payments')
        .select('*')
        .eq('user_id', user.id)
        .eq('plan', pricing.plan.id)
        .eq('duration_months', pricing.durationMonths)
        .eq('status', 'en_attente')
        .eq('provider', provider.name)
        .gte('created_at', fifteenMinutesAgo)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (existingPending?.checkout_url) {
        logPaymentStep('payment_reused_pending', {
          reference: existingPending.reference,
          status: 'en_attente',
          plan: existingPending.plan,
          durationMonths: existingPending.duration_months,
          provider: existingPending.provider
        });

        return res.status(200).json({
          success: true,
          reused: true,
          payment: {
            reference: existingPending.reference,
            sessionId: existingPending.provider_session_id,
            checkoutUrl: existingPending.checkout_url,
            status: existingPending.status,
            amount: Number(existingPending.expected_amount),
            currency: existingPending.currency,
            plan: existingPending.plan,
            durationMonths: existingPending.duration_months,
            provider: existingPending.provider
          }
        });
      }
    }

    const reference = `SP-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const appUrl = resolveAppUrl(req);
    const returnUrl = appUrl ? `${appUrl}/?payment_ref=${encodeURIComponent(reference)}` : undefined;
    const description = `Abonnement StockPilot ${pricing.plan.name} (${pricing.durationLabel}) - ${companyName}`;

    const created = await provider.createPayment({
      reference,
      amountDecimal: pricing.amountDecimal,
      currency: pricing.currency,
      description,
      customerEmail,
      customerName,
      customerPhone: String(phone || user.user_metadata?.phone || '').trim(),
      returnUrl,
      appUrl,
      metadata: {
        reference,
        user_id: user.id,
        company_id: companyId,
        company_name: companyName,
        plan: pricing.plan.id,
        duration_months: pricing.durationMonths
      }
    });

    if (admin) {
      const { error: insertErr } = await admin.from('payments').insert({
        reference,
        provider: created.provider,
        provider_session_id: created.providerSessionId,
        provider_tx_id: created.providerTxId,
        user_id: user.id,
        company_id: companyId,
        company_name: companyName,
        plan: pricing.plan.id,
        duration_months: pricing.durationMonths,
        expected_amount: pricing.amountNumber,
        currency: pricing.currency,
        status: 'en_attente',
        checkout_url: created.checkoutUrl,
        metadata: {
          plan_name: pricing.plan.name,
          duration_label: pricing.durationLabel
        }
      });

      if (insertErr) {
        logPaymentStep('payment_db_insert_warning', {
          reference,
          status: 'en_attente',
          note: insertErr.message
        });
      }
    }

    logPaymentStep('payment_created', {
      reference,
      status: 'en_attente',
      plan: pricing.plan.id,
      durationMonths: pricing.durationMonths,
      provider: created.provider
    });

    return res.status(201).json({
      success: true,
      reused: false,
      payment: {
        reference,
        sessionId: created.providerSessionId,
        checkoutUrl: created.checkoutUrl,
        status: 'en_attente',
        amount: pricing.amountNumber,
        currency: pricing.currency,
        plan: pricing.plan.id,
        durationMonths: pricing.durationMonths,
        provider: created.provider
      }
    });
  } catch (err) {
    return res.status(err.statusCode || 400).json({
      success: false,
      error: err.message || 'Impossible de préparer le paiement sécurisé.'
    });
  }
}
