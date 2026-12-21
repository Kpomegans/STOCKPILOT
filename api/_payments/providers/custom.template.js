/**
 * MODÈLE VIDE POUR BRANCHER UNE NOUVELLE API DE PAIEMENT PERSONNALISÉE
 *
 * Variables d'environnement à renseigner côté serveur (.env.local / Vercel) :
 * - PAYMENT_PROVIDER=reel
 * - PAYMENT_API_URL=https://votre-api-de-paiement.exemple/v1
 * - PAYMENT_API_KEY=votre_cle_secrete_serveur
 * - PAYMENT_WEBHOOK_SECRET=votre_secret_webhook_serveur
 * - APP_URL=https://stock-pilot-six-sand.vercel.app
 *
 * Pour activer ce fichier :
 * 1. Implémentez les 3 méthodes ci-dessous : createPayment, verifyPayment, handleWebhook.
 * 2. Importez `customProvider` dans `api/_payments/index.js` à la place de `gatewayProvider`.
 * 3. N'exposez JAMAIS `PAYMENT_API_KEY` ni aucun nom d'opérateur ou de prestataire dans les réponses client.
 */

export const customProvider = {
  name: 'reel',

  /**
   * Crée une transaction côté serveur auprès de votre API.
   * @param {object} params
   * @param {object} params.plan - Plan choisi (depuis plans.config.js)
   * @param {number} params.durationMonths - Durée en mois (1, 3, 12)
   * @param {string} params.amountDecimal - Montant exact calculé côté serveur (ex: "5000.00")
   * @param {number} params.amountNumber - Montant entier en FCFA
   * @param {string} params.currency - Devise ("XOF")
   * @param {string} params.paymentMethod - Moyen générique ("Mobile Money" | "Carte bancaire" | "Autre moyen de paiement")
   * @param {object} params.user - Utilisateur Supabase authentifié
   * @param {string} params.reference - Référence unique générée par StockPilot
   * @param {string} params.returnUrl - URL de retour vers StockPilot
   * @param {string} params.webhookUrl - URL de notification webhook côté serveur
   * @returns {Promise<{ transactionId: string, sessionId?: string, paymentUrl: string, provider: 'reel', status: 'en_attente' }>}
   */
  async createPayment(params) {
    void params;
    throw new Error('Fournisseur de paiement personnalisé non encore implémenté.');
  },

  /**
   * Vérifie le statut réel d'une transaction auprès de votre API.
   * @param {object} params
   * @param {string} params.transactionId - Identifiant de transaction renvoyé par createPayment
   * @param {object} params.payment - Enregistrement en base
   * @returns {Promise<{ status: 'reussi'|'echoue'|'en_attente'|'annule'|'expire', transactionId: string, chargedAmount?: number, netAmount?: number, currency: string }>}
   */
  async verifyPayment(params) {
    void params;
    throw new Error('Vérification personnalisée non encore implémentée.');
  },

  /**
   * Vérifie l'authenticité de la notification webhook et normalise l'événement.
   * @param {object} params
   * @param {Buffer} params.rawBody - Corps brut reçu (ne pas re-sérialiser avant de vérifier la signature)
   * @param {object} params.headers - En-têtes HTTP de la requête
   * @returns {Promise<{ valid: boolean, statusCode?: number, error?: string, eventType?: string, eventKey?: string, reference?: string, transactionId?: string, status?: string, chargedAmount?: number, netAmount?: number, currency?: string }>}
   */
  async handleWebhook(params) {
    void params;
    return { valid: false, statusCode: 501, error: 'Webhook personnalisé non encore implémenté.' };
  }
};
