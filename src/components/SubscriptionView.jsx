import React, { useState, useEffect, useRef } from 'react';
import {
  Crown,
  CheckCircle2,
  Clock,
  AlertTriangle,
  ShieldCheck,
  RefreshCw,
  ArrowLeft,
  Share2,
  Copy,
  Smartphone,
  CreditCard,
  Lock
} from 'lucide-react';
import {
  SUBSCRIPTION_PLANS,
  SUBSCRIPTION_DURATIONS,
  getPlanById,
  getDurationByMonths,
  computePlanDisplayTotal,
  formatDateFr
} from '../lib/subscriptionPlans';

const fmt = (n) => Number(n || 0).toLocaleString('fr-FR');

const STATUS_BADGES = {
  reussi: { label: 'Réussi', bg: 'rgba(16, 185, 129, 0.14)', color: '#059669' },
  en_attente: { label: 'En attente', bg: 'rgba(245, 158, 11, 0.16)', color: '#d97706' },
  echoue: { label: 'Échoué', bg: 'rgba(239, 68, 68, 0.14)', color: '#dc2626' },
  annule: { label: 'Annulé', bg: 'rgba(107, 114, 128, 0.16)', color: '#4b5563' },
  expire: { label: 'Expiré', bg: 'rgba(239, 68, 68, 0.12)', color: '#b91c1c' }
};

export default function SubscriptionView({
  session,
  companyName,
  subscription,
  payments,
  initialPlan = null,
  pendingReturnRef,
  onClearPendingReturnRef,
  onSubscriptionUpdated,
  notify
}) {
  const userId = session?.user?.id || 'guest';
  const pendingStorageKey = `sp_u_${userId}_pending_payment`;

  // Étapes internes : 'plans' | 'summary' | 'result'
  const [step, setStep] = useState(initialPlan ? 'summary' : 'plans');
  const [selectedPlan, setSelectedPlan] = useState(
    initialPlan ||
      (subscription?.plan && ['starter', 'pro', 'business'].includes(subscription.plan)
        ? subscription.plan
        : 'pro')
  );
  const [selectedMonths, setSelectedMonths] = useState(1);
  const [phoneInput, setPhoneInput] = useState(session?.user?.user_metadata?.phone || '');
  const [creatingPayment, setCreatingPayment] = useState(false);
  const [payError, setPayError] = useState('');

  // État vérification / résultat
  const [verifying, setVerifying] = useState(false);
  const [activePayment, setActivePayment] = useState(null);
  const [verifyResult, setVerifyResult] = useState(null);
  const [pollingElapsedSec, setPollingElapsedSec] = useState(0);
  const pollingTimerRef = useRef(null);

  const stopPolling = () => {
    if (pollingTimerRef.current) {
      clearInterval(pollingTimerRef.current);
      pollingTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => stopPolling();
  }, []);

  const readSavedPendingPayment = () => {
    try {
      const raw = localStorage.getItem(pendingStorageKey);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  };

  const savePendingPayment = (paymentObj) => {
    try {
      if (paymentObj) {
        localStorage.setItem(pendingStorageKey, JSON.stringify(paymentObj));
      } else {
        localStorage.removeItem(pendingStorageKey);
      }
    } catch {}
  };

  const verifyTransactionOnce = async (paymentRefObj, simOutcome = '') => {
    if (!paymentRefObj?.reference || !session?.access_token) return null;

    setVerifying(true);
    try {
      const params = new URLSearchParams({
        ref: paymentRefObj.reference
      });
      if (paymentRefObj.sessionId) params.set('sessionId', paymentRefObj.sessionId);
      if (paymentRefObj.plan) params.set('plan', paymentRefObj.plan);
      if (paymentRefObj.durationMonths) params.set('durationMonths', String(paymentRefObj.durationMonths));
      if (simOutcome) params.set('simOutcome', simOutcome);

      const res = await fetch(`/api/payments/verify?${params.toString()}`, {
        headers: {
          Authorization: `Bearer ${session.access_token}`
        }
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success) {
        const errMsg = data?.error || 'Impossible de vérifier le paiement pour le moment.';
        setVerifyResult({
          status: 'en_attente',
          message: errMsg,
          payment: paymentRefObj
        });
        return { status: 'en_attente', error: errMsg };
      }

      const nextResult = {
        status: data.status,
        message: data.message,
        activation: data.activation || null,
        payment: data.payment || paymentRefObj
      };
      setVerifyResult(nextResult);

      if (data.status === 'reussi') {
        savePendingPayment(null);
        stopPolling();
        if (onSubscriptionUpdated) {
          await onSubscriptionUpdated(nextResult);
        }
      } else if (['echoue', 'annule', 'expire'].includes(data.status)) {
        savePendingPayment(null);
        stopPolling();
      }

      return nextResult;
    } catch {
      const netErr = 'Connexion interrompue pendant la vérification. Réessayez dans un instant.';
      setVerifyResult({
        status: 'en_attente',
        message: netErr,
        payment: paymentRefObj
      });
      return { status: 'en_attente' };
    } finally {
      setVerifying(false);
    }
  };

  const startAutoPolling = (paymentRefObj) => {
    stopPolling();
    setPollingElapsedSec(0);

    let elapsed = 0;
    pollingTimerRef.current = setInterval(async () => {
      elapsed += 3;
      setPollingElapsedSec(elapsed);

      if (elapsed > 60) {
        stopPolling();
        return;
      }

      const res = await verifyTransactionOnce(paymentRefObj);
      if (res && res.status !== 'en_attente') {
        stopPolling();
      }
    }, 3000);
  };

  // Reprise automatique au retour de redirection ou si l'app avait été fermée pendant le paiement
  useEffect(() => {
    const saved = readSavedPendingPayment();
    const targetRef = pendingReturnRef || saved?.reference;
    if (!targetRef || !session?.access_token) return;

    const targetObj = saved && saved.reference === targetRef
      ? saved
      : { reference: targetRef, plan: selectedPlan, durationMonths: selectedMonths };

    setActivePayment(targetObj);
    setStep('result');
    setVerifyResult({
      status: 'en_attente',
      message: 'Vérification de votre paiement…',
      payment: targetObj
    });

    verifyTransactionOnce(targetObj).then((res) => {
      if (res && res.status === 'en_attente') {
        startAutoPolling(targetObj);
      }
    });

    if (pendingReturnRef && onClearPendingReturnRef) {
      onClearPendingReturnRef();
    }
  }, [pendingReturnRef, session?.access_token]);

  const handleChoosePlan = (planId) => {
    setSelectedPlan(planId);
    setPayError('');
    setStep('summary');
  };

  const handleStartPayment = async () => {
    if (creatingPayment) return;
    setPayError('');
    setCreatingPayment(true);

    try {
      const res = await fetch('/api/payments/create', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session?.access_token || ''}`
        },
        body: JSON.stringify({
          plan: selectedPlan,
          durationMonths: selectedMonths,
          phone: phoneInput.trim()
        })
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success || !data.payment) {
        setPayError(data?.error || 'Impossible de lancer le paiement sécurisé pour le moment.');
        return;
      }

      const paymentObj = data.payment;
      savePendingPayment(paymentObj);
      setActivePayment(paymentObj);

      // Si mode simulation local uniquement, rester sur l'écran résultat avec boutons de test
      if (paymentObj.provider === 'simulation') {
        setStep('result');
        setVerifyResult({
          status: 'en_attente',
          message: 'Mode test local actif : choisissez un scénario de test ci-dessous.',
          payment: paymentObj
        });
        return;
      }

      // Redirection vers la page de paiement sécurisée dans le même onglet
      if (paymentObj.checkoutUrl) {
        window.location.assign(paymentObj.checkoutUrl);
      } else {
        setPayError('Lien de paiement sécurisé indisponible.');
      }
    } catch {
      setPayError('Impossible de joindre le serveur de paiement. Vérifiez votre connexion.');
    } finally {
      setCreatingPayment(false);
    }
  };

  const buildReceiptText = (p) => {
    const planInfo = getPlanById(p.plan);
    const durInfo = getDurationByMonths(p.duration_months || p.durationMonths || 1);
    const paidDate = formatDateFr(p.paid_at || p.paidAt || p.created_at || new Date().toISOString());
    return [
      `*REÇU D'ABONNEMENT STOCKPILOT*`,
      `Entreprise : ${companyName}`,
      `Formule : ${planInfo.name} (${durInfo.label})`,
      `Montant payé : ${fmt(p.expected_amount || p.amount)} FCFA`,
      `Moyen : Paiement sécurisé Mobile Money`,
      `Référence : ${p.reference}`,
      `Date : ${paidDate}`,
      `Statut : Paiement reçu ✓`
    ].join('\n');
  };

  const handleShareWhatsApp = (p) => {
    const text = buildReceiptText(p);
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
  };

  const handleCopyReceipt = async (p) => {
    try {
      await navigator.clipboard.writeText(buildReceiptText(p));
      if (notify) notify('Reçu copié dans le presse-papiers ✓');
    } catch {
      if (notify) notify('Impossible de copier automatiquement le reçu');
    }
  };

  const activePlanObj = getPlanById(selectedPlan);
  const activeDurationObj = getDurationByMonths(selectedMonths);
  const computedTotal = computePlanDisplayTotal(selectedPlan, selectedMonths);
  const currentSubRank = getPlanById(subscription?.plan)?.rank || 0;

  const stateBannerConfig = {
    essai: {
      title: `Essai gratuit actif · ${subscription?.daysRemaining ?? 30} jour(s) restant(s)`,
      desc: `Profitez librement de toutes les fonctionnalités jusqu'au ${formatDateFr(subscription?.endsAt)}. Choisissez une formule ci-dessous avant la fin de l'essai.`,
      bg: 'rgba(16, 185, 129, 0.08)',
      border: 'rgba(16, 185, 129, 0.35)',
      color: '#059669'
    },
    actif: {
      title: `Abonnement ${subscription?.planName || ''} actif`,
      desc: `Valide jusqu'au ${formatDateFr(subscription?.endsAt)} (${subscription?.daysRemaining ?? 0} jour(s) restant(s)). Un renouvellement prolonge automatiquement cette date.`,
      bg: 'rgba(59, 130, 246, 0.08)',
      border: 'rgba(59, 130, 246, 0.35)',
      color: 'var(--blue)'
    },
    grace: {
      title: `Période de grâce · ${subscription?.daysRemaining ?? 0} jour(s) restant(s)`,
      desc: `Votre période a expiré le ${formatDateFr(subscription?.endsAt)}. Réglez votre abonnement avant le ${formatDateFr(subscription?.graceUntil)} pour éviter le passage en lecture seule.`,
      bg: 'rgba(245, 158, 11, 0.1)',
      border: 'rgba(245, 158, 11, 0.45)',
      color: '#d97706'
    },
    lecture_seule: {
      title: 'Abonnement expiré · Mode lecture seule actif',
      desc: 'Vos données restent conservées en sécurité, mais les nouvelles ventes et modifications de stock sont bloquées jusqu’au renouvellement.',
      bg: 'rgba(239, 68, 68, 0.09)',
      border: 'rgba(239, 68, 68, 0.45)',
      color: '#dc2626'
    }
  }[subscription?.state || 'essai'];

  return (
    <main className="fullwidth-layout">
      {/* 1. MON ABONNEMENT : CARTE STATUT */}
      <div
        className="card"
        style={{
          background: stateBannerConfig.bg,
          border: `1.5px solid ${stateBannerConfig.border}`
        }}
      >
        <div className="row" style={{ flexWrap: 'wrap', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span
              className="av"
              style={{ background: stateBannerConfig.color, color: '#fff', width: 42, height: 42 }}
            >
              {subscription?.state === 'lecture_seule' ? <Lock size={20} /> : <Crown size={20} />}
            </span>
            <div>
              <h2 style={{ margin: 0, color: stateBannerConfig.color, fontSize: 17 }}>
                {stateBannerConfig.title}
              </h2>
              <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--ink)', lineHeight: 1.5 }}>
                {stateBannerConfig.desc}
              </p>
            </div>
          </div>
          {step !== 'plans' && (
            <button
              type="button"
              className="qb"
              onClick={() => {
                stopPolling();
                setStep('plans');
              }}
              style={{ display: 'flex', alignItems: 'center', gap: 6 }}
            >
              <ArrowLeft size={15} />
              <span>Voir tous les plans</span>
            </button>
          )}
        </div>
      </div>

      {/* 2. ÉTAPE A : CHOIX DU PLAN ET DE LA DURÉE */}
      {step === 'plans' && (
        <>
          <div className="card" style={{ marginTop: 14 }}>
            <div className="row" style={{ flexWrap: 'wrap', gap: 10 }}>
              <div>
                <h2 style={{ margin: 0 }}>Formules d'abonnement StockPilot</h2>
                <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--mute)' }}>
                  Entreprise : <b>{companyName}</b> · Paiement Mobile Money sécurisé en FCFA
                </p>
              </div>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {SUBSCRIPTION_DURATIONS.map((d) => {
                  const active = selectedMonths === d.months;
                  return (
                    <button
                      key={d.months}
                      type="button"
                      className="qb"
                      onClick={() => setSelectedMonths(d.months)}
                      style={{
                        background: active ? 'var(--blue)' : 'var(--bg)',
                        color: active ? '#fff' : 'var(--ink)',
                        padding: '8px 12px',
                        fontSize: 12
                      }}
                    >
                      {d.label}
                      {d.months === 12 ? ' · -17 %' : ''}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="sub-plans-grid" style={{ marginTop: 16 }}>
              {SUBSCRIPTION_PLANS.map((plan) => {
                const total = computePlanDisplayTotal(plan.id, selectedMonths);
                const isCurrentActive =
                  subscription?.state === 'actif' && subscription?.plan === plan.id;
                const isUpgrade =
                  subscription?.state === 'actif' && plan.rank > currentSubRank;

                let ctaLabel = `Choisir ${plan.name}`;
                if (isCurrentActive) ctaLabel = `Renouveler ${plan.name}`;
                else if (isUpgrade) ctaLabel = `Passer au plan ${plan.name}`;

                return (
                  <div
                    key={plan.id}
                    className={`sub-plan-card ${plan.badge ? 'recommended' : ''}`}
                  >
                    {plan.badge && (
                      <span className="sub-plan-badge">{plan.badge}</span>
                    )}
                    <div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                        <h3 style={{ margin: 0, fontSize: 18 }}>{plan.name}</h3>
                        {isCurrentActive && (
                          <span className="tag ok" style={{ fontSize: 11 }}>Actif</span>
                        )}
                      </div>
                      <p style={{ margin: '4px 0 12px', fontSize: 12, color: 'var(--mute)' }}>
                        {plan.target}
                      </p>

                      <div className="sub-plan-price">
                        <b>{fmt(total)} FCFA</b>
                        <span>
                          / {selectedMonths === 1 ? 'mois' : `${selectedMonths} mois`}
                        </span>
                      </div>
                      <p style={{ margin: '2px 0 14px', fontSize: 11, color: 'var(--mute)' }}>
                        {selectedMonths === 12
                          ? `${fmt(plan.monthlyPrice)} FCFA/mois · 2 mois offerts`
                          : `Soit ${fmt(plan.monthlyPrice)} FCFA / mois`}
                      </p>

                      <ul className="sub-plan-features">
                        {plan.features.map((feat, idx) => (
                          <li key={idx}>
                            <CheckCircle2 size={15} style={{ color: '#059669', flexShrink: 0 }} />
                            <span>{feat}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <button
                      type="button"
                      className="cta"
                      onClick={() => handleChoosePlan(plan.id)}
                      style={{
                        marginTop: 16,
                        background: plan.badge
                          ? 'linear-gradient(135deg, #054a29, #097341)'
                          : 'var(--blue)'
                      }}
                    >
                      {ctaLabel}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}

      {/* 3. ÉTAPE B : RÉCAPITULATIF & BOUTON PAYER */}
      {step === 'summary' && (
        <div className="card" style={{ marginTop: 14, maxWidth: 560 }}>
          <div className="row" style={{ marginBottom: 12 }}>
            <h2 style={{ margin: 0 }}>Récapitulatif de votre abonnement</h2>
            <button
              type="button"
              className="qb"
              onClick={() => setStep('plans')}
            >
              Modifier
            </button>
          </div>

          <div className="tr">
            <span>Entreprise</span>
            <b>{companyName}</b>
          </div>
          <div className="tr">
            <span>Formule choisie</span>
            <b>{activePlanObj.name}</b>
          </div>
          <div className="tr">
            <span>Durée</span>
            <b>{activeDurationObj.label}</b>
          </div>
          <div className="tr">
            <span>Moyen de paiement</span>
            <b>Mobile Money · Paiement sécurisé</b>
          </div>
          <div className="tr" style={{ fontSize: 16, borderTop: '1.5px solid var(--line)', paddingTop: 12 }}>
            <span>Total à payer</span>
            <b style={{ color: '#059669' }}>{fmt(computedTotal)} FCFA</b>
          </div>

          {subscription?.state === 'actif' && (
            <p style={{ fontSize: 12, color: 'var(--mute)', margin: '10px 0 0', lineHeight: 1.5 }}>
              Votre abonnement actuel étant encore actif jusqu'au <b>{formatDateFr(subscription.endsAt)}</b>, la nouvelle période s'ajoutera automatiquement à la suite.
            </p>
          )}

          <div style={{ marginTop: 14 }}>
            <label className="lbl" htmlFor="sub-phone-input">
              Téléphone Mobile Money (facultatif)
            </label>
            <input
              id="sub-phone-input"
              type="tel"
              className="fld"
              placeholder="Ex : +228 90 12 34 56"
              value={phoneInput}
              onChange={(e) => setPhoneInput(e.target.value)}
            />
          </div>

          {payError && (
            <div
              style={{
                marginTop: 12,
                padding: '10px 12px',
                borderRadius: 10,
                background: 'rgba(239, 68, 68, 0.12)',
                color: '#dc2626',
                fontSize: 13,
                fontWeight: 600
              }}
            >
              {payError}
            </div>
          )}

          <button
            type="button"
            className="cta"
            disabled={creatingPayment}
            onClick={handleStartPayment}
            style={{
              marginTop: 16,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              background: 'linear-gradient(135deg, #054a29, #097341)'
            }}
          >
            <CreditCard size={18} />
            <span>
              {creatingPayment
                ? 'Préparation du paiement sécurisé…'
                : `Payer ${fmt(computedTotal)} FCFA`}
            </span>
          </button>

          <p style={{ fontSize: 12, color: 'var(--mute)', margin: '10px 0 0', textAlign: 'center', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
            <ShieldCheck size={14} />
            <span>Paiement sécurisé · Activation uniquement après confirmation serveur</span>
          </p>
        </div>
      )}

      {/* 4. ÉTAPE C : PAGE DE RETOUR & VÉRIFICATION */}
      {step === 'result' && (
        <div className="card" style={{ marginTop: 14, maxWidth: 560 }}>
          {verifyResult?.status === 'reussi' ? (
            <div style={{ textAlign: 'center', padding: '10px 4px' }}>
              <div
                className="av"
                style={{ width: 56, height: 56, margin: '0 auto 12px', background: 'rgba(16, 185, 129, 0.14)', color: '#059669' }}
              >
                <CheckCircle2 size={30} />
              </div>
              <h2 style={{ margin: '0 0 8px', color: '#059669' }}>Paiement reçu !</h2>
              <p style={{ margin: '0 0 16px', fontSize: 14, color: 'var(--ink)', lineHeight: 1.5 }}>
                Paiement reçu, votre abonnement{' '}
                <b>{getPlanById(verifyResult.payment?.plan).name}</b> est actif jusqu'au{' '}
                <b>{formatDateFr(verifyResult.activation?.currentPeriodEndsAt || subscription?.endsAt)}</b>.
              </p>

              <div style={{ textAlign: 'left', marginBottom: 16 }}>
                <div className="tr">
                  <span>Référence</span>
                  <b>{verifyResult.payment?.reference}</b>
                </div>
                <div className="tr">
                  <span>Montant</span>
                  <b>{fmt(verifyResult.payment?.amount)} FCFA</b>
                </div>
                <div className="tr">
                  <span>Moyen</span>
                  <b>Mobile Money · Paiement sécurisé</b>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="cta"
                  style={{ flex: 1, margin: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, background: '#059669' }}
                  onClick={() => handleShareWhatsApp(verifyResult.payment)}
                >
                  <Share2 size={16} />
                  <span>Partager reçu WhatsApp</span>
                </button>
                <button
                  type="button"
                  className="qb"
                  onClick={() => handleCopyReceipt(verifyResult.payment)}
                  style={{ display: 'flex', alignItems: 'center', gap: 6 }}
                >
                  <Copy size={15} />
                  <span>Copier</span>
                </button>
              </div>
            </div>
          ) : ['echoue', 'annule', 'expire'].includes(verifyResult?.status) ? (
            <div style={{ textAlign: 'center', padding: '10px 4px' }}>
              <div
                className="av"
                style={{ width: 56, height: 56, margin: '0 auto 12px', background: 'rgba(239, 68, 68, 0.14)', color: '#dc2626' }}
              >
                <AlertTriangle size={28} />
              </div>
              <h2 style={{ margin: '0 0 8px', color: '#dc2626' }}>
                {verifyResult.status === 'annule'
                  ? 'Paiement annulé'
                  : verifyResult.status === 'expire'
                    ? 'Paiement expiré'
                    : 'Paiement non abouti'}
              </h2>
              <p style={{ margin: '0 0 16px', fontSize: 14, color: 'var(--ink)', lineHeight: 1.5 }}>
                {verifyResult.message || 'Paiement non abouti, vous n’avez pas été débité.'}
              </p>
              <button
                type="button"
                className="cta"
                onClick={() => {
                  stopPolling();
                  setStep('summary');
                }}
              >
                Réessayer
              </button>
            </div>
          ) : (
            <div style={{ textAlign: 'center', padding: '10px 4px' }}>
              <div
                className="av"
                style={{ width: 56, height: 56, margin: '0 auto 12px', background: 'rgba(245, 158, 11, 0.16)', color: '#d97706' }}
              >
                <Clock size={28} />
              </div>
              <h2 style={{ margin: '0 0 8px' }}>
                {verifying ? 'Vérification de votre paiement…' : 'Paiement en cours de vérification'}
              </h2>
              <p style={{ margin: '0 0 14px', fontSize: 14, color: 'var(--mute)', lineHeight: 1.5 }}>
                {verifyResult?.message || 'Paiement en cours de vérification, cela peut prendre quelques instants.'}
              </p>
              {activePayment?.reference && (
                <p style={{ fontSize: 12, color: 'var(--mute)', margin: '0 0 14px' }}>
                  Référence : <b>{activePayment.reference}</b>
                  {pollingElapsedSec > 0 && pollingElapsedSec <= 60 ? ` · Vérification auto (${pollingElapsedSec}s / 60s)` : ''}
                </p>
              )}

              <button
                type="button"
                className="cta"
                disabled={verifying}
                onClick={() => verifyTransactionOnce(activePayment)}
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}
              >
                <RefreshCw size={16} />
                <span>{verifying ? 'Vérification…' : 'Vérifier à nouveau'}</span>
              </button>

              {activePayment?.checkoutUrl && activePayment?.provider !== 'simulation' && (
                <button
                  type="button"
                  className="qb"
                  style={{ marginTop: 10, width: '100%' }}
                  onClick={() => window.location.assign(activePayment.checkoutUrl)}
                >
                  Rouvrir la page de paiement sécurisé
                </button>
              )}

              {/* Boutons de simulation uniquement en dev local quand provider === 'simulation' */}
              {activePayment?.provider === 'simulation' && (
                <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px dashed var(--line)' }}>
                  <p style={{ fontSize: 12, color: 'var(--mute)', margin: '0 0 8px' }}>
                    Simulation locale uniquement :
                  </p>
                  <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="qb"
                      onClick={() => verifyTransactionOnce(activePayment, 'reussi')}
                    >
                      Simuler succès
                    </button>
                    <button
                      type="button"
                      className="qb"
                      onClick={() => verifyTransactionOnce(activePayment, 'echoue')}
                    >
                      Simuler échec
                    </button>
                    <button
                      type="button"
                      className="qb"
                      onClick={() => verifyTransactionOnce(activePayment, 'annule')}
                    >
                      Simuler annulation
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* 5. HISTORIQUE DES PAIEMENTS */}
      <div className="card" style={{ marginTop: 14 }}>
        <div className="row">
          <h2 style={{ margin: 0 }}>Historique des paiements</h2>
          <span style={{ fontSize: 12, color: 'var(--mute)' }}>
            {(payments || []).length} transaction(s)
          </span>
        </div>

        {!payments || payments.length === 0 ? (
          <p style={{ fontSize: 13, color: 'var(--mute)', margin: '12px 0 0' }}>
            Aucun paiement d’abonnement enregistré pour le moment.
          </p>
        ) : (
          <ul className="list" style={{ marginTop: 12 }}>
            {payments.map((p) => {
              const badge = STATUS_BADGES[p.status] || STATUS_BADGES.en_attente;
              const planInfo = getPlanById(p.plan);
              const durInfo = getDurationByMonths(p.duration_months || p.durationMonths || 1);

              return (
                <li key={p.reference} style={{ flexWrap: 'wrap', gap: 10 }}>
                  <span className="av" style={{ background: badge.bg, color: badge.color }}>
                    <Smartphone size={18} />
                  </span>
                  <div className="grow">
                    <b>
                      {planInfo.name} · {durInfo.label} ({fmt(p.expected_amount || p.amount)} FCFA)
                    </b>
                    <span>
                      Réf. {p.reference} · {formatDateFr(p.paid_at || p.created_at)}
                    </span>
                  </div>
                  <span
                    className="tag"
                    style={{ background: badge.bg, color: badge.color, fontWeight: 700 }}
                  >
                    {badge.label}
                  </span>
                  {p.status === 'reussi' && (
                    <button
                      type="button"
                      className="qb"
                      onClick={() => handleShareWhatsApp(p)}
                      style={{ display: 'flex', alignItems: 'center', gap: 4 }}
                      title="Partager le reçu sur WhatsApp"
                    >
                      <Share2 size={14} />
                      <span>WhatsApp</span>
                    </button>
                  )}
                  {p.status === 'en_attente' && (
                    <button
                      type="button"
                      className="qb"
                      onClick={() => {
                        const target = {
                          reference: p.reference,
                          plan: p.plan,
                          durationMonths: p.duration_months || 1
                        };
                        setActivePayment(target);
                        setStep('result');
                        verifyTransactionOnce(target);
                      }}
                    >
                      Vérifier
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </main>
  );
}
