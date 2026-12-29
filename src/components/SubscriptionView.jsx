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
  Lock,
  Wallet
} from 'lucide-react';
import {
  TRIAL_DAYS,
  PLAN_LIST,
  DURATION_LIST,
  GENERIC_PAYMENT_METHODS,
  getPlanConfig,
  getDurationConfig,
  computePlanPricing
} from '../../plans.config.js';
import { validatePlanDowngrade } from '../lib/subscriptionGate.js';

const fmt = (n) => Number(n || 0).toLocaleString('fr-FR');

function formatDateFr(isoDate) {
  if (!isoDate) return '—';
  try {
    return new Date(isoDate).toLocaleDateString('fr-FR', {
      day: '2-digit',
      month: 'long',
      year: 'numeric'
    });
  } catch {
    return String(isoDate);
  }
}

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
  currentUsage,
  initialPlan = null,
  initialStep = 'plans',
  pendingReturnRef,
  onClearPendingReturnRef,
  onSubscriptionUpdated,
  onGoToDashboard,
  isLockedWall = false,
  notify
}) {
  const userId = session?.user?.id || 'guest';
  const pendingStorageKey = `sp_u_${userId}_pending_payment`;

  const resolvedDefaultPlan =
    initialPlan ||
    (subscription?.plan && ['starter', 'pro', 'business'].includes(subscription.plan)
      ? subscription.plan
      : 'pro');

  // Étapes internes : 'plans' | 'summary' | 'result'
  const [step, setStep] = useState('plans');
  const [loadingPlanId, setLoadingPlanId] = useState(null);
  const [selectedPlan, setSelectedPlan] = useState(resolvedDefaultPlan);
  const [selectedDuration, setSelectedDuration] = useState('mensuel');
  const [selectedMethod, setSelectedMethod] = useState('Mobile Money');
  const [phoneInput, setPhoneInput] = useState(session?.user?.user_metadata?.phone || '');
  const [creatingPayment, setCreatingPayment] = useState(false);
  const [payError, setPayError] = useState('');
  const [planChoiceError, setPlanChoiceError] = useState('');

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

  const verifyTransactionOnce = async (paymentRefObj) => {
    if (!paymentRefObj?.reference || !session?.access_token) return null;

    setVerifying(true);
    try {
      const params = new URLSearchParams({
        ref: paymentRefObj.reference
      });
      if (paymentRefObj.sessionId) params.set('sessionId', paymentRefObj.sessionId);
      if (paymentRefObj.transactionId) params.set('transactionId', paymentRefObj.transactionId);
      if (paymentRefObj.plan) params.set('plan', paymentRefObj.plan);
      if (paymentRefObj.durationMonths) params.set('durationMonths', String(paymentRefObj.durationMonths));
      if (paymentRefObj.paymentMethod) params.set('paymentMethod', paymentRefObj.paymentMethod);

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

  // Reprise automatique au retour de paiement ou réouverture de l'app
  useEffect(() => {
    const saved = readSavedPendingPayment();
    const targetRef = pendingReturnRef || saved?.reference;
    if (!targetRef || !session?.access_token) return;

    const targetObj = saved && saved.reference === targetRef
      ? saved
      : {
          reference: targetRef,
          plan: selectedPlan,
          durationMonths: getDurationConfig(selectedDuration).months,
          paymentMethod: selectedMethod
        };

    setActivePayment(targetObj);
    if (pendingReturnRef) {
      setStep('result');
    }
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

  const handleChoosePlan = async (planId) => {
    setPlanChoiceError('');
    setPayError('');

    const currentPlanRank =
      subscription?.state === 'actif' ? getPlanConfig(subscription.plan).rank : 0;
    const targetPlan = getPlanConfig(planId);

    // En cas de baisse de plan sur un abonnement actif, vérifier les limites avant d'accepter
    if (subscription?.state === 'actif' && targetPlan.rank < currentPlanRank) {
      const localCheck = validatePlanDowngrade(planId, currentUsage);
      if (!localCheck.allowed) {
        setPlanChoiceError(localCheck.reason);
        return;
      }

      if (session?.access_token) {
        try {
          const srvRes = await fetch('/api/subscription/validate-action', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${session.access_token}`
            },
            body: JSON.stringify({ targetPlanId: planId, currentUsage })
          });
          if (!srvRes.ok) {
            const srvData = await srvRes.json().catch(() => ({}));
            setPlanChoiceError(srvData?.reason || 'Votre utilisation actuelle dépasse les limites de ce plan.');
            return;
          }
        } catch {}
      }
    }

    setSelectedPlan(planId);
    await handleStartPayment(planId);
  };

  const handleStartPayment = async (planIdOverride = null) => {
    if (creatingPayment) return;
    const targetPlanId = typeof planIdOverride === 'string' ? planIdOverride : selectedPlan;
    setPayError('');
    setPlanChoiceError('');
    setCreatingPayment(true);
    setLoadingPlanId(targetPlanId);

    try {
      const durationObj = getDurationConfig(selectedDuration);
      const res = await fetch('/api/payments/create', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session?.access_token || ''}`
        },
        body: JSON.stringify({
          plan: targetPlanId,
          duration: durationObj.id,
          durationMonths: durationObj.months,
          paymentMethod: selectedMethod,
          phone: phoneInput.trim(),
          currentUsage
        })
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.success || !data.payment) {
        const msg = data?.error || 'Impossible de préparer le paiement sécurisé pour le moment.';
        setPayError(msg);
        setPlanChoiceError(msg);
        return;
      }

      const paymentObj = data.payment;
      savePendingPayment(paymentObj);
      setActivePayment(paymentObj);

      if (data.alreadyPaid || paymentObj.status === 'reussi') {
        setStep('result');
        await verifyTransactionOnce(paymentObj);
        return;
      }

      if (paymentObj.paymentUrl) {
        window.location.assign(paymentObj.paymentUrl);
      } else {
        const msg = 'Lien de paiement sécurisé indisponible.';
        setPayError(msg);
        setPlanChoiceError(msg);
      }
    } catch {
      const msg = 'Impossible de joindre le serveur de paiement. Vérifiez votre connexion.';
      setPayError(msg);
      setPlanChoiceError(msg);
    } finally {
      setCreatingPayment(false);
      setLoadingPlanId(null);
    }
  };

  const buildReceiptText = (p) => {
    const planInfo = getPlanConfig(p.plan);
    const durInfo = getDurationConfig(p.duration_months || p.durationMonths || 1);
    const methodLabel = p.payment_method || p.paymentMethod || 'Mobile Money';
    const paidDate = formatDateFr(p.paid_at || p.paidAt || p.created_at || new Date().toISOString());
    const periodEnd = p.endsAt || subscription?.endsAt;

    return [
      `*REÇU DE PAIEMENT — STOCKPILOT*`,
      `Entreprise : ${companyName}`,
      `Formule : ${planInfo.name}`,
      `Durée : ${durInfo.label}`,
      periodEnd ? `Valide jusqu'au : ${formatDateFr(periodEnd)}` : null,
      `Montant payé : ${fmt(p.expected_amount || p.amount)} FCFA`,
      `Moyen de paiement : ${methodLabel}`,
      `Référence : ${p.reference}`,
      `Date : ${paidDate}`,
      `Statut : Paiement reçu ✓`
    ]
      .filter(Boolean)
      .join('\n');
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
      if (notify) notify('Impossible de copier le reçu automatiquement');
    }
  };

  const pricingPreview = computePlanPricing(selectedPlan, selectedDuration);
  const currentSubPlanConfig = getPlanConfig(subscription?.plan);
  const currentSubRank =
    subscription?.state === 'actif' ? currentSubPlanConfig.rank : 0;

  const isTrialExpired = subscription?.expiredType === 'trial' || subscription?.plan === 'essai';
  const expiredBanner = isTrialExpired
    ? {
        title: `Essai gratuit de ${TRIAL_DAYS} jours terminé · Abonnement requis`,
        desc: `Votre période d’essai gratuit de ${TRIAL_DAYS} jours est terminée. Choisissez un plan d’abonnement ci-dessous pour continuer à utiliser StockPilot et débloquer immédiatement toutes vos pages.`,
        bg: '#fef2f2',
        border: '#ef4444',
        color: '#dc2626',
        text: '#7f1d1d',
        subText: '#991b1b'
      }
    : {
        title: 'Abonnement expiré · Réabonnement requis',
        desc: 'Votre période d’abonnement est terminée. Choisissez un plan d’abonnement ci-dessous pour vous réabonner et retrouver immédiatement l’accès à toutes vos pages StockPilot.',
        bg: '#fef2f2',
        border: '#ef4444',
        color: '#dc2626',
        text: '#7f1d1d',
        subText: '#991b1b'
      };

  const stateBannerConfig = {
    essai: {
      title: `Essai gratuit · ${subscription?.daysRemaining ?? TRIAL_DAYS} jour(s) restant(s)`,
      desc: `Accès complet aux fonctionnalités Business ouvert jusqu'au ${formatDateFr(subscription?.endsAt)}, sans carte ni paiement.`,
      bg: '#ecfdf5',
      border: '#10b981',
      color: '#047857',
      text: '#064e3b',
      subText: '#065f46'
    },
    actif: {
      title: `Plan ${subscription?.planName || ''} · Actif`,
      desc: `Échéance le ${formatDateFr(subscription?.endsAt)} (${subscription?.daysRemaining ?? 0} jour(s) restant(s)).`,
      bg: '#ecfdf5',
      border: '#059669',
      color: '#054a29',
      text: '#064e3b',
      subText: '#065f46'
    },
    grace: expiredBanner,
    lecture_seule: expiredBanner
  }[subscription?.state || 'essai'] || expiredBanner;

  const latestPayment = Array.isArray(payments) && payments.length > 0 ? payments[0] : null;
  const savedPendingPayment = readSavedPendingPayment();
  const displayStatusPayment =
    latestPayment && ['en_attente', 'reussi'].includes(latestPayment.status)
      ? latestPayment
      : savedPendingPayment
        ? { ...savedPendingPayment, status: 'en_attente' }
        : null;

  return (
    <main
      className="fullwidth-layout"
      style={{
        marginTop: isLockedWall ? 0 : 14,
        padding: isLockedWall ? '0 0 48px' : undefined,
        paddingBottom: isLockedWall ? 48 : 110,
        background: isLockedWall ? '#ffffff' : undefined
      }}
    >
      {/* 1. DÉLAI RESTANT (ESSAI GRATUIT / ABONNEMENT ACTIF) */}
      <div
        className="card"
        style={{
          background: stateBannerConfig.bg,
          border: `1.5px solid ${stateBannerConfig.border}`,
          padding: 16,
          marginBottom: 14
        }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
          <span
            className="av"
            style={{ background: stateBannerConfig.color, color: '#fff', width: 42, height: 42, flexShrink: 0, marginTop: 2 }}
          >
            {subscription?.state === 'lecture_seule' ? <Lock size={20} /> : <Crown size={20} />}
          </span>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, flex: 1, minWidth: 0, textAlign: 'left' }}>
            <h2 style={{ margin: 0, color: stateBannerConfig.text, fontSize: 16, fontWeight: 800, lineHeight: 1.3 }}>
              {stateBannerConfig.title}
            </h2>
            <p style={{ margin: 0, fontSize: 13, color: stateBannerConfig.subText, lineHeight: 1.45 }}>
              {stateBannerConfig.desc}
            </p>
          </div>
        </div>
      </div>

      {/* MESSAGE DE STATUT DU PAIEMENT (EFFECTUÉ OU EN ATTENTE) */}
      {step !== 'result' && displayStatusPayment && (
        <div
          className="card"
          style={{
            marginBottom: 14,
            padding: 14,
            background: displayStatusPayment.status === 'reussi' ? '#ecfdf5' : '#fffbeb',
            border:
              displayStatusPayment.status === 'reussi'
                ? '1.5px solid #10b981'
                : '1.5px solid #f59e0b'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, flex: 1, minWidth: 200, textAlign: 'left' }}>
              <span
                className="av"
                style={{
                  background: displayStatusPayment.status === 'reussi' ? '#047857' : '#b45309',
                  color: '#fff',
                  width: 38,
                  height: 38,
                  flexShrink: 0
                }}
              >
                {displayStatusPayment.status === 'reussi' ? <CheckCircle2 size={18} /> : <Clock size={18} />}
              </span>
              <div>
                <b style={{ display: 'block', fontSize: 14, color: displayStatusPayment.status === 'reussi' ? '#064e3b' : '#78350f' }}>
                  {displayStatusPayment.status === 'reussi' ? 'Paiement effectué' : 'Paiement en attente'}
                </b>
                <p style={{ margin: '2px 0 0', fontSize: 12.5, color: displayStatusPayment.status === 'reussi' ? '#065f46' : '#92400e', lineHeight: 1.4 }}>
                  {displayStatusPayment.status === 'reussi'
                    ? `${getPlanConfig(displayStatusPayment.plan).name} · ${fmt(displayStatusPayment.expected_amount || displayStatusPayment.amount)} FCFA confirmé.`
                    : `${getPlanConfig(displayStatusPayment.plan).name} · ${fmt(displayStatusPayment.expected_amount || displayStatusPayment.amount)} FCFA en cours de confirmation.`}
                </p>
              </div>
            </div>
            {displayStatusPayment.status === 'en_attente' && displayStatusPayment.reference && (
              <button
                type="button"
                className="qb"
                disabled={verifying}
                onClick={() => {
                  setActivePayment(displayStatusPayment);
                  setStep('result');
                  verifyTransactionOnce(displayStatusPayment);
                }}
                style={{ flexShrink: 0, whiteSpace: 'nowrap', display: 'flex', alignItems: 'center', gap: 6 }}
              >
                <RefreshCw size={14} />
                <span>{verifying ? 'Vérification…' : 'Vérifier'}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* 2. PLANS D'ABONNEMENT DISPONIBLES (toujours visibles en défilant vers le bas) */}
      {step !== 'summary' && (
        <div className="card" style={{ marginTop: 0 }}>
          <div className="row" style={{ flexWrap: 'wrap', gap: 12 }}>
            <div>
              <h2 style={{ margin: 0 }}>Choisir mon plan</h2>
              <p style={{ margin: '4px 0 0', fontSize: 13, color: 'var(--mute)' }}>
                Tarifs transparents en FCFA · Sans engagement caché
              </p>
            </div>

            {/* Switch Mensuel / Trimestriel / Annuel */}
            <div className="seg" role="group" aria-label="Durée d’abonnement" style={{ flexWrap: 'wrap' }}>
              {DURATION_LIST.map((dur) => (
                <button
                  key={dur.id}
                  type="button"
                  aria-pressed={selectedDuration === dur.id}
                  onClick={() => setSelectedDuration(dur.id)}
                >
                  {dur.label}
                  {dur.badge ? ` (${dur.badge})` : ''}
                </button>
              ))}
            </div>
          </div>

          {planChoiceError && (
            <div
              style={{
                marginTop: 12,
                padding: '10px 12px',
                borderRadius: 10,
                background: 'rgba(239, 68, 68, 0.1)',
                border: '1px solid rgba(239, 68, 68, 0.3)',
                color: '#dc2626',
                fontSize: 13,
                fontWeight: 600
              }}
            >
              {planChoiceError}
            </div>
          )}

          <div className="sub-plans-grid" style={{ marginTop: 18 }}>
            {PLAN_LIST.map((plan) => {
              const pricing = computePlanPricing(plan.id, selectedDuration);
              const isCurrentActive =
                subscription?.state === 'actif' && subscription?.plan === plan.id;
              const isUpgrade =
                subscription?.state === 'actif' && plan.rank > currentSubRank;

              let ctaLabel = 'Choisir ce plan';
              if (isCurrentActive) ctaLabel = 'Renouveler ce plan';
              else if (isUpgrade) ctaLabel = `Passer au plan ${plan.name}`;

              return (
                <div
                  key={plan.id}
                  className={`sub-plan-card ${plan.recommended ? 'recommended' : ''}`}
                >
                  {plan.badge && (
                    <span className="sub-plan-badge">{plan.badge}</span>
                  )}

                  <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                      <h3 style={{ margin: 0, fontSize: 18 }}>{plan.name}</h3>
                      {isCurrentActive && (
                        <span className="tag ok" style={{ fontSize: 11 }}>Plan actuel</span>
                      )}
                    </div>
                    <p style={{ margin: '4px 0 12px', fontSize: 12, color: 'var(--mute)' }}>
                      {plan.target}
                    </p>

                    <div className="sub-plan-price">
                      <b>{fmt(pricing.amountNumber)} FCFA</b>
                      <span>
                        / {pricing.duration.months === 1 ? 'mois' : `${pricing.duration.months} mois`}
                      </span>
                    </div>

                    <p style={{ margin: '3px 0 14px', fontSize: 11, color: pricing.savings > 0 ? '#059669' : 'var(--mute)', fontWeight: pricing.savings > 0 ? 700 : 500 }}>
                      {pricing.savings > 0
                        ? `Économisez ${fmt(pricing.savings)} FCFA (${pricing.duration.badge})`
                        : `Soit ${fmt(plan.monthlyPrice)} FCFA / mois`}
                    </p>

                    <ul className="sub-plan-features">
                      {plan.highlights.map((feat, idx) => (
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
                    disabled={creatingPayment}
                    onClick={() => handleChoosePlan(plan.id)}
                    style={{
                      marginTop: 18,
                      minHeight: 46,
                      padding: '12px 16px',
                      opacity: creatingPayment && loadingPlanId !== plan.id ? 0.6 : 1,
                      background: plan.recommended
                        ? 'linear-gradient(135deg, #054a29, #097341)'
                        : 'var(--blue)'
                    }}
                  >
                    {loadingPlanId === plan.id ? 'Redirection vers le paiement…' : ctaLabel}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 3. ÉCRAN RÉCAPITULATIF DE PAIEMENT */}
      {step === 'summary' && (
        <div className="card" style={{ marginTop: 14, maxWidth: 560 }}>
          <div className="row" style={{ marginBottom: 12 }}>
            <h2 style={{ margin: 0 }}>Récapitulatif de paiement</h2>
            <button type="button" className="qb" onClick={() => setStep('plans')}>
              Changer de plan
            </button>
          </div>

          <div className="tr">
            <span>Entreprise</span>
            <b>{companyName}</b>
          </div>
          <div className="tr">
            <span>Plan sélectionné</span>
            <b>{pricingPreview.plan.name}</b>
          </div>
          <div className="tr">
            <span>Durée</span>
            <b>{pricingPreview.duration.label} ({pricingPreview.durationMonths} mois)</b>
          </div>
          {pricingPreview.savings > 0 && (
            <div className="tr">
              <span>Avantage appliqué</span>
              <b style={{ color: '#059669' }}>−{fmt(pricingPreview.savings)} FCFA ({pricingPreview.duration.badge})</b>
            </div>
          )}
          <div className="tr" style={{ fontSize: 16, borderTop: '1.5px solid var(--line)', paddingTop: 12 }}>
            <span>Total à payer</span>
            <b style={{ color: '#059669' }}>{fmt(pricingPreview.amountNumber)} FCFA</b>
          </div>

          {subscription?.state === 'actif' && (
            <p style={{ fontSize: 12, color: 'var(--mute)', margin: '10px 0 0', lineHeight: 1.5 }}>
              {pricingPreview.plan.rank > currentSubRank
                ? 'Passage au plan supérieur : la nouvelle formule démarre immédiatement à la confirmation du paiement.'
                : `Renouvellement : ${pricingPreview.durationMonths} mois s’ajouteront automatiquement après le ${formatDateFr(subscription.endsAt)}.`}
            </p>
          )}

          {/* Moyens de paiement génériques uniquement */}
          <div style={{ marginTop: 16 }}>
            <div className="fl" style={{ marginTop: 0 }}>Moyen de paiement</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 8 }}>
              {GENERIC_PAYMENT_METHODS.map((m) => {
                const active = selectedMethod === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSelectedMethod(m.id)}
                    style={{
                      padding: '10px 12px',
                      borderRadius: 12,
                      border: active ? '2px solid #059669' : '1px solid var(--line)',
                      background: active ? 'rgba(5, 150, 105, 0.1)' : 'var(--bg)',
                      color: 'var(--ink)',
                      fontWeight: active ? 700 : 500,
                      fontSize: 13,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 8,
                      textAlign: 'left'
                    }}
                  >
                    {m.id === 'Carte bancaire' ? <CreditCard size={16} /> : m.id === 'Mobile Money' ? <Smartphone size={16} /> : <Wallet size={16} />}
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>
            <p style={{ fontSize: 11, color: 'var(--mute)', margin: '6px 0 0' }}>
              Le choix précis de votre compte ou opérateur se fera sur la page de paiement sécurisée.
            </p>
          </div>

          {selectedMethod === 'Mobile Money' && (
            <div style={{ marginTop: 14 }}>
              <label className="lbl" htmlFor="sub-phone-input">
                Téléphone Mobile Money (facultatif)
              </label>
              <input
                id="sub-phone-input"
                type="tel"
                className="fld"
                placeholder="Ex : 90 12 34 56"
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
              />
            </div>
          )}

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
                : `Payer ${fmt(pricingPreview.amountNumber)} FCFA`}
            </span>
          </button>

          <p style={{ fontSize: 12, color: 'var(--mute)', margin: '10px 0 0', textAlign: 'center', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
            <ShieldCheck size={14} />
            <span>Paiement sécurisé · Activation uniquement après confirmation serveur</span>
          </p>
        </div>
      )}

      {/* 4. ÉCRAN DE RÉSULTAT & REÇU DE PAIEMENT */}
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
              <h2 style={{ margin: '0 0 8px', color: '#059669' }}>Bienvenue dans StockPilot !</h2>
              <p style={{ margin: '0 0 16px', fontSize: 14, color: 'var(--ink)', lineHeight: 1.5 }}>
                Paiement reçu avec succès. Votre abonnement <b>{getPlanConfig(verifyResult.payment?.plan).name}</b> est actif jusqu'au{' '}
                <b>{formatDateFr(verifyResult.activation?.currentPeriodEndsAt || subscription?.endsAt)}</b>. Toutes vos pages sont maintenant débloquées.
              </p>

              {/* Reçu officiel */}
              <div style={{ textAlign: 'left', marginBottom: 16, background: 'var(--bg)', padding: 14, borderRadius: 12 }}>
                <div className="tr">
                  <span>Plan</span>
                  <b>{getPlanConfig(verifyResult.payment?.plan).name} ({getDurationConfig(verifyResult.payment?.durationMonths).label})</b>
                </div>
                <div className="tr">
                  <span>Montant payé</span>
                  <b>{fmt(verifyResult.payment?.amount)} FCFA</b>
                </div>
                <div className="tr">
                  <span>Moyen de paiement</span>
                  <b>{verifyResult.payment?.paymentMethod || 'Mobile Money'}</b>
                </div>
                <div className="tr">
                  <span>Référence</span>
                  <b>{verifyResult.payment?.reference}</b>
                </div>
                <div className="tr">
                  <span>Échéance</span>
                  <b>{formatDateFr(verifyResult.activation?.currentPeriodEndsAt || subscription?.endsAt)}</b>
                </div>
              </div>

              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="cta"
                  style={{ flex: 1, margin: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, background: '#059669' }}
                  onClick={() => handleShareWhatsApp({
                    ...verifyResult.payment,
                    endsAt: verifyResult.activation?.currentPeriodEndsAt || subscription?.endsAt
                  })}
                >
                  <Share2 size={16} />
                  <span>Partager le reçu sur WhatsApp</span>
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

              <button
                type="button"
                className="cta"
                style={{ marginTop: 10, width: '100%', background: 'linear-gradient(135deg, #054a29, #097341)' }}
                onClick={() => {
                  if (onGoToDashboard) {
                    onGoToDashboard();
                  } else {
                    setStep('plans');
                  }
                }}
              >
                Accéder à mon tableau de bord
              </button>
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
                    : 'Paiement échoué'}
              </h2>
              <p style={{ margin: '0 0 16px', fontSize: 14, color: 'var(--ink)', lineHeight: 1.5 }}>
                {verifyResult.message || 'Paiement non abouti, vous n’avez pas été débité.'}
              </p>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="cta"
                  style={{ flex: 1, margin: 0 }}
                  onClick={() => {
                    stopPolling();
                    setStep('summary');
                  }}
                >
                  Réessayer
                </button>
                <button
                  type="button"
                  className="qb"
                  onClick={() => {
                    stopPolling();
                    setStep('plans');
                  }}
                >
                  Retour aux plans
                </button>
              </div>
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
                {verifying ? 'Vérification de votre paiement…' : 'Paiement en attente'}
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

              {activePayment?.paymentUrl && (
                <button
                  type="button"
                  className="qb"
                  style={{ marginTop: 10, width: '100%' }}
                  onClick={() => window.location.assign(activePayment.paymentUrl)}
                >
                  Rouvrir la page de paiement sécurisé
                </button>
              )}

              <button
                type="button"
                className="qb"
                style={{ marginTop: 10, width: '100%' }}
                onClick={() => {
                  stopPolling();
                  setStep('plans');
                }}
              >
                Retour aux plans
              </button>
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
            Aucun paiement enregistré pour le moment.
          </p>
        ) : (
          <ul className="list" style={{ marginTop: 12 }}>
            {payments.map((p) => {
              const badge = STATUS_BADGES[p.status] || STATUS_BADGES.en_attente;
              const planInfo = getPlanConfig(p.plan);
              const durInfo = getDurationConfig(p.duration_months || p.durationMonths || 1);
              const methodLabel = p.payment_method || p.paymentMethod || 'Mobile Money';

              return (
                <li key={p.reference} style={{ flexWrap: 'wrap', gap: 10 }}>
                  <span className="av" style={{ background: badge.bg, color: badge.color }}>
                    {methodLabel === 'Carte bancaire' ? <CreditCard size={18} /> : <Smartphone size={18} />}
                  </span>
                  <div className="grow">
                    <b>
                      {planInfo.name} · {durInfo.label} ({fmt(p.expected_amount || p.amount)} FCFA)
                    </b>
                    <span>
                      {methodLabel} · Réf. {p.reference} · {formatDateFr(p.paid_at || p.created_at)}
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
                      <span>Reçu WhatsApp</span>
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
                          durationMonths: p.duration_months || 1,
                          paymentMethod: methodLabel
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
