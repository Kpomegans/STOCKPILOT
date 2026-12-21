import { computePlanPricing } from '../../plans.config.js';
import { activateSubscription, getPaymentProvider, logPaymentStep } from '../_payments/index.js';
import { getSupabaseAdmin, verifyUserFromRequest } from '../_payments/supabaseAdmin.js';

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    return res.status(405).json({ success: false, error: 'Méthode non autorisée.' });
  }

  try {
    const { user, error: authErr } = await verifyUserFromRequest(req);
    if (!user) {
      return res.status(401).json({ success: false, error: authErr || 'Session invalide.' });
    }

    const reference = String(req.query?.ref || '').trim();
    const fallbackSessionId = String(req.query?.sessionId || '').trim();
    const fallbackTxId = String(req.query?.transactionId || '').trim();
    const fallbackPlan = String(req.query?.plan || '').trim();
    const fallbackMonths = Number(req.query?.durationMonths || 1);
    const fallbackMethod = String(req.query?.paymentMethod || 'Mobile Money').trim();
    const simOutcome = String(req.query?.simOutcome || '').trim();

    if (!reference) {
      return res.status(400).json({ success: false, error: 'Référence de paiement requise.' });
    }

    const provider = getPaymentProvider();
    const admin = getSupabaseAdmin();

    let payment = null;
    if (admin) {
      const { data: row, error: fetchErr } = await admin
        .from('payments')
        .select('*')
        .eq('reference', reference)
        .maybeSingle();

      if (fetchErr) {
        return res.status(500).json({
          success: false,
          error: 'Erreur lors de la lecture du paiement.'
        });
      }

      if (!row) {
        return res.status(404).json({
          success: false,
          error: 'Transaction introuvable.'
        });
      }

      // Contrôle strict d'appartenance à l'utilisateur connecté
      if (row.user_id !== user.id) {
        return res.status(403).json({
          success: false,
          error: 'Accès refusé à cette transaction.'
        });
      }

      payment = row;
    } else {
      const pricing = computePlanPricing(fallbackPlan || 'starter', fallbackMonths || 1);
      payment = {
        reference,
        provider: provider.name,
        provider_session_id: fallbackSessionId || null,
        provider_tx_id: fallbackTxId || null,
        user_id: user.id,
        company_name: user.user_metadata?.company_name?.trim() || 'Ma Boutique',
        plan: pricing.plan.id,
        duration_months: pricing.durationMonths,
        payment_method: fallbackMethod,
        expected_amount: pricing.amountNumber,
        currency: pricing.currency,
        status: 'en_attente'
      };
    }

    // Si déjà confirmé réussi en base, retourner directement sans ré-activer
    if (payment.status === 'reussi') {
      return res.status(200).json({
        success: true,
        status: 'reussi',
        message: 'Paiement reçu, votre abonnement est actif.',
        payment: {
          reference: payment.reference,
          plan: payment.plan,
          durationMonths: payment.duration_months,
          paymentMethod: payment.payment_method || 'Mobile Money',
          amount: Number(payment.expected_amount),
          currency: payment.currency,
          paidAt: payment.paid_at || payment.verified_at || payment.updated_at
        }
      });
    }

    const verification = await provider.verifyPayment({
      transactionId: payment.provider_tx_id,
      sessionId: payment.provider_session_id,
      payment,
      queryOutcome: simOutcome
    });

    logPaymentStep('payment_verified', {
      reference: payment.reference,
      status: verification.status,
      plan: payment.plan,
      durationMonths: payment.duration_months,
      paymentMethod: payment.payment_method,
      provider: provider.name
    });

    if (verification.status === 'reussi') {
      const activation = await activateSubscription(admin, { payment, verification });
      if (!activation.ok) {
        return res.status(422).json({
          success: false,
          status: 'en_attente',
          error: 'Le montant ou la devise confirmés ne correspondent pas au plan choisi.'
        });
      }

      return res.status(200).json({
        success: true,
        status: 'reussi',
        message: 'Paiement reçu, votre abonnement est maintenant actif.',
        activation,
        payment: {
          reference: payment.reference,
          plan: payment.plan,
          durationMonths: payment.duration_months,
          paymentMethod: payment.payment_method || 'Mobile Money',
          amount: Number(payment.expected_amount),
          currency: payment.currency,
          paidAt: new Date().toISOString()
        }
      });
    }

    if (admin && ['echoue', 'annule', 'expire'].includes(verification.status)) {
      await admin
        .from('payments')
        .update({
          status: verification.status,
          provider_tx_id: verification.transactionId || payment.provider_tx_id,
          verified_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        })
        .eq('id', payment.id)
        .eq('status', 'en_attente');
    }

    const statusMessages = {
      en_attente: 'Paiement en cours de vérification, cela peut prendre quelques instants.',
      echoue: 'Paiement non abouti, vous n’avez pas été débité.',
      annule: 'Paiement annulé, vous n’avez pas été débité.',
      expire: 'La session de paiement a expiré, vous n’avez pas été débité.'
    };

    return res.status(200).json({
      success: true,
      status: verification.status,
      message: statusMessages[verification.status] || statusMessages.en_attente,
      payment: {
        reference: payment.reference,
        plan: payment.plan,
        durationMonths: payment.duration_months,
        paymentMethod: payment.payment_method || 'Mobile Money',
        amount: Number(payment.expected_amount),
        currency: payment.currency
      }
    });
  } catch (err) {
    return res.status(err.statusCode || 500).json({
      success: false,
      error: err.message || 'Impossible de vérifier le paiement pour le moment.'
    });
  }
}
