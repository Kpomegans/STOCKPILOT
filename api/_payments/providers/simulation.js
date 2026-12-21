import crypto from 'node:crypto';

/**
 * Faux fournisseur « simulation » pour tester tout le parcours d'abonnement en développement local.
 * Strictement interdit en production par getPaymentProvider().
 */
export const simulationProvider = {
  name: 'simulation',

  /**
   * @param {{ plan: object, durationMonths: number, amountDecimal: string, amountNumber: number, currency: string, paymentMethod: string, user: object, reference: string, appUrl: string }} params
   * @returns {Promise<{ transactionId: string, sessionId: string, paymentUrl: string, provider: string, status: string }>}
   */
  async createPayment({ reference, appUrl }) {
    const transactionId = `SIM-TX-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const sessionId = `sim_sess_${crypto.randomUUID()}`;
    const base = (appUrl || '').replace(/\/+$/, '');
    const paymentUrl = `${base}/?payment_ref=${encodeURIComponent(reference)}&sim_tx=${encodeURIComponent(transactionId)}`;

    return {
      provider: 'simulation',
      transactionId,
      sessionId,
      paymentUrl,
      status: 'en_attente'
    };
  },

  /**
   * @param {{ transactionId?: string, sessionId?: string, payment?: object, queryOutcome?: string }} params
   */
  async verifyPayment({ transactionId, payment, queryOutcome }) {
    const txId = transactionId || payment?.provider_tx_id || `SIM-TX-${payment?.reference || 'TEST'}`;

    if (queryOutcome === 'echoue') {
      return {
        status: 'echoue',
        transactionId: txId,
        chargedAmount: null,
        netAmount: null,
        currency: payment?.currency || 'XOF'
      };
    }

    if (queryOutcome === 'annule') {
      return {
        status: 'annule',
        transactionId: txId,
        chargedAmount: null,
        netAmount: null,
        currency: payment?.currency || 'XOF'
      };
    }

    if (queryOutcome === 'en_attente') {
      return {
        status: 'en_attente',
        transactionId: txId,
        chargedAmount: null,
        netAmount: null,
        currency: payment?.currency || 'XOF'
      };
    }

    const expected = Number(payment?.expected_amount || 0);
    return {
      status: 'reussi',
      transactionId: txId,
      chargedAmount: expected,
      netAmount: expected,
      currency: payment?.currency || 'XOF'
    };
  },

  async handleWebhook({ rawBody }) {
    const parsed = JSON.parse(rawBody.toString('utf8'));
    const statusMap = {
      'transaction.success': 'reussi',
      'transaction.failed': 'echoue',
      'transaction.cancelled': 'annule'
    };

    return {
      valid: true,
      eventType: parsed?.event || 'transaction.success',
      eventKey: parsed?.data?.id || `sim_${Date.now()}`,
      reference: parsed?.data?.reference || null,
      transactionId: parsed?.data?.id || null,
      status: statusMap[parsed?.event] || 'reussi',
      chargedAmount: parsed?.data?.charged ? Number(parsed.data.charged) : null,
      netAmount: parsed?.data?.net_amount ? Number(parsed.data.net_amount) : null,
      currency: parsed?.data?.currency || 'XOF'
    };
  }
};
