import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  LayoutDashboard,
  List,
  Clock,
  Users,
  CreditCard,
  ArrowLeft,
  Search,
  Filter,
  Copy,
  Download,
  RefreshCw,
  Bell,
  ChevronRight,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertTriangle,
  Menu,
  X,
  Shield,
  UserCheck,
  Loader2,
} from 'lucide-react';

/* ------------------------------------------------------------------ */
/*  PALETTE CONSOLE ADMIN STOCKPILOT                                  */
/*  Barre latérale #04391f · Actif #58e21c · Fond #f1f3fb · Jaune #ffd60a */
/* ------------------------------------------------------------------ */
const SIDEBAR = '#04391f';
const SIDEBAR_HOVER = '#0b522e';
const ACTIVE = '#58e21c';
const ACTIVE_BG = '#e8f5e9';
const BG = '#f1f3fb';
const CARD = '#FFFFFF';
const INK = '#17213D';
const MUTE = '#667085';
const LINE = '#e2e8f0';
const YELLOW = '#ffd60a';
const RED = '#dc2626';
const GREEN = '#059669';
const BLUE = '#1717F5';

const fmt = (n) => Number(n || 0).toLocaleString('fr-FR');

const SCREENS = [
  { key: 'overview', label: 'Aperçu', icon: <LayoutDashboard size={18} /> },
  { key: 'events', label: 'Événements', icon: <List size={18} /> },
  { key: 'triage', label: 'À traiter', icon: <Clock size={18} /> },
  { key: 'accounts', label: 'Comptes', icon: <Users size={18} /> },
  { key: 'payments', label: 'Paiements', icon: <CreditCard size={18} /> },
];

export default function AdminConsole({ onLogout, currentUser }) {
  const [screen, setScreen] = useState('overview');
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [loading, setLoading] = useState({});
  const [data, setData] = useState({
    events: [],
    audit: [],
    accounts: [],
    payments: [],
    stats: {},
  });
  const [refreshTimer, setRefreshTimer] = useState(null);
  const [selectedAccount, setSelectedAccount] = useState(null);
  const [filters, setFilters] = useState({
    eventsType: '',
    eventsSeverity: '',
    paymentsMethod: '',
    paymentsStatus: '',
    accountsRole: '',
  });
  const [searchQuery, setSearchQuery] = useState('');

  /* -------------------------------------------------------------- */
  /*  APPELS API VERS LES ROUTES ADMIN PROTÉGÉES                    */
  /* -------------------------------------------------------------- */
  const fetchAdmin = useCallback(async (path) => {
    setLoading((prev) => ({ ...prev, [path]: true }));
    try {
      const res = await fetch(`/api/admin/${path}`, {
        headers: { Accept: 'application/json' },
        credentials: 'include',
      });
      if (!res.ok) {
        if (res.status === 403) {
          throw new Error('Accès réservé au super administrateur.');
        }
        throw new Error(`Erreur ${res.status}`);
      }
      return await res.json();
    } catch (err) {
      console.error(`Erreur admin ${path}:`, err);
      throw err;
    } finally {
      setLoading((prev) => ({ ...prev, [path]: false }));
    }
  }, []);

  const loadStats = useCallback(async () => {
    try {
      const [eventsRes, accountsRes, paymentsRes] = await Promise.all([
        fetchAdmin('events?limit=50'),
        fetchAdmin('accounts?limit=50'),
        fetchAdmin('payments?limit=50'),
      ]);
      setData((prev) => ({
        ...prev,
        events: (eventsRes && eventsRes.events) || [],
        accounts: (accountsRes && accountsRes.accounts) || [],
        payments: (paymentsRes && paymentsRes.payments) || [],
      }));
    } catch (e) {
      // erreurs déjà loguées
    }
  }, [fetchAdmin]);

  const loadAudit = useCallback(async () => {
    try {
      const res = await fetchAdmin('audit?limit=50');
      setData((prev) => ({ ...prev, audit: (res && res.audit) || [] }));
    } catch (e) {
      // ignoré
    }
  }, [fetchAdmin]);

  const loadAll = useCallback(() => {
    loadStats();
    loadAudit();
  }, [loadStats, loadAudit]);

  useEffect(() => {
    loadAll();
    const timer = setInterval(loadAll, 30000); // rafraîchissement 30s
    return () => clearInterval(timer);
  }, [loadAll]);

  /* -------------------------------------------------------------- */
  /*  DONNÉES FILTRÉES                                              */
  /* -------------------------------------------------------------- */
  const filteredEvents = useMemo(() => {
    return data.events.filter((e) => {
      const q = searchQuery.toLowerCase();
      const matchSearch =
        !q ||
        (e.detail && JSON.stringify(e.detail).toLowerCase().includes(q)) ||
        e.type.toLowerCase().includes(q) ||
        (e.account_type || '').toLowerCase().includes(q);
      const matchType = !filters.eventsType || e.type === filters.eventsType;
      const matchSev = !filters.eventsSeverity || e.severity === filters.eventsSeverity;
      return matchSearch && matchType && matchSev;
    });
  }, [data.events, searchQuery, filters.eventsType, filters.eventsSeverity]);

  const filteredAccounts = useMemo(() => {
    return data.accounts.filter((a) => {
      const q = searchQuery.toLowerCase();
      const matchSearch =
        !q ||
        (a.email && a.email.toLowerCase().includes(q)) ||
        (a.full_name && a.full_name.toLowerCase().includes(q)) ||
        (a.company_name && a.company_name.toLowerCase().includes(q));
      const matchRole = !filters.accountsRole || a.role === filters.accountsRole;
      return matchSearch && matchRole;
    });
  }, [data.accounts, searchQuery, filters.accountsRole]);

  const filteredPayments = useMemo(() => {
    return data.payments.filter((p) => {
      const q = searchQuery.toLowerCase();
      const matchSearch =
        !q ||
        (p.reference && p.reference.toLowerCase().includes(q)) ||
        (p.email && p.email.toLowerCase().includes(q));
      const matchMethod = !filters.paymentsMethod || p.method === filters.paymentsMethod;
      const matchStatus = !filters.paymentsStatus || p.status === filters.paymentsStatus;
      return matchSearch && matchMethod && matchStatus;
    });
  }, [data.payments, searchQuery, filters.paymentsMethod, filters.paymentsStatus]);

  /* -------------------------------------------------------------- */
  /*  ACTIONS DE COMPTE                                             */
  /* -------------------------------------------------------------- */
  const handleAccountAction = async (accountId, action) => {
    if (!window.confirm(`Confirmer l'action "${action}" sur ce compte ?`)) return;
    try {
      setLoading((prev) => ({ ...prev, ['action_' + action]: true }));
      const res = await fetch('/api/admin/account-action', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({ account_id: accountId, action }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || `Erreur ${res.status}`);
      }
      const result = await res.json();
      showToast(result.message || 'Action effectuée ✓', 'success');
      loadStats();
      setSelectedAccount(null);
    } catch (err) {
      showToast(err.message || 'Échec de l action', 'error');
    } finally {
      setLoading((prev) => ({ ...prev, ['action_' + action]: false }));
    }
  };

  /* -------------------------------------------------------------- */
  /*  TOAST                                                         */
  /* -------------------------------------------------------------- */
  const [toast, setToast] = useState(null);
  const showToast = (msg, type = 'info') => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 4000);
  };

  /* -------------------------------------------------------------- */
  /*  RENDU                                                         */
  /* -------------------------------------------------------------- */
  const isMobile = window.innerWidth < 768;

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        minHeight: '100vh',
        background: BG,
        color: INK,
        fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
      }}
    >
      {/* EN-TÊTE MOBILE (burger) */}
      {isMobile && sidebarOpen ? (
        <div style={{ padding: 12, background: CARD, borderBottom: `1px solid ${LINE}`, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <button onClick={() => setSidebarOpen(false)} style={{ background: 'none', border: 'none', color: INK, fontSize: 20, cursor: 'pointer' }}>
            <X size={24} />
          </button>
          <h1 style={{ margin: 0, fontSize: 18, fontWeight: 800, color: INK, flex: 1, textAlign: 'center' }}>Console Admin</h1>
          <div style={{ width: 24 }} />
        </div>
      ) : null}

      {/* BARRE LATÉRALE */}
      {!isMobile && (
        <aside
          style={{
            width: 260,
            background: SIDEBAR,
            color: '#fff',
            display: 'flex',
            flexDirection: 'column',
            height: '100vh',
            position: 'fixed',
            left: 0,
            top: 0,
            bottom: 0,
            zIndex: 40,
            boxShadow: '2px 0 6px rgba(0,0,0,0.1)',
          }}
        >
          <div style={{ padding: 20, display: 'flex', alignItems: 'center', gap: 10, borderBottom: `1px solid rgba(255,255,255,0.1)` }}>
            <Shield size={24} style={{ color: ACTIVE }} />
            <div style={{ fontWeight: 800, fontSize: 17, letterSpacing: 0.5, color: '#fff' }}>StockPilot</div>
          </div>
          <div style={{ padding: 16, fontSize: 11, color: 'rgba(255,255,255,0.6)', textTransform: 'uppercase', letterSpacing: 1, fontWeight: 700 }}>
            CONSOLE ADMIN
          </div>
          <nav style={{ flex: 1, padding: '8px 0' }}>
            {SCREENS.map((s) => {
              const active = screen === s.key;
              return (
                <button
                  key={s.key}
                  onClick={() => { setScreen(s.key); if (isMobile) setSidebarOpen(false); }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    width: '100%',
                    padding: '10px 20',
                    background: active ? ACTIVE_BG : 'transparent',
                    color: active ? SIDEBAR : 'rgba(255,255,255,0.85)',
                    border: 'none',
                    borderRight: active ? `4px solid ${ACTIVE}` : 'none',
                    fontSize: 14,
                    fontWeight: 600,
                    cursor: 'pointer',
                    borderRadius: active ? '0 10px 10px 0' : '0',
                  }}
                >
                  {s.icon}
                  <span>{s.label}</span>
                </button>
              );
            })}
          </nav>
          <div style={{ padding: 20, borderTop: `1px solid rgba(255,255,255,0.1)` }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16, paddingBottom: 12, borderBottom: `1px solid rgba(255,255,255,0.1)` }}>
              <UserCheck size={20} style={{ color: ACTIVE }} />
              <div>
                <div style={{ fontWeight: 700, fontSize: 13, color: '#fff' }}>{currentUser?.email || 'Super Admin'}</div>
                <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.6)' }}>Super Administrateur</div>
              </div>
            </div>
            <button
              onClick={onLogout}
              style={{
                width: '100%',
                padding: '10px 16',
                background: 'rgba(255,255,255,0.08)',
                border: '1px solid rgba(255,255,255,0.15)',
                borderRadius: 10,
                color: '#fff',
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <span>Déconnexion</span>
              <LogOutIcon size={16} />
            </button>
          </div>
        </aside>
      )}

      {/* CONTENU PRINCIPAL */}
      <main
        style={{
          marginLeft: !isMobile ? 260 : 0,
          padding: 20,
          minHeight: '100vh',
          width: !isMobile ? `calc(100% - 260px)` : '100%',
          transition: 'margin-left 0.2s',
        }}
      >
        {/* EN-TÊTE CONTENU */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 20, flexWrap: 'wrap', gap: 12 }}>
          {!isMobile && (
            <button
              onClick={() => setSidebarOpen(!sidebarOpen)}
              style={{ background: 'none', border: 'none', color: MUTE, fontSize: 20, cursor: 'pointer', display: 'none' }}
            >
              <Menu size={24} />
            </button>
          )}
          <div>
            <h1 style={{ margin: 0, fontSize: 22, fontWeight: 800, color: INK, letterSpacing: -0.5 }}>
              {SCREENS.find((s) => s.key === screen)?.label || 'Admin'}
            </h1>
            <p style={{ margin: '4px 0 0', fontSize: 13, color: MUTE }}>Console de gestion — StockPilot</p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              onClick={loadAll}
              disabled={loading.stats || loading.events}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                padding: '8px 14px',
                background: CARD,
                border: `1px solid ${LINE}`,
                borderRadius: 10,
                color: INK,
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              {loading.stats || loading.events ? <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} /> : <RefreshCw size={14} />}
              Rafraîchir
            </button>
          </div>
        </div>

        {/* TOAST */}
        {toast && (
          <div
            style={{
              position: 'fixed',
              top: 20,
              right: !isMobile ? 280 : 20,
              padding: '12px 16',
              background: toast.type === 'error' ? RED : toast.type === 'success' ? GREEN : BLUE,
              color: '#fff',
              borderRadius: 10,
              fontSize: 13,
              fontWeight: 600,
              boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
              zIndex: 100,
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            {toast.type === 'error' ? <AlertTriangle size={16} /> : toast.type === 'success' ? <CheckCircle2 size={16} /> : <Bell size={16} />}
            {toast.msg}
          </div>
        )}

        {/* ÉCRANS */}
        {screen === 'overview' && <OverviewScreen stats={data.stats} accounts={data.accounts} payments={data.payments} events={data.events} />}
        {screen === 'events' && <EventsScreen events={filteredEvents} loading={loading.events} filters={filters} setFilters={setFilters} searchQuery={searchQuery} setSearchQuery={setSearchQuery} />}
        {screen === 'triage' && <TriageScreen events={data.events} loading={loading.events} />}
        {screen === 'accounts' && (
          <AccountsScreen
            accounts={filteredAccounts}
            loading={loading.accounts}
            onAccountAction={handleAccountAction}
            setSelectedAccount={setSelectedAccount}
            selectedAccount={selectedAccount}
            filters={filters}
            setFilters={setFilters}
            searchQuery={searchQuery}
            setSearchQuery={setSearchQuery}
          />
        )}
        {screen === 'payments' && (
          <PaymentsScreen payments={filteredPayments} loading={loading.payments} filters={filters} setFilters={setFilters} searchQuery={searchQuery} setSearchQuery={setSearchQuery} />
        )}

        {/* FICHE COMPTE DÉTAILLÉE (modal) */}
        {selectedAccount && (
          <AccountDetailModal
            account={selectedAccount}
            onClose={() => setSelectedAccount(null)}
            onAccountAction={(action) => handleAccountAction(selectedAccount.id, action)}
            loading={loading['action_prolonger_essai'] || loading['action_envoyer_rappel']}
          />
        )}
      </main>

      {/* BOURGER MOBILE OUVERT */}
      {isMobile && sidebarOpen && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 39 }} onClick={() => setSidebarOpen(false)} />
      )}
    </div>
  );
}

/* ================================================================ */
/*  SOUS-COMPOSANTES                                                */
/* ================================================================ */

/* -------- Aperçu -------- */
function OverviewScreen({ stats, accounts, payments, events }) {
  const totalAccounts = accounts.length;
  const activeSubs = accounts.filter((a) => a.subscription_status === 'actif').length;
  const trialAccounts = accounts.filter((a) => a.subscription_status === 'essai' || a.subscription_status === 'grace').length;
  const totalRevenue = payments.reduce((acc, p) => acc + (p.status === 'réussi' ? Number(p.amount || 0) : 0), 0);
  const criticalEvents = events.filter((e) => e.severity === 'critical' || e.severity === 'error').length;

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, '@media (min-width: 768px)': { gridTemplateColumns: 'repeat(4, 1fr)' } }}>
      {[
        { label: 'Comptes totaux', value: fmt(totalAccounts), icon: <UsersIcon />, color: BLUE },
        { label: 'Abonnements actifs', value: fmt(activeSubs), icon: <CheckCircleIcon />, color: GREEN },
        { label: 'Essais / grâce', value: fmt(trialAccounts), icon: <ClockIcon />, color: YELLOW },
        { label: 'Revenus plateforme', value: `${fmt(totalRevenue)} FCFA`, icon: <CreditCardIcon />, color: ACTIVE },
        { label: 'Événements critiques', value: fmt(criticalEvents), icon: <AlertIcon />, color: RED },
        { label: 'Paiements (24h)', value: fmt(payments.length), icon: <ListIcon />, color: MUTE },
      ].map((card, i) => (
        <StatCard key={i} {...card} />
      ))}
    </div>
  );
}

function StatCard({ label, value, icon, color }) {
  return (
    <div style={{ background: CARD, border: `1px solid ${LINE}`, borderRadius: 14, padding: 16, boxShadow: '0 1px 3px rgba(0,0,0,0.04)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
      <div>
        <div style={{ fontSize: 11, color: MUTE, textTransform: 'uppercase', letterSpacing: 0.5, fontWeight: 700 }}>{label}</div>
        <div style={{ fontSize: 21, fontWeight: 800, color: INK, marginTop: 4 }}>{value}</div>
      </div>
      <div style={{ width: 36, height: 36, borderRadius: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', background: `${color}15`, color: color }}>{icon}</div>
    </div>
  );
}

/* -------- Événements -------- */
function EventsScreen({ events, loading, filters, setFilters, searchQuery, setSearchQuery }) {
  const types = [...new Set(events.map((e) => e.type).filter(Boolean))];
  const severities = ['info', 'warning', 'error', 'critical'];

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 14, '@media (min-width: 768px)': { gridTemplateColumns: '1fr' } }}>
      {/* Barre de recherche & filtres */}
      <div style={{ background: CARD, border: `1px solid ${LINE}`, borderRadius: 14, padding: 14, boxShadow: '0 1px 2px rgba(0,0,0,0.04)', display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <SearchIcon size={16} style={{ color: MUTE }} />
          <input
            placeholder="Rechercher un événement…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{ flex: 1, minWidth: 140, padding: '8px 10px', border: `1px solid ${LINE}`, borderRadius: 8, fontSize: 13, background: '#fafafa' }}
          />
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 6 }}>
          <select
            value={filters.eventsType || ''}
            onChange={(e) => setFilters({ ...filters, eventsType: e.target.value })}
            style={{ padding: '8px 10px', border: `1px solid ${LINE}`, borderRadius: 8, fontSize: 12, background: '#fafafa' }}
          >
            <option value="">Tous les types</option>
            {types.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
          <select
            value={filters.eventsSeverity || ''}
            onChange={(e) => setFilters({ ...filters, eventsSeverity: e.target.value })}
            style={{ padding: '8px 10px', border: `1px solid ${LINE}`, borderRadius: 8, fontSize: 12, background: '#fafafa' }}
          >
            <option value="">Toutes sévérités</option>
            {severities.map((s) => <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>)}
          </select>
        </div>
      </div>

      {/* Liste */}
      <div style={{ background: CARD, border: `1px solid ${LINE}`, borderRadius: 14, boxShadow: '0 1px 2px rgba(0,0,0,0.04)', overflow: 'hidden' }}>
        {loading ? (
          <div style={{ padding: 30, textAlign: 'center', color: MUTE }}><Loader2 size={20} style={{ animation: 'spin 1s linear infinite' }} /> Chargement…</div>
        ) : events.length === 0 ? (
          <div style={{ padding: 30, textAlign: 'center', color: MUTE }}>Aucun événement pour le moment.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {events.map((e) => (
              <div key={e.id} style={{ padding: '10px 14', borderBottom: `1px solid ${LINE}`, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 2 }}>
                    <span
                      style={{
                        fontSize: 10,
                        fontWeight: 700,
                        textTransform: 'uppercase',
                        padding: '2px 8px',
                        borderRadius: 12,
                        background: severityBg(e.severity),
                        color: severityColor(e.severity),
                      }}
                    >
                      {e.severity}
                    </span>
                    <span style={{ fontSize: 11, color: MUTE, fontWeight: 600, letterSpacing: 0.4 }}>{e.type}</span>
                  </div>
                  <div style={{ fontSize: 13, color: INK, fontWeight: 600, marginBottom: 2 }}>{eventLabel(e.type)}</div>
                  {e.detail && (
                    <div style={{ fontSize: 11.5, color: MUTE, maxWidth: 600, whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                      {formatDetail(e.detail)}
                    </div>
                  )}
                  <div style={{ fontSize: 11, color: MUTE, marginTop: 4 }}>
                    {e.account_type} • {e.account_id || '—'} • {new Date(e.created_at).toLocaleString('fr-FR')}
                  </div>
                </div>
                <div style={{ textAlign: 'right', fontSize: 11, color: MUTE, fontWeight: 600, minWidth: 140 }}>
                  {new Date(e.created_at).toLocaleString('fr-FR')}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* -------- À traiter -------- */
function TriageScreen({ events, loading }) {
  const now = new Date();
  const items = events.filter((e) => e.severity === 'warning' || e.severity === 'error' || e.severity === 'critical');

  return (
    <div style={{ background: CARD, border: `1px solid ${LINE}`, borderRadius: 14, boxShadow: '0 1px 2px rgba(0,0,0,0.04)', overflow: 'hidden' }}>
      <div style={{ padding: 14, background: 'rgba(255,214,10,0.08)', borderBottom: `1px solid ${LINE}`, display: 'flex', alignItems: 'center', gap: 8 }}>
        <AlertTriangle size={18} style={{ color: YELLOW }} />
        <div style={{ fontWeight: 700, fontSize: 14, color: INK }}>À traiter — {items.length} élément(s)</div>
        <span style={{ marginLeft: 'auto', fontSize: 11, color: MUTE }}>Priorité : sévérité warning / error / critical</span>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        {items.length === 0 ? (
          <div style={{ padding: 30, textAlign: 'center', color: MUTE }}>Rien à traiter pour le moment ✓</div>
        ) : (
          items.map((e) => (
            <div key={e.id} style={{ padding: '10px 14', borderBottom: `1px solid ${LINE}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 700, color: INK, fontSize: 13 }}>{eventLabel(e.type)}</div>
                <div style={{ fontSize: 11.5, color: MUTE }}>{formatDetail(e.detail)}</div>
                <div style={{ fontSize: 11, color: MUTE, marginTop: 2 }}>
                  {e.account_type} • {e.account_id || '—'} • {new Date(e.created_at).toLocaleString('fr-FR')}
                </div>
              </div>
              <span style={{ fontSize: 10, fontWeight: 700, textTransform: 'uppercase', padding: '2px 8px', borderRadius: 12, background: severityBg(e.severity), color: severityColor(e.severity) }}>
                {e.severity}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

/* -------- Comptes -------- */
function AccountsScreen({ accounts, loading, onAccountAction, setSelectedAccount, selectedAccount, filters, setFilters, searchQuery, setSearchQuery }) {
  const roles = [...new Set(accounts.map((a) => a.role).filter(Boolean))];

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 14, '@media (min-width: 768px)': { gridTemplateColumns: '1fr' } }}>
      <div style={{ background: CARD, border: `1px solid ${LINE}`, borderRadius: 14, padding: 14, boxShadow: '0 1px 2px rgba(0,0,0,0.04)', display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <SearchIcon size={16} style={{ color: MUTE }} />
          <input
            placeholder="Rechercher un compte (email, nom, entreprise)…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{ flex: 1, minWidth: 140, padding: '8px 10px', border: `1px solid ${LINE}`, borderRadius: 8, fontSize: 13, background: '#fafafa' }}
          />
        </div>
        <select
          value={filters.accountsRole || ''}
          onChange={(e) => setFilters({ ...filters, accountsRole: e.target.value })}
          style={{ padding: '8px 10px', border: `1px solid ${LINE}`, borderRadius: 8, fontSize: 12, background: '#fafafa' }}
        >
          <option value="">Tous les rôles</option>
          {roles.map((r) => <option key={r} value={r}>{r}</option>)}
        </select>
      </div>

      <div style={{ background: CARD, border: `1px solid ${LINE}`, borderRadius: 14, boxShadow: '0 1px 2px rgba(0,0,0,0.04)', overflow: 'hidden' }}>
        {loading ? (
          <div style={{ padding: 30, textAlign: 'center', color: MUTE }}><Loader2 size={20} style={{ animation: 'spin 1s linear infinite' }} /> Chargement…</div>
        ) : accounts.length === 0 ? (
          <div style={{ padding: 30, textAlign: 'center', color: MUTE }}>Aucun compte trouvé.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {accounts.map((acc) => (
              <div
                key={acc.id}
                style={{
                  padding: '10px 14',
                  borderBottom: `1px solid ${LINE}`,
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  cursor: 'pointer',
                  background: selectedAccount?.id === acc.id ? 'rgba(88,226,28,0.06)' : 'transparent',
                  transition: 'background 0.2s',
                  onClick: () => setSelectedAccount(acc),
                }}
              >
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 2 }}>
                    <span
                      style={{
                        fontSize: 10,
                        fontWeight: 700,
                        textTransform: 'uppercase',
                        padding: '2px 8px',
                        borderRadius: 12,
                        background: subStatusBg(acc.subscription_status),
                        color: subStatusColor(acc.subscription_status),
                      }}
                    >
                      {acc.subscription_status || '—'}
                    </span>
                    {acc.is_super_admin && (
                      <span style={{ fontSize: 10, fontWeight: 700, padding: '2px 8px', borderRadius: 12, background: BLUE, color: '#fff' }}>SUPER ADMIN</span>
                    )}
                  </div>
                  <div style={{ fontSize: 13.5, color: INK, fontWeight: 700, marginBottom: 2 }}>{acc.full_name || '—'}</div>
                  <div style={{ fontSize: 12, color: MUTE }}>{acc.email || '—'}</div>
                  {acc.company_name && <div style={{ fontSize: 11.5, color: MUTE, marginTop: 2 }}>{acc.company_name}</div>}
                </div>
                <div style={{ textAlign: 'right', fontSize: 11, color: MUTE, fontWeight: 600, minWidth: 150 }}>
                  {acc.subscription_plan ? acc.subscription_plan : '—'}
                  <div style={{ fontSize: 10, color: MUTE, marginTop: 2 }}>{acc.subscription_ends_at ? new Date(acc.subscription_ends_at).toLocaleDateString('fr-FR') : '—'}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* -------- Paiements -------- */
function PaymentsScreen({ payments, loading, filters, setFilters, searchQuery, setSearchQuery }) {
  const methods = [...new Set(payments.map((p) => p.method).filter(Boolean))];
  const statuses = [...new Set(payments.map((p) => p.status).filter(Boolean))];

  return (
    <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 14, '@media (min-width: 768px)': { gridTemplateColumns: '1fr' } }}>
      <div style={{ background: CARD, border: `1px solid ${LINE}`, borderRadius: 14, padding: 14, boxShadow: '0 1px 2px rgba(0,0,0,0.04)', display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <SearchIcon size={16} style={{ color: MUTE }} />
          <input
            placeholder="Rechercher un paiement (référence, email)…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            style={{ flex: 1, minWidth: 140, padding: '8px 10px', border: `1px solid ${LINE}`, borderRadius: 8, fontSize: 13, background: '#fafafa' }}
          />
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 6 }}>
          <select
            value={filters.paymentsMethod || ''}
            onChange={(e) => setFilters({ ...filters, paymentsMethod: e.target.value })}
            style={{ padding: '8px 10px', border: `1px solid ${LINE}`, borderRadius: 8, fontSize: 12, background: '#fafafa' }}
          >
            <option value="">Tous moyens</option>
            {methods.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
          <select
            value={filters.paymentsStatus || ''}
            onChange={(e) => setFilters({ ...filters, paymentsStatus: e.target.value })}
            style={{ padding: '8px 10px', border: `1px solid ${LINE}`, borderRadius: 8, fontSize: 12, background: '#fafafa' }}
          >
            <option value="">Tous statuts</option>
            {statuses.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
      </div>

      <div style={{ background: CARD, border: `1px solid ${LINE}`, borderRadius: 14, boxShadow: '0 1px 2px rgba(0,0,0,0.04)', overflow: 'hidden' }}>
        {loading ? (
          <div style={{ padding: 30, textAlign: 'center', color: MUTE }}><Loader2 size={20} style={{ animation: 'spin 1s linear infinite' }} /> Chargement…</div>
        ) : payments.length === 0 ? (
          <div style={{ padding: 30, textAlign: 'center', color: MUTE }}>Aucun paiement pour le moment.</div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {payments.map((p) => (
              <div key={p.id} style={{ padding: '10px 14', borderBottom: `1px solid ${LINE}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 700, color: INK, fontSize: 13, marginBottom: 2 }}>{p.reference || 'Paiement'}</div>
                  <div style={{ fontSize: 12, color: MUTE }}>{p.email || '—'}</div>
                  <div style={{ fontSize: 11.5, color: MUTE, marginTop: 2 }}>{p.method || '—'} • {p.payment_provider || 'gateway'}</div>
                </div>
                <div style={{ textAlign: 'right', minWidth: 160 }}>
                  <div style={{ fontSize: 14, fontWeight: 800, color: INK }}>{fmt(p.amount || 0)} FCFA</div>
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 700,
                      textTransform: 'uppercase',
                      padding: '2px 8px',
                      borderRadius: 12,
                      background: paymentStatusBg(p.status),
                      color: paymentStatusColor(p.status),
                    }}
                  >
                    {p.status}
                  </span>
                  <div style={{ fontSize: 11, color: MUTE, marginTop: 2 }}>{p.created_at ? new Date(p.created_at).toLocaleString('fr-FR') : '—'}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* -------- Fiche compte détaillée -------- */
function AccountDetailModal({ account, onClose, onAccountAction, loading }) {
  const [copyConfirmed, setCopyConfirmed] = useState(false);

  const handleCopyId = () => {
    navigator.clipboard.writeText(account.id || '');
    setCopyConfirmed(true);
    setTimeout(() => setCopyConfirmed(false), 1500);
  };

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 60, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div style={{ background: CARD, borderRadius: 14, width: '100%', maxWidth: 560, padding: 24, boxShadow: '0 10px 40px rgba(0,0,0,0.2)', border: `1px solid ${LINE}` }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Shield size={24} style={{ color: BLUE }} />
            <div>
              <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: INK }}>Fiche de compte</h3>
              <span style={{ fontSize: 12, color: MUTE }}>Gestion détaillée du compte utilisateur</span>
            </div>
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', color: MUTE, fontSize: 22, cursor: 'pointer', lineHeight: 1 }}>
            <X size={24} />
          </button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 14, '@media (min-width: 640px)': { gridTemplateColumns: 'repeat(2, 1fr)' } }}>
          <div style={{ background: '#fafafa', border: `1px solid ${LINE}`, borderRadius: 10, padding: 14 }}>
            <div style={{ fontSize: 11, color: MUTE, textTransform: 'uppercase', letterSpacing: 0.5, fontWeight: 700, marginBottom: 6 }}>Identité</div>
            <div style={{ fontSize: 13, color: INK, fontWeight: 600 }}>{account.full_name || '—'}</div>
            <div style={{ fontSize: 13, color: INK, marginTop: 4 }}>{account.email || '—'}</div>
            {account.company_name && (
              <div style={{ fontSize: 13, color: INK, marginTop: 4 }}>{account.company_name}</div>
            )}
            {account.role && (
              <div style={{ fontSize: 12, color: MUTE, marginTop: 4, textTransform: 'capitalize' }}>Rôle : {account.role}</div>
            )}
            {account.is_super_admin && (
              <div style={{ fontSize: 11, fontWeight: 700, color: BLUE, marginTop: 4 }}>✦ Super administrateur</div>
            )}
          </div>

          <div style={{ background: '#fafafa', border: `1px solid ${LINE}`, borderRadius: 10, padding: 14 }}>
            <div style={{ fontSize: 11, color: MUTE, textTransform: 'uppercase', letterSpacing: 0.5, fontWeight: 700, marginBottom: 6 }}>Abonnement</div>
            <div style={{ fontSize: 13, color: INK, fontWeight: 600 }}>{account.subscription_plan || '—'}</div>
            <div style={{ fontSize: 12, color: MUTE, marginTop: 2 }}>
              Statut :
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 700,
                  textTransform: 'uppercase',
                  padding: '1px 6px',
                  borderRadius: 8,
                  background: subStatusBg(account.subscription_status),
                  color: subStatusColor(account.subscription_status),
                }}
              >
                {account.subscription_status || '—'}
              </span>
            </div>
            {account.subscription_ends_at && (
              <div style={{ fontSize: 12, color: MUTE, marginTop: 4 }}>{new Date(account.subscription_ends_at).toLocaleString('fr-FR')}</div>
            )}
            {account.trial_ends_at && (
              <div style={{ fontSize: 12, color: MUTE, marginTop: 2 }}>Essai jusqu’au {new Date(account.trial_ends_at).toLocaleDateString('fr-FR')}</div>
            )}
          </div>

          <div style={{ gridColumn: '1 / -1', background: CARD, border: `1px solid ${LINE}`, borderRadius: 10, padding: 14 }}>
            <div style={{ fontSize: 11, color: MUTE, textTransform: 'uppercase', letterSpacing: 0.5, fontWeight: 700, marginBottom: 8 }}>Actions disponibles</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <button
                onClick={() => onAccountAction('prolonger_essai')}
                disabled={loading}
                style={{
                  width: '100%',
                  padding: '10px 14',
                  background: loading ? '#cbd5e1' : YELLOW,
                  border: 'none',
                  borderRadius: 10,
                  color: loading ? '#94a3b8' : '#171717',
                  fontWeight: 800,
                  fontSize: 13,
                  cursor: loading ? 'not-allowed' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <span>Prolonger l’essai de 7 jours</span>
                {loading && <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} />}
              </button>
              <button
                onClick={() => onAccountAction('envoyer_rappel')}
                disabled={loading}
                style={{
                  width: '100%',
                  padding: '10px 14',
                  background: CARD,
                  border: `1px solid ${LINE}`,
                  borderRadius: 10,
                  color: BLUE,
                  fontWeight: 700,
                  fontSize: 13,
                  cursor: loading ? 'not-allowed' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <span>Envoyer un rappel (WhatsApp)</span>
                <span style={{ fontSize: 10, color: MUTE, fontWeight: 600 }}>Aucun envoi auto</span>
              </button>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  onClick={handleCopyId}
                  disabled={loading}
                  style={{
                    flex: 1,
                    padding: '10px 14',
                    background: CARD,
                    border: `1px solid ${LINE}`,
                    borderRadius: 10,
                    color: INK,
                    fontWeight: 700,
                    fontSize: 12,
                    cursor: loading ? 'not-allowed' : 'pointer',
                  }}
                >
                  {copyConfirmed ? 'Copié !' : 'Copier l’identifiant'}
                </button>
                <button
                  onClick={() => {
                    window.open(`https://wa.me/?text=${encodeURIComponent(`Bonjour, ceci est un rappel de la part de StockPilot concernant votre compte ${account.email || ''}.`)}`, '_blank');
                  }}
                  style={{
                    flex: 1,
                    padding: '10px 14',
                    background: '#059669',
                    border: 'none',
                    borderRadius: 10,
                    color: '#fff',
                    fontWeight: 700,
                    fontSize: 12,
                    cursor: 'pointer',
                  }}
                >
                  Ouvrir WhatsApp
                </button>
              </div>
            </div>
          </div>
        </div>

        <div style={{ marginTop: 16, paddingTop: 16, borderTop: `1px solid ${LINE}`, fontSize: 11.5, color: MUTE }}>
          <div style={{ fontWeight: 700, color: INK, marginBottom: 4 }}>Détails bruts :</div>
          <div style={{ background: '#f1f5f9', borderRadius: 8, padding: 10, fontSize: 11, fontFamily: 'monospace', color: MUTE, overflowX: 'auto' }}>
            {JSON.stringify(account, null, 2)}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ================================================================ */
/*  UTILITAIRES & ICÔNES INTERNES                                   */
/* ================================================================ */

function severityBg(sev) {
  switch (sev) {
    case 'critical': return 'rgba(220,38,38,0.12)';
    case 'error': return 'rgba(220,38,38,0.1)';
    case 'warning': return 'rgba(255,214,10,0.12)';
    default: return 'rgba(23,23,245,0.08)';
  }
}
function severityColor(sev) {
  switch (sev) {
    case 'critical': return '#dc2626';
    case 'error': return '#dc2626';
    case 'warning': return '#b45309';
    default: return '#1717f5';
  }
}

function subStatusBg(status) {
  switch (status) {
    case 'actif': return 'rgba(5,150,63,0.1)';
    case 'essai':
    case 'grace': return 'rgba(255,214,10,0.12)';
    case 'lecture_seule':
    case 'expire': return 'rgba(220,38,38,0.1)';
    default: return 'rgba(107,114,128,0.1)';
  }
}
function subStatusColor(status) {
  switch (status) {
    case 'actif': return '#059669';
    case 'essai':
    case 'grace': return '#b45309';
    case 'lecture_seule':
    case 'expire': return '#dc2626';
    default: return '#6b7280';
  }
}

function paymentStatusBg(status) {
  switch (status) {
    case 'réussi':
    case 'success': return 'rgba(5,150,63,0.1)';
    case 'échoué':
    case 'failed': return 'rgba(220,38,38,0.1)';
    case 'en_attente':
    case 'pending': return 'rgba(255,214,10,0.12)';
    default: return 'rgba(107,114,128,0.1)';
  }
}
function paymentStatusColor(status) {
  switch (status) {
    case 'réussi':
    case 'success': return '#059669';
    case 'échoué':
    case 'failed': return '#dc2626';
    case 'en_attente':
    case 'pending': return '#b45309';
    default: return '#6b7280';
  }
}

function eventLabel(type) {
  const labels = {
    trial_reminder: 'Rappel fin d’essai',
    trial_grace: 'Entrée en période de grâce',
    trial_expired_readonly: 'Essai expiré — lecture seule',
    subscription_expiring: 'Abonnement arrivant à échéance',
    account_created: 'Compte créé',
    payment_success: 'Paiement réussi',
    payment_failed: 'Paiement échoué',
    payment_pending: 'Paiement en attente',
    subscription_activated: 'Abonnement activé',
  };
  return labels[type] || type;
}

function formatDetail(detail) {
  if (!detail) return '';
  if (typeof detail === 'string') return detail;
  try {
    const parts = [];
    if (detail.action) parts.push(String(detail.action));
    if (detail.days_remaining !== undefined) parts.push(`${detail.days_remaining} jour(s) restant(s)`);
    if (detail.target_email) parts.push(detail.target_email);
    if (detail.plan) parts.push(`plan ${detail.plan}`);
    if (detail.amount !== undefined) parts.push(`${detail.amount} FCFA`);
    return parts.length ? parts.join(' — ') : JSON.stringify(detail);
  } catch {
    return String(detail);
  }
}

/* Icônes internes SVG */
const UsersIcon = ({ size = 16, color = BLUE }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" style={{ display: 'block' }}>
    <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" />
  </svg>
);
const CheckCircleIcon = ({ size = 16, color = GREEN }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" style={{ display: 'block' }}>
    <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" /><polyline points="22 4 12 14.01 9 11.01" />
  </svg>
);
const ClockIcon = ({ size = 16, color = YELLOW }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" style={{ display: 'block' }}>
    <circle cx="12" cy="12" r="10" /><polyline points="12 6 12 12 16 14" />
  </svg>
);
const CreditCardIcon = ({ size = 16, color = ACTIVE }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" style={{ display: 'block' }}>
    <rect x="1" y="4" width="22" height="16" rx="2" ry="2" /><line x1="1" y1="10" x2="23" y2="10" />
  </svg>
);
const AlertIcon = ({ size = 16, color = RED }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" style={{ display: 'block' }}>
    <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0" /><line x1="12" y1="9" x2="12" y2="13" /><line x1="12" y1="17" x2="12.01" y2="17" />
  </svg>
);
const ListIcon = ({ size = 16, color = MUTE }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" style={{ display: 'block' }}>
    <line x1="8" y1="6" x2="21" y2="6" /><line x1="8" y1="12" x2="21" y2="12" /><line x1="8" y1="18" x2="21" y2="18" /><line x1="3" y1="6" x2="3.01" y2="6" /><line x1="3" y1="12" x2="3.01" y2="12" /><line x1="3" y1="18" x2="3.01" y2="18" />
  </svg>
);
const LogOutIcon = ({ size = 16 }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" style={{ display: 'block' }}>
    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" /><polyline points="16 17 21 12 16 7" /><line x1="21" y1="12" x2="9" y2="12" />
  </svg>
);
const SearchIcon = ({ size = 16, color }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke={color || MUTE} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" style={{ display: 'block' }}>
    <circle cx="11" cy="11" r="8" /><line x1="21" y1="21" x2="16.65" y2="16.65" />
  </svg>
);
