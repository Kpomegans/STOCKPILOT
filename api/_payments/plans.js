export const TRIAL_DAYS = 30;
export const GRACE_DAYS = 5;
export const DEFAULT_CURRENCY = 'XOF';

export const PLANS = {
  starter: {
    id: 'starter',
    name: 'Starter',
    rank: 1,
    monthlyPrice: 3000,
    target: 'Micro-commerces & indépendants',
    features: [
      '1 utilisateur · 1 magasin',
      'Jusqu’à 200 produits en stock',
      'Caisse & reçus PDF automatiques',
      'Paiement Mobile Money sécurisé'
    ]
  },
  pro: {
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
      'Rapports financiers & marges'
    ]
  },
  business: {
    id: 'business',
    name: 'Business',
    rank: 3,
    monthlyPrice: 15000,
    target: 'PME & structures multi-boutiques',
    features: [
      'Utilisateurs & magasins illimités',
      'Multi-caisses & suivi avancé',
      'Audit complet & exports PDF',
      'Accompagnement & support prioritaire'
    ]
  }
};

export const DURATIONS = {
  1: { months: 1, label: '1 mois', multiplier: 1 },
  3: { months: 3, label: '3 mois', multiplier: 3 },
  6: { months: 6, label: '6 mois', multiplier: 6 },
  12: { months: 12, label: '12 mois (2 mois offerts)', multiplier: 10 }
};

/**
 * Calcule le montant officiel côté serveur uniquement (jamais depuis le navigateur).
 */
export function computeServerAmount(planId, durationMonths) {
  const plan = PLANS[String(planId || '').toLowerCase()];
  if (!plan) {
    throw new Error('Plan d’abonnement invalide.');
  }

  const monthsNum = Number(durationMonths);
  const duration = DURATIONS[monthsNum];
  if (!duration) {
    throw new Error('Durée d’abonnement invalide.');
  }

  const amountNumber = plan.monthlyPrice * duration.multiplier;
  return {
    plan,
    durationMonths: duration.months,
    durationLabel: duration.label,
    amountNumber,
    amountDecimal: amountNumber.toFixed(2),
    currency: DEFAULT_CURRENCY
  };
}
