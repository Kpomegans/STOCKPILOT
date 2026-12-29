import { PLANS, getPlanConfig } from '../../plans.config.js';

const FEATURE_META = {
  unlimitedSales: {
    label: 'Ventes illimitées',
    requiredPlan: 'starter',
    writeAction: true
  },
  dailyClosure: {
    label: 'Clôture de journée',
    requiredPlan: 'starter',
    writeAction: true
  },
  multiUsers: {
    label: 'Multi-utilisateurs (Caissier & Gestionnaire)',
    requiredPlan: 'pro',
    writeAction: false
  },
  barcodeScanner: {
    label: 'Scanner de codes-barres',
    requiredPlan: 'pro',
    writeAction: false
  },
  stockAlerts: {
    label: 'Alertes automatiques de stock',
    requiredPlan: 'pro',
    writeAction: false
  },
  clientBook: {
    label: 'Carnet d’adresses clients',
    requiredPlan: 'pro',
    writeAction: false
  },
  reports30d: {
    label: 'Rapports sur 30 jours',
    requiredPlan: 'pro',
    writeAction: false
  },
  profitMargins: {
    label: 'Calcul des marges bénéficiaires',
    requiredPlan: 'pro',
    writeAction: false
  },
  multiShops: {
    label: 'Gestion multi-boutiques (jusqu’à 5)',
    requiredPlan: 'business',
    writeAction: true
  },
  roleDelegation: {
    label: 'Délégation avancée des droits',
    requiredPlan: 'business',
    writeAction: true
  },
  exportExcelPdf: {
    label: 'Export complet Excel & PDF',
    requiredPlan: 'business',
    writeAction: false // Toujours accessible en mode lecture seule pour récupérer ses données
  },
  priorityWhatsappSupport: {
    label: 'Support WhatsApp prioritaire',
    requiredPlan: 'business',
    writeAction: false
  }
};

const RESOURCE_META = {
  products: {
    label: 'produits',
    requiredPlan: 'pro'
  },
  shops: {
    label: 'boutiques',
    requiredPlan: 'business'
  },
  users: {
    label: 'utilisateurs',
    requiredPlan: 'pro'
  }
};

/**
 * Pendant l'essai gratuit de 30 jours, toutes les fonctionnalités du plan Business sont ouvertes.
 */
export function getEffectivePlanId(subscription) {
  if (!subscription || subscription.state === 'essai') {
    return 'business';
  }
  return getPlanConfig(subscription.plan).id;
}

/**
 * Détermine si les écritures et l'accès aux pages métier sont bloqués (abonnement expiré, aucune période de grâce).
 */
export function isReadOnlySubscription(subscription) {
  return (
    subscription?.state === 'lecture_seule' ||
    subscription?.state === 'grace' ||
    Boolean(subscription?.readOnly)
  );
}

/**
 * Helper central : vérifie si une fonctionnalité est autorisée pour l'abonnement actif.
 */
export function canUse(subscription, feature) {
  const meta = FEATURE_META[feature] || { label: feature, requiredPlan: 'pro', writeAction: false };
  const readOnly = isReadOnlySubscription(subscription);

  // En mode lecture seule : la consultation et l'export restent autorisés, les actions d'écriture sont bloquées.
  if (readOnly) {
    if (feature === 'exportExcelPdf') {
      return {
        allowed: true,
        requiredPlan: 'business',
        reason: null
      };
    }
    if (meta.writeAction || ['unlimitedSales', 'dailyClosure', 'multiShops', 'roleDelegation'].includes(feature)) {
      return {
        allowed: false,
        readOnlyBlocked: true,
        requiredPlan: getEffectivePlanId(subscription),
        reason: 'Mode lecture seule actif : renouvelez votre abonnement pour enregistrer de nouvelles opérations.'
      };
    }
  }

  const effectivePlan = PLANS[getEffectivePlanId(subscription)] || PLANS.business;
  const allowed = Boolean(effectivePlan.features?.[feature]);

  if (allowed) {
    return { allowed: true, requiredPlan: effectivePlan.id, reason: null };
  }

  const targetPlan = PLANS[meta.requiredPlan] || PLANS.pro;
  return {
    allowed: false,
    requiredPlan: targetPlan.id,
    reason: `${meta.label} nécessite le plan ${targetPlan.name} (${targetPlan.monthlyPrice.toLocaleString('fr-FR')} FCFA/mois).`
  };
}

/**
 * Helper central : vérifie si une ressource respecte la limite du plan actif.
 */
export function checkLimit(subscription, resource, currentCount) {
  const count = Number(currentCount || 0);
  const readOnly = isReadOnlySubscription(subscription);

  if (readOnly) {
    return {
      allowed: false,
      readOnlyBlocked: true,
      limit: null,
      current: count,
      requiredPlan: getEffectivePlanId(subscription),
      reason: 'Mode lecture seule actif : renouvelez votre abonnement pour ajouter ou modifier des éléments.'
    };
  }

  const effectivePlan = PLANS[getEffectivePlanId(subscription)] || PLANS.business;
  const limit = effectivePlan.limits?.[resource];

  if (limit === null || limit === undefined) {
    return {
      allowed: true,
      limit: null,
      current: count,
      requiredPlan: effectivePlan.id,
      reason: null
    };
  }

  if (count < limit) {
    return {
      allowed: true,
      limit,
      current: count,
      requiredPlan: effectivePlan.id,
      reason: null
    };
  }

  const nextPlanId = effectivePlan.id === 'starter' ? 'pro' : 'business';
  const nextPlan = PLANS[nextPlanId];
  const resLabel = RESOURCE_META[resource]?.label || resource;

  return {
    allowed: false,
    limit,
    current: count,
    requiredPlan: nextPlan.id,
    reason: `Limite atteinte (${count}/${limit} ${resLabel} pour le plan ${effectivePlan.name}). Passez au plan ${nextPlan.name} pour continuer.`
  };
}

/**
 * Vérifie si un passage vers un plan inférieur respecte déjà les limites de ce plan.
 */
export function validatePlanDowngrade(targetPlanId, currentUsage = {}) {
  const targetPlan = getPlanConfig(targetPlanId);
  const productsCount = Number(currentUsage.products || 0);
  const shopsCount = Number(currentUsage.shops || 1);
  const usersCount = Number(currentUsage.users || 1);

  const violations = [];

  if (targetPlan.limits.products !== null && productsCount > targetPlan.limits.products) {
    violations.push(
      `Vous avez ${productsCount} produits alors que le plan ${targetPlan.name} est limité à ${targetPlan.limits.products}.`
    );
  }
  if (targetPlan.limits.shops !== null && shopsCount > targetPlan.limits.shops) {
    violations.push(
      `Vous gérez ${shopsCount} boutiques alors que le plan ${targetPlan.name} est limité à ${targetPlan.limits.shops}.`
    );
  }
  if (targetPlan.limits.users !== null && usersCount > targetPlan.limits.users) {
    violations.push(
      `Votre équipe compte ${usersCount} utilisateurs alors que le plan ${targetPlan.name} est limité à ${targetPlan.limits.users}.`
    );
  }

  return {
    allowed: violations.length === 0,
    violations,
    reason: violations[0] || null
  };
}
