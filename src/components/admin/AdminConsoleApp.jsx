import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { supabase } from '../../lib/supabase.js';
import {
  PLANS,
  DURATIONS,
  EVENT_META,
  STATUS_META,
  formatFcfa,
  formatShortDate,
  formatDateTime,
  formatRelativeTime,
  isLiveMode,
  loadRealAdminData,
  extendTrialRemote,
  getKpis,
  getSignups,
  getFunnel,
  getMrrByPlan,
  getEvents,
  getTasks,
  toggleTaskDone,
  getAccounts,
  getAccount,
  getPayments,
  extendTrial,
  simulateEvent
} from '../../lib/adminData.js';
import { AdminIcon } from './AdminIcons.jsx';
import './AdminConsoleApp.css';

const ROUTES = {
  apercu: { title: 'Aperçu', subtitle: 'Activité globale de tous les clients StockPilot' },
  evenements: { title: 'Événements', subtitle: 'Journal en temps réel des inscriptions, paiements et alertes' },
  'a-traiter': { title: 'À traiter', subtitle: "File d'actions priorisée pour vos clients" },
  comptes: { title: 'Comptes', subtitle: 'Gestion des boutiques inscrites sur StockPilot' },
  paiements: { title: 'Paiements', subtitle: 'Suivi des encaissements, échecs et vérifications' }
};

const NICE_MAX = [4, 6, 8, 10, 12, 16, 20, 24, 30, 40, 50];

function pickNiceMax(val) {
  for (const m of NICE_MAX) {
    if (val <= m) return m;
  }
  return Math.ceil(val / 10) * 10;
}

function getRouteFromHash() {
  if (typeof window === 'undefined') return 'apercu';
  const raw = window.location.hash.replace(/^#/, '').trim().toLowerCase();
  return ROUTES[raw] ? raw : 'apercu';
}

function dayGroupLabel(atMs) {
  const now = new Date();
  const d = new Date(atMs);
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startYesterday = startToday - 24 * 60 * 60 * 1000;
  if (atMs >= startToday) return "Aujourd'hui";
  if (atMs >= startYesterday) return 'Hier';
  return d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
}

function formatDueRelative(acc) {
  const diffDays = Math.ceil((acc.dueAt - Date.now()) / (24 * 60 * 60 * 1000));
  if (acc.status === 'trial') return diffDays <= 1 ? "Fin d'essai · demain" : `Fin d'essai · dans ${diffDays} j`;
  if (acc.status === 'active') return diffDays <= 1 ? 'Renouvellement · demain' : `Renouvellement · dans ${diffDays} j`;
  if (acc.status === 'grace') return `Échu · il y a ${Math.abs(diffDays)} j`;
  if (acc.status === 'read_only') return `Échu · il y a ${Math.abs(diffDays)} j`;
  if (acc.status === 'trial_ended') return `Essai fini · il y a ${Math.abs(diffDays)} j`;
  return `Inactif · il y a ${Math.abs(diffDays)} j`;
}

function StatusBadge({ status }) {
  const meta = STATUS_META[status] || STATUS_META.inactive;
  return (
    <span className={`adm-badge ${meta.tone}`}>
      <AdminIcon name={meta.icon} size={13} />
      <span>{meta.label}</span>
    </span>
  );
}

function PaymentBadge({ status }) {
  const map = {
    reussi: { label: 'Réussi', tone: 'success', icon: 'checkCircle' },
    echoue: { label: 'Échoué', tone: 'error', icon: 'xCircle' },
    en_attente: { label: 'En attente', tone: 'warn', icon: 'clock' }
  };
  const meta = map[status] || map.en_attente;
  return (
    <span className={`adm-badge ${meta.tone}`}>
      <AdminIcon name={meta.icon} size={13} />
      <span>{meta.label}</span>
    </span>
  );
}

function SignupsChart({ data }) {
  const [showTable, setShowTable] = useState(false);
  const [hovered, setHovered] = useState(null);

  const W = 640;
  const H = 220;
  const ML = 30;
  const MR = 6;
  const MT = 10;
  const MB = 26;
  const plotW = W - ML - MR;
  const plotH = H - MT - MB;

  const maxCount = pickNiceMax(data.peak?.count || 0);
  const n = Math.max(1, data.buckets.length);
  const slotW = plotW / n;
  const barW = Math.min(26, slotW * 0.68);
  const gridVals = [0, maxCount / 2, maxCount];

  const firstLabel = data.buckets[0]?.label || '';
  const midLabel = data.buckets[Math.floor((n - 1) / 2)]?.label || '';
  const lastLabel = data.buckets[n - 1]?.label || '';

  return (
    <section className="adm-card">
      <div className="adm-card-head">
        <div>
          <h2 className="adm-card-title">Nouvelles inscriptions</h2>
          <p className="adm-card-sub">
            {data.buckets.reduce((s, b) => s + b.count, 0)} inscriptions sur {data.periode} jours
          </p>
        </div>
        <button
          type="button"
          className="adm-btn"
          onClick={() => setShowTable((v) => !v)}
        >
          {showTable ? 'Voir le graphique' : 'Voir en tableau'}
        </button>
      </div>

      <div className="adm-chart-meta">
        Pic : <strong>{data.peak?.count || 0} inscriptions</strong> · {data.peak?.label || '—'}
      </div>

      {showTable ? (
        <div className="adm-table-wrap" style={{ maxHeight: 240, overflowY: 'auto' }}>
          <table className="adm-table">
            <thead>
              <tr>
                <th>Période</th>
                <th className="right">Inscriptions</th>
              </tr>
            </thead>
            <tbody>
              {data.buckets.map((b) => (
                <tr key={b.index}>
                  <td data-label="Période">{b.label}</td>
                  <td data-label="Inscriptions" className="right">
                    <strong>{b.count}</strong>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="adm-chart-wrap" onMouseLeave={() => setHovered(null)}>
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="adm-chart-svg"
            role="img"
            aria-label={`Graphique des nouvelles inscriptions sur ${data.periode} jours. Pic de ${data.peak?.count || 0} inscriptions (${data.peak?.label || ''}).`}
          >
            {gridVals.map((gv) => {
              const y = MT + plotH - (gv / maxCount) * plotH;
              return (
                <g key={gv}>
                  <line
                    x1={ML}
                    x2={W - MR}
                    y1={y}
                    y2={y}
                    stroke="#e6eaf4"
                    strokeWidth="1"
                  />
                  <text
                    x={ML - 6}
                    y={y + 4}
                    textAnchor="end"
                    fontSize="11"
                    fill="#566075"
                  >
                    {gv}
                  </text>
                </g>
              );
            })}

            {data.buckets.map((b, idx) => {
              const h = (b.count / maxCount) * plotH;
              const x = ML + idx * slotW + (slotW - barW) / 2;
              const y = MT + plotH - h;
              return (
                <rect
                  key={b.index}
                  x={x}
                  y={Math.min(y, MT + plotH - 2)}
                  width={barW}
                  height={Math.max(h, b.count > 0 ? 4 : 1)}
                  rx={3}
                  className={`adm-bar ${hovered?.index === b.index ? 'active' : ''}`}
                  onMouseEnter={() =>
                    setHovered({
                      index: b.index,
                      label: b.label,
                      count: b.count,
                      leftPct: ((x + barW / 2) / W) * 100,
                      topPct: (y / H) * 100
                    })
                  }
                  onClick={() =>
                    setHovered({
                      index: b.index,
                      label: b.label,
                      count: b.count,
                      leftPct: ((x + barW / 2) / W) * 100,
                      topPct: (y / H) * 100
                    })
                  }
                />
              );
            })}

            <text x={ML} y={H - 6} fontSize="11" fill="#566075" textAnchor="start">
              {firstLabel}
            </text>
            <text x={ML + plotW / 2} y={H - 6} fontSize="11" fill="#566075" textAnchor="middle">
              {midLabel}
            </text>
            <text x={W - MR} y={H - 6} fontSize="11" fill="#566075" textAnchor="end">
              {lastLabel}
            </text>
          </svg>

          {hovered && (
            <div
              className="adm-tooltip"
              style={{
                left: `${Math.min(92, Math.max(8, hovered.leftPct))}%`,
                top: `${Math.max(12, hovered.topPct)}%`
              }}
            >
              <strong>
                {hovered.count} inscription{hovered.count > 1 ? 's' : ''}
              </strong>
              <div>{hovered.label}</div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

export default function AdminConsoleApp() {
  const [route, setRoute] = useState(getRouteFromHash);
  const [period, setPeriod] = useState(30);
  const [revision, setRevision] = useState(0);

  // Filtres écrans
  const [eventFilter, setEventFilter] = useState('tous');
  const [eventSearch, setEventSearch] = useState('');
  const [eventPage, setEventPage] = useState(1);
  const [highlightedEventId, setHighlightedEventId] = useState(null);

  const [accountFilter, setAccountFilter] = useState('tous');
  const [accountSearch, setAccountSearch] = useState('');
  const [accountSort, setAccountSort] = useState('recents');

  const [paymentFilter, setPaymentFilter] = useState('tous');
  const [paymentSearch, setPaymentSearch] = useState('');

  // Fiche latérale de compte
  const [selectedAccountId, setSelectedAccountId] = useState(null);
  const lastOpenerRef = useRef(null);
  const drawerCloseRef = useRef(null);

  // Source de données : 'live' (Supabase réel via /api/admin/overview) ou 'demo'
  const [liveStatus, setLiveStatus] = useState({
    loading: true,
    isLive: false,
    error: '',
    warnings: []
  });
  const [accessToken, setAccessToken] = useState('');

  const syncLiveData = useCallback(async () => {
    setLiveStatus((s) => ({ ...s, loading: true, error: '', warnings: [] }));
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const token = session?.access_token || '';
      setAccessToken(token);
      if (!token) {
        setLiveStatus({
          loading: false,
          isLive: false,
          error: 'Connectez-vous avec votre compte super administrateur pour afficher les vraies données.',
          warnings: []
        });
        return;
      }
      const res = await loadRealAdminData(token);
      if (res.ok) {
        setLiveStatus({
          loading: false,
          isLive: true,
          error: '',
          warnings: Array.isArray(res.warnings) ? res.warnings : []
        });
        setRevision((r) => r + 1);
      } else {
        setLiveStatus({ loading: false, isLive: false, error: res.error, warnings: [] });
      }
    } catch {
      setLiveStatus({
        loading: false,
        isLive: false,
        error: 'Impossible de vérifier la session administrateur.',
        warnings: []
      });
    }
  }, []);

  useEffect(() => {
    syncLiveData();
  }, [syncLiveData]);

  // Toast
  const [toast, setToast] = useState('');
  const toastTimerRef = useRef(null);

  const showToast = useCallback((message) => {
    setToast(message);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(''), 3000);
  }, []);

  const bump = useCallback(() => setRevision((r) => r + 1), []);

  // Navigation hash sans rechargement
  useEffect(() => {
    const onHash = () => setRoute(getRouteFromHash());
    window.addEventListener('hashchange', onHash);
    if (!window.location.hash) {
      window.history.replaceState(null, '', '#apercu');
    }
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const navigate = (nextRoute) => {
    window.location.hash = nextRoute;
    setRoute(nextRoute);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Fermeture fiche par Échap + restauration du focus
  const openAccountDrawer = (accountId, openerEl = null) => {
    if (openerEl) lastOpenerRef.current = openerEl;
    setSelectedAccountId(accountId);
  };

  const closeAccountDrawer = useCallback(() => {
    setSelectedAccountId(null);
    setTimeout(() => {
      if (lastOpenerRef.current && typeof lastOpenerRef.current.focus === 'function') {
        lastOpenerRef.current.focus();
      }
    }, 0);
  }, []);

  useEffect(() => {
    if (!selectedAccountId) return;
    drawerCloseRef.current?.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') closeAccountDrawer();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedAccountId, closeAccountDrawer]);

  // Simulation d'un événement en direct
  const handleSimulate = useCallback(() => {
    const ev = simulateEvent();
    setHighlightedEventId(ev.id);
    bump();
    showToast(`Nouvel événement : ${ev.title}`);
    setTimeout(() => {
      setHighlightedEventId((cur) => (cur === ev.id ? null : cur));
    }, 2500);
  }, [bump, showToast]);

  // Mode démonstration automatique toutes les 45 s (uniquement si données d'exemple)
  useEffect(() => {
    if (liveStatus.isLive || isLiveMode()) return undefined;
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible' && !selectedAccountId) {
        handleSimulate();
      }
    }, 45000);
    return () => clearInterval(timer);
  }, [selectedAccountId, handleSimulate, liveStatus.isLive]);

  // Données calculées depuis le module unique adminData
  const kpis = useMemo(() => getKpis(period), [period, revision]);
  const signups = useMemo(() => getSignups(period), [period, revision]);
  const funnel = useMemo(() => getFunnel(period), [period, revision]);
  const mrrData = useMemo(() => getMrrByPlan(), [revision]);
  const tasksData = useMemo(() => getTasks(), [revision]);
  const latestEvents = useMemo(() => getEvents('tous', '', 1, 7), [revision]);
  const eventsData = useMemo(
    () => getEvents(eventFilter, eventSearch, eventPage, 30),
    [eventFilter, eventSearch, eventPage, revision]
  );
  const accountsData = useMemo(
    () => getAccounts(accountFilter, accountSearch, accountSort),
    [accountFilter, accountSearch, accountSort, revision]
  );
  const paymentsData = useMemo(
    () => getPayments(paymentFilter, paymentSearch),
    [paymentFilter, paymentSearch, revision]
  );
  const selectedAccount = useMemo(
    () => (selectedAccountId ? getAccount(selectedAccountId) : null),
    [selectedAccountId, revision]
  );

  // Groupement des événements par jour
  const groupedEvents = useMemo(() => {
    const groups = [];
    for (const ev of eventsData.items) {
      const label = dayGroupLabel(ev.at);
      let grp = groups[groups.length - 1];
      if (!grp || grp.label !== label) {
        grp = { label, items: [] };
        groups.push(grp);
      }
      grp.items.push(ev);
    }
    return groups;
  }, [eventsData.items]);

  const handleToggleTask = (taskId) => {
    const nowDone = toggleTaskDone(taskId);
    bump();
    showToast(nowDone ? 'Tâche marquée comme faite.' : 'Tâche rouverte.');
  };

  const handleExtendTrial = async (accountId) => {
    if (liveStatus.isLive && accessToken) {
      const res = await extendTrialRemote(accessToken, accountId, 7);
      if (res.ok) {
        bump();
        showToast(`Essai prolongé de 7 jours (enregistré en base).`);
      } else {
        showToast(res.error || "Impossible de prolonger l'essai.");
      }
      return;
    }
    const updated = extendTrial(accountId, 7);
    if (updated) {
      bump();
      showToast(`Essai prolongé de 7 jours pour ${updated.name}.`);
    }
  };

  const handleSendReminder = () => {
    showToast(
      liveStatus.isLive
        ? "Envoi automatique de rappel non configuré : contactez le client depuis son e-mail."
        : "Démonstration : aucun message n'a été envoyé"
    );
  };

  const handleCopyId = async (id) => {
    try {
      await navigator.clipboard.writeText(id);
      showToast(`Identifiant ${id} copié.`);
    } catch {
      showToast(`Identifiant : ${id}`);
    }
  };

  const headerInfo = ROUTES[route] || ROUTES.apercu;

  return (
    <div className="adm-shell">
      {/* BARRE LATÉRALE / NAVIGATION */}
      <aside className="adm-sidebar" aria-label="Navigation administration">
        <div className="adm-brand">
          <div className="adm-logo-box">
            <AdminIcon name="box" size={20} />
          </div>
          <div>
            <div className="adm-brand-title">StockPilot</div>
            <div className="adm-brand-sub">Console administrateur</div>
          </div>
        </div>

        <div className="adm-nav" role="navigation" aria-label="Sections de la console">
          <a
            href="#apercu"
            className="adm-nav-link"
            aria-current={route === 'apercu' ? 'page' : undefined}
            onClick={(e) => {
              e.preventDefault();
              navigate('apercu');
            }}
          >
            <AdminIcon name="grid" size={18} />
            <span>Aperçu</span>
          </a>

          <a
            href="#evenements"
            className="adm-nav-link"
            aria-current={route === 'evenements' ? 'page' : undefined}
            onClick={(e) => {
              e.preventDefault();
              navigate('evenements');
            }}
          >
            <AdminIcon name="bolt" size={18} />
            <span>Événements</span>
          </a>

          <a
            href="#a-traiter"
            className="adm-nav-link"
            aria-current={route === 'a-traiter' ? 'page' : undefined}
            onClick={(e) => {
              e.preventDefault();
              navigate('a-traiter');
            }}
          >
            <AdminIcon name="tasks" size={18} />
            <span>À traiter</span>
            {liveStatus.isLive && tasksData.openCount > 0 && (
              <span className="adm-nav-badge" aria-label={`${tasksData.openCount} tâches ouvertes`}>
                {tasksData.openCount}
              </span>
            )}
          </a>

          <a
            href="#comptes"
            className="adm-nav-link"
            aria-current={route === 'comptes' ? 'page' : undefined}
            onClick={(e) => {
              e.preventDefault();
              navigate('comptes');
            }}
          >
            <AdminIcon name="users" size={18} />
            <span>Comptes</span>
          </a>

          <a
            href="#paiements"
            className="adm-nav-link"
            aria-current={route === 'paiements' ? 'page' : undefined}
            onClick={(e) => {
              e.preventDefault();
              navigate('paiements');
            }}
          >
            <AdminIcon name="card" size={18} />
            <span>Paiements</span>
          </a>
        </div>

        <div className="adm-profile">
          <div className="adm-avatar" aria-hidden="true">A</div>
          <div>
            <div className="adm-profile-name">Administrateur</div>
            <div className="adm-profile-role">Propriétaire de la plateforme</div>
          </div>
        </div>
      </aside>

      {/* CONTENU PRINCIPAL */}
      <div className="adm-main" role="main">
        <div className="adm-header" role="banner">
          <div>
            <h1 className="adm-title">{headerInfo.title}</h1>
            <p className="adm-subtitle">{headerInfo.subtitle}</p>
          </div>
          <div className="adm-header-badges">
            {liveStatus.isLive ? (
              <>
                <button type="button" className="adm-btn" onClick={syncLiveData}>
                  <AdminIcon name="refresh" size={14} />
                  <span>Actualiser</span>
                </button>
                <span className="adm-chip-live">
                  <span className="adm-pulse" aria-hidden="true" />
                  <span>Données réelles · En direct</span>
                </span>
              </>
            ) : (
              <span className="adm-chip-sample">
                {liveStatus.loading ? 'Vérification…' : 'Accès restreint'}
              </span>
            )}
          </div>
        </div>

        {/* NE JAMAIS AFFICHER DE FAUSSES DONNÉES : afficher l'état de chargement ou d'autorisation */}
        {liveStatus.loading && (
          <div className="adm-card" style={{ padding: 32, textAlign: 'center', color: 'var(--adm-muted)' }}>
            Chargement des vraies données StockPilot…
          </div>
        )}

        {!liveStatus.loading && !liveStatus.isLive && (
          <div
            className="adm-card"
            style={{
              maxWidth: 620,
              margin: '24px auto',
              padding: '28px 24px',
              textAlign: 'center',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 14
            }}
          >
            <span className="adm-icon-sq warn" style={{ width: 48, height: 48, borderRadius: 14 }}>
              <AdminIcon name="lock" size={22} />
            </span>
            <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>
              Accès réservé au super administrateur
            </h2>
            <p style={{ margin: 0, fontSize: 13.5, color: 'var(--adm-muted)', lineHeight: 1.55 }}>
              {liveStatus.error ||
                'Connectez-vous avec votre compte propriétaire de la plateforme (is_super_admin = true) pour consulter les vraies statistiques.'}
            </p>
            <p style={{ margin: 0, fontSize: 12, color: 'var(--adm-muted)', lineHeight: 1.5 }}>
              Aucune donnée fictive n&apos;est affichée afin de garantir l&apos;exactitude de vos indicateurs.
            </p>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center', marginTop: 4 }}>
              <a href="/" className="adm-btn">
                Se connecter sur StockPilot
              </a>
              <button type="button" className="adm-btn adm-btn-primary" onClick={syncLiveData}>
                <AdminIcon name="refresh" size={14} />
                <span>Réessayer</span>
              </button>
            </div>
          </div>
        )}

        {/* ========== AVERTISSEMENTS PERMISSIONS TABLES ========== */}
        {liveStatus.isLive && liveStatus.warnings.length > 0 && (
          <div
            className="adm-card"
            style={{
              marginBottom: 16,
              background: '#fff7e0',
              borderColor: '#f2dc84',
              color: '#6b4500',
              fontSize: 13
            }}
          >
            <strong>Certaines tables ne sont pas encore accessibles au serveur :</strong>{' '}
            {liveStatus.warnings.join(' · ')}. Exécutez la migration SQL{' '}
            <code>20261221_admin_console_tables.sql</code> dans Supabase pour tout activer.
          </div>
        )}

        {/* ========== ÉCRAN 1 : APERÇU ========== */}
        {liveStatus.isLive && route === 'apercu' && (
          <>
            <div className="adm-seg" role="group" aria-label="Période d'analyse">
              {[7, 30, 90].map((p) => (
                <button
                  key={p}
                  type="button"
                  aria-pressed={period === p}
                  onClick={() => setPeriod(p)}
                >
                  {p} jours
                </button>
              ))}
            </div>

            <div className="adm-kpi-grid">
              <div className="adm-card adm-kpi-card">
                <div className="adm-kpi-label">
                  <AdminIcon name="users" size={16} />
                  <span>Comptes</span>
                </div>
                <div className="adm-kpi-value">{kpis.totalAccounts}</div>
                <div className="adm-kpi-detail">
                  +{kpis.newSignups} sur {kpis.periode} jours
                </div>
              </div>

              <div className="adm-card adm-kpi-card">
                <div className="adm-kpi-label">
                  <AdminIcon name="clock" size={16} />
                  <span>Essais en cours</span>
                </div>
                <div className="adm-kpi-value">{kpis.trialsCount}</div>
                <div className="adm-kpi-detail">
                  {kpis.trialsEndingSoon} se terminent sous 3 jours
                </div>
              </div>

              <div className="adm-card adm-kpi-card">
                <div className="adm-kpi-label">
                  <AdminIcon name="checkCircle" size={16} />
                  <span>Abonnés actifs</span>
                </div>
                <div className="adm-kpi-value">{kpis.activeSubscribers}</div>
                <div className="adm-kpi-detail">
                  {kpis.graceCount} en période de grâce
                </div>
              </div>

              <div className="adm-card adm-kpi-card">
                <div className="adm-kpi-label">
                  <AdminIcon name="coin" size={16} />
                  <span>Encaissé sur {kpis.periode} jours</span>
                </div>
                <div className="adm-kpi-value">{formatFcfa(kpis.revenueCurrent)}</div>
                <div
                  className={`adm-kpi-detail ${
                    kpis.revenueDeltaPct === null
                      ? ''
                      : kpis.revenueDeltaPct >= 0
                        ? 'up'
                        : 'down'
                  }`}
                >
                  {kpis.revenueDeltaPct === null
                    ? 'Première période analysée'
                    : `${kpis.revenueDeltaPct >= 0 ? '+' : ''}${kpis.revenueDeltaPct} % vs période précédente`}
                </div>
              </div>

              <div className="adm-card adm-kpi-card">
                <div className="adm-kpi-label">
                  <AdminIcon name="trendUp" size={16} />
                  <span>Revenu mensuel récurrent</span>
                </div>
                <div className="adm-kpi-value">{formatFcfa(kpis.mrr)}</div>
                <div className="adm-kpi-detail">Abonnements actifs et en grâce</div>
              </div>

              <div className="adm-card adm-kpi-card">
                <div className="adm-kpi-label">
                  <AdminIcon name="percent" size={16} />
                  <span>Conversion essai → abonné</span>
                </div>
                <div className="adm-kpi-value">{kpis.conversionPct} %</div>
                <div className="adm-kpi-detail">
                  {kpis.paidAccountsCount} abonnés sur {kpis.conversionDenom} essais terminés
                </div>
              </div>
            </div>

            <div className="adm-row-chart">
              <SignupsChart data={signups} />

              <section className="adm-card">
                <div className="adm-card-head">
                  <div>
                    <h2 className="adm-card-title">Activation des nouveaux comptes</h2>
                    <p className="adm-card-sub">Combien vont jusqu&apos;au paiement</p>
                  </div>
                </div>
                <div className="adm-hbars">
                  {funnel.map((step) => (
                    <div key={step.key}>
                      <div className="adm-hbar-top">
                        <span>{step.label}</span>
                        <strong>
                          {step.count} · {step.pct} %
                        </strong>
                      </div>
                      <div className="adm-hbar-track">
                        <div
                          className="adm-hbar-fill"
                          style={{ width: `${step.pct}%`, background: step.color }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            </div>

            <div className="adm-row-2">
              <section className="adm-card">
                <div className="adm-card-head">
                  <div>
                    <h2 className="adm-card-title">Revenu mensuel récurrent</h2>
                    <p className="adm-card-sub">Par plan, abonnés actifs et en période de grâce</p>
                  </div>
                </div>
                <div className="adm-kpi-value" style={{ fontSize: 26, marginBottom: 16 }}>
                  {formatFcfa(mrrData.total)} <span style={{ fontSize: 14, fontWeight: 600, color: 'var(--adm-muted)' }}>/ mois</span>
                </div>
                <div className="adm-hbars">
                  {mrrData.items.map((plan) => (
                    <div key={plan.id}>
                      <div className="adm-hbar-top">
                        <span>
                          <strong>{plan.name}</strong> · {plan.count} comptes
                        </span>
                        <strong>{formatFcfa(plan.mrr)}</strong>
                      </div>
                      <div className="adm-hbar-track">
                        <div
                          className="adm-hbar-fill"
                          style={{ width: `${plan.pct}%`, background: plan.color }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              <section className="adm-card">
                <div className="adm-card-head">
                  <div>
                    <h2 className="adm-card-title">À traiter maintenant</h2>
                    <p className="adm-card-sub">Les actions les plus urgentes</p>
                  </div>
                  <button
                    type="button"
                    className="adm-btn"
                    onClick={() => navigate('a-traiter')}
                  >
                    Tout voir
                  </button>
                </div>
                {tasksData.items.filter((t) => !t.done).slice(0, 4).length === 0 ? (
                  <div className="adm-empty">Tout est à jour, bravo.</div>
                ) : (
                  <div className="adm-task-list">
                    {tasksData.items
                      .filter((t) => !t.done)
                      .slice(0, 4)
                      .map((task) => (
                        <div key={task.id} className="adm-task-row">
                          <div className={`adm-icon-sq ${task.tone}`}>
                            <AdminIcon name={task.icon} size={17} />
                          </div>
                          <div className="adm-task-body">
                            <div className="adm-task-title">{task.title}</div>
                            <div className="adm-task-detail">{task.detail}</div>
                          </div>
                          <button
                            type="button"
                            className="adm-btn"
                            onClick={(e) => openAccountDrawer(task.accountId, e.currentTarget)}
                          >
                            Ouvrir
                          </button>
                        </div>
                      ))}
                  </div>
                )}
              </section>
            </div>

            <section className="adm-card">
              <div className="adm-card-head">
                <h2 className="adm-card-title">Derniers événements</h2>
                <button
                  type="button"
                  className="adm-btn-link"
                  onClick={() => navigate('evenements')}
                >
                  Voir tous
                </button>
              </div>
              {latestEvents.items.map((ev) => {
                const meta = EVENT_META[ev.type] || EVENT_META.signup;
                return (
                  <button
                    key={ev.id}
                    type="button"
                    className={`adm-event-row ${highlightedEventId === ev.id ? 'is-new' : ''}`}
                    onClick={(e) => openAccountDrawer(ev.accountId, e.currentTarget)}
                  >
                    <span className={`adm-icon-sq ${meta.tone}`}>
                      <AdminIcon name={meta.icon} size={17} />
                    </span>
                    <div className="adm-event-body">
                      <div className="adm-event-title">{ev.title}</div>
                      <div className="adm-event-detail">{ev.detail}</div>
                    </div>
                    <div className="adm-event-right">
                      <span className={`adm-badge adm-event-type-badge ${meta.tone}`}>
                        {meta.label}
                      </span>
                      <span className="adm-event-time">{formatRelativeTime(ev.at)}</span>
                    </div>
                  </button>
                );
              })}
            </section>
          </>
        )}

        {/* ========== ÉCRAN 2 : ÉVÉNEMENTS ========== */}
        {liveStatus.isLive && route === 'evenements' && (
          <section className="adm-card">
            <div className="adm-toolbar">
              <div className="adm-pills" role="group" aria-label="Filtrer les événements">
                {[
                  { key: 'tous', label: 'Tous' },
                  { key: 'inscriptions', label: 'Inscriptions' },
                  { key: 'paiements', label: 'Paiements' },
                  { key: 'abonnements', label: 'Abonnements' },
                  { key: 'surveiller', label: 'À surveiller' }
                ].map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    className="adm-pill"
                    aria-pressed={eventFilter === f.key}
                    onClick={() => {
                      setEventFilter(f.key);
                      setEventPage(1);
                    }}
                  >
                    <span>{f.label}</span>
                    <span className="adm-pill-count">{eventsData.counts[f.key] ?? 0}</span>
                  </button>
                ))}
              </div>

              <input
                type="search"
                className="adm-input"
                placeholder="Rechercher une boutique…"
                aria-label="Rechercher un événement par nom de boutique"
                value={eventSearch}
                onChange={(e) => {
                  setEventSearch(e.target.value);
                  setEventPage(1);
                }}
              />

              <button
                type="button"
                className="adm-btn adm-btn-primary"
                onClick={handleSimulate}
                style={{ marginLeft: 'auto' }}
              >
                <AdminIcon name="bolt" size={15} />
                <span>Simuler un événement</span>
              </button>
            </div>

            {groupedEvents.length === 0 ? (
              <div className="adm-empty">Aucun événement ne correspond à votre filtre.</div>
            ) : (
              groupedEvents.map((group) => (
                <div key={group.label}>
                  <h2 className="adm-day-heading">{group.label}</h2>
                  {group.items.map((ev) => {
                    const meta = EVENT_META[ev.type] || EVENT_META.signup;
                    return (
                      <button
                        key={ev.id}
                        type="button"
                        className={`adm-event-row ${highlightedEventId === ev.id ? 'is-new' : ''}`}
                        onClick={(e) => openAccountDrawer(ev.accountId, e.currentTarget)}
                      >
                        <span className={`adm-icon-sq ${meta.tone}`}>
                          <AdminIcon name={meta.icon} size={17} />
                        </span>
                        <div className="adm-event-body">
                          <div className="adm-event-title">{ev.title}</div>
                          <div className="adm-event-detail">{ev.detail}</div>
                        </div>
                        <div className="adm-event-right">
                          <span className={`adm-badge adm-event-type-badge ${meta.tone}`}>
                            {meta.label}
                          </span>
                          <span className="adm-event-time">{formatRelativeTime(ev.at)}</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              ))
            )}

            {eventsData.hasMore && (
              <div style={{ textAlign: 'center', marginTop: 14 }}>
                <button
                  type="button"
                  className="adm-btn"
                  onClick={() => setEventPage((p) => p + 1)}
                >
                  Afficher plus
                </button>
              </div>
            )}
          </section>
        )}

        {/* ========== ÉCRAN 3 : À TRAITER ========== */}
        {liveStatus.isLive && route === 'a-traiter' && (
          <>
            <div className="adm-kpi-grid cols-3">
              <div className="adm-card adm-kpi-card">
                <div className="adm-kpi-label">
                  <AdminIcon name="tasks" size={16} />
                  <span>Tâches ouvertes</span>
                </div>
                <div className="adm-kpi-value">{tasksData.openCount}</div>
                <div className="adm-kpi-detail">sur {tasksData.total} au total</div>
              </div>
              <div className="adm-card adm-kpi-card">
                <div className="adm-kpi-label">
                  <AdminIcon name="alert" size={16} />
                  <span>Paiements à traiter</span>
                </div>
                <div className="adm-kpi-value">{tasksData.paymentsToHandle}</div>
                <div className="adm-kpi-detail">échoués ou à vérifier</div>
              </div>
              <div className="adm-card adm-kpi-card">
                <div className="adm-kpi-label">
                  <AdminIcon name="checkCircle" size={16} />
                  <span>Tâches faites</span>
                </div>
                <div className="adm-kpi-value">{tasksData.doneCount}</div>
                <div className="adm-kpi-detail">traitées dans la session</div>
              </div>
            </div>

            <section className="adm-card">
              <div className="adm-card-head">
                <div>
                  <h2 className="adm-card-title">File d&apos;actions</h2>
                  <p className="adm-card-sub">Cochez une tâche quand elle est faite</p>
                </div>
              </div>
              {tasksData.items.length === 0 ? (
                <div className="adm-empty">Tout est à jour, bravo.</div>
              ) : (
                <div className="adm-task-list">
                  {tasksData.items.map((task) => (
                  <div key={task.id} className={`adm-task-row ${task.done ? 'is-done' : ''}`}>
                    <div className={`adm-icon-sq ${task.tone}`}>
                      <AdminIcon name={task.icon} size={17} />
                    </div>
                    <div className="adm-task-body">
                      <div className="adm-task-title">{task.title}</div>
                      <div className="adm-task-detail">{task.detail}</div>
                    </div>
                    <div className="adm-task-actions">
                      <button
                        type="button"
                        className="adm-btn"
                        onClick={(e) => openAccountDrawer(task.accountId, e.currentTarget)}
                      >
                        Ouvrir
                      </button>
                      <button
                        type="button"
                        className={`adm-btn ${task.done ? '' : 'adm-btn-primary'}`}
                        onClick={() => handleToggleTask(task.id)}
                      >
                        {task.done ? 'Rouvrir' : 'Marquer comme fait'}
                      </button>
                    </div>
                  </div>
                ))}
                </div>
              )}
            </section>
          </>
        )}

        {/* ========== ÉCRAN 4 : COMPTES ========== */}
        {liveStatus.isLive && route === 'comptes' && (
          <section className="adm-card">
            <div className="adm-toolbar">
              <div className="adm-pills" role="group" aria-label="Filtrer les comptes">
                {[
                  { key: 'tous', label: 'Tous' },
                  { key: 'trial', label: 'Essais' },
                  { key: 'active', label: 'Actifs' },
                  { key: 'grace', label: 'En grâce' },
                  { key: 'read_only', label: 'Lecture seule' },
                  { key: 'inactive', label: 'Inactifs' },
                  { key: 'trial_ended', label: 'Essais terminés' }
                ].map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    className="adm-pill"
                    aria-pressed={accountFilter === f.key}
                    onClick={() => setAccountFilter(f.key)}
                  >
                    <span>{f.label}</span>
                    <span className="adm-pill-count">{accountsData.counts[f.key] ?? 0}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="adm-toolbar">
              <input
                type="search"
                className="adm-input"
                placeholder="Rechercher boutique ou ville…"
                aria-label="Rechercher un compte par boutique ou ville"
                value={accountSearch}
                onChange={(e) => setAccountSearch(e.target.value)}
              />
              <select
                className="adm-select"
                aria-label="Trier les comptes"
                value={accountSort}
                onChange={(e) => setAccountSort(e.target.value)}
              >
                <option value="recents">Plus récents</option>
                <option value="echeance">Échéance la plus proche</option>
                <option value="revenu">Revenu le plus élevé</option>
                <option value="activite">Activité récente</option>
                <option value="nom">Nom (A à Z)</option>
              </select>
              <span style={{ marginLeft: 'auto', fontSize: 13, color: 'var(--adm-muted)', fontWeight: 600 }}>
                {accountsData.total} compte{accountsData.total > 1 ? 's' : ''}
              </span>
            </div>

            {accountsData.items.length === 0 ? (
              <div className="adm-empty">Aucun compte ne correspond à votre recherche.</div>
            ) : (
              <div className="adm-table-wrap">
                <table className="adm-table">
                  <thead>
                    <tr>
                      <th>Boutique</th>
                      <th>Plan</th>
                      <th>Statut</th>
                      <th>Échéance</th>
                      <th>Boutiques / util.</th>
                      <th>Dernière activité</th>
                      <th className="right">Revenu / mois</th>
                    </tr>
                  </thead>
                  <tbody>
                    {accountsData.items.map((acc) => (
                      <tr key={acc.id}>
                        <td data-label="Boutique">
                          <div>
                            <button
                              type="button"
                              className="adm-shop-btn"
                              onClick={(e) => openAccountDrawer(acc.id, e.currentTarget)}
                            >
                              {acc.name}
                            </button>
                            <div className="adm-sub-cell">
                              {acc.city} · {acc.shortId || acc.id}
                            </div>
                          </div>
                        </td>
                        <td data-label="Plan">
                          <div>
                            <strong>{acc.plan === 'trial' ? 'Essai (Business)' : PLANS[acc.plan]?.name}</strong>
                            {acc.duration && (
                              <div className="adm-sub-cell">{DURATIONS[acc.duration]?.label}</div>
                            )}
                          </div>
                        </td>
                        <td data-label="Statut">
                          <StatusBadge status={acc.status} />
                        </td>
                        <td data-label="Échéance">
                          <div>
                            <div>{formatShortDate(acc.dueAt)}</div>
                            <div className="adm-sub-cell">{formatDueRelative(acc)}</div>
                          </div>
                        </td>
                        <td data-label="Boutiques / util.">
                          {acc.shopsCount} / {acc.usersCount}
                        </td>
                        <td data-label="Dernière activité">{formatRelativeTime(acc.lastActivity)}</td>
                        <td data-label="Revenu / mois" className="right">
                          {acc.monthlyRevenue > 0 ? <strong>{formatFcfa(acc.monthlyRevenue)}</strong> : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* ========== ÉCRAN 5 : PAIEMENTS ========== */}
        {liveStatus.isLive && route === 'paiements' && (
          <>
            <div className="adm-kpi-grid cols-3">
              <div className="adm-card adm-kpi-card">
                <div className="adm-kpi-label">
                  <AdminIcon name="coin" size={16} />
                  <span>Encaissé sur 30 jours</span>
                </div>
                <div className="adm-kpi-value">{formatFcfa(paymentsData.collected30d)}</div>
                <div className="adm-kpi-detail">
                  {paymentsData.succeeded30dCount} paiements réussis
                </div>
              </div>
              <div className="adm-card adm-kpi-card">
                <div className="adm-kpi-label">
                  <AdminIcon name="xCircle" size={16} />
                  <span>Paiements échoués</span>
                </div>
                <div className="adm-kpi-value">{paymentsData.failedCount}</div>
                <div className="adm-kpi-detail">À relancer</div>
              </div>
              <div className="adm-card adm-kpi-card">
                <div className="adm-kpi-label">
                  <AdminIcon name="clock" size={16} />
                  <span>En attente</span>
                </div>
                <div className="adm-kpi-value">{paymentsData.pendingCount}</div>
                <div className="adm-kpi-detail">À vérifier</div>
              </div>
            </div>

            <section className="adm-card">
              <div className="adm-toolbar">
                <div className="adm-pills" role="group" aria-label="Filtrer les paiements">
                  {[
                    { key: 'tous', label: 'Tous' },
                    { key: 'reussi', label: 'Réussis' },
                    { key: 'echoue', label: 'Échoués' },
                    { key: 'en_attente', label: 'En attente' }
                  ].map((f) => (
                    <button
                      key={f.key}
                      type="button"
                      className="adm-pill"
                      aria-pressed={paymentFilter === f.key}
                      onClick={() => setPaymentFilter(f.key)}
                    >
                      <span>{f.label}</span>
                      <span className="adm-pill-count">{paymentsData.counts[f.key] ?? 0}</span>
                    </button>
                  ))}
                </div>
                <input
                  type="search"
                  className="adm-input"
                  placeholder="Boutique ou référence PAY-…"
                  aria-label="Rechercher un paiement par boutique ou référence"
                  value={paymentSearch}
                  onChange={(e) => setPaymentSearch(e.target.value)}
                  style={{ marginLeft: 'auto' }}
                />
              </div>

              {paymentsData.items.length === 0 ? (
                <div className="adm-empty">Aucun paiement ne correspond à votre recherche.</div>
              ) : (
                <div className="adm-table-wrap">
                  <table className="adm-table">
                    <thead>
                      <tr>
                        <th>Référence</th>
                        <th>Boutique</th>
                        <th>Plan</th>
                        <th>Durée</th>
                        <th className="right">Montant</th>
                        <th>Moyen</th>
                        <th>Statut</th>
                        <th>Date et heure</th>
                      </tr>
                    </thead>
                    <tbody>
                      {paymentsData.items.map((p) => (
                        <tr key={p.reference}>
                          <td data-label="Référence">
                            <strong>{p.reference}</strong>
                          </td>
                          <td data-label="Boutique">
                            <button
                              type="button"
                              className="adm-shop-btn"
                              onClick={(e) => openAccountDrawer(p.accountId, e.currentTarget)}
                            >
                              {p.shopName}
                            </button>
                          </td>
                          <td data-label="Plan">{PLANS[p.plan]?.name || p.plan}</td>
                          <td data-label="Durée">{DURATIONS[p.duration]?.label || p.duration}</td>
                          <td data-label="Montant" className="right">
                            <strong>{formatFcfa(p.amount)}</strong>
                          </td>
                          <td data-label="Moyen">{p.method}</td>
                          <td data-label="Statut">
                            <PaymentBadge status={p.status} />
                          </td>
                          <td data-label="Date et heure">{formatDateTime(p.at)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}
      </div>

      {/* PANNEAU LATÉRAL : FICHE DU COMPTE */}
      {selectedAccount && (
        <div
          className="adm-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label={`Fiche du compte ${selectedAccount.name}`}
          onClick={(e) => {
            if (e.target === e.currentTarget) closeAccountDrawer();
          }}
        >
          <div className="adm-drawer">
            <div className="adm-drawer-head">
              <div>
                <h2 className="adm-drawer-title">{selectedAccount.name}</h2>
                <div className="adm-sub-cell" style={{ fontSize: 13 }}>
                  {selectedAccount.city} · {selectedAccount.shortId || selectedAccount.id}
                </div>
                {selectedAccount.email && (
                  <div className="adm-sub-cell" style={{ fontSize: 12.5 }}>
                    {selectedAccount.email}
                  </div>
                )}
              </div>
              <button
                ref={drawerCloseRef}
                type="button"
                className="adm-icon-btn"
                aria-label="Fermer la fiche du compte"
                onClick={closeAccountDrawer}
              >
                <AdminIcon name="x" size={18} />
              </button>
            </div>

            <div>
              <StatusBadge status={selectedAccount.status} />
            </div>

            <div className="adm-facts-grid">
              <div className="adm-fact">
                <div className="adm-fact-label">Plan et durée</div>
                <div className="adm-fact-value">
                  {selectedAccount.plan === 'trial'
                    ? 'Essai 30 jours'
                    : `${PLANS[selectedAccount.plan]?.name} · ${DURATIONS[selectedAccount.duration]?.label || 'Mensuel'}`}
                </div>
              </div>
              <div className="adm-fact">
                <div className="adm-fact-label">
                  {selectedAccount.status === 'trial' ? "Fin d'essai" : 'Échéance'}
                </div>
                <div className="adm-fact-value">{formatShortDate(selectedAccount.dueAt)}</div>
              </div>
              <div className="adm-fact">
                <div className="adm-fact-label">Boutiques / utilisateurs</div>
                <div className="adm-fact-value">
                  {selectedAccount.shopsCount} / {selectedAccount.usersCount}
                </div>
              </div>
              <div className="adm-fact">
                <div className="adm-fact-label">Produits enregistrés</div>
                <div className="adm-fact-value">{selectedAccount.productsCount}</div>
              </div>
              <div className="adm-fact">
                <div className="adm-fact-label">Dernière activité</div>
                <div className="adm-fact-value">{formatRelativeTime(selectedAccount.lastActivity)}</div>
              </div>
              <div className="adm-fact">
                <div className="adm-fact-label">Revenu mensuel</div>
                <div className="adm-fact-value">
                  {selectedAccount.monthlyRevenue > 0 ? formatFcfa(selectedAccount.monthlyRevenue) : '—'}
                </div>
              </div>
            </div>

            <div className="adm-drawer-actions">
              {selectedAccount.status === 'trial' && (
                <button
                  type="button"
                  className="adm-btn adm-btn-primary"
                  onClick={() => handleExtendTrial(selectedAccount.id)}
                >
                  Prolonger l&apos;essai de 7 jours
                </button>
              )}
              <button
                type="button"
                className="adm-btn"
                onClick={handleSendReminder}
              >
                Envoyer un rappel
              </button>
              <button
                type="button"
                className="adm-btn"
                onClick={() => handleCopyId(selectedAccount.id)}
              >
                Copier l&apos;identifiant du compte
              </button>
            </div>

            <div>
              <h3 className="adm-card-title" style={{ marginBottom: 8 }}>
                Historique
              </h3>
              {selectedAccount.events.length === 0 ? (
                <div className="adm-sub-cell">Aucun événement enregistré.</div>
              ) : (
                selectedAccount.events.map((ev) => {
                  const meta = EVENT_META[ev.type] || EVENT_META.signup;
                  return (
                    <div key={ev.id} className="adm-event-row" style={{ cursor: 'default' }}>
                      <span className={`adm-icon-sq ${meta.tone}`}>
                        <AdminIcon name={meta.icon} size={16} />
                      </span>
                      <div className="adm-event-body">
                        <div className="adm-event-title">{ev.title}</div>
                        <div className="adm-event-detail">
                          {ev.detail} · {formatRelativeTime(ev.at)}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* TOAST */}
      {toast && (
        <div className="adm-toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  );
}
