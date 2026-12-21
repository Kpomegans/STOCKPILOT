/**
 * Configuration unique des plans, limites, durées et moyens de paiement génériques.
 * Utilisée à la fois côté navigateur (UI) et côté serveur (calcul des montants et contrôles).
 */

export const TRIAL_DAYS = 30;
export const GRACE_DAYS = 7;
export const REMINDER_DAYS = [3, 1];
export const DEFAULT_CURRENCY = 'XOF';

/**
 * Moyens de paiement génériques affichés dans l'application (aucun nom d'opérateur ou prestataire).
 */
export const GENERIC_PAYMENT_METHODS = [
  { id: 'Mobile Money', label: 'Mobile Money', description: 'Paiement mobile sécurisé' },
  { id: 'Carte bancaire', label: 'Carte bancaire', description: 'Paiement sécurisé par carte' },
  { id: 'Autre moyen de paiement', label: 'Autre moyen de paiement', description: 'Autres moyens acceptés' }
];

export const PLANS = {
  starter: {
    id: 'starter',
    name: 'Starter',
    rank: 1,
    monthlyPrice: 3000,
    recommended: false,
    target: 'Commerçants indépendants & petites boutiques',
    limits: {
      shops: 1,
      users: 1,
      products: 100,
      reportDays: 7
    },
    features: {
      unlimitedSales: true,
      dailyClosure: true,
      multiUsers: false,
      barcodeScanner: false,
      stockAlerts: false,
      clientBook: false,
      reports30d: false,
      profitMargins: false,
      multiShops: false,
      roleDelegation: false,
      exportExcelPdf: false,
      priorityWhatsappSupport: false
    },
    highlights: [
      '1 boutique · 1 utilisateur (Admin seul)',
      'Jusqu’à 100 produits maximum',
      'Ventes illimitées',
      'Clôture de journée',
      'Rapports sur 7 jours'
    ]
  },
  pro: {
    id: 'pro',
    name: 'Pro',
    rank: 2,
    monthlyPrice: 5000,
    recommended: true,
    badge: 'Recommandé',
    target: 'Boutiques en croissance & équipes jusqu’à 3 personnes',
    limits: {
      shops: 1,
      users: 3,
      products: null, // illimité
      reportDays: 30
    },
    features: {
      unlimitedSales: true,
      dailyClosure: true,
      multiUsers: true,
      barcodeScanner: true,
      stockAlerts: true,
      clientBook: true,
      reports30d: true,
      profitMargins: true,
      multiShops: false,
      roleDelegation: false,
      exportExcelPdf: false,
      priorityWhatsappSupport: false
    },
    highlights: [
      '1 boutique · 3 utilisateurs (Caissier & Gestionnaire)',
      'Produits & ventes illimités',
      'Scanner de codes-barres',
      'Alertes de stock & carnet clients',
      'Rapports sur 30 jours avec marges'
    ]
  },
  business: {
    id: 'business',
    name: 'Business',
    rank: 3,
    monthlyPrice: 15000,
    recommended: false,
    target: 'Entreprises multi-boutiques & contrôle avancé',
    limits: {
      shops: 5,
      users: null, // illimité
      products: null, // illimité
      reportDays: 365
    },
    features: {
      unlimitedSales: true,
      dailyClosure: true,
      multiUsers: true,
      barcodeScanner: true,
      stockAlerts: true,
      clientBook: true,
      reports30d: true,
      profitMargins: true,
      multiShops: true,
      roleDelegation: true,
      exportExcelPdf: true,
      priorityWhatsappSupport: true
    },
    highlights: [
      'Jusqu’à 5 boutiques · Utilisateurs illimités',
      'Produits & ventes illimités',
      'Délégation des droits par profil',
      'Rapports complets avec export Excel/PDF',
      'Support WhatsApp prioritaire'
    ]
  }
};

export const PLAN_LIST = [PLANS.starter, PLANS.pro, PLANS.business];

export const DURATIONS = {
  mensuel: {
    id: 'mensuel',
    months: 1,
    label: 'Mensuel',
    badge: '',
    note: 'Facturation mensuelle',
    computeTotal: (monthlyPrice) => monthlyPrice
  },
  trimestriel: {
    id: 'trimestriel',
    months: 3,
    label: 'Trimestriel',
    badge: '-5 %',
    note: 'Remise de 5 % incluse',
    computeTotal: (monthlyPrice) => Math.round(monthlyPrice * 3 * 0.95)
  },
  annuel: {
    id: 'annuel',
    months: 12,
    label: 'Annuel',
    badge: '2 mois offerts',
    note: 'Payez 10 mois au lieu de 12',
    computeTotal: (monthlyPrice) => monthlyPrice * 10
  }
};

export const DURATION_LIST = [DURATIONS.mensuel, DURATIONS.trimestriel, DURATIONS.annuel];

export function getPlanConfig(planId) {
  const key = String(planId || '').toLowerCase();
  if (key === 'decouverte') return PLANS.starter;
  if (key === 'professionnel') return PLANS.pro;
  if (key === 'enterprise') return PLANS.business;
  return PLANS[key] || PLANS.pro;
}

export function getDurationConfig(durationInput) {
  if (typeof durationInput === 'number' || /^\d+$/.test(String(durationInput || ''))) {
    const m = Number(durationInput);
    return DURATION_LIST.find((d) => d.months === m) || DURATIONS.mensuel;
  }
  const key = String(durationInput || '').toLowerCase();
  return DURATIONS[key] || DURATIONS.mensuel;
}

export function computePlanPricing(planId, durationInput) {
  const plan = getPlanConfig(planId);
  if (!PLANS[plan.id]) {
    throw new Error('Plan d’abonnement invalide.');
  }
  const duration = getDurationConfig(durationInput);
  const amountNumber = duration.computeTotal(plan.monthlyPrice);
  const fullPrice = plan.monthlyPrice * duration.months;
  const savings = Math.max(0, fullPrice - amountNumber);

  return {
    plan,
    duration,
    durationMonths: duration.months,
    amountNumber,
    amountDecimal: amountNumber.toFixed(2),
    savings,
    currency: DEFAULT_CURRENCY
  };
}
