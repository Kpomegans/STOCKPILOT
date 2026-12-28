// Module de données unique pour la Console Administrateur StockPilot.
// Données d'exemple générées de façon reproductible (aucune vraie personne, aucun vrai numéro).
// Pour brancher de vraies requêtes serveur/Supabase plus tard, remplacez simplement les
// implémentations exportées ci-dessous sans modifier les écrans.

const MS_MIN = 60 * 1000;
const MS_HOUR = 60 * MS_MIN;
const MS_DAY = 24 * MS_HOUR;

export const PLANS = {
  starter: { id: 'starter', name: 'Starter', monthlyPrice: 3000, maxShops: 1, maxUsers: 1, maxProducts: 100, color: '#4fbd83' },
  pro: { id: 'pro', name: 'Pro', monthlyPrice: 5000, maxShops: 1, maxUsers: 3, maxProducts: null, color: '#1f9a62' },
  business: { id: 'business', name: 'Business', monthlyPrice: 15000, maxShops: 5, maxUsers: null, maxProducts: null, color: '#0a6b3b' }
};

export const DURATIONS = {
  mensuel: { id: 'mensuel', label: 'Mensuel', months: 1 },
  trimestriel: { id: 'trimestriel', label: 'Trimestriel', months: 3 },
  annuel: { id: 'annuel', label: 'Annuel', months: 12 }
};

export const PAYMENT_METHODS = ['Mobile Money', 'Carte bancaire', 'Autre moyen'];

export const CITIES = [
  'Lomé',
  'Cotonou',
  'Kara',
  'Porto-Novo',
  'Parakou',
  'Sokodé',
  'Abomey-Calavi',
  'Atakpamé',
  'Bohicon',
  'Aného'
];

const SHOP_PREFIXES = [
  'Boutique',
  'Quincaillerie',
  'Alimentation',
  'Maison',
  'Comptoir',
  'Épicerie',
  'Atelier',
  'Librairie',
  'Magasin',
  'Dépôt',
  'Marché',
  'Bazar'
];

const SHOP_SUFFIXES = [
  'Espoir',
  'du Port',
  'la Paix',
  'Étoile',
  'Centrale',
  'Progrès',
  'des Lagunes',
  'Nouvelle',
  'Avenir',
  'Sérénité',
  'du Centre',
  'Lumière',
  'Alliance',
  'du Carrefour',
  'Soleil',
  'de la Gare',
  'Moderne',
  'Confiance',
  'du Plateau',
  'Horizon',
  'Émeraude',
  'Concorde',
  'du Boulevard',
  'Élan'
];

// PRNG déterministe (Mulberry32)
function createRng(seed) {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

export function computeAmount(planId, durationId) {
  const base = PLANS[planId].monthlyPrice;
  if (durationId === 'trimestriel') return Math.round(base * 3 * 0.95);
  if (durationId === 'annuel') return base * 10;
  return base;
}

export function computeMonthlyEquivalent(planId, durationId) {
  const base = PLANS[planId].monthlyPrice;
  if (durationId === 'trimestriel') return Math.round((base * 3 * 0.95) / 3);
  if (durationId === 'annuel') return Math.round((base * 10) / 12);
  return base;
}

export function formatFcfa(amount) {
  const rounded = Math.round(Number(amount || 0));
  const formatted = rounded.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '\u00A0');
  return `${formatted}\u00A0FCFA`;
}

export function formatShortDate(isoOrMs) {
  if (!isoOrMs) return '—';
  const d = new Date(isoOrMs);
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
}

export function formatDateTime(isoOrMs) {
  if (!isoOrMs) return '—';
  const d = new Date(isoOrMs);
  const datePart = d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' });
  const timePart = d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  return `${datePart}, ${timePart}`;
}

export function formatRelativeTime(isoOrMs, nowMs = Date.now()) {
  const ts = typeof isoOrMs === 'number' ? isoOrMs : new Date(isoOrMs).getTime();
  const diff = Math.max(0, nowMs - ts);
  if (diff < MS_MIN) return "à l'instant";
  const mins = Math.floor(diff / MS_MIN);
  if (mins < 60) return `il y a ${mins} min`;
  const hrs = Math.floor(diff / MS_HOUR);
  const d = new Date(ts);
  const now = new Date(nowMs);
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) return `il y a ${hrs} h`;

  const yesterday = new Date(nowMs - MS_DAY);
  const isYesterday =
    d.getFullYear() === yesterday.getFullYear() &&
    d.getMonth() === yesterday.getMonth() &&
    d.getDate() === yesterday.getDate();
  if (isYesterday) {
    return `hier, ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`;
  }
  return formatShortDate(ts);
}

export const EVENT_META = {
  signup: { label: 'Inscription', tone: 'info', icon: 'userPlus', groups: ['inscriptions'] },
  new_sub: { label: 'Nouvel abonné', tone: 'success', icon: 'coin', groups: ['paiements', 'abonnements'] },
  renewal: { label: 'Renouvellement', tone: 'success', icon: 'refresh', groups: ['paiements', 'abonnements'] },
  payment_failed: { label: 'Paiement échoué', tone: 'error', icon: 'xCircle', groups: ['paiements', 'surveiller'] },
  payment_pending: { label: 'En attente', tone: 'warn', icon: 'clock', groups: ['paiements', 'surveiller'] },
  trial_ending: { label: 'Essai bientôt fini', tone: 'warn', icon: 'clock', groups: ['surveiller'] },
  grace_period: { label: 'Période de grâce', tone: 'warn', icon: 'alert', groups: ['abonnements', 'surveiller'] },
  read_only: { label: 'Lecture seule', tone: 'error', icon: 'lock', groups: ['abonnements', 'surveiller'] },
  inactive: { label: 'Inactif', tone: 'neutral', icon: 'minusCircle', groups: ['abonnements'] },
  trial_ended: { label: 'Essai terminé', tone: 'neutral', icon: 'xCircle', groups: ['abonnements'] },
  limit_reached: { label: 'Limite atteinte', tone: 'info', icon: 'trendUp', groups: ['surveiller'] },
  plan_upgrade: { label: 'Changement de plan', tone: 'success', icon: 'trendUp', groups: ['abonnements'] },
  new_shop: { label: 'Nouvelle boutique', tone: 'info', icon: 'store', groups: ['abonnements'] }
};

export const STATUS_META = {
  trial: { label: 'Essai', tone: 'info', icon: 'clock' },
  active: { label: 'Actif', tone: 'success', icon: 'checkCircle' },
  grace: { label: 'Période de grâce', tone: 'warn', icon: 'alert' },
  read_only: { label: 'Lecture seule', tone: 'error', icon: 'lock' },
  inactive: { label: 'Inactif', tone: 'neutral', icon: 'minusCircle' },
  trial_ended: { label: 'Essai terminé', tone: 'neutral', icon: 'xCircle' }
};

// --- ÉTAT EN MÉMOIRE (généré une fois, mutable par extendTrial / toggleTaskDone / simulateEvent) ---
const rng = createRng(20261228);
const now = Date.now();
const pick = (arr) => arr[Math.floor(rng() * arr.length)];
const randInt = (min, max) => min + Math.floor(rng() * (max - min + 1));

const usedNames = new Set();
function nextShopName() {
  for (let i = 0; i < 200; i += 1) {
    const candidate = `${pick(SHOP_PREFIXES)} ${pick(SHOP_SUFFIXES)}`;
    if (!usedNames.has(candidate)) {
      usedNames.add(candidate);
      return candidate;
    }
  }
  const fallback = `Boutique Horizon ${usedNames.size + 1}`;
  usedNames.add(fallback);
  return fallback;
}

const accounts = [];
const payments = [];
const events = [];
const completedTaskIds = new Set();
let dataSource = 'demo'; // 'demo' | 'live'
let eventSeq = 1;
let paySeq = 10420;
let accountSeq = 1001;

function addEvent({ accountId, shopName, type, title, detail, atMs, isNew = false }) {
  const id = `evt-${eventSeq++}`;
  const ev = { id, accountId, shopName, type, title, detail, at: atMs, isNew };
  events.push(ev);
  return ev;
}

function addPayment({ accountId, shopName, plan, duration, status, method, atMs }) {
  const ref = `PAY-${paySeq++}`;
  const amount = computeAmount(plan, duration);
  const p = {
    id: ref,
    reference: ref,
    accountId,
    shopName,
    plan,
    duration,
    amount,
    method: method || pick(PAYMENT_METHODS),
    status, // 'reussi' | 'echoue' | 'en_attente'
    at: atMs
  };
  payments.push(p);
  return p;
}

function makeAccountId() {
  return `CMP-${accountSeq++}`;
}

// 1) 13 comptes en essai (dont 3 finissent dans 1 à 3 jours)
const trialEndsInDays = [1, 2, 3, 5, 7, 10, 12, 15, 18, 21, 24, 27, 29];
trialEndsInDays.forEach((daysLeft, idx) => {
  const id = makeAccountId();
  const name = nextShopName();
  const city = pick(CITIES);
  const createdAt = now - (30 - daysLeft) * MS_DAY - randInt(1, 10) * MS_HOUR;
  const dueAt = now + daysLeft * MS_DAY;
  const hasProducts = idx !== 12 && idx !== 11;
  const hasSales = hasProducts && idx < 8;
  const productsCount = hasProducts ? randInt(8, 64) : 0;
  const lastActivity = idx < 10 ? now - randInt(2, 72) * MS_HOUR : createdAt + 2 * MS_HOUR;

  accounts.push({
    id,
    name,
    city,
    status: 'trial',
    plan: 'trial',
    duration: null,
    createdAt,
    dueAt,
    lastActivity,
    shopsCount: 1,
    usersCount: idx % 3 === 0 ? 2 : 1,
    productsCount,
    hasProducts,
    hasSales,
    monthlyRevenue: 0
  });

  addEvent({
    accountId: id,
    shopName: name,
    type: 'signup',
    title: `${name} s'est inscrit`,
    detail: `Essai de 30 jours démarré · ${city}`,
    atMs: createdAt
  });

  if (daysLeft <= 3) {
    addEvent({
      accountId: id,
      shopName: name,
      type: 'trial_ending',
      title: `L'essai de ${name} se termine ${daysLeft === 1 ? 'demain' : `dans ${daysLeft} jours`}`,
      detail: "Bon moment pour l'appeler ou lui écrire",
      atMs: now - randInt(2, 18) * MS_HOUR
    });
  }
});

// 2) 16 comptes actifs (~40% Starter = 6, ~45% Pro = 7, ~15% Business = 3)
//    durées (~60% mensuel, ~25% trimestriel, ~15% annuel)
const activePlans = [
  'starter', 'starter', 'starter', 'starter', 'starter', 'starter',
  'pro', 'pro', 'pro', 'pro', 'pro', 'pro', 'pro',
  'business', 'business', 'business'
];
const activeDurations = [
  'mensuel', 'mensuel', 'mensuel', 'mensuel', 'mensuel', 'mensuel',
  'mensuel', 'mensuel', 'mensuel', 'trimestriel', 'trimestriel', 'trimestriel',
  'trimestriel', 'annuel', 'annuel', 'annuel'
];

activePlans.forEach((plan, idx) => {
  const duration = activeDurations[idx];
  const id = makeAccountId();
  const name = nextShopName();
  const city = pick(CITIES);
  const durMonths = DURATIONS[duration].months;
  const daysUntilDue = randInt(4, Math.min(durMonths * 30 - 2, 75));
  const lastPayAt = now - randInt(2, 26) * MS_DAY;
  const createdAt = lastPayAt - randInt(31, 88) * MS_DAY;
  const dueAt = now + daysUntilDue * MS_DAY;
  const monthlyRevenue = computeMonthlyEquivalent(plan, duration);
  const shopsCount = plan === 'business' ? randInt(2, 4) : 1;
  const usersCount = plan === 'starter' ? 1 : plan === 'pro' ? randInt(2, 3) : randInt(4, 7);
  const isStarterMaxed = plan === 'starter' && idx === 1;
  const productsCount = isStarterMaxed ? 100 : plan === 'starter' ? randInt(25, 88) : randInt(90, 420);

  accounts.push({
    id,
    name,
    city,
    status: 'active',
    plan,
    duration,
    createdAt,
    dueAt,
    lastActivity: now - randInt(1, 30) * MS_HOUR,
    shopsCount,
    usersCount,
    productsCount,
    hasProducts: true,
    hasSales: true,
    monthlyRevenue
  });

  addEvent({
    accountId: id,
    shopName: name,
    type: 'signup',
    title: `${name} s'est inscrit`,
    detail: `Essai de 30 jours démarré · ${city}`,
    atMs: createdAt
  });

  const p1 = addPayment({
    accountId: id,
    shopName: name,
    plan,
    duration,
    status: 'reussi',
    atMs: lastPayAt
  });

  const isRenewal = idx % 2 === 0;
  addEvent({
    accountId: id,
    shopName: name,
    type: isRenewal ? 'renewal' : 'new_sub',
    title: isRenewal
      ? `${name} a renouvelé son abonnement`
      : `${name} a souscrit au plan ${PLANS[plan].name}`,
    detail: isRenewal
      ? `${PLANS[plan].name} · ${formatFcfa(p1.amount)} · ${p1.method}`
      : `${formatFcfa(p1.amount)} · ${p1.method}`,
    atMs: lastPayAt
  });

  // Paiement historique précédent pour variation de période
  const prevPayAt = lastPayAt - randInt(32, 58) * MS_DAY;
  if (prevPayAt > now - 160 * MS_DAY) {
    addPayment({
      accountId: id,
      shopName: name,
      plan,
      duration: 'mensuel',
      status: 'reussi',
      atMs: prevPayAt
    });
  }

  if (isStarterMaxed) {
    addEvent({
      accountId: id,
      shopName: name,
      type: 'limit_reached',
      title: `${name} a atteint la limite de 100 produits`,
      detail: 'Plan Starter · bon moment pour proposer le plan Pro',
      atMs: now - 11 * MS_HOUR
    });
  }

  if (plan === 'pro' && idx === 7) {
    addEvent({
      accountId: id,
      shopName: name,
      type: 'plan_upgrade',
      title: `${name} est passé de Starter à Pro`,
      detail: 'Passage à un plan supérieur',
      atMs: now - 3 * MS_DAY
    });
  }

  if (plan === 'business' && idx === 14) {
    addEvent({
      accountId: id,
      shopName: name,
      type: 'new_shop',
      title: `${name} a ajouté une boutique`,
      detail: `${shopsCount} boutiques sur 5 · plan Business`,
      atMs: now - 2 * MS_DAY
    });
  }

  // Un paiement en attente récent sur un compte actif
  if (idx === 6) {
    const pp = addPayment({
      accountId: id,
      shopName: name,
      plan: 'pro',
      duration: 'trimestriel',
      status: 'en_attente',
      method: 'Mobile Money',
      atMs: now - 45 * MS_MIN
    });
    addEvent({
      accountId: id,
      shopName: name,
      type: 'payment_pending',
      title: `Paiement de ${name} à vérifier`,
      detail: `${formatFcfa(pp.amount)} · ${pp.method}`,
      atMs: pp.at
    });
  }
});

// 3) 2 comptes en période de grâce
[
  { plan: 'pro', duration: 'mensuel', daysOverdue: 2 },
  { plan: 'starter', duration: 'mensuel', daysOverdue: 5 }
].forEach((cfg) => {
  const id = makeAccountId();
  const name = nextShopName();
  const city = pick(CITIES);
  const dueAt = now - cfg.daysOverdue * MS_DAY;
  const createdAt = dueAt - 62 * MS_DAY;
  const monthlyRevenue = computeMonthlyEquivalent(cfg.plan, cfg.duration);

  accounts.push({
    id,
    name,
    city,
    status: 'grace',
    plan: cfg.plan,
    duration: cfg.duration,
    createdAt,
    dueAt,
    graceEndsAt: dueAt + 7 * MS_DAY,
    lastActivity: now - randInt(1, 3) * MS_DAY,
    shopsCount: 1,
    usersCount: cfg.plan === 'pro' ? 2 : 1,
    productsCount: randInt(40, 140),
    hasProducts: true,
    hasSales: true,
    monthlyRevenue
  });

  addEvent({
    accountId: id,
    shopName: name,
    type: 'grace_period',
    title: `L'abonnement de ${name} est arrivé à échéance`,
    detail: 'Quelques jours avant le passage en lecture seule',
    atMs: dueAt
  });

  // Paiement échoué récent
  const pf = addPayment({
    accountId: id,
    shopName: name,
    plan: cfg.plan,
    duration: cfg.duration,
    status: 'echoue',
    method: 'Mobile Money',
    atMs: now - randInt(4, 30) * MS_HOUR
  });
  addEvent({
    accountId: id,
    shopName: name,
    type: 'payment_failed',
    title: `Paiement échoué pour ${name}`,
    detail: `${formatFcfa(pf.amount)} · ${pf.method}`,
    atMs: pf.at
  });
});

// 4) 2 comptes en lecture seule
['starter', 'pro'].forEach((plan, idx) => {
  const id = makeAccountId();
  const name = nextShopName();
  const city = pick(CITIES);
  const dueAt = now - (9 + idx * 4) * MS_DAY;
  const createdAt = dueAt - 65 * MS_DAY;

  accounts.push({
    id,
    name,
    city,
    status: 'read_only',
    plan,
    duration: 'mensuel',
    createdAt,
    dueAt,
    lastActivity: dueAt - 2 * MS_DAY,
    shopsCount: 1,
    usersCount: plan === 'pro' ? 2 : 1,
    productsCount: randInt(35, 110),
    hasProducts: true,
    hasSales: true,
    monthlyRevenue: 0
  });

  addEvent({
    accountId: id,
    shopName: name,
    type: 'read_only',
    title: `${name} est passé en lecture seule`,
    detail: "N'a pas renouvelé à temps",
    atMs: dueAt + 7 * MS_DAY
  });
});

// 5) 3 comptes inactifs
['starter', 'starter', 'pro'].forEach((plan, idx) => {
  const id = makeAccountId();
  const name = nextShopName();
  const city = pick(CITIES);
  const dueAt = now - (28 + idx * 9) * MS_DAY;
  const createdAt = dueAt - 60 * MS_DAY;

  accounts.push({
    id,
    name,
    city,
    status: 'inactive',
    plan,
    duration: 'mensuel',
    createdAt,
    dueAt,
    lastActivity: dueAt - 5 * MS_DAY,
    shopsCount: 1,
    usersCount: 1,
    productsCount: randInt(12, 60),
    hasProducts: true,
    hasSales: true,
    monthlyRevenue: 0
  });

  addEvent({
    accountId: id,
    shopName: name,
    type: 'inactive',
    title: `${name} n'a pas renouvelé son abonnement`,
    detail: 'Compte devenu inactif',
    atMs: dueAt + 14 * MS_DAY
  });
});

// 6) 30 essais terminés sans abonnement
for (let i = 0; i < 30; i += 1) {
  const id = makeAccountId();
  const name = nextShopName();
  const city = pick(CITIES);
  const endedDaysAgo = randInt(2, 58);
  const dueAt = now - endedDaysAgo * MS_DAY;
  const createdAt = dueAt - 30 * MS_DAY;
  const hasProducts = i < 20;
  const hasSales = i < 11;

  accounts.push({
    id,
    name,
    city,
    status: 'trial_ended',
    plan: 'trial',
    duration: null,
    createdAt,
    dueAt,
    lastActivity: hasSales ? dueAt - randInt(2, 12) * MS_DAY : createdAt + randInt(1, 5) * MS_DAY,
    shopsCount: 1,
    usersCount: 1,
    productsCount: hasProducts ? randInt(3, 38) : 0,
    hasProducts,
    hasSales,
    monthlyRevenue: 0
  });

  if (i < 16) {
    addEvent({
      accountId: id,
      shopName: name,
      type: 'signup',
      title: `${name} s'est inscrit`,
      detail: `Essai de 30 jours démarré · ${city}`,
      atMs: createdAt
    });
    addEvent({
      accountId: id,
      shopName: name,
      type: 'trial_ended',
      title: `L'essai de ${name} a pris fin sans abonnement`,
      detail: 'Aucun paiement reçu',
      atMs: dueAt
    });
  }
}

// Ajout d'un 2e paiement en attente récent pour la file d'actions
const samplePendingAcc = accounts.find((a) => a.status === 'trial');
if (samplePendingAcc) {
  const pp2 = addPayment({
    accountId: samplePendingAcc.id,
    shopName: samplePendingAcc.name,
    plan: 'starter',
    duration: 'mensuel',
    status: 'en_attente',
    method: 'Carte bancaire',
    atMs: now - 2 * MS_HOUR - 15 * MS_MIN
  });
  addEvent({
    accountId: samplePendingAcc.id,
    shopName: samplePendingAcc.name,
    type: 'payment_pending',
    title: `Paiement de ${samplePendingAcc.name} à vérifier`,
    detail: `${formatFcfa(pp2.amount)} · ${pp2.method}`,
    atMs: pp2.at
  });
}

// Tri décroissant par défaut
events.sort((a, b) => b.at - a.at);
payments.sort((a, b) => b.at - a.at);

// --- API PUBLIQUE DU MODULE ---

export function isLiveMode() {
  return dataSource === 'live';
}

export async function loadRealAdminData(accessToken) {
  if (!accessToken) {
    return { ok: false, status: 401, error: 'Authentification super administrateur requise.' };
  }

  try {
    const res = await fetch('/api/admin/overview', {
      headers: {
        Authorization: `Bearer ${accessToken}`
      }
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) {
      return {
        ok: false,
        status: res.status,
        error: data?.error || 'Impossible de charger les données réelles.'
      };
    }

    accounts.splice(0, accounts.length, ...(data.accounts || []));
    payments.splice(0, payments.length, ...(data.payments || []));
    events.splice(0, events.length, ...(data.events || []));
    events.sort((a, b) => b.at - a.at);
    payments.sort((a, b) => b.at - a.at);
    dataSource = 'live';
    return { ok: true, count: accounts.length, warnings: data.warnings || [] };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      error: err?.message || 'Erreur réseau lors du chargement des données.'
    };
  }
}

export async function extendTrialRemote(accessToken, accountId, jours = 7) {
  const res = await fetch('/api/admin/extend-trial', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`
    },
    body: JSON.stringify({ accountId, days: jours })
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.success) {
    return { ok: false, error: data?.error || 'Impossible de prolonger l’essai.' };
  }
  const acc = accounts.find((a) => a.id === accountId);
  if (acc && data.trialEndsAt) {
    acc.dueAt = new Date(data.trialEndsAt).getTime();
    acc.status = 'trial';
  }
  return { ok: true, trialEndsAt: data.trialEndsAt, account: acc };
}

export function getKpis(periode = 30) {
  const currentNow = Date.now();
  const since = currentNow - periode * MS_DAY;
  const prevSince = since - periode * MS_DAY;

  const totalAccounts = accounts.length;
  const newSignups = accounts.filter((a) => a.createdAt >= since).length;

  const trialsInProgress = accounts.filter((a) => a.status === 'trial');
  const trialsEndingSoon = trialsInProgress.filter((a) => (a.dueAt - currentNow) <= 3 * MS_DAY).length;

  const activeSubscribers = accounts.filter((a) => a.status === 'active').length;
  const graceCount = accounts.filter((a) => a.status === 'grace').length;

  const revenueCurrent = payments
    .filter((p) => p.status === 'reussi' && p.at >= since)
    .reduce((sum, p) => sum + p.amount, 0);

  const revenuePrev = payments
    .filter((p) => p.status === 'reussi' && p.at >= prevSince && p.at < since)
    .reduce((sum, p) => sum + p.amount, 0);

  const revenueDeltaPct =
    revenuePrev > 0 ? Math.round(((revenueCurrent - revenuePrev) / revenuePrev) * 100) : null;

  const mrr = accounts
    .filter((a) => a.status === 'active' || a.status === 'grace')
    .reduce((sum, a) => sum + a.monthlyRevenue, 0);

  const paidAccountsCount = accounts.filter((a) =>
    ['active', 'grace', 'read_only', 'inactive'].includes(a.status)
  ).length;
  const endedTrialsCount = accounts.filter((a) => a.status === 'trial_ended').length;
  const conversionDenom = paidAccountsCount + endedTrialsCount;
  const conversionPct = conversionDenom > 0 ? Math.round((paidAccountsCount / conversionDenom) * 100) : 0;

  return {
    periode,
    totalAccounts,
    newSignups,
    trialsCount: trialsInProgress.length,
    trialsEndingSoon,
    activeSubscribers,
    graceCount,
    revenueCurrent,
    revenueDeltaPct,
    mrr,
    conversionPct,
    paidAccountsCount,
    conversionDenom
  };
}

export function getSignups(periode = 30) {
  const currentNow = Date.now();
  const bucketSize = periode === 90 ? 3 : 1;
  const bucketCount = Math.ceil(periode / bucketSize);
  const startDay = new Date(currentNow);
  startDay.setHours(0, 0, 0, 0);
  const endMs = startDay.getTime() + MS_DAY;
  const beginMs = endMs - periode * MS_DAY;

  const buckets = [];
  for (let i = 0; i < bucketCount; i += 1) {
    const bStart = beginMs + i * bucketSize * MS_DAY;
    const bEnd = Math.min(endMs, bStart + bucketSize * MS_DAY);
    const label =
      bucketSize === 1
        ? formatShortDate(bStart)
        : `${formatShortDate(bStart)} – ${formatShortDate(bEnd - MS_DAY)}`;
    const count = accounts.filter((a) => a.createdAt >= bStart && a.createdAt < bEnd).length;
    buckets.push({ index: i, startMs: bStart, endMs: bEnd, label, count });
  }

  let peak = buckets[0] || { count: 0, label: '—' };
  for (const b of buckets) {
    if (b.count > peak.count) peak = b;
  }

  return { periode, bucketSize, buckets, peak };
}

export function getFunnel(periode = 30) {
  const since = Date.now() - periode * MS_DAY;
  const cohort = accounts.filter((a) => a.createdAt >= since);
  const base = cohort.length > 0 ? cohort : accounts;

  const registered = base.length;
  const addedProducts = base.filter((a) => a.hasProducts).length;
  const madeSale = base.filter((a) => a.hasSales).length;
  const subscribed = base.filter((a) => ['active', 'grace'].includes(a.status)).length;

  const pct = (n) => (registered > 0 ? Math.round((n / registered) * 100) : 0);

  return [
    { key: 'registered', label: 'Inscrits', count: registered, pct: 100, color: '#58c08a' },
    { key: 'products', label: 'Ont ajouté des produits', count: addedProducts, pct: pct(addedProducts), color: '#2fa26a' },
    { key: 'sales', label: 'Ont fait une vente', count: madeSale, pct: pct(madeSale), color: '#16804d' },
    { key: 'subscribed', label: 'Sont devenus abonnés', count: subscribed, pct: pct(subscribed), color: '#085a32' }
  ];
}

export function getMrrByPlan() {
  const eligible = accounts.filter((a) => a.status === 'active' || a.status === 'grace');
  const total = eligible.reduce((sum, a) => sum + a.monthlyRevenue, 0);

  const items = ['starter', 'pro', 'business'].map((planId) => {
    const matching = eligible.filter((a) => a.plan === planId);
    const mrr = matching.reduce((sum, a) => sum + a.monthlyRevenue, 0);
    return {
      id: planId,
      name: PLANS[planId].name,
      color: PLANS[planId].color,
      mrr,
      count: matching.length,
      pct: total > 0 ? Math.round((mrr / total) * 100) : 0
    };
  });

  return { total, items };
}

export function getEvents(filtre = 'tous', recherche = '', page = 1, pageSize = 30) {
  const q = String(recherche || '').trim().toLowerCase();

  const matchesGroup = (ev, groupKey) => {
    if (groupKey === 'tous') return true;
    const meta = EVENT_META[ev.type];
    return meta ? meta.groups.includes(groupKey) : false;
  };

  const counts = {
    tous: events.length,
    inscriptions: events.filter((e) => matchesGroup(e, 'inscriptions')).length,
    paiements: events.filter((e) => matchesGroup(e, 'paiements')).length,
    abonnements: events.filter((e) => matchesGroup(e, 'abonnements')).length,
    surveiller: events.filter((e) => matchesGroup(e, 'surveiller')).length
  };

  const filtered = events.filter((ev) => {
    if (!matchesGroup(ev, filtre)) return false;
    if (q && !ev.shopName.toLowerCase().includes(q) && !ev.title.toLowerCase().includes(q)) {
      return false;
    }
    return true;
  });

  const visibleCount = Math.max(pageSize, page * pageSize);
  return {
    items: filtered.slice(0, visibleCount),
    total: filtered.length,
    hasMore: filtered.length > visibleCount,
    counts
  };
}

export function getTasks() {
  const currentNow = Date.now();
  const tasks = [];

  // 1) Paiements en attente (priorité 1)
  payments
    .filter((p) => p.status === 'en_attente')
    .forEach((p) => {
      tasks.push({
        id: `task-pend-${p.reference}`,
        accountId: p.accountId,
        shopName: p.shopName,
        category: 'paiement',
        priority: 1,
        tone: 'warn',
        icon: 'clock',
        title: `Vérifier le paiement de ${p.shopName}`,
        detail: `${formatFcfa(p.amount)} · ${p.method} · ${p.reference}`,
        actionLabel: 'Vérifier',
        done: completedTaskIds.has(`task-pend-${p.reference}`)
      });
    });

  // 2) Paiements échoués < 7 jours (priorité 2)
  payments
    .filter((p) => p.status === 'echoue' && (currentNow - p.at) <= 7 * MS_DAY)
    .forEach((p) => {
      tasks.push({
        id: `task-fail-${p.reference}`,
        accountId: p.accountId,
        shopName: p.shopName,
        category: 'paiement',
        priority: 2,
        tone: 'error',
        icon: 'xCircle',
        title: `Relancer ${p.shopName} (paiement échoué)`,
        detail: `${formatFcfa(p.amount)} · ${p.method} · ${p.reference}`,
        actionLabel: 'Relancer',
        done: completedTaskIds.has(`task-fail-${p.reference}`)
      });
    });

  // 3) Comptes en période de grâce (priorité 3)
  accounts
    .filter((a) => a.status === 'grace')
    .forEach((a) => {
      const daysToLock = Math.max(0, Math.ceil(((a.graceEndsAt || a.dueAt + 7 * MS_DAY) - currentNow) / MS_DAY));
      tasks.push({
        id: `task-grace-${a.id}`,
        accountId: a.id,
        shopName: a.name,
        category: 'grace',
        priority: 3,
        tone: 'warn',
        icon: 'alert',
        title: `Relancer ${a.name} (période de grâce)`,
        detail: `${daysToLock} j avant le passage en lecture seule · ${a.city}`,
        actionLabel: 'Relancer',
        done: completedTaskIds.has(`task-grace-${a.id}`)
      });
    });

  // 4) Essais qui finissent dans <= 3 jours (priorité 4)
  accounts
    .filter((a) => a.status === 'trial' && (a.dueAt - currentNow) <= 3 * MS_DAY)
    .sort((a, b) => a.dueAt - b.dueAt)
    .forEach((a) => {
      const daysLeft = Math.max(1, Math.ceil((a.dueAt - currentNow) / MS_DAY));
      tasks.push({
        id: `task-trial-${a.id}`,
        accountId: a.id,
        shopName: a.name,
        category: 'essai',
        priority: 4,
        tone: 'info',
        icon: 'clock',
        title: `Contacter ${a.name} (fin d'essai ${daysLeft === 1 ? 'demain' : `dans ${daysLeft} j`})`,
        detail: `${a.productsCount} produits enregistrés · ${a.city}`,
        actionLabel: 'Contacter',
        done: completedTaskIds.has(`task-trial-${a.id}`)
      });
    });

  // 5) Comptes Starter au maximum de leur plan (priorité 5)
  accounts
    .filter((a) => a.status === 'active' && a.plan === 'starter' && a.productsCount >= 100)
    .forEach((a) => {
      tasks.push({
        id: `task-limit-${a.id}`,
        accountId: a.id,
        shopName: a.name,
        category: 'opportunite',
        priority: 5,
        tone: 'info',
        icon: 'trendUp',
        title: `Proposer le plan Pro à ${a.name}`,
        detail: 'Limite de 100 produits atteinte (plan Starter)',
        actionLabel: 'Proposer le plan Pro',
        done: completedTaskIds.has(`task-limit-${a.id}`)
      });
    });

  tasks.sort((a, b) => {
    if (a.done !== b.done) return a.done ? 1 : -1;
    return a.priority - b.priority;
  });

  const openCount = tasks.filter((t) => !t.done).length;
  const doneCount = tasks.filter((t) => t.done).length;
  const paymentsToHandle = tasks.filter((t) => !t.done && t.category === 'paiement').length;

  return {
    items: tasks,
    total: tasks.length,
    openCount,
    doneCount,
    paymentsToHandle
  };
}

export function toggleTaskDone(taskId) {
  if (completedTaskIds.has(taskId)) {
    completedTaskIds.delete(taskId);
    return false;
  }
  completedTaskIds.add(taskId);
  return true;
}

export function getAccounts(filtre = 'tous', recherche = '', tri = 'recents') {
  const q = String(recherche || '').trim().toLowerCase();

  const counts = {
    tous: accounts.length,
    trial: accounts.filter((a) => a.status === 'trial').length,
    active: accounts.filter((a) => a.status === 'active').length,
    grace: accounts.filter((a) => a.status === 'grace').length,
    read_only: accounts.filter((a) => a.status === 'read_only').length,
    inactive: accounts.filter((a) => a.status === 'inactive').length,
    trial_ended: accounts.filter((a) => a.status === 'trial_ended').length
  };

  let list = accounts.filter((a) => {
    if (filtre !== 'tous' && a.status !== filtre) return false;
    if (
      q &&
      !a.name.toLowerCase().includes(q) &&
      !a.city.toLowerCase().includes(q) &&
      !a.id.toLowerCase().includes(q) &&
      !(a.shortId && a.shortId.toLowerCase().includes(q)) &&
      !(a.email && a.email.toLowerCase().includes(q))
    ) {
      return false;
    }
    return true;
  });

  list = [...list].sort((a, b) => {
    if (tri === 'echeance') return a.dueAt - b.dueAt;
    if (tri === 'revenu') return b.monthlyRevenue - a.monthlyRevenue;
    if (tri === 'activite') return b.lastActivity - a.lastActivity;
    if (tri === 'nom') return a.name.localeCompare(b.name, 'fr');
    return b.createdAt - a.createdAt;
  });

  return { items: list, total: list.length, counts };
}

export function getAccount(id) {
  const account = accounts.find((a) => a.id === id);
  if (!account) return null;
  const accountEvents = events.filter((e) => e.accountId === id).slice(0, 8);
  return { ...account, events: accountEvents };
}

export function getPayments(filtre = 'tous', recherche = '') {
  const q = String(recherche || '').trim().toLowerCase();
  const since30 = Date.now() - 30 * MS_DAY;

  const counts = {
    tous: payments.length,
    reussi: payments.filter((p) => p.status === 'reussi').length,
    echoue: payments.filter((p) => p.status === 'echoue').length,
    en_attente: payments.filter((p) => p.status === 'en_attente').length
  };

  const collected30d = payments
    .filter((p) => p.status === 'reussi' && p.at >= since30)
    .reduce((sum, p) => sum + p.amount, 0);

  const succeeded30dCount = payments.filter((p) => p.status === 'reussi' && p.at >= since30).length;

  const filtered = payments.filter((p) => {
    if (filtre !== 'tous' && p.status !== filtre) return false;
    if (q && !p.shopName.toLowerCase().includes(q) && !p.reference.toLowerCase().includes(q)) {
      return false;
    }
    return true;
  });

  return {
    items: filtered.slice(0, 80),
    total: filtered.length,
    counts,
    collected30d,
    succeeded30dCount,
    failedCount: counts.echoue,
    pendingCount: counts.en_attente
  };
}

export function extendTrial(id, jours = 7) {
  const account = accounts.find((a) => a.id === id);
  if (!account || account.status !== 'trial') return null;
  account.dueAt += jours * MS_DAY;
  addEvent({
    accountId: account.id,
    shopName: account.name,
    type: 'trial_ending',
    title: `Essai de ${account.name} prolongé de ${jours} jours`,
    detail: `Nouvelle échéance : ${formatShortDate(account.dueAt)}`,
    atMs: Date.now(),
    isNew: true
  });
  events.sort((a, b) => b.at - a.at);
  return { ...account };
}

export function simulateEvent() {
  const currentNow = Date.now();
  const trialAcc = accounts.find((a) => a.status === 'trial');

  // Alterne entre nouvelle inscription et passage d'un essai à un abonnement
  if (trialAcc && eventSeq % 2 === 0) {
    const plan = pick(['starter', 'pro', 'business']);
    const duration = pick(['mensuel', 'trimestriel', 'annuel']);
    trialAcc.status = 'active';
    trialAcc.plan = plan;
    trialAcc.duration = duration;
    trialAcc.dueAt = currentNow + DURATIONS[duration].months * 30 * MS_DAY;
    trialAcc.lastActivity = currentNow;
    trialAcc.hasProducts = true;
    trialAcc.hasSales = true;
    trialAcc.monthlyRevenue = computeMonthlyEquivalent(plan, duration);

    const p = addPayment({
      accountId: trialAcc.id,
      shopName: trialAcc.name,
      plan,
      duration,
      status: 'reussi',
      atMs: currentNow
    });

    const ev = addEvent({
      accountId: trialAcc.id,
      shopName: trialAcc.name,
      type: 'new_sub',
      title: `${trialAcc.name} a souscrit au plan ${PLANS[plan].name}`,
      detail: `${formatFcfa(p.amount)} · ${p.method}`,
      atMs: currentNow,
      isNew: true
    });
    events.sort((a, b) => b.at - a.at);
    payments.sort((a, b) => b.at - a.at);
    return ev;
  }

  const id = makeAccountId();
  const name = nextShopName();
  const city = pick(CITIES);
  accounts.unshift({
    id,
    name,
    city,
    status: 'trial',
    plan: 'trial',
    duration: null,
    createdAt: currentNow,
    dueAt: currentNow + 30 * MS_DAY,
    lastActivity: currentNow,
    shopsCount: 1,
    usersCount: 1,
    productsCount: 0,
    hasProducts: false,
    hasSales: false,
    monthlyRevenue: 0
  });

  const ev = addEvent({
    accountId: id,
    shopName: name,
    type: 'signup',
    title: `${name} s'est inscrit`,
    detail: `Essai de 30 jours démarré · ${city}`,
    atMs: currentNow,
    isNew: true
  });
  events.sort((a, b) => b.at - a.at);
  return ev;
}
