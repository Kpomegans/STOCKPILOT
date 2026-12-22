import crypto from 'node:crypto';
import { GENERIC_PAYMENT_METHODS, computePlanPricing } from '../../plans.config.js';
import { validatePlanDowngrade } from '../_payments/gate.js';
import { activateSubscription, getPaymentProvider, logPaymentStep } from '../_payments/index.js';
import { getSupabaseAdmin, getUserCompanyId, verifyUserFromRequest } from '../_payments/supabaseAdmin.js';
import { logAdminEvent } from '../lib/adminEvents.js';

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

function normalizePaymentMethod(rawMethod) {
  const found = GENERIC_PAYMENT_METHODS.find((m) => m.id === rawMethod);
  return found ? found.id : 'Mobile Money';
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, error: 'Méthode non autorisée.' });
  }

  try {
    const provider = getPaymentProvider();
    const admin = getSupabaseAdmin();
    if (!admin) {
      return res.status(503).json({
        success: false,
        error: 'La base de données de paiement n’est pas configurée sur le serveur.'
      });
    }

    const { user, error: authErr } = await verifyUserFromRequest(req);
    if (!user) {
      return res.status(401).json({ success: false, error: authErr || 'Session invalide.' });
    }

    const body = parseBody(req);
    const { plan, duration = 1, durationMonths, paymentMethod, phone = '', currentUsage = {} } = body;

    // Montant strictement calculé côté serveur à partir de plans.config.js
    const pricing = computePlanPricing(plan, durationMonths || duration);
    const safeMethod = normalizePaymentMethod(paymentMethod);
    const companyId = await getUserCompanyId(admin, user.id);
    const companyName = user.user_metadata?.company_name?.trim() || 'Ma Boutique';

    // Contrôle côté serveur en cas de baisse de plan (downgrade)
    let serverProductsCount = Number(currentUsage?.products || 0);
    let maxShops = Math.max(1, Number(currentUsage?.shops || 1));
    let maxUsers = Math.max(1, Number(currentUsage?.users || 1));

    if (companyId) {
      const [{ count: dbProdCount }, { count: dbStoreCount }, { count: dbMemberCount }] = await Promise.all([
        admin.from('products').select('id', { count: 'exact', head: true }).eq('company_id', companyId),
        admin.from('stores').select('id', { count: 'exact', head: true }).eq('company_id', companyId),
        admin.from('company_memberships').select('id', { count: 'exact', head: true }).eq('company_id', companyId)
      ]);
      serverProductsCount = Math.max(serverProductsCount, dbProdCount || 0);
      maxShops = Math.max(maxShops, dbStoreCount || 1);
      maxUsers = Math.max(maxUsers, dbMemberCount || 1);
    }

    const { data: currentSub } = await admin
      .from('subscriptions')
      .select('plan, status, current_period_ends_at')
      .eq('user_id', user.id)
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    const isActivePaid =
      currentSub &&
      currentSub.plan !== 'essai' &&
      currentSub.status === 'actif' &&
      currentSub.current_period_ends_at &&
      new Date(currentSub.current_period_ends_at).getTime() > Date.now();

    if (isActivePaid) {
      const check = validatePlanDowngrade(pricing.plan.id, {
        products: serverProductsCount,
        shops: maxShops,
        users: maxUsers
      });
      if (!check.allowed) {
        return res.status(422).json({
          success: false,
          error: check.reason
        });
      }
    }

    // Anti double-clic : vérifier si une transaction en_attente récente (< 15 min) existe déjà
    const fifteenMinutesAgo = new Date(Date.now() - 15 * 60 * 1000).toISOString();
    const { data: existingPending, error: existingErr } = await admin
      .from('payments')
      .select('*')
      .eq('user_id', user.id)
      .eq('plan', pricing.plan.id)
      .eq('duration_months', pricing.durationMonths)
      .eq('payment_method', safeMethod)
      .eq('status', 'en_attente')
      .eq('provider', 'reel')
      .gte('created_at', fifteenMinutesAgo)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (existingErr) {
      logPaymentStep('payment_table_error', {
        status: 'error',
        note: existingErr.message
      });
      return res.status(503).json({
        success: false,
        error: 'Les tables de paiement ne sont pas encore initialisées dans la base de données.'
      });
    }

    if (existingPending?.checkout_url) {
      try {
        const liveCheck = await provider.verifyPayment({ payment: existingPending });
        if (liveCheck.status === 'reussi') {
          await activateSubscription(admin, { payment: existingPending, verification: liveCheck });
          return res.status(200).json({
            success: true,
            alreadyPaid: true,
            payment: {
              reference: existingPending.reference,
              transactionId: liveCheck.transactionId,
              sessionId: existingPending.provider_session_id,
              paymentUrl: existingPending.checkout_url,
              status: 'reussi',
              amount: Number(existingPending.expected_amount),
              currency: existingPending.currency,
              plan: existingPending.plan,
              durationMonths: existingPending.duration_months,
              paymentMethod: existingPending.payment_method,
              provider: 'reel'
            }
          });
        }

        if (['echoue', 'annule', 'expire'].includes(liveCheck.status)) {
          await admin
            .from('payments')
            .update({
              status: liveCheck.status,
              provider_tx_id: liveCheck.transactionId || existingPending.provider_tx_id,
              verified_at: new Date().toISOString(),
              updated_at: new Date().toISOString()
            })
            .eq('id', existingPending.id);
        } else {
          logPaymentStep('payment_reused_pending', {
            reference: existingPending.reference,
            status: 'en_attente',
            plan: existingPending.plan,
            durationMonths: existingPending.duration_months,
            paymentMethod: existingPending.payment_method,
            provider: 'reel'
          });

          return res.status(200).json({
            success: true,
            reused: true,
            payment: {
              reference: existingPending.reference,
              transactionId: liveCheck.transactionId || existingPending.provider_tx_id,
              sessionId: existingPending.provider_session_id,
              paymentUrl: existingPending.checkout_url,
              status: 'en_attente',
              amount: Number(existingPending.expected_amount),
              currency: existingPending.currency,
              plan: existingPending.plan,
              durationMonths: existingPending.duration_months,
              paymentMethod: existingPending.payment_method,
              provider: 'reel'
            }
          });
        }
      } catch {
        // Si la vérification échoue ponctuellement, on crée une nouvelle session propre
      }
    }

    const reference = `SP-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const appUrl = resolveAppUrl(req);
    const returnUrl = appUrl ? `${appUrl}/?payment_ref=${encodeURIComponent(reference)}` : undefined;
    const webhookUrl = appUrl ? `${appUrl}/api/payments/webhook` : undefined;

    const created = await provider.createPayment({
      plan: pricing.plan,
      durationMonths: pricing.durationMonths,
      amountDecimal: pricing.amountDecimal,
      amountNumber: pricing.amountNumber,
      currency: pricing.currency,
      paymentMethod: safeMethod,
      user,
      companyName,
      customerPhone: String(phone || user.user_metadata?.phone || '').trim(),
      reference,
      returnUrl,
      webhookUrl,
      appUrl,
      metadata: {
        reference,
        user_id: user.id,
        company_id: companyId,
        company_name: companyName,
        plan: pricing.plan.id,
        duration_months: pricing.durationMonths,
        payment_method: safeMethod
      }
    });

    const { error: insertErr } = await admin.from('payments').insert({
      reference,
      provider: 'reel',
      provider_session_id: created.sessionId || null,
      provider_tx_id: created.transactionId || null,
      user_id: user.id,
      company_id: companyId,
      company_name: companyName,
      plan: pricing.plan.id,
      duration_months: pricing.durationMonths,
      payment_method: safeMethod,
      expected_amount: pricing.amountNumber,
      currency: pricing.currency,
      status: 'en_attente',
      checkout_url: created.paymentUrl,
      metadata: {
        plan_name: pricing.plan.name,
        duration_label: pricing.duration.label,
        payment_method: safeMethod
      }
    });

    if (insertErr) {
      logPaymentStep('payment_db_insert_error', {
        reference,
        status: 'error',
        note: insertErr.message
      });
      return res.status(503).json({
        success: false,
        error: 'Impossible d’enregistrer la transaction en base. Vérifiez que la migration SQL des paiements est appliquée.'
      });
    }

    logPaymentStep('payment_created', {
      reference,
      status: 'en_attente',
      plan: pricing.plan.id,
      durationMonths: pricing.durationMonths,
      paymentMethod: safeMethod,
      provider: 'reel'
    });

    await logAdminEvent(admin, {
      type: 'payment_created',
      eventKey: `payment_${reference}`,
      accountId: user.id,
      accountType: 'user',
      detail: {
        reference,
        plan: pricing.plan.id,
        planName: pricing.plan.name,
        amount: pricing.amountNumber,
        currency: pricing.currency,
        paymentMethod: safeMethod,
        durationMonths: pricing.durationMonths
      },
      severity: 'info'
    });

    return res.status(201).json({
      success: true,
      reused: false,
      payment: {
        reference,
        transactionId: created.transactionId || null,
        sessionId: created.sessionId || null,
        paymentUrl: created.paymentUrl,
        status: 'en_attente',
        amount: pricing.amountNumber,
        currency: pricing.currency,
        plan: pricing.plan.id,
        durationMonths: pricing.durationMonths,
        paymentMethod: safeMethod,
        provider: 'reel'
      }
    });
  } catch (err) {
    return res.status(err.statusCode || 400).json({
      success: false,
      error: err.message || 'Impossible de préparer le paiement sécurisé.'
    });
  }
}
