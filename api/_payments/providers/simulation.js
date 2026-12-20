import crypto from 'node:crypto';

/**
 * Fournisseur de simulation — strictement réservé au développement local.
 */
export const simulationProvider = {
  name: 'simulation',

  async createPayment({ reference, amountDecimal, currency, appUrl }) {
    const simSessionId = `sim_${crypto.randomUUID()}`;
    const base = (appUrl || '').replace(/\/+$/, '');
    const checkoutUrl = `${base}/?payment_ref=${encodeURIComponent(reference)}&sim_session=${encodeURIComponent(simSessionId)}`;

    return {
      provider: 'simulation',
      providerSessionId: simSessionId,
      providerTxId: null,
      checkoutUrl,
      status: 'en_attente',
      amountDecimal,
      currency
    };
  },

  async verifyPayment({ payment, queryOutcome }) {
    if (queryOutcome === 'echoue') {
      return {
        status: 'echoue',
        providerTxId: payment?.provider_tx_id || `sim_tx_${payment?.reference || 'fail'}`,
        chargedAmount: null,
        netAmount: null,
        currency: payment?.currency || 'XOF'
      };
    }
    if (queryOutcome === 'annule') {
      return {
        status: 'annule',
        providerTxId: payment?.provider_tx_id || null,
        chargedAmount: null,
        netAmount: null,
        currency: payment?.currency || 'XOF'
      };
    }
    if (queryOutcome === 'en_attente') {
      return {
        status: 'en_attente',
        providerTxId: payment?.provider_tx_id || null,
        chargedAmount: null,
        netAmount: null,
        currency: payment?.currency || 'XOF'
      };
    }

    const expected = Number(payment?.expected_amount || 0);
    return {
      status: 'reussi',
      providerTxId: payment?.provider_tx_id || `sim_tx_${payment?.reference || crypto.randomUUID()}`,
      chargedAmount: expected,
      netAmount: expected,
      currency: payment?.currency || 'XOF'
    };
  },

  async handleWebhook({ rawBody }) {
    const parsed = JSON.parse(rawBody.toString('utf8'));
    return {
      valid: true,
      eventType: parsed?.event || 'transaction.success',
      eventKey: parsed?.data?.id || `sim_${Date.now()}`,
      reference: parsed?.data?.reference || null,
      providerSessionId: parsed?.data?.checkout_session_id || null,
      providerTxId: parsed?.data?.id || null,
      status: parsed?.event === 'transaction.failed' ? 'echoue' : 'reussi',
      chargedAmount: parsed?.data?.charged ? Number(parsed.data.charged) : null,
      netAmount: parsed?.data?.net_amount ? Number(parsed.data.net_amount) : null,
      currency: parsed?.data?.currency || 'XOF'
    };
  }
};
