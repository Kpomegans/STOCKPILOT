import crypto from 'node:crypto';

export const SASPAY_BASE_URL = 'https://api.saspay.me/api/v1';

const ERROR_MESSAGES = {
  400: 'Requête invalide (champ manquant ou mal formé).',
  401: 'Clé API SasPay absente, invalide ou expirée.',
  403: 'Accès refusé par SasPay (compte suspendu, ressource non rattachée ou IP non whitelistée).',
  404: 'Ressource SasPay introuvable.',
  409: "Conflit d'idempotence ou opération déjà en cours.",
  410: 'Lien ou session de paiement expiré.',
  422: 'Opération impossible en l’état (solde insuffisant, devise/pays incompatibles ou OTP requis).',
  429: 'Limite de requêtes SasPay atteinte. Veuillez patienter avant de réessayer.'
};

/**
 * Formate un montant en chaîne décimale stricte ("2500.00") pour l'API SasPay.
 */
export function formatDecimalAmount(value) {
  const num = typeof value === 'string' ? Number(value.trim()) : Number(value);
  if (!Number.isFinite(num) || num <= 0) {
    throw new Error('Montant invalide : doit être un nombre positif.');
  }
  return num.toFixed(2);
}

/**
 * Récupère l'Idempotency-Key fournie par le client ou en génère une nouvelle.
 */
export function resolveIdempotencyKey(req) {
  const headerKey = req.headers['idempotency-key'] || req.headers['x-idempotency-key'];
  if (typeof headerKey === 'string' && headerKey.trim()) {
    return headerKey.trim();
  }
  if (typeof req.body?.idempotencyKey === 'string' && req.body.idempotencyKey.trim()) {
    return req.body.idempotencyKey.trim();
  }
  return crypto.randomUUID();
}

/**
 * Effectue un appel authentifié vers l'API SasPay côté serveur uniquement.
 */
export async function saspayRequest(path, { method = 'GET', body, idempotencyKey, requireAuth = true } = {}) {
  const apiKey = process.env.SASPAY_API_KEY?.trim();
  if (requireAuth && !apiKey) {
    return {
      ok: false,
      status: 500,
      payload: {
        success: false,
        error: {
          code: 'saspay_not_configured',
          message: 'SASPAY_API_KEY est manquante dans les variables d’environnement serveur.'
        }
      }
    };
  }

  const headers = {
    Accept: 'application/json'
  };

  if (requireAuth) {
    headers.Authorization = `Bearer ${apiKey}`;
  }
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (idempotencyKey) {
    headers['Idempotency-Key'] = idempotencyKey;
  }

  const response = await fetch(`${SASPAY_BASE_URL}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });

  const text = await response.text();
  let parsed;
  try {
    parsed = text ? JSON.parse(text) : {};
  } catch {
    parsed = { raw: text };
  }

  if (!response.ok) {
    return {
      ok: false,
      status: response.status,
      payload: {
        success: false,
        code: response.status,
        error: parsed?.error || {
          code: `http_${response.status}`,
          message: ERROR_MESSAGES[response.status] || 'Erreur lors de la communication avec SasPay.',
          details: parsed
        }
      }
    };
  }

  return {
    ok: true,
    status: response.status,
    payload: parsed
  };
}

/**
 * Lit le corps JSON de la requête Vercel si nécessaire.
 */
export function parseJsonBody(req) {
  if (!req.body) return {};
  if (typeof req.body === 'string') {
    return JSON.parse(req.body);
  }
  return req.body;
}
