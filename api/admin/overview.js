import { GRACE_DAYS, TRIAL_DAYS, getPlanConfig } from '../../plans.config.js';
import { getSupabaseAdmin } from '../_payments/supabaseAdmin.js';
import { withAdminAuth } from '../lib/adminAuth.js';

const MS_DAY = 24 * 60 * 60 * 1000;

function computeMonthlyEq(planId, durationMonths) {
  const cfg = getPlanConfig(planId);
  const base = cfg.monthlyPrice || 0;
  const m = Number(durationMonths || 1);
  if (m === 3) return Math.round((base * 3 * 0.95) / 3);
  if (m === 12) return Math.round((base * 10) / 12);
  return base;
}

function durationIdFromMonths(m) {
  const n = Number(m || 1);
  if (n === 3) return 'trimestriel';
  if (n === 12) return 'annuel';
  return 'mensuel';
}

function normalizeMethod(raw) {
  const v = String(raw || '').toLowerCase();
  if (v.includes('carte') || v.includes('card')) return 'Carte bancaire';
  if (v.includes('mobile') || v.includes('money')) return 'Mobile Money';
  return 'Autre moyen';
}

function formatFcfaServer(n) {
  return `${Math.round(Number(n || 0)).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '\u00A0')}\u00A0FCFA`;
}

async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ success: false, error: 'Méthode non autorisée.' });
  }

  const admin = getSupabaseAdmin();
  if (!admin) {
    return res.status(503).json({
      success: false,
      error: 'Base de données serveur non configurée.'
    });
  }

  try {
    const [usersRes, companiesRes, subsRes, paymentsRes, productsRes] = await Promise.all([
      admin.auth.admin.listUsers({ page: 1, perPage: 200 }),
      admin.from('companies').select('*'),
      admin.from('subscriptions').select('*'),
      admin
        .from('payments')
        .select('id, reference, user_id, plan, duration_months, payment_method, expected_amount, currency, status, paid_at, created_at')
        .order('created_at', { ascending: false })
        .limit(250),
      admin.from('products').select('id, user_id, company_id')
    ]);

    const users = usersRes?.data?.users || [];
    const companies = companiesRes?.data || [];
    const subs = subsRes?.data || [];
    const rawPayments = paymentsRes?.data || [];
    const rawProducts = productsRes?.data || [];

    const companyByOwner = new Map();
    const shopsCountByOwner = new Map();
    for (const c of companies) {
      const owner = c.owner_id || c.user_id;
      if (!owner) continue;
      if (!companyByOwner.has(owner)) companyByOwner.set(owner, c);
      shopsCountByOwner.set(owner, (shopsCountByOwner.get(owner) || 0) + 1);
    }

    const subByUser = new Map();
    for (const s of subs) {
      if (!s.user_id) continue;
      const existing = subByUser.get(s.user_id);
      if (!existing || new Date(s.updated_at || s.created_at) > new Date(existing.updated_at || existing.created_at)) {
        subByUser.set(s.user_id, s);
      }
    }

    const prodCountByUser = new Map();
    for (const p of rawProducts) {
      const key = p.user_id;
      if (!key) continue;
      prodCountByUser.set(key, (prodCountByUser.get(key) || 0) + 1);
    }

    const nowMs = Date.now();
    const accountMap = new Map();

    const accounts = users.map((u) => {
      const company = companyByOwner.get(u.id);
      const sub = subByUser.get(u.id);
      const createdAt = u.created_at ? new Date(u.created_at).getTime() : nowMs;
      const lastActivity = u.last_sign_in_at ? new Date(u.last_sign_in_at).getTime() : createdAt;
      const name =
        company?.name ||
        u.user_metadata?.company_name ||
        u.user_metadata?.full_name ||
        u.email?.split('@')[0] ||
        'Boutique';
      const city = company?.city || u.user_metadata?.city || '—';
      const productsCount = prodCountByUser.get(u.id) || 0;
      const shopsCount = shopsCountByOwner.get(u.id) || 1;

      let status = 'trial';
      let plan = 'trial';
      let duration = null;
      let dueAt = sub?.trial_ends_at ? new Date(sub.trial_ends_at).getTime() : createdAt + TRIAL_DAYS * MS_DAY;
      let graceEndsAt = dueAt + GRACE_DAYS * MS_DAY;
      let monthlyRevenue = 0;

      if (sub && sub.plan && sub.plan !== 'essai' && sub.status === 'actif' && sub.current_period_ends_at) {
        const planCfg = getPlanConfig(sub.plan);
        const endMs = new Date(sub.current_period_ends_at).getTime();
        const graceMs = sub.grace_until ? new Date(sub.grace_until).getTime() : endMs + GRACE_DAYS * MS_DAY;
        plan = planCfg.id;
        duration = durationIdFromMonths(sub.duration_months || 1);
        dueAt = endMs;
        graceEndsAt = graceMs;

        if (endMs > nowMs) {
          status = 'active';
          monthlyRevenue = computeMonthlyEq(plan, sub.duration_months || 1);
        } else if (graceMs > nowMs) {
          status = 'grace';
          monthlyRevenue = computeMonthlyEq(plan, sub.duration_months || 1);
        } else {
          status = 'read_only';
        }
      } else if (dueAt > nowMs) {
        status = 'trial';
      } else if (graceEndsAt > nowMs) {
        status = 'grace';
      } else {
        status = 'trial_ended';
      }

      const acc = {
        id: u.id,
        shortId: `USR-${u.id.slice(0, 6).toUpperCase()}`,
        email: u.email || '',
        name,
        city,
        status,
        plan,
        duration,
        createdAt,
        dueAt,
        graceEndsAt,
        lastActivity,
        shopsCount,
        usersCount: 1,
        productsCount,
        hasProducts: productsCount > 0,
        hasSales: productsCount > 0,
        monthlyRevenue
      };
      accountMap.set(u.id, acc);
      return acc;
    });

    const payments = rawPayments.map((p) => {
      const acc = accountMap.get(p.user_id);
      const planCfg = getPlanConfig(p.plan);
      return {
        id: p.reference || p.id,
        reference: p.reference || p.id,
        accountId: p.user_id,
        shopName: acc?.name || 'Boutique',
        plan: planCfg.id,
        duration: durationIdFromMonths(p.duration_months || 1),
        amount: Number(p.expected_amount || 0),
        method: normalizeMethod(p.payment_method),
        status: p.status || 'en_attente',
        at: new Date(p.paid_at || p.created_at).getTime()
      };
    });

    const events = [];
    for (const acc of accounts) {
      events.push({
        id: `evt-signup-${acc.id}`,
        accountId: acc.id,
        shopName: acc.name,
        type: 'signup',
        title: `${acc.name} s'est inscrit`,
        detail: `Essai de ${TRIAL_DAYS} jours démarré${acc.email ? ` · ${acc.email}` : ''}`,
        at: acc.createdAt,
        isNew: false
      });

      if (acc.status === 'trial' && acc.dueAt - nowMs <= 3 * MS_DAY) {
        const daysLeft = Math.max(1, Math.ceil((acc.dueAt - nowMs) / MS_DAY));
        events.push({
          id: `evt-trial-${acc.id}`,
          accountId: acc.id,
          shopName: acc.name,
          type: 'trial_ending',
          title: `L'essai de ${acc.name} se termine ${daysLeft === 1 ? 'demain' : `dans ${daysLeft} jours`}`,
          detail: "Bon moment pour l'appeler ou lui écrire",
          at: Math.max(acc.createdAt, nowMs - 2 * 60 * 60 * 1000),
          isNew: false
        });
      }
    }

    for (const p of payments) {
      const planName = getPlanConfig(p.plan).name;
      if (p.status === 'reussi') {
        events.push({
          id: `evt-pay-${p.reference}`,
          accountId: p.accountId,
          shopName: p.shopName,
          type: 'new_sub',
          title: `${p.shopName} a souscrit au plan ${planName}`,
          detail: `${formatFcfaServer(p.amount)} · ${p.method}`,
          at: p.at,
          isNew: false
        });
      } else if (p.status === 'echoue') {
        events.push({
          id: `evt-pay-${p.reference}`,
          accountId: p.accountId,
          shopName: p.shopName,
          type: 'payment_failed',
          title: `Paiement échoué pour ${p.shopName}`,
          detail: `${formatFcfaServer(p.amount)} · ${p.method}`,
          at: p.at,
          isNew: false
        });
      } else if (p.status === 'en_attente') {
        events.push({
          id: `evt-pay-${p.reference}`,
          accountId: p.accountId,
          shopName: p.shopName,
          type: 'payment_pending',
          title: `Paiement de ${p.shopName} à vérifier`,
          detail: `${formatFcfaServer(p.amount)} · ${p.method}`,
          at: p.at,
          isNew: false
        });
      }
    }

    events.sort((a, b) => b.at - a.at);

    return res.status(200).json({
      success: true,
      source: 'live',
      accounts,
      payments,
      events
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: err?.message || 'Erreur lors du chargement des données administrateur.'
    });
  }
}

export default withAdminAuth(handler);
