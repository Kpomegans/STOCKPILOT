import { getSupabaseAdmin, verifyUserFromRequest } from '../_payments/supabaseAdmin.js';

/**
 * Vérifie si un utilisateur Supabase est le super administrateur de la plateforme.
 *
 * Le super admin (propriétaire de la plateforme StockPilot) est distinct du
 * propriétaire de boutique (role 'proprietaire'). Deux sources de vérité SÉCURISÉES :
 *  1. app_metadata.is_super_admin === true (modifiable uniquement côté serveur, jamais par le client)
 *  2. Table profiles.is_super_admin === true (protégée par trigger SQL contre l'auto-promotion)
 *
 * @param {object} user - utilisateur retourné par supabase.auth.getUser
 * @returns {Promise<boolean>}
 */
export async function isSuperAdmin(user) {
  if (!user) return false;

  // Source rapide et non falsifiable par le client : app_metadata
  if (user.app_metadata && user.app_metadata.is_super_admin === true) {
    return true;
  }

  // Source de vérité principale : table profiles
  const admin = getSupabaseAdmin();
  if (!admin) return false;

  try {
    const { data, error } = await admin
      .from('profiles')
      .select('is_super_admin')
      .eq('id', user.id)
      .maybeSingle();

    if (error || !data) return false;
    return Boolean(data.is_super_admin);
  } catch {
    return false;
  }
}

/**
 * Extrait l'identifiant de l'utilisateur connecté depuis la requête (JWT Bearer).
 * @param {import('http').IncomingMessage} req
 * @returns {Promise<{ user: object|null, error: string|null }>}
 */
export async function getRequestUser(req) {
  return verifyUserFromRequest(req);
}

/**
 * Middleware/wrapper pour protéger une route API réservée au super administrateur.
 * Retourne 401 si non authentifié, 403 si authentifié mais pas super admin.
 *
 * @param {Function} handler - fonction (req, res) => Promise<void>
 * @returns {Function} handler protégé
 */
export function withAdminAuth(handler) {
  return async function handlerWithAuth(req, res) {
    if (req.method === 'OPTIONS') {
      res.setHeader('Allow', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
      return res.status(204).end();
    }

    const { user, error: authErr } = await getRequestUser(req);
    if (!user) {
      res.setHeader('Content-Type', 'application/json');
      return res.status(401).json({
        success: false,
        error: authErr || 'Authentification requise.'
      });
    }

    const superAdmin = await isSuperAdmin(user);
    if (!superAdmin) {
      res.setHeader('Content-Type', 'application/json');
      return res.status(403).json({
        success: false,
        error: 'Accès réservé au super administrateur de la plateforme.'
      });
    }

    // Attache l'utilisateur admin à la requête pour les handlers suivants
    req.adminUser = user;
    return handler(req, res);
  };
}

/**
 * Enregistre une action du super admin dans le journal d'audit (admin_audit).
 * Écrit côté serveur uniquement (client service role).
 *
 * @param {string} adminUserId - id du super admin qui a agi
 * @param {string|null} targetUserId - id du compte cible (optionnel)
 * @param {string} action - libellé de l'action (ex: 'prolonger_essai', 'envoyer_rappel')
 * @param {object} details - détails de l'action (ancienne/nouvelle valeur, ressource)
 * @returns {Promise<{ ok: boolean, id?: string, error?: string }>}
 */
export async function logAdminAction(adminUserId, targetUserId, action, details = {}) {
  const admin = getSupabaseAdmin();
  if (!admin) {
    return { ok: false, error: 'Base de données non configurée côté serveur.' };
  }

  try {
    const { data, error } = await admin
      .rpc('log_admin_action', {
        p_admin_user_id: adminUserId,
        p_target_user_id: targetUserId || null,
        p_action: action,
        p_details: details
      });

    if (error) {
      return { ok: false, error: error.message };
    }

    return { ok: true, id: data };
  } catch (err) {
    return { ok: false, error: err.message || 'Erreur lors de la journalisation de l action admin.' };
  }
}
