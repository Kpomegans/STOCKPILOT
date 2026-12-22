/**
 * Enregistre un événement plateforme dans admin_events (côté serveur uniquement).
 * Utilisé par les flux existants : création de compte, paiement, activation abonnement.
 *
 * @param {object} admin - client Supabase service role
 * @param {string} type - type d'événement (inscription, paiement, abonnement, etc.)
 * @param {string} eventKey - clé unique (user_id, reference, etc.)
 * @param {string|null} accountId - id du compte concerné (user_id ou company_id)
 * @param {string} accountType - 'user' | 'company' | 'subscription'
 * @param {object} detail - données associées (montant, plan, moyen, etc.)
 * @param {string} severity - 'info' | 'warning' | 'error' | 'critical'
 * @returns {Promise<{ ok: boolean, id?: string, error?: string }>}
 */
export async function logAdminEvent(admin, { type, eventKey, accountId, accountType = 'user', detail = {}, severity = 'info' }) {
  if (!admin) {
    return { ok: false, error: 'Base de données non configurée côté serveur.' };
  }

  try {
    const { data, error } = await admin.rpc('log_admin_event', {
      p_type: type,
      p_event_key: eventKey,
      p_account_id: accountId || null,
      p_account_type: accountType,
      p_detail: detail,
      p_severity: severity
    });

    if (error) {
      return { ok: false, error: error.message };
    }

    return { ok: true, id: data };
  } catch (err) {
    return { ok: false, error: err.message || 'Erreur lors de l enregistrement de l evenement admin.' };
  }
}
