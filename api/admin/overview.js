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

async function listAllUsers(admin) {
  const all = [];
  const perPage = 200;
  for (let page = 1; page <= 25; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
    if (error) {
      throw new Error(`auth.users : ${error.message}`);
    }
    const batch = data?.users || [];
    all.push(...batch);
    if (batch.length < perPage) break;
  }
  return all;
}

async function safeSelect(admin, table, columns, warnings, opts = {}) {
  let query = admin.from(table).select(columns);
  if (opts.orderCol) {
    query = query.order(opts.orderCol, { ascending: Boolean(opts.ascending) });
  }
  if (opts.limit) {
    query = query.limit(opts.limit);
  }
  const { data, error } = await query;
  if (error) {
    warnings.push(`${table} (${error.code || 'ERR'}) : ${error.message}`);
    return [];
  }
  return data || [];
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
    const warnings = [];
    const [users, companies, memberships, stores, subs, rawPayments, rawProducts, rawSales] = await Promise.all([
      listAllUsers(admin),
      safeSelect(admin, 'companies', 'id, name, address, phone, created_at', warnings),
      safeSelect(admin, 'company_memberships', 'company_id, user_id, role, is_active', warnings),
      safeSelect(admin, 'stores', 'id, company_id', warnings),
      safeSelect(admin, 'subscriptions', '*', warnings),
      safeSelect(
        admin,
        'payments',
        'id, reference, user_id, company_id, company_name, plan, duration_months, payment_method, expected_amount, currency, status, paid_at, created_at',
        warnings,
        { orderCol: 'created_at', ascending: false, limit: 500 }
      ),
      safeSelect(admin, 'products', 'id, company_id', warnings),
      safeSelect(admin, 'sales', 'id, company_id', warnings)
    ]);

    const companyById = new Map();
    for (const c of companies) {
      companyById.set(c.id, c);
    }

    // Association réelle user <-> companies via company_memberships
    const membershipsByUser = new Map();
    const activeMembersCountByCompany = new Map();
    for (const m of memberships) {
      if (m.is_active === false) continue;
      if (!membershipsByUser.has(m.user_id)) membershipsByUser.set(m.user_id, []);
      membershipsByUser.get(m.user_id).push(m);
      activeMembersCountByCompany.set(m.company_id, (activeMembersCountByCompany.get(m.company_id) || 0) + 1);
    }

    const storesCountByCompany = new Map();
    for (const s of stores) {
      storesCountByCompany.set(s.company_id, (storesCountByCompany.get(s.company_id) || 0) + 1);
    }

    const productsCountByCompany = new Map();
    for (const p of rawProducts) {
      productsCountByCompany.set(p.company_id, (productsCountByCompany.get(p.company_id) || 0) + 1);
    }

    const salesCountByCompany = new Map();
    for (const sl of rawSales) {
      salesCountByCompany.set(sl.company_id, (salesCountByCompany.get(sl.company_id) || 0) + 1);
    }

    // Indexer les abonnements par user_id ET par company_id (ex: lignes créées avant ajout de user_id)
    const pickLatestSub = (existing, candidate) => {
      if (!existing) return candidate;
      return new Date(candidate.updated_at || candidate.created_at) > new Date(existing.updated_at || existing.created_at)
        ? candidate
        : existing;
    };
    const subByUser = new Map();
    const subByCompany = new Map();
    for (const s of subs) {
      if (s.user_id) subByUser.set(s.user_id, pickLatestSub(subByUser.get(s.user_id), s));
      if (s.company_id) subByCompany.set(s.company_id, pickLatestSub(subByCompany.get(s.company_id), s));
    }

    // Nom d'entreprise connu via les paiements si company_memberships n'est pas accessible
    const companyNameByUserFromPayments = new Map();
    for (const p of rawPayments) {
      if (p.user_id && p.company_name && !companyNameByUserFromPayments.has(p.user_id)) {
        companyNameByUserFromPayments.set(p.user_id, p.company_name);
      }
    }

    const nowMs = Date.now();
    const accountMap = new Map();

    const accounts = users.map((u) => {
      const userMemberships = membershipsByUser.get(u.id) || [];
      const primaryMembership =
        userMemberships.find((m) => m.role === 'proprietaire') ||
        userMemberships.find((m) => m.role === 'administrateur') ||
        userMemberships[0] ||
        null;

      const primaryCompany = primaryMembership ? companyById.get(primaryMembership.company_id) : null;
      const companyIds = userMemberships.map((m) => m.company_id);

      let sub = subByUser.get(u.id) || null;
      if (!sub) {
        for (const cid of companyIds) {
          if (subByCompany.has(cid)) {
            sub = pickLatestSub(sub, subByCompany.get(cid));
          }
        }
      }

      const createdAt = u.created_at ? new Date(u.created_at).getTime() : nowMs;
      const lastActivity = u.last_sign_in_at ? new Date(u.last_sign_in_at).getTime() : createdAt;

      const name =
        primaryCompany?.name ||
        sub?.company_name ||
        companyNameByUserFromPayments.get(u.id) ||
        u.user_metadata?.company_name ||
        u.user_metadata?.full_name ||
        u.user_metadata?.name ||
        u.email?.split('@')[0] ||
        'Boutique';

      const city = primaryCompany?.address || u.user_metadata?.city || '—';

      let productsCount = 0;
      let salesCount = 0;
      let shopsCount = 0;
      let usersCount = 0;

      for (const cid of companyIds) {
        productsCount += productsCountByCompany.get(cid) || 0;
        salesCount += salesCountByCompany.get(cid) || 0;
        shopsCount += storesCountByCompany.get(cid) || 0;
        usersCount += activeMembersCountByCompany.get(cid) || 0;
      }

      if (shopsCount === 0 && companyIds.length > 0) shopsCount = companyIds.length;
      if (usersCount === 0) usersCount = 1;

      let status = 'trial';
      let plan = 'trial';
      let duration = null;
      let dueAt = sub?.trial_ends_at
        ? new Date(sub.trial_ends_at).getTime()
        : createdAt + TRIAL_DAYS * MS_DAY;
      let graceEndsAt = dueAt + GRACE_DAYS * MS_DAY;
      let monthlyRevenue = 0;

      if (sub && sub.plan && sub.plan !== 'essai' && sub.status === 'actif' && sub.current_period_ends_at) {
        const planCfg = getPlanConfig(sub.plan);
        const endMs = new Date(sub.current_period_ends_at).getTime();
        const graceMs = sub.grace_until
          ? new Date(sub.grace_until).getTime()
          : endMs + GRACE_DAYS * MS_DAY;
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
        usersCount,
        productsCount,
        hasProducts: productsCount > 0,
        hasSales: salesCount > 0,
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
        shopName: acc?.name || p.company_name || 'Boutique',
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
      } else if (acc.status === 'trial_ended') {
        events.push({
          id: `evt-trial-end-${acc.id}`,
          accountId: acc.id,
          shopName: acc.name,
          type: 'trial_ended',
          title: `L'essai de ${acc.name} a pris fin sans abonnement`,
          detail: 'Aucun paiement reçu',
          at: acc.dueAt,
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
      events,
      warnings
    });
  } catch (err) {
    return res.status(500).json({
      success: false,
      error: err?.message || 'Erreur lors du chargement des données administrateur.'
    });
  }
}

export default withAdminAuth(handler);
