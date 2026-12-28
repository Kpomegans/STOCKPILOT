import posthog from 'posthog-js';

let initialized = false;

/**
 * Initialise PostHog côté client de façon sécurisée.
 * Ne bloque jamais le démarrage de l'application si la clé est absente ou invalide.
 */
export function initPostHog() {
  if (initialized || typeof window === 'undefined') return;

  const token = import.meta.env.VITE_POSTHOG_PROJECT_TOKEN;
  const host = import.meta.env.VITE_POSTHOG_HOST || 'https://us.i.posthog.com';

  if (!token) {
    return;
  }

  try {
    posthog.init(token, {
      api_host: host,
      person_profiles: 'identified_only',
      capture_pageview: true,
      capture_pageleave: true
    });
    initialized = true;
  } catch (err) {
    console.warn('Échec initialisation PostHog :', err);
  }
}

/**
 * Identifie l'utilisateur connecté sans exposer de données sensibles.
 */
export function identifyPostHogUser(user) {
  if (!initialized || !user?.id) return;
  try {
    posthog.identify(user.id, {
      email: user.email || undefined
    });
  } catch {
    // Ignore les erreurs analytics
  }
}

/**
 * Réinitialise l'identité PostHog lors de la déconnexion.
 */
export function resetPostHogUser() {
  if (!initialized) return;
  try {
    posthog.reset();
  } catch {
    // Ignore les erreurs analytics
  }
}

/**
 * Enregistre un événement personnalisé si PostHog est actif.
 */
export function capturePostHogEvent(eventName, properties = {}) {
  if (!initialized || !eventName) return;
  try {
    posthog.capture(eventName, properties);
  } catch {
    // Ignore les erreurs analytics
  }
}
