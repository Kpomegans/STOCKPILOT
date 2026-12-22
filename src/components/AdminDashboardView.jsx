import React, { useState, useMemo, useCallback } from 'react';
import {
  Shield,
  Users,
  Store,
  Settings,
  KeyRound,
  AlertTriangle,
  Check,
  X,
} from 'lucide-react';

/* ------------------------------------------------------------------ */
/*  PALETTE OFFICIELLE STOCKPILOT (AGENTS.md / design.md)             */
/*  Bleu électrique #1717F5 · Jaune #FFD400 · Fond #EEF2FC            */
/*  Texte #17213D · Gris secondaire #667085                           */
/* ------------------------------------------------------------------ */
const BLUE = '#1717F5';
const BG = '#EEF2FC';
const INK = '#17213D';
const MUTE = '#667085';
const CARD = '#FFFFFF';
const LINE = '#e2e8f0';
const OK = '#059669';
const RED = '#dc2626';

const fmt = (n) => Number(n || 0).toLocaleString('fr-FR');

const ROLE_LABELS = {
  caissier: 'Caissier',
  gestionnaire: 'Gestionnaire',
  proprietaire: 'Administrateur',
};

const PERMISSIONS_ADMIN = [
  { key: 'canViewStock', label: 'Voir les Stocks & Niveaux', desc: 'Affiche l’onglet Stock, les unités en rayon et les alertes d’inventaire.' },
  { key: 'canEditStock', label: 'Ajouter & Réapprovisionner Articles', desc: 'Permet de créer de nouveaux produits et d’enregistrer les entrées de stock.' },
  { key: 'canViewReports', label: 'Consulter les Rapports & Statistiques', desc: 'Accès aux graphiques des ventes, bilans financiers et historiques de clôture.' },
  { key: 'canClose', label: 'Clôturer la Caisse Journalière', desc: 'Autorise la clôture de fin de journée et l’archivage des encaissements.' },
  { key: 'canViewBuy', label: 'Voir les Prix d’Achat & Marges', desc: 'Affiche le coût d’achat unitaire et les marges bénéficiaires des produits.' },
  { key: 'canEditPrice', label: 'Modifier les Prix de Vente', desc: 'Autorise la modification libre des prix de vente affichés.' },
];

const AUDIT_STORAGE_KEY = (uid) => `sp_admin_audit_${uid || 'guest'}`;

export default function AdminDashboardView({
  subscriptionInfo,
  products,
  newSales,
  clients,
  closedDays,
  shops,
  currentShop,
  userCompany,
  permissions,
  setPermissions,
  adminPin,
  setAdminPin,
  hasCustomAdminPin,
  setHasCustomAdminPin,
  requireLimit,
  showToast,
  onGoToSubscription,
  onResetPermissions,
  onTogglePermission,
  currentUserId,
  setShops,
}) {
  // --- ÉTATS LOCAUX DU PANNEAU ADMIN ---
  const [showChangePin, setShowChangePin] = useState(false);
  const [oldPinInput, setOldPinInput] = useState('');
  const [newPinInput, setNewPinInput] = useState('');
  const [changePinError, setChangePinError] = useState('');

  const [showAddShop, setShowAddShop] = useState(false);
  const [newShopName, setNewShopName] = useState('');
  const [newShopType, setNewShopType] = useState('Magasin');

  const [auditLog, setAuditLog] = useState(() => {
    try {
      const raw = localStorage.getItem(AUDIT_STORAGE_KEY(currentUserId));
      return raw ? JSON.parse(raw) : [];
    } catch { return []; }
  });

  // --- CALCULS SUR DONNÉES RÉELLES (AUCUNE FAUSSE STATISTIQUE) ---
  const newSalesSum = useMemo(
    () => newSales.reduce((acc, s) => acc + Number(s.tot || 0), 0),
    [newSales]
  );
  const totalVentes = newSalesSum; // règle métier : tout commence à 0 FCFA
  const nbVentes = newSales.length;
  const nbProduits = products.length;
  const nbClients = clients.length;
  const totalStoresCount = useMemo(
    () => shops.reduce((acc, s) => acc + (s.st?.length || 0), 0),
    [shops]
  );
  const panierMoyen = nbVentes ? Math.round(totalVentes / nbVentes) : 0;

  // Top 5 produits les plus vendus (sur les ventes réelles uniquement)
  const topSoldProducts = useMemo(() => {
    if (nbVentes === 0) return [];
    const map = {};
    newSales.forEach((sale) => {
      (sale.items || []).forEach((item) => {
        if (!map[item.n]) map[item.n] = { name: item.n, count: 0, revenue: 0 };
        map[item.n].count += Number(item.q || 0);
        map[item.n].revenue += Number(item.p || 0) * Number(item.q || 0);
      });
    });
    return Object.values(map).sort((a, b) => b.count - a.count).slice(0, 5);
  }, [newSales]);

  // Ventes par jour sur 7 jours (graphique barres CSS pur)
  const salesByDay = useMemo(() => {
    const days = [];
    const now = new Date();
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(d.getDate() - i);
      const key = d.toLocaleDateString('fr-FR', { timeZone: 'UTC' }).replace(/\//g, '-');
      days.push({ label: d.toLocaleDateString('fr-FR', { weekday: 'short' }), key, total: 0 });
    }
    newSales.forEach((s) => {
      const saleKey = (s.date || '').replace(/\//g, '-');
      const day = days.find((d) => d.key === saleKey);
      if (day) day.total += Number(s.tot || 0);
    });
    return days;
  }, [newSales]);

  const maxDayTotal = Math.max(0, ...salesByDay.map((d) => d.total));

  // --- JOURNAL D'AUDIT ---
  const logAudit = useCallback((action, detail = '') => {
    const entry = {
      id: Date.now().toString(),
      when: new Date().toISOString(),
      whenFr: new Date().toLocaleString('fr-FR'),
      action,
      detail,
      by: ROLE_LABELS.proprietaire,
    };
    setAuditLog((prev) => [entry, ...prev].slice(0, 200));
    try {
      const raw = localStorage.getItem(AUDIT_STORAGE_KEY(currentUserId));
      const arr = raw ? JSON.parse(raw) : [];
      localStorage.setItem(AUDIT_STORAGE_KEY(currentUserId), JSON.stringify([entry, ...arr].slice(0, 200)));
    } catch {}
  }, [currentUserId]);

  // --- ACTIONS ---
  const handleTogglePermission = (roleKey, permKey) => {
    if (!requireLimit) {
      showToast('Vérification abonnement indisponible.');
      return;
    }
    onTogglePermission(roleKey, permKey);
    logAudit(`Modification droit ${permKey}`, `Rôle ${ROLE_LABELS[roleKey] || roleKey}`);
  };

  const handleResetPermissions = () => {
    onResetPermissions();
    logAudit('Réinitialisation des permissions', 'Toutes les permissions ramenées aux valeurs par défaut');
    showToast('Permissions rétablies aux valeurs par défaut ✓');
  };

  const handleChangePin = () => {
    if (oldPinInput !== adminPin) {
      setChangePinError('L’ancien code PIN est incorrect.');
      return;
    }
    if (newPinInput.length < 4) {
      setChangePinError('Le nouveau code PIN doit comporter au moins 4 chiffres.');
      return;
    }
    setAdminPin(newPinInput);
    setHasCustomAdminPin(true);
    try { localStorage.setItem('sp_admin_pin_customized', 'true'); } catch {}
    setShowChangePin(false);
    setOldPinInput('');
    setNewPinInput('');
    setChangePinError('');
    logAudit('Modification du code PIN Administrateur', 'Le code PIN administrateur a été changé');
    showToast('Code PIN Administrateur mis à jour ✓');
  };

  const handleAddShop = () => {
    if (!newShopName.trim()) {
      setChangePinError('Veuillez saisir un nom de magasin.');
      return;
    }
    const check = requireLimit('shops', totalStoresCount, 'Limite de boutiques atteinte');
    if (!check) return;

    const fullName = newShopType ? `${newShopType} ${newShopName.trim()}` : newShopName.trim();

    setShops((prev) => {
      const exists = prev.find((s) => s.co === userCompany);
      if (exists) {
        if (exists.st.some((item) => item.toLowerCase() === fullName.toLowerCase())) {
          showToast('Ce point de vente existe déjà');
          return prev;
        }
        return prev.map((s) => s.co === userCompany ? { ...s, st: [...s.st, fullName] } : s);
      } else {
        return [...prev, { co: userCompany, st: [fullName] }];
      }
    });

    setShowAddShop(false);
    setNewShopName('');
    logAudit('Ajout de magasin', `Nouveau point de vente : ${fullName}`);
    showToast(`${fullName} ajouté à ${userCompany} ✓`);
  };

  const handleRemoveShop = (shopName) => {
    if (!window.confirm(`Supprimer le magasin « ${shopName} » ? Cette action est irréversible.`)) return;
    setShops((prev) =>
      prev.map((s) => {
        if (s.co === userCompany) {
          return { ...s, st: s.st.filter((st) => st !== shopName) };
        }
        return s;
      })
    );
    logAudit('Suppression de magasin', `Point de vente retiré : ${shopName}`);
    showToast('Magasin supprimé ✓');
  };

  // --- RENDU ---
  const planState = subscriptionInfo?.state || '—';
  const daysRemaining = subscriptionInfo?.daysRemaining || 0;
  const isReadOnly = Boolean(subscriptionInfo?.readOnly);

  return (
    <div className="admin-dashboard" style={{ display: 'flex', flexDirection: 'column', gap: 16, minHeight: '100vh', background: BG, color: INK }}>
      {/* EN-TÊTE */}
      <div style={{ padding: '16px 12px', background: CARD, borderBottom: `1px solid ${LINE}`, borderRadius: '0 0 16px 16px', boxShadow: '0 1px 3px rgba(0,0,0,0.06)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
          <Shield size={24} style={{ color: BLUE }} />
          <div>
            <h1 style={{ margin: 0, fontSize: 20, fontWeight: 800, color: INK }}>Panneau d’Administration</h1>
            <p style={{ margin: 0, fontSize: 13, color: MUTE }}>Vue d’ensemble et contrôles réservés à l’Administrateur</p>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 12 }}>
          <span style={{ display: 'flex', alignItems: 'center', gap: 6, background: isReadOnly ? 'rgba(220,38,38,0.1)' : 'rgba(5,150,63,0.1)', color: isReadOnly ? RED : OK, padding: '4px 10px', borderRadius: 20, fontWeight: 700 }}>
            {isReadOnly ? <AlertTriangle size={12} /> : <Check size={12} />}
            {planState === 'essai' ? `Essai gratuit (${daysRemaining} j)` : planState === 'actif' ? `Abonnement actif (${daysRemaining} j)` : planState.charAt(0).toUpperCase() + planState.slice(1)}
          </span>
          <span style={{ color: MUTE }}>{userCompany}</span>
          <button
            onClick={onGoToSubscription}
            style={{ marginLeft: 'auto', background: BLUE, color: '#fff', border: 'none', padding: '8px 14px', borderRadius: 10, fontWeight: 700, fontSize: 13, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}
          >
            <Settings size={14} /> Gérer l’abonnement
          </button>
        </div>
      </div>

      {/* CARTE STATISTIQUES */}
      <div style={{ padding: '0 12px', display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12, '@media (min-width: 640px)': { gridTemplateColumns: 'repeat(4, 1fr)' } }}>
        {[{
          label: 'Ventes totales',
          value: `${fmt(totalVentes)} FCFA`,
          color: BLUE,
          icon: <ActivityIcon />,
        }, {
          label: 'Nombre de ventes',
          value: fmt(nbVentes),
          color: '#059669',
          icon: <ShoppingCartIcon />,
        }, {
          label: 'Produits en stock',
          value: fmt(nbProduits),
          color: '#2563eb',
          icon: <PackageIcon />,
        }, {
          label: 'Clients enregistrés',
          value: fmt(nbClients),
          color: '#7c3aed',
          icon: <UsersIcon />,
        }, {
          label: 'Magasins / points',
          value: fmt(totalStoresCount),
          color: '#0891b2',
          icon: <StoreIcon />,
        }, {
          label: 'Panier moyen',
          value: `${fmt(panierMoyen)} FCFA`,
          color: '#be185d',
          icon: <CreditCardIcon />,
        }].map((card, i) => (
          <div key={i} style={{ background: CARD, border: `1px solid ${LINE}`, borderRadius: 14, padding: 14, display: 'flex', alignItems: 'center', justifyContent: 'space-between', boxShadow: '0 1px 2px rgba(0,0,0,0.04)' }}>
            <div>
              <div style={{ fontSize: 12, color: MUTE, textTransform: 'uppercase', letterSpacing: 0.4, fontWeight: 700 }}>{card.label}</div>
              <div style={{ fontSize: 20, fontWeight: 800, color: INK, marginTop: 4 }}>{card.value}</div>
            </div>
            <div style={{ width: 34, height: 34, borderRadius: 10, display: 'flex', alignItems: 'center', justifyContent: 'center', background: `${card.color}15`, color: card.color }}>{card.icon}</div>
          </div>
        ))}
      </div>

      {/* GRAPHIQUE DES VENTES (7 JOURS) */}
      <div style={{ padding: '0 12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: INK }}>Évolution des ventes — 7 derniers jours</h2>
          <span style={{ fontSize: 12, color: MUTE }}>100 % réel — calculé sur vos encaissements</span>
        </div>
        <div style={{ background: CARD, border: `1px solid ${LINE}`, borderRadius: 14, padding: 14, boxShadow: '0 1px 2px rgba(0,0,0,0.04)' }}>
          <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 8, height: 160, paddingBottom: 10 }}>
            {salesByDay.map((day) => {
              const pct = maxDayTotal > 0 ? (day.total / maxDayTotal) * 100 : 0;
              return (
                <div key={day.label} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, flex: 1 }}>
                  <div style={{ width: '100%', height: `${Math.max(pct, 8)}%`, background: day.total > 0 ? BLUE : '#cbd5e1', borderRadius: '6px 6px 0 0', transition: 'height 0.3s ease' }} />
                  <span style={{ fontSize: 11, color: MUTE }}>{day.label}</span>
                  {day.total > 0 && <span style={{ fontSize: 11, fontWeight: 700, color: INK }}>{fmt(day.total)}</span>}
                </div>
              );
            })}
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: MUTE, marginTop: 8 }}>
            {salesByDay.map((d) => (
              <span key={d.label} style={{ flex: 1, textAlign: 'center' }}>{d.label}</span>
            ))}
          </div>
        </div>
      </div>

      {/* PRODUITS LES PLUS VENDUS */}
      {topSoldProducts.length > 0 && (
        <div style={{ padding: '0 12px' }}>
          <h2 style={{ marginBottom: 10, fontSize: 16, fontWeight: 800, color: INK }}>Produits les plus vendus</h2>
          <div style={{ background: CARD, border: `1px solid ${LINE}`, borderRadius: 14, padding: 12, boxShadow: '0 1px 2px rgba(0,0,0,0.04)' }}>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8, fontSize: 11, color: MUTE, textTransform: 'uppercase', fontWeight: 700, marginBottom: 8 }}>
              <span>Produit</span><span style={{ textAlign: 'right' }}>Quantité</span><span style={{ textAlign: 'right' }}>Revenu</span>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {topSoldProducts.map((p) => (
                <div key={p.name} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 4', borderBottom: `1px solid ${LINE}` }}>
                  <span style={{ fontSize: 13, color: INK, fontWeight: 600 }}>{p.name}</span>
                  <div style={{ display: 'flex', gap: 16, fontSize: 13, color: MUTE }}>
                    <span style={{ textAlign: 'right', minWidth: 40 }}>{fmt(p.count)}</span>
                    <span style={{ textAlign: 'right', minWidth: 70, fontWeight: 700, color: INK }}>{fmt(p.revenue)} FCFA</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* UTILISATEURS & DROITS (DÉLÉGATION) */}
      <div style={{ padding: '0 12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: INK }}>Utilisateurs & Délégation des droits</h2>
          <span style={{ fontSize: 12, color: MUTE }}>Plan Business requis pour la délégation fine</span>
        </div>
        <div style={{ background: CARD, border: `1px solid ${LINE}`, borderRadius: 14, padding: 14, boxShadow: '0 1px 2px rgba(0,0,0,0.04)' }}>
          {['caissier', 'gestionnaire'].map((roleKey) => {
            const rolePerms = permissions[roleKey] || {};
            const activeCount = Object.values(rolePerms).filter(Boolean).length;
            return (
              <div key={roleKey} style={{ borderBottom: `1px solid ${LINE}`, padding: '12px 0', lastChild: { borderBottom: 'none' } } }>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    {roleKey === 'caissier' ? <Users size={20} style={{ color: RED }} /> : <Store size={20} style={{ color: '#2563eb' }} />}
                    <div>
                      <div style={{ fontWeight: 800, fontSize: 14, color: INK }}>{ROLE_LABELS[roleKey]}</div>
                      <span style={{ fontSize: 11, color: MUTE }}>{activeCount} droit(s) accordé(s)</span>
                    </div>
                  </div>
                  <span style={{ fontSize: 11, color: MUTE, fontWeight: 600 }}>{roleKey === 'caissier' ? 'Vente seule' : 'Stock & Caisse'}</span>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8 }}>
                  {PERMISSIONS_ADMIN.map((perm) => {
                    const isActive = !!rolePerms[perm.key];
                    return (
                      <button
                        key={`${roleKey}-${perm.key}`}
                        onClick={() => handleTogglePermission(roleKey, perm.key)}
                        disabled={roleKey === 'proprietaire'}
                        style={{
                          display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', borderRadius: 10,
                          border: `1px solid ${isActive ? BLUE : LINE}`,
                          background: isActive ? 'rgba(23,23,245,0.08)' : CARD,
                          color: isActive ? BLUE : INK,
                          fontSize: 12.5, fontWeight: 600, cursor: 'pointer', textAlign: 'left',
                        }}
                      >
                        {isActive ? <Check size={14} style={{ color: BLUE }} /> : <X size={14} style={{ color: MUTE }} />}
                        <span>{perm.label}</span>
                      </button>
                    );
                  })}
                </div>
                <p style={{ margin: '8px 0 0', fontSize: 11.5, color: MUTE, lineHeight: 1.4 }}>
                  {roleKey === 'caissier'
                    ? 'Le caissier n’a accès qu’à la vente. Le stock et les rapports lui sont masqués par défaut.'
                    : 'Le gestionnaire accède aux stocks, réapprovisionnements, rapports et clôtures de caisse.'}
                </p>
              </div>
            );
          })}
          <div style={{ marginTop: 12, display: 'flex', gap: 8 }}>
            <button
              onClick={handleResetPermissions}
              style={{ flex: 1, padding: '10px 12px', border: `1px solid ${LINE}`, borderRadius: 10, background: CARD, color: MUTE, fontWeight: 700, fontSize: 13, cursor: 'pointer' }}
            >
              Rétablir les permissions par défaut
            </button>
          </div>
        </div>
      </div>

      {/* MAGASINS & POINTS DE VENTE */}
      <div style={{ padding: '0 12px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: INK }}>Magasins & Points de vente</h2>
          <button
            onClick={() => setShowAddShop(true)}
            disabled={!requireLimit('shops', totalStoresCount, 'Limite de boutiques atteinte')}
            style={{ background: BLUE, color: '#fff', border: 'none', padding: '8px 14px', borderRadius: 10, fontWeight: 700, fontSize: 13, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}
          >
            <PlusIcon /> Ajouter un magasin
          </button>
        </div>
        <div style={{ background: CARD, border: `1px solid ${LINE}`, borderRadius: 14, padding: 14, boxShadow: '0 1px 2px rgba(0,0,0,0.04)' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {shops.filter((s) => s.co === userCompany).flatMap((s) =>
              s.st.map((storeName) => (
                <div key={`${s.co}-${storeName}`} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 4' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <StoreIcon size={16} style={{ color: MUTE }} />
                    <span style={{ fontSize: 13, color: INK, fontWeight: 600 }}>{storeName}</span>
                    <span style={{ fontSize: 11, color: MUTE }}>{s.co}</span>
                  </div>
                  <button
                    onClick={() => handleRemoveShop(storeName)}
                    style={{ color: RED, fontSize: 11, fontWeight: 700, cursor: 'pointer', padding: '4px 8px' }}
                  >
                    Retirer
                  </button>
                </div>
              ))
            )}
            {shops.filter((s) => s.co === userCompany).length === 0 && (
              <p style={{ fontSize: 12.5, color: MUTE, textAlign: 'center', padding: '14px 0' }}>Aucun magasin configuré pour le moment.</p>
            )}
          </div>
        </div>
      </div>

      {/* SÉCURITÉ & CODE PIN ADMINISTRATEUR */}
      <div style={{ padding: '0 12px' }}>
        <h2 style={{ marginBottom: 10, fontSize: 16, fontWeight: 800, color: INK }}>Sécurité & Code PIN Administrateur</h2>
        <div style={{ background: CARD, border: `1px solid ${LINE}`, borderRadius: 14, padding: 14, boxShadow: '0 1px 2px rgba(0,0,0,0.04)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 14 }}>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 800, fontSize: 14, color: INK }}>Code PIN Administrateur</div>
              <span style={{ fontSize: 12, color: MUTE }}>
                Utilisé pour déverrouiller le profil Administrateur et modifier les délégations de droits.
                {!hasCustomAdminPin && (
                <>
                  <br />
                  <span style={{ color: BLUE, fontWeight: 600 }}>Code PIN par défaut : 1234</span>
                </>
              )}
              </span>
            </div>
            <div style={{ fontFamily: 'monospace', fontSize: 14, fontWeight: 800, letterSpacing: 2, color: INK, padding: '6px 10px', background: BG, borderRadius: 8 }}>{'*'.repeat(adminPin.length || 4)}</div>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              onClick={() => { setShowChangePin(true); setChangePinError(''); }}
              style={{ flex: 1, background: OK, color: '#fff', border: 'none', padding: '10px 14px', borderRadius: 10, fontWeight: 700, fontSize: 13, cursor: 'pointer' }}
            >
              <KeyRound size={16} style={{ marginRight: 6 }} /> Changer le PIN
            </button>
          </div>
        </div>
      </div>

      {/* JOURNAL D'AUDIT */}
      <div style={{ padding: '0 12px 24px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
          <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: INK }}>Journal d’audit — dernières actions admin</h2>
          <span style={{ fontSize: 12, color: MUTE }}>Modifications de droits, PIN et magasins</span>
        </div>
        <div style={{ background: CARD, border: `1px solid ${LINE}`, borderRadius: 14, padding: 0, boxShadow: '0 1px 2px rgba(0,0,0,0.04)', overflow: 'hidden' }}>
          {auditLog.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              {auditLog.slice(0, 20).map((entry) => (
                <div key={entry.id} style={{ padding: '10px 14px', borderBottom: `1px solid ${LINE}`, fontSize: 12.5, display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 700, color: INK }}>{entry.action}</div>
                    <div style={{ color: MUTE, fontSize: 11 }}>{entry.detail}</div>
                  </div>
                  <div style={{ textAlign: 'right', fontSize: 11, color: MUTE }}>
                    <div>{entry.whenFr}</div>
                    <div style={{ fontWeight: 600, color: BLUE }}>{entry.by}</div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div style={{ padding: '20px 14px', color: MUTE, textAlign: 'center', fontSize: 12.5 }}>
              Aucune action administrative enregistrée pour le moment.
            </div>
          )}
        </div>
      </div>

      {/* MODAL CHANGER LE PIN */}
      {showChangePin && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 50, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div style={{ background: CARD, borderRadius: 14, width: '100%', maxWidth: 420, padding: 20, boxShadow: '0 10px 30px rgba(0,0,0,0.2)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
              <KeyRound size={22} style={{ color: OK }} />
              <div>
                <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: INK }}>Modifier le PIN Administrateur</h3>
                <span style={{ fontSize: 12, color: MUTE }}>Sécurisation du profil Administrateur</span>
              </div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 10 }}>
              <div>
                <label style={{ fontSize: 12, color: MUTE, display: 'block', marginBottom: 4 }}>Ancien Code PIN</label>
                <input type="password" className="fld" placeholder="Ancien code PIN..." value={oldPinInput} onChange={(e) => { setOldPinInput(e.target.value); setChangePinError(''); }} />
              </div>
              <div>
                <label style={{ fontSize: 12, color: MUTE, display: 'block', marginBottom: 4 }}>Nouveau Code PIN (4 chiffres ou plus)</label>
                <input type="password" className="fld" placeholder="Nouveau code PIN..." value={newPinInput} onChange={(e) => { setNewPinInput(e.target.value); setChangePinError(''); }} />
              </div>
              {changePinError && <div style={{ color: RED, fontSize: 12, fontWeight: 600 }}>{changePinError}</div>}
            </div>
            <div style={{ display: 'flex', gap: 10, marginTop: 18 }}>
              <button onClick={() => { setShowChangePin(false); setChangePinError(''); setOldPinInput(''); setNewPinInput(''); }} style={{ flex: 1, padding: 11, border: `1px solid ${LINE}`, borderRadius: 10, background: CARD, color: INK, fontWeight: 700, cursor: 'pointer' }}>Annuler</button>
              <button onClick={handleChangePin} style={{ flex: 1.5, padding: 11, background: BLUE, color: '#fff', border: 'none', borderRadius: 10, fontWeight: 700, cursor: 'pointer' }}>Enregistrer le PIN</button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL AJOUT MAGASIN */}
      {showAddShop && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 50, background: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div style={{ background: CARD, borderRadius: 14, width: '100%', maxWidth: 420, padding: 20, boxShadow: '0 10px 30px rgba(0,0,0,0.2)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
              <StoreIcon size={22} style={{ color: '#0891b2' }} />
              <div>
                <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: INK }}>Ajouter un magasin</h3>
                <span style={{ fontSize: 12, color: MUTE }}>Nouveau point de vente pour {userCompany}</span>
              </div>
            </div>
            <form onSubmit={(e) => { e.preventDefault(); handleAddShop(); }} style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 10 }}>
              <div>
                <label style={{ fontSize: 12, color: MUTE, display: 'block', marginBottom: 4 }}>Nom du magasin</label>
                <input className="fld" placeholder="Ex: Rayon Express, Dépôt Nord" value={newShopName} onChange={(e) => setNewShopName(e.target.value)} autoFocus />
              </div>
              <div>
                <label style={{ fontSize: 12, color: MUTE, display: 'block', marginBottom: 4 }}>Type</label>
                <select className="fld" value={newShopType} onChange={(e) => setNewShopType(e.target.value)}>
                  <option>Magasin</option>
                  <option>Boutique</option>
                  <option>Dépôt</option>
                  <option>Rayon</option>
                  <option>Point de vente</option>
                </select>
              </div>
              <div style={{ display: 'flex', gap: 10, marginTop: 6 }}>
                <button type="button" onClick={() => setShowAddShop(false)} style={{ flex: 1, padding: 11, border: `1px solid ${LINE}`, borderRadius: 10, background: CARD, color: INK, fontWeight: 700, cursor: 'pointer' }}>Annuler</button>
                <button type="submit" style={{ flex: 1.5, padding: 11, background: OK, color: '#fff', border: 'none', borderRadius: 10, fontWeight: 700, cursor: 'pointer' }}>Enregistrer</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

/* Icônes internes minimalistes (évitent d’alourdir les imports principaux) */
const ActivityIcon = ({ size = 18, color = BLUE }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" style={{ display: 'block' }}>
    <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
  </svg>
);
const ShoppingCartIcon = ({ size = 18, color = '#059669' }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" style={{ display: 'block' }}>
    <circle cx="9" cy="20" r="1.4" /><circle cx="18" cy="20" r="1.4" /><path d="M2 3h3l2.7 12.4a1 1 0 0 0 1 .8h9.2a1 1 0 0 0 1-.8L21 7H6" />
  </svg>
);
const PackageIcon = ({ size = 18, color = '#2563eb' }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" style={{ display: 'block' }}>
    <path d="M21 8 12 3 3 8v8l9 5 9-5z" /><path d="m3 8 9 5 9-5M12 13v8" />
  </svg>
);
const UsersIcon = ({ size = 18, color = '#7c3aed' }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" style={{ display: 'block' }}>
    <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" />
  </svg>
);
const StoreIcon = ({ size = 18, color = '#0891b2' }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" style={{ display: 'block' }}>
    <rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" />
  </svg>
);
const CreditCardIcon = ({ size = 18, color = '#be185d' }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" style={{ display: 'block' }}>
    <rect x="1" y="4" width="22" height="16" rx="2" ry="2" /><line x1="1" y1="10" x2="23" y2="10" />
  </svg>
);
const PlusIcon = ({ size = 16, color = '#fff' }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" style={{ display: 'block' }}>
    <line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" />
  </svg>
);
