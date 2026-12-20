export const TRIAL_DAYS = 30;
export const GRACE_DAYS = 5;

export const SUBSCRIPTION_PLANS = [
  {
    id: 'starter',
    name: 'Starter',
    rank: 1,
    monthlyPrice: 3000,
    target: 'Micro-commerces & indépendants',
    features: [
      '1 utilisateur · 1 magasin',
      'Jusqu’à 200 produits en stock',
      'Caisse rapide & reçus PDF',
      'Tableau de bord en temps réel',
      'Paiement Mobile Money sécurisé'
    ]
  },
  {
    id: 'pro',
    name: 'Pro',
    rank: 2,
    badge: 'Recommandé',
    monthlyPrice: 5000,
    target: 'Boutiques & commerces en croissance',
    features: [
      '3 utilisateurs · 2 magasins',
      'Produits & ventes illimités',
      'Délégation des droits par code PIN',
      'Rapports financiers & marges',
      'Support prioritaire'
    ]
  },
  {
    id: 'business',
    name: 'Business',
    rank: 3,
    monthlyPrice: 15000,
    target: 'PME & structures multi-boutiques',
    features: [
      'Utilisateurs & magasins illimités',
      'Multi-caisses & multi-boutiques',
      'Historique avancé & clôtures',
      'Contrôle d’accès complet',
      'Accompagnement dédié'
    ]
  }
];

export const SUBSCRIPTION_DURATIONS = [
  { months: 1, label: '1 mois', multiplier: 1, note: 'Sans engagement' },
  { months: 3, label: '3 mois', multiplier: 3, note: 'Trimestriel' },
  { months: 6, label: '6 mois', multiplier: 6, note: 'Semestriel' },
  { months: 12, label: '12 mois', multiplier: 10, note: '2 mois offerts' }
];

export function getPlanById(planId) {
  return SUBSCRIPTION_PLANS.find((p) => p.id === planId) || SUBSCRIPTION_PLANS[1];
}

export function getDurationByMonths(months) {
  return SUBSCRIPTION_DURATIONS.find((d) => d.months === Number(months)) || SUBSCRIPTION_DURATIONS[0];
}

export function computePlanDisplayTotal(planId, durationMonths) {
  const plan = getPlanById(planId);
  const duration = getDurationByMonths(durationMonths);
  return plan.monthlyPrice * duration.multiplier;
}

export function formatDateFr(isoDate) {
  if (!isoDate) return '—';
  try {
    return new Date(isoDate).toLocaleDateString('fr-FR', {
      day: '2-digit',
      month: 'long',
      year: 'numeric'
    });
  } catch {
    return String(isoDate);
  }
}
