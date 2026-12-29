import React, { useState, useEffect, useMemo } from 'react';
import {
  LayoutDashboard,
  Package,
  ShoppingCart,
  BarChart3,
  Settings,
  PackagePlus,
  ScanBarcode,
  ClipboardList,
  Store,
  Moon,
  Sun,
  Eye,
  EyeOff,
  AlertTriangle,
  Receipt,
  User,
  Plus,
  Minus,
  CheckCircle2,
  Search,
  ChevronRight,
  TrendingUp,
  Download,
  Share2,
  ArrowLeft,
  ArrowRight,
  ArrowDown,
  Bell,
  Shield,
  ShieldCheck,
  Lock,
  Unlock,
  KeyRound,
  Check,
  X,
  Briefcase,
  Crown,
  ChevronDown,
  ArrowRightLeft,
  Database,
  LogOut,
  RotateCcw,
  Smartphone,
  Menu
} from 'lucide-react';
import './App.css';
import { supabase } from './lib/supabase';
import AuthPage from './pages/AuthPage';
import { usePwaInstall } from './hooks/usePwaInstall';
import PwaInstallModal from './components/PwaInstallModal';
import SubscriptionView from './components/SubscriptionView';
import AdminConsole from './components/AdminConsole';
import { PLAN_LIST, TRIAL_DAYS, getPlanConfig } from '../plans.config.js';
import { canUse, checkLimit } from './lib/subscriptionGate.js';
import { identifyPostHogUser, resetPostHogUser } from './lib/posthog.js';
import './pages/AuthPage.css';

// --- UTILITAIRES DE FORMATAGE ---
const fmt = (n) => Number(n || 0).toLocaleString('fr-FR');

const ROLES = {
  caissier: { label: 'Caissier', badge: 'Vente uniquement' },
  gestionnaire: { label: 'Gestionnaire', badge: 'Opérations & Stocks' },
  proprietaire: { label: 'Administrateur', badge: 'Accès Total & Délégation' }
};

// Matrice des autorisations par défaut (Le STOCK est strictement masqué au caissier)
const DEFAULT_PERMISSIONS = {
  caissier: {
    canViewStock: false,     // <-- STOCK MASQUÉ AU CAISSIER
    canEditStock: false,     // Pas d'ajout ni réassort
    canViewReports: false,   // Pas de rapports financiers
    canViewBuy: false,       // Pas de prix d'achat ni marges
    canEditPrice: false,     // Pas de changement de prix
    canClose: false          // Pas de clôture journalière
  },
  gestionnaire: {
    canViewStock: true,
    canEditStock: true,
    canViewReports: true,
    canViewBuy: false,
    canEditPrice: false,
    canClose: true
  },
  proprietaire: {
    canViewStock: true,
    canEditStock: true,
    canViewReports: true,
    canViewBuy: true,
    canEditPrice: true,
    canClose: true
  }
};

const PERMISSION_DEFINITIONS = [
  { key: 'canViewStock', label: 'Voir les Stocks & Niveaux', desc: 'Affiche l\'onglet Stock, les unités en rayon et les alertes d\'inventaire.' },
  { key: 'canEditStock', label: 'Ajouter & Réapprovisionner Articles', desc: 'Permet de créer de nouveaux produits et d\'enregistrer les entrées de stock (+10).' },
  { key: 'canViewReports', label: 'Consulter les Rapports & Statistiques', desc: 'Accès aux graphiques des ventes, bilans financiers et historiques de clôture.' },
  { key: 'canClose', label: 'Clôturer la Caisse Journalière', desc: 'Autorise la clôture de fin de journée et l\'archivage des encaissements.' },
  { key: 'canViewBuy', label: 'Voir les Prix d\'Achat & Marges', desc: 'Affiche le coût d\'achat unitaire et les marges bénéficiaires des produits.' },
  { key: 'canEditPrice', label: 'Modifier les Prix de Vente', desc: 'Autorise la modification libre des prix de vente affichés.' }
];

// Tout nouveau compte démarre à 0 : aucun produit préexistant
const INITIAL_PRODUCTS = [];
const INITIAL_BASELINE_SALES = 0;
const INITIAL_BASELINE_COUNT = 0;

// Nettoyage automatique des anciennes données de démonstration résiduelles
if (typeof window !== 'undefined') {
  try {
    ['sp_react_products', 'sp_base_amount', 'sp_base_count', 'sp_demo_products', 'sp_demo_sales', 'sp_demo_base_amount', 'sp_demo_base_count', 'sp_react_closed'].forEach((k) => {
      localStorage.removeItem(k);
    });
  } catch {}
}

// --- GÉNÉRATEUR PDF TICKET DE CAISSE ---
function generateReceiptPdf(sale) {
  const f = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const C = 34;
  const R = [];
  const c = (t, b) => R.push([t.padStart(Math.floor((C + t.length) / 2)), b]);
  const lr = (l, r, b) => R.push([l.slice(0, C - r.length - 1).padEnd(C - r.length) + r, b]);
  const hr = () => R.push(['-'.repeat(C)]);
  const esc = (t) => String(t || '').replace(/[\\()]/g, '\\$&').replace(/[^\x20-\x7E\xA0-\xFF]/g, '?');

  c('STOCKPILOT', 1);
  c('Boutique Centrale · Magasin Principal');
  hr();
  c('REÇU DE VENTE OFFICIEL', 1);
  hr();
  lr('Ticket N° ' + (sale.no || ''), sale.t || '');
  lr('Date', sale.date || '');
  lr('Client', sale.cl || 'Client de passage');
  hr();
  (sale.items || []).forEach((i) => lr(i.q + ' x ' + i.n, f(i.p * i.q) + ' F'));
  hr();
  lr('Sous-total', f(sale.sub) + ' FCFA');
  if (sale.d) lr('Remise accordée', '-' + f(sale.d) + ' FCFA');
  lr('TOTAL ENCAISSÉ', f(sale.tot) + ' FCFA', 1);
  hr();
  lr('Mode de règlement', sale.pay);
  if (sale.pay === 'Espèces') {
    lr('Montant remis', f(sale.rcv) + ' FCFA');
    lr('Monnaie rendue', f(sale.chg) + ' FCFA');
  }
  hr();
  c('Merci de votre confiance !');
  c('Propulsé par StockPilot v2.1');

  const H = R.length * 13 + 44;
  let ct = '';
  R.forEach((r, i) => {
    ct += 'BT /F' + (r[1] ? 2 : 1) + ' 9 Tf 21 ' + (H - 30 - i * 13) + ' Td (' + esc(r[0]) + ') Tj ET\n';
  });

  const o = [];
  o[1] = '<</Type/Catalog/Pages 2 0 R>>';
  o[2] = '<</Type/Pages/Kids[3 0 R]/Count 1>>';
  o[3] = '<</Type/Page/Parent 2 0 R/MediaBox[0 0 226 ' + H + ']/Resources<</Font<</F1 4 0 R/F2 5 0 R>>>>/Contents 6 0 R>>';
  o[4] = '<</Type/Font/Subtype/Type1/BaseFont/Courier/Encoding/WinAnsiEncoding>>';
  o[5] = '<</Type/Font/Subtype/Type1/BaseFont/Courier-Bold/Encoding/WinAnsiEncoding>>';
  o[6] = '<</Length ' + ct.length + '>>\nstream\n' + ct + 'endstream';

  let p = '%PDF-1.4\n';
  const off = [];
  for (let i = 1; i <= 6; i++) {
    off[i] = p.length;
    p += i + ' 0 obj\n' + o[i] + '\nendobj\n';
  }
  const x = p.length;
  p += 'xref\n0 7\n0000000000 65535 f \n' + off.slice(1).map((v) => String(v).padStart(10, '0') + ' 00000 n \n').join('') + 'trailer\n<</Size 7/Root 1 0 R>>\nstartxref\n' + x + '\n%%EOF';
  return Uint8Array.from(p, (ch) => ch.charCodeAt(0) & 255);
}

function downloadReceipt(sale, notify) {
  try {
    const bytes = generateReceiptPdf(sale);
    const blob = new Blob([bytes], { type: 'application/pdf' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Recu-${sale.no}.pdf`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    if (notify) notify(`Reçu ${sale.no} téléchargé ✓`);
  } catch (err) {
    if (notify) notify('Erreur lors du téléchargement du reçu');
  }
}

export default function App() {
  // --- AUTHENTIFICATION SUPABASE ---
  // null = pas encore vérifié, false = non connecté, objet = session active
  const [supabaseSession, setSupabaseSession] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(() => {
    try {
      return window.location.hash.includes('type=recovery') || window.location.pathname === '/reset-password';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    // Récupère la session courante au démarrage
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSupabaseSession(session);
      if (session?.user) {
        identifyPostHogUser(session.user);
      }
      setAuthLoading(false);
    });

    // Écoute les changements d'état d'authentification (connexion, déconnexion, récupération mot de passe)
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        setIsPasswordRecovery(true);
      }
      setSupabaseSession(session);
      if (session?.user) {
        identifyPostHogUser(session.user);
      } else if (event === 'SIGNED_OUT') {
        resetPostHogUser();
        setSubscriptionChecked(false);
        setWelcomeSubscription(null);
        setExpiredTab('plans');
      }
      setAuthLoading(false);
    });

    return () => subscription.unsubscribe();
  }, []);

  // Déconnexion sécurisée
  const handleSignOut = async () => {
    setShowLogoutModal(false);
    setSubscriptionChecked(false);
    setWelcomeSubscription(null);
    setExpiredTab('plans');
    await supabase.auth.signOut();
    // onAuthStateChange mettra supabaseSession à null automatiquement
  };

  const {
    canNativeInstall,
    isInstalled: isPwaInstalled,
    isIos,
    isInAppBrowser,
    guideMode,
    triggerInstall,
    closeGuide
  } = usePwaInstall();

  const [theme, setTheme] = useState(() => localStorage.getItem('sp_theme') || 'light');
  const [hideAmounts, setHideAmounts] = useState(false);
  const [currentTab, setCurrentTab] = useState('accueil');
  const [multiRolesEnabled, setMultiRolesEnabled] = useState(() => {
    try {
      return localStorage.getItem('sp_multi_roles_enabled') === 'true';
    } catch {
      return false;
    }
  });
  const [role, setRole] = useState(() => {
    try {
      const multiEnabled = localStorage.getItem('sp_multi_roles_enabled') === 'true';
      if (!multiEnabled) return 'proprietaire';
      return localStorage.getItem('sp_active_role') || 'proprietaire';
    } catch {
      return 'proprietaire';
    }
  });
  const [toast, setToast] = useState('');

  // --- SÉCURITÉ & DÉLÉGATION DES PERMISSIONS ---
  const [permissions, setPermissions] = useState(() => {
    const saved = localStorage.getItem('sp_role_permissions');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) {
        // fallback
      }
    }
    return DEFAULT_PERMISSIONS;
  });

  const [adminPin, setAdminPin] = useState(() => {
    return localStorage.getItem('sp_admin_pin') || '1234';
  });

  // Masque définitivement l'indice "Code PIN par défaut : 1234" dès que le PIN est personnalisé
  const [hasCustomAdminPin, setHasCustomAdminPin] = useState(() => {
    try {
      const savedPin = localStorage.getItem('sp_admin_pin');
      return (
        localStorage.getItem('sp_admin_pin_customized') === 'true' ||
        (Boolean(savedPin) && savedPin !== '1234')
      );
    } catch {
      return false;
    }
  });

  const [showPinModal, setShowPinModal] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');
  const [targetRoleToUnlock, setTargetRoleToUnlock] = useState(null);

  // Modal sélecteur de rôle responsive / mobile
  const [showRoleModal, setShowRoleModal] = useState(false);
  const [showScannerModal, setShowScannerModal] = useState(false);
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const [showSideMenu, setShowSideMenu] = useState(false);
  const [dbStatus, setDbStatus] = useState('connecting'); // 'connected' | 'offline' | 'connecting'

  // --- ABONNEMENT & RETOUR DE PAIEMENT ---
  const [pendingReturnRef, setPendingReturnRef] = useState(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return params.get('payment_ref') || '';
    } catch {
      return '';
    }
  });
  const [subscriptionInfo, setSubscriptionInfo] = useState({
    state: 'essai',
    plan: 'essai',
    effectivePlan: 'business',
    planName: `Essai gratuit ${TRIAL_DAYS} jours`,
    daysRemaining: TRIAL_DAYS,
    reminderLevel: null,
    endsAt: null,
    graceUntil: null,
    readOnly: false
  });
  const [subscriptionPayments, setSubscriptionPayments] = useState([]);
  const [subscriptionChecked, setSubscriptionChecked] = useState(false);
  const [welcomeSubscription, setWelcomeSubscription] = useState(null);
  const [expiredTab, setExpiredTab] = useState('plans'); // 'plans' | 'invoices'
  const [initialSubPlan, setInitialSubPlan] = useState(null);

  const isAccountExpired =
    subscriptionInfo.state === 'lecture_seule' ||
    subscriptionInfo.state === 'grace' ||
    Boolean(subscriptionInfo.readOnly);
  const [initialSubStep, setInitialSubStep] = useState('plans');
  const [upgradePrompt, setUpgradePrompt] = useState(null);

  const [showChangePinModal, setShowChangePinModal] = useState(false);
  const [oldPinInput, setOldPinInput] = useState('');
  const [newPinInput, setNewPinInput] = useState('');
  const [changePinError, setChangePinError] = useState('');

  // --- GESTION DE L'UTILISATEUR ET ISOLATION STRICTE DES DONNÉES ---
  const currentUser = supabaseSession?.user;
  const currentUserId = currentUser?.id || 'guest';
  const hasCompanyName = Boolean(currentUser?.user_metadata?.company_name?.trim());
  const [isSuperAdminUser, setIsSuperAdminUser] = useState(false);
  const [superAdminChecked, setSuperAdminChecked] = useState(false);

  // Vérifie si l'utilisateur courant est super administrateur (user_metadata ou table profiles)
  useEffect(() => {
    const checkSuperAdmin = async () => {
      if (!currentUser) {
        setIsSuperAdminUser(false);
        setSuperAdminChecked(true);
        return;
      }
      // 1. Vérifie d'abord app_metadata (modifiable uniquement côté serveur, jamais par le client)
      if (currentUser?.app_metadata?.is_super_admin === true) {
        setIsSuperAdminUser(true);
        setSuperAdminChecked(true);
        return;
      }
      // 2. Sinon, interroge la table profiles (RLS permet le SELECT propre)
      try {
        const { data: profile, error } = await supabase
          .from('profiles')
          .select('is_super_admin')
          .eq('id', currentUser.id)
          .single();
        if (!error && profile && profile.is_super_admin === true) {
          setIsSuperAdminUser(true);
        }
      } catch {
        // ignoré en silence
      }
      setSuperAdminChecked(true);
    };
    checkSuperAdmin();
  }, [currentUser, supabase]);
  const userCompany = currentUser?.user_metadata?.company_name?.trim() || 'Ma Boutique';

  // TOUT COMPTE COMMENCE STRICTEMENT À ZÉRO (0 FCFA, 0 VENTE, 0 PRODUIT)
  const [initialBaseAmount, setInitialBaseAmount] = useState(0);
  const [initialBaseCount, setInitialBaseCount] = useState(0);

  // 2. LISTE DES PRODUITS (0 au départ tant que le client n'a pas enregistré/réceptionné d'articles)
  const [products, setProducts] = useState(() => {
    try {
      const saved = localStorage.getItem(`sp_u_${currentUserId}_products`);
      if (saved) {
        const parsed = JSON.parse(saved);
        // Filtre de sécurité : élimine tout faux produit démo résiduel
        return Array.isArray(parsed) ? parsed.filter(p => p.n !== 'Sucre 1 kg' && p.n !== 'Huile végétale 1 L') : [];
      }
    } catch {}
    return [];
  });

  // 3. NOUVELLES VENTES RÉALISÉES (0 au départ)
  const [newSales, setNewSales] = useState(() => {
    try {
      const saved = localStorage.getItem(`sp_u_${currentUserId}_sales`);
      return saved ? JSON.parse(saved) : [];
    } catch {}
    return [];
  });

  const [clients, setClients] = useState(() => {
    try {
      const saved = localStorage.getItem(`sp_u_${currentUserId}_clients`);
      return saved ? JSON.parse(saved) : [{ n: 'Client de passage', tel: '' }];
    } catch {}
    return [{ n: 'Client de passage', tel: '' }];
  });

  const [closedDays, setClosedDays] = useState(() => {
    try {
      const saved = localStorage.getItem(`sp_u_${currentUserId}_closed`);
      return saved ? JSON.parse(saved) : [];
    } catch {}
    return [];
  });

  // Panier & Vente
  const [cart, setCart] = useState({});
  const [discount, setDiscount] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('Espèces');
  const [receivedAmount, setReceivedAmount] = useState('');
  const [client, setClient] = useState('Client de passage');
  const [search, setSearch] = useState('');
  const [period, setPeriod] = useState(7);

  // Formulaires
  const [showNewProd, setShowNewProd] = useState(false);
  const [newProdName, setNewProdName] = useState('');
  const [newProdBuy, setNewProdBuy] = useState('');
  const [newProdSell, setNewProdSell] = useState('');
  const [newProdStock, setNewProdStock] = useState('');
  const [newProdMin, setNewProdMin] = useState('10');

  const [newClientName, setNewClientName] = useState('');
  const [newClientTel, setNewClientTel] = useState('');
  const [showNewClientForm, setShowNewClientForm] = useState(false);

  const [showCloseModal, setShowCloseModal] = useState(false);
  const [showSaleModal, setShowSaleModal] = useState(false);
  const [lastCompletedSale, setLastCompletedSale] = useState(null);

  // --- BOUTIQUES & MULTI-MAGASINS ---
  const [shops, setShops] = useState(() => {
    try {
      const saved = localStorage.getItem(`sp_u_${currentUserId}_shops`);
      return saved ? JSON.parse(saved) : [{ co: userCompany, st: ['Magasin principal'] }];
    } catch {}
    return [{ co: userCompany, st: ['Magasin principal'] }];
  });

  const [currentShop, setCurrentShop] = useState(() => {
    try {
      const saved = localStorage.getItem(`sp_u_${currentUserId}_current_shop`);
      return saved ? JSON.parse(saved) : { co: userCompany, st: 'Magasin principal' };
    } catch {}
    return { co: userCompany, st: 'Magasin principal' };
  });

  const [showShopModal, setShowShopModal] = useState(false);
  const [showAddShopForm, setShowAddShopForm] = useState(false);
  const [newShopType, setNewShopType] = useState('Magasin');
  const [newShopName, setNewShopName] = useState('');
  const [newShopCompany, setNewShopCompany] = useState(userCompany);

  // --- RÉCEPTION LIBRE DE STOCK (NON LIMITÉE À 10) ---
  const [restockQtyInputs, setRestockQtyInputs] = useState({});
  const [showRestockModal, setShowRestockModal] = useState(false);
  const [modalRestockProduct, setModalRestockProduct] = useState(1);
  const [modalRestockQty, setModalRestockQty] = useState('');

  // Fonction de remise à zéro totale de l'espace de travail
  const handleResetAllData = () => {
    if (window.confirm("Voulez-vous réinitialiser toutes les données de cette boutique à zéro (0 FCFA, 0 article) ?")) {
      try {
        localStorage.clear();
      } catch {}
      setProducts([]);
      setNewSales([]);
      setInitialBaseAmount(0);
      setInitialBaseCount(0);
      setClients([{ n: 'Client de passage', tel: '' }]);
      setClosedDays([]);
      showToast("Toutes les données ont été réinitialisées à zéro ✓");
    }
  };

  // Synchronisation des états locaux lors de la connexion ou changement de session
  useEffect(() => {
    if (!supabaseSession || !hasCompanyName) return;
    const uid = supabaseSession.user?.id || 'guest';
    const compName = supabaseSession.user?.user_metadata?.company_name?.trim() || 'Ma Boutique';

    // Nettoyage immédiat de tout vestige de fausses données (184 500 FCFA, etc.)
    setInitialBaseAmount(0);
    setInitialBaseCount(0);

    const savedProds = localStorage.getItem(`sp_u_${uid}_products`);
    if (savedProds) {
      try {
        const parsed = JSON.parse(savedProds);
        setProducts(Array.isArray(parsed) ? parsed.filter(p => p.n !== 'Sucre 1 kg' && p.n !== 'Huile végétale 1 L') : []);
      } catch {
        setProducts([]);
      }
    } else {
      setProducts([]);
    }

    const savedSales = localStorage.getItem(`sp_u_${uid}_sales`);
    setNewSales(savedSales ? JSON.parse(savedSales) : []);

    const savedClients = localStorage.getItem(`sp_u_${uid}_clients`);
    setClients(savedClients ? JSON.parse(savedClients) : [{ n: 'Client de passage', tel: '' }]);

    const savedShops = localStorage.getItem(`sp_u_${uid}_shops`);
    setShops(savedShops ? JSON.parse(savedShops) : [{ co: compName, st: ['Magasin principal'] }]);

    const savedCurShop = localStorage.getItem(`sp_u_${uid}_current_shop`);
    setCurrentShop(savedCurShop ? JSON.parse(savedCurShop) : { co: compName, st: 'Magasin principal' });

    const cd = localStorage.getItem(`sp_u_${uid}_closed`);
    setClosedDays(cd ? JSON.parse(cd) : []);
    setNewShopCompany(compName);
  }, [supabaseSession, hasCompanyName]);

  // Sauvegardes persistantes strictement isolées par utilisateur
  useEffect(() => {
    if (!supabaseSession || !hasCompanyName) return;
    localStorage.setItem(`sp_u_${currentUserId}_shops`, JSON.stringify(shops));
  }, [shops, currentUserId, supabaseSession, hasCompanyName]);

  useEffect(() => {
    if (!supabaseSession || !hasCompanyName) return;
    localStorage.setItem(`sp_u_${currentUserId}_current_shop`, JSON.stringify(currentShop));
  }, [currentShop, currentUserId, supabaseSession, hasCompanyName]);

  useEffect(() => {
    if (!supabaseSession || !hasCompanyName) return;
    localStorage.setItem(`sp_u_${currentUserId}_products`, JSON.stringify(products));
  }, [products, currentUserId, supabaseSession, hasCompanyName]);

  useEffect(() => {
    if (!supabaseSession || !hasCompanyName) return;
    localStorage.setItem(`sp_u_${currentUserId}_sales`, JSON.stringify(newSales));
  }, [newSales, currentUserId, supabaseSession, hasCompanyName]);

  useEffect(() => {
    if (!supabaseSession || !hasCompanyName) return;
    localStorage.setItem(`sp_u_${currentUserId}_clients`, JSON.stringify(clients));
  }, [clients, currentUserId, supabaseSession, hasCompanyName]);

  useEffect(() => {
    if (!supabaseSession || !hasCompanyName) return;
    localStorage.setItem(`sp_u_${currentUserId}_closed`, JSON.stringify(closedDays));
  }, [closedDays, currentUserId, supabaseSession, hasCompanyName]);

  // Synchronisation du statut d'abonnement depuis le serveur (+ repli local sur created_at)
  // Aucune période de grâce : dès expiration, state = 'lecture_seule' (réabonnement obligatoire).
  const computeLocalSubscriptionState = (cachedSub, userCreatedAt) => {
    const nowMs = Date.now();
    if (cachedSub && cachedSub.plan !== 'essai' && cachedSub.endsAt) {
      const endMs = new Date(cachedSub.endsAt).getTime();
      const planCfg = getPlanConfig(cachedSub.plan);

      if (endMs > nowMs) {
        const days = Math.max(1, Math.ceil((endMs - nowMs) / 86400000));
        return {
          ...cachedSub,
          state: 'actif',
          plan: planCfg.id,
          planName: planCfg.name,
          daysRemaining: days,
          reminderLevel: days <= 1 ? 'J-1' : days <= 3 ? 'J-3' : null,
          graceUntil: new Date(endMs).toISOString(),
          readOnly: false
        };
      }
      return {
        ...cachedSub,
        state: 'lecture_seule',
        plan: planCfg.id,
        planName: planCfg.name,
        expiredType: 'subscription',
        daysRemaining: 0,
        reminderLevel: null,
        graceUntil: new Date(endMs).toISOString(),
        readOnly: true
      };
    }

    const createdMs = userCreatedAt ? new Date(userCreatedAt).getTime() : nowMs;
    const trialEndMs =
      cachedSub && cachedSub.plan === 'essai' && cachedSub.endsAt
        ? new Date(cachedSub.endsAt).getTime()
        : createdMs + TRIAL_DAYS * 86400000;

    if (trialEndMs > nowMs) {
      const days = Math.max(1, Math.ceil((trialEndMs - nowMs) / 86400000));
      return {
        state: 'essai',
        plan: 'essai',
        effectivePlan: 'business',
        planName: `Essai gratuit ${TRIAL_DAYS} jours`,
        daysRemaining: days,
        reminderLevel: days <= 1 ? 'J-1' : days <= 3 ? 'J-3' : null,
        endsAt: new Date(trialEndMs).toISOString(),
        graceUntil: new Date(trialEndMs).toISOString(),
        readOnly: false
      };
    }
    return {
      state: 'lecture_seule',
      plan: 'essai',
      effectivePlan: 'starter',
      planName: 'Essai expiré',
      expiredType: 'trial',
      daysRemaining: 0,
      reminderLevel: null,
      endsAt: new Date(trialEndMs).toISOString(),
      graceUntil: new Date(trialEndMs).toISOString(),
      readOnly: true
    };
  };

  const refreshSubscriptionStatus = async (sessionOverride = null) => {
    const activeSess = sessionOverride || supabaseSession;
    if (!activeSess?.user) return;

    const uid = activeSess.user.id;
    try {
      const res = await fetch('/api/subscription/status', {
        headers: {
          Authorization: `Bearer ${activeSess.access_token || ''}`
        }
      });
      if (res.ok) {
        const data = await res.json();
        if (data?.success && data.subscription) {
          setSubscriptionInfo(data.subscription);
          setSubscriptionPayments(Array.isArray(data.payments) ? data.payments : []);
          try {
            localStorage.setItem(`sp_u_${uid}_subscription`, JSON.stringify(data.subscription));
          } catch {}
          setSubscriptionChecked(true);
          return;
        }
      }
    } catch {}

    let cachedSub = null;
    try {
      const raw = localStorage.getItem(`sp_u_${uid}_subscription`);
      if (raw) cachedSub = JSON.parse(raw);
    } catch {}

    setSubscriptionInfo(computeLocalSubscriptionState(cachedSub, activeSess.user.created_at));
    setSubscriptionChecked(true);
  };

  const handleSubscriptionUpdated = async (verifyRes) => {
    const uid = supabaseSession?.user?.id || 'guest';
    const nextPlanCfg = getPlanConfig(verifyRes?.payment?.plan || 'pro');
    const periodEnd = verifyRes?.activation?.currentPeriodEndsAt || null;

    if (periodEnd) {
      const nextSub = {
        state: 'actif',
        plan: nextPlanCfg.id,
        planName: nextPlanCfg.name,
        daysRemaining: Math.max(
          1,
          Math.ceil((new Date(periodEnd).getTime() - Date.now()) / 86400000)
        ),
        endsAt: periodEnd,
        graceUntil: periodEnd,
        readOnly: false
      };
      setSubscriptionInfo(nextSub);
      try {
        localStorage.setItem(`sp_u_${uid}_subscription`, JSON.stringify(nextSub));
      } catch {}
    }

    await refreshSubscriptionStatus();

    if (verifyRes?.status === 'reussi') {
      const ref = verifyRes?.payment?.reference || 'active';
      const welcomeKey = `sp_u_${uid}_welcomed_ref_${ref}`;
      let alreadyWelcomed = false;
      try {
        alreadyWelcomed = localStorage.getItem(welcomeKey) === 'true';
      } catch {}

      if (!alreadyWelcomed) {
        try {
          localStorage.setItem(welcomeKey, 'true');
        } catch {}
        setWelcomeSubscription({
          planName: nextPlanCfg.name,
          endsAt: periodEnd || subscriptionInfo.endsAt,
          reference: ref
        });
        setCurrentTab('accueil');
        showToast(`Bienvenue dans StockPilot ! Votre abonnement ${nextPlanCfg.name} est actif.`);
      }
    }
  };

  useEffect(() => {
    if (!supabaseSession || !hasCompanyName) return undefined;
    refreshSubscriptionStatus(supabaseSession);

    const onVis = () => {
      if (document.visibilityState === 'visible') {
        refreshSubscriptionStatus(supabaseSession);
      }
    };
    const intervalId = setInterval(() => {
      refreshSubscriptionStatus(supabaseSession);
    }, 5 * 60 * 1000);
    document.addEventListener('visibilitychange', onVis);

    return () => {
      clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [supabaseSession, hasCompanyName]);

  // Ouvrir automatiquement l'écran abonnement lors d'un retour de paiement ou reprise
  useEffect(() => {
    if (!supabaseSession || !hasCompanyName) return;
    if (pendingReturnRef) {
      setCurrentTab('parametres');
      if (window.location.search.includes('payment_ref=')) {
        window.history.replaceState({}, document.title, window.location.pathname);
      }
      return;
    }
    try {
      const savedPending = localStorage.getItem(`sp_u_${currentUserId}_pending_payment`);
      if (savedPending) {
        setCurrentTab('parametres');
      }
    } catch {}
  }, [supabaseSession, hasCompanyName, pendingReturnRef, currentUserId]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('sp_theme', theme);
  }, [theme]);

  // --- SYNCHRONISATION SUPABASE (DONNÉES EN DIRECT + ISOLATION PAR UTILISATEUR) ---
  useEffect(() => {
    let isMounted = true;
    if (!supabaseSession || !hasCompanyName) return;

    const uid = supabaseSession?.user?.id;
    if (!uid || uid === 'demo-proprio') {
      setDbStatus('connected');
      return;
    }

    async function syncWithSupabase() {
      try {
        // 1. Vérifier si l'utilisateur est lié à une entreprise spécifique dans Supabase
        const { data: membership } = await supabase
          .from('company_memberships')
          .select('company_id')
          .eq('user_id', uid)
          .maybeSingle();

        const userCompanyId = membership?.company_id;

        // NOUVEAU COMPTE OU PREMIÈRE CONNEXION :
        // Si l'utilisateur n'a pas de company_id enregistrée, ses produits et ventes sont STRICTEMENT VIDES (0 produit, 0 vente).
        // On n'importe JAMAIS les produits de démonstration d'autres entreprises.
        if (!userCompanyId) {
          const userLocalProds = localStorage.getItem(`sp_u_${uid}_products`);
          setProducts(userLocalProds ? JSON.parse(userLocalProds) : []);
          const userLocalSales = localStorage.getItem(`sp_u_${uid}_sales`);
          setNewSales(userLocalSales ? JSON.parse(userLocalSales) : []);
          setDbStatus('connected');
          return;
        }

        // Si l'utilisateur a une entreprise, on charge UNIQUEMENT ses propres produits
        const { data: prodData, error: prodErr } = await supabase
          .from('products')
          .select('*')
          .eq('company_id', userCompanyId);

        if (!prodErr && isMounted) {
          setDbStatus('connected');
          if (prodData && prodData.length > 0) {
            setProducts(prodData.map((p) => ({
              id: p.id,
              n: p.name || p.n,
              p: Number(p.sell_price || p.p || 0),
              buy: Number(p.buy_price || p.buy || 0),
              s: Number(p.s || 0),
              min: Number(p.min_stock_alert || p.min || 5)
            })));
          } else {
            setProducts([]);
          }
        } else if (prodErr && isMounted) {
          setDbStatus('offline');
        }

        // 2. Charger UNIQUEMENT les ventes réelles de son entreprise
        const { data: salesData, error: salesErr } = await supabase
          .from('sales')
          .select('*')
          .eq('company_id', userCompanyId)
          .order('created_at', { ascending: false })
          .limit(50);

        if (!salesErr && salesData && isMounted) {
          if (salesData.length > 0) {
            const formatted = salesData.map((s) => ({
              no: s.ticket_no,
              cl: s.client_name,
              t: s.time,
              date: s.date,
              pay: s.payment_method,
              tot: Number(s.total),
              sub: Number(s.subtotal),
              d: Number(s.discount),
              rcv: Number(s.amount_received),
              chg: Number(s.change_returned),
              items: s.items || [],
              dashboardTotalAfter: Number(s.dashboard_total_after)
            }));
            setNewSales(formatted);
          } else {
            setNewSales([]);
          }
          setDbStatus('connected');
        }
      } catch (e) {
        if (isMounted) setDbStatus('offline');
      }
    }

    syncWithSupabase();

    return () => {
      isMounted = false;
    };
  }, [supabaseSession, hasCompanyName]);

  // Sauvegardes de sécurité
  useEffect(() => {
    localStorage.setItem('sp_active_role', role);
  }, [role]);

  useEffect(() => {
    localStorage.setItem('sp_role_permissions', JSON.stringify(permissions));
  }, [permissions]);

  useEffect(() => {
    localStorage.setItem('sp_admin_pin', adminPin);
  }, [adminPin]);

  // Permissions actives pour le rôle courant
  const currentPermissions = permissions[role] || DEFAULT_PERMISSIONS[role] || DEFAULT_PERMISSIONS.caissier;

  // Helpers centraux de gating (canUse / checkLimit) reliés au plan actif
  const totalStoresCount = useMemo(
    () => shops.reduce((acc, s) => acc + (s.st?.length || 0), 0),
    [shops]
  );

  const requireFeature = (feature, customTitle) => {
    const check = canUse(subscriptionInfo, feature);
    if (!check.allowed) {
      setUpgradePrompt({
        title: customTitle || (check.readOnlyBlocked ? 'Mode lecture seule actif' : 'Fonctionnalité du plan supérieur'),
        message: check.reason,
        targetPlan: check.requiredPlan || 'pro'
      });
      return false;
    }
    return true;
  };

  const requireLimit = (resource, currentCount, customTitle) => {
    const check = checkLimit(subscriptionInfo, resource, currentCount);
    if (!check.allowed) {
      setUpgradePrompt({
        title: customTitle || (check.readOnlyBlocked ? 'Mode lecture seule actif' : 'Limite du plan atteinte'),
        message: check.reason,
        targetPlan: check.requiredPlan || 'pro'
      });
      return false;
    }
    return true;
  };

  const verifyServerAction = async (payload) => {
    if (!supabaseSession?.access_token) return { allowed: true };
    try {
      const res = await fetch('/api/subscription/validate-action', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${supabaseSession.access_token}`
        },
        body: JSON.stringify(payload)
      });
      if (res.status === 403 || res.status === 422) {
        const data = await res.json().catch(() => ({}));
        setUpgradePrompt({
          title: 'Contrôle abonnement serveur',
          message: data?.reason || 'Cette action nécessite un abonnement supérieur ou actif.',
          targetPlan: data?.requiredPlan || 'pro'
        });
        return { allowed: false };
      }
    } catch {}
    return { allowed: true };
  };

  // Si l'utilisateur repasse en Starter, ramener la période du graphique à 7 jours et revenir en Admin si nécessaire
  useEffect(() => {
    if (!canUse(subscriptionInfo, 'reports30d').allowed && period === 30) {
      setPeriod(7);
    }
    if (!canUse(subscriptionInfo, 'multiUsers').allowed && role !== 'proprietaire') {
      setRole('proprietaire');
    }
  }, [subscriptionInfo, period, role]);

  // Redirection automatique si un rôle sans droit se trouve sur l'onglet Stock ou Rapports
  useEffect(() => {
    if (!currentPermissions.canViewStock && currentTab === 'stock') {
      setCurrentTab('vente');
      showToast('Accès restreint : le stock n\'est pas accessible aux caissiers.');
    }
    if (!currentPermissions.canViewReports && currentTab === 'reports') {
      setCurrentTab('vente');
      showToast('Accès restreint : les rapports ne sont pas accessibles aux caissiers.');
    }
  }, [role, permissions, currentTab]);

  // Gestion du basculement sécurisé de rôle
  const handleSelectRole = (targetRole) => {
    if (targetRole === role) return;
    if (targetRole !== 'proprietaire' && !requireFeature('multiUsers', 'Multi-utilisateurs réservé au plan Pro')) {
      return;
    }
    if (targetRole === 'proprietaire') {
      // Déverrouillage Administrateur requis par code PIN
      setTargetRoleToUnlock('proprietaire');
      setPinInput('');
      setPinError('');
      setShowPinModal(true);
    } else {
      setRole(targetRole);
      showToast(`Profil activé : ${ROLES[targetRole].label}`);
    }
  };

  const handleVerifyPin = () => {
    if (pinInput === adminPin) {
      setRole(targetRoleToUnlock || 'proprietaire');
      setShowPinModal(false);
      setPinInput('');
      setPinError('');
      showToast('Session Administrateur déverrouillée ✓');
    } else {
      setPinError(
        hasCustomAdminPin
          ? 'Code PIN incorrect. Veuillez réessayer.'
          : 'Code PIN incorrect (Code par défaut : 1234)'
      );
    }
  };

  // Délégation de permission : SEUL l'Administrateur peut déléguer !
  const handleTogglePermission = (targetRole, permKey) => {
    if (!requireFeature('roleDelegation', 'Délégation des droits réservée au plan Business')) {
      return;
    }
    if (role !== 'proprietaire') {
      showToast('Accès refusé : Seul l\'Administrateur peut déléguer les droits.');
      return;
    }
    if (targetRole === 'proprietaire') {
      showToast('Les privilèges Administrateur sont permanents.');
      return;
    }
    setPermissions((prev) => ({
      ...prev,
      [targetRole]: {
        ...prev[targetRole],
        [permKey]: !prev[targetRole]?.[permKey]
      }
    }));
    showToast(`Délégation modifiée pour ${ROLES[targetRole].label}`);
  };

  const handleResetPermissions = () => {
    if (role !== 'proprietaire') return;
    setPermissions(DEFAULT_PERMISSIONS);
    showToast('Permissions rétablies aux valeurs par défaut ✓');
  };

  const handleChangePin = () => {
    if (oldPinInput !== adminPin) {
      setChangePinError('L\'ancien code PIN est incorrect.');
      return;
    }
    if (newPinInput.length < 4) {
      setChangePinError('Le nouveau code PIN doit comporter au moins 4 chiffres.');
      return;
    }
    setAdminPin(newPinInput);
    setHasCustomAdminPin(true);
    try {
      localStorage.setItem('sp_admin_pin_customized', 'true');
    } catch {}
    setShowChangePinModal(false);
    setOldPinInput('');
    setNewPinInput('');
    setChangePinError('');
    showToast('Code PIN Administrateur mis à jour ✓');
  };

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2500);
  };

  // --- CUMUL TOTAL EN DIRECT : PRIX INITIAL DU DASHBOARD + TOUTES LES VENTES RÉCENTES ---
  const newSalesSum = useMemo(() => newSales.reduce((acc, s) => acc + s.tot, 0), [newSales]);
  const totalDashboardToday = initialBaseAmount + newSalesSum;
  const totalSalesCountToday = initialBaseCount + newSales.length;
  const avgBasket = totalSalesCountToday ? Math.round(totalDashboardToday / totalSalesCountToday) : 0;

  // Répartition par mode de règlement générique (100% réel, calculé sur les encaissements)
  const paymentBreakdown = useMemo(() => {
    const res = {
      'Espèces': 0,
      'Mobile Money': 0,
      'Carte bancaire': 0
    };
    newSales.forEach((s) => {
      if (s.pay === 'Espèces') {
        res['Espèces'] += s.tot;
      } else if (s.pay === 'Carte bancaire') {
        res['Carte bancaire'] += s.tot;
      } else {
        res['Mobile Money'] += s.tot;
      }
    });
    return res;
  }, [newSales]);

  // Produits les plus vendus (calculés UNIQUEMENT sur les ventes réelles)
  const topSoldProducts = useMemo(() => {
    if (newSales.length === 0) return [];

    const map = {};
    newSales.forEach((sale) => {
      (sale.items || []).forEach((item) => {
        if (!map[item.n]) {
          map[item.n] = { name: item.n, count: 0, revenue: 0 };
        }
        map[item.n].count += Number(item.q || 0);
        map[item.n].revenue += Number(item.p || 0) * Number(item.q || 0);
      });
    });
    return Object.values(map).sort((a, b) => b.count - a.count).slice(0, 5);
  }, [newSales]);

  // Graphique d'évolution réactif (100% basé sur les ventes réelles)
  const chartPoints = useMemo(() => {
    let d;
    if (totalDashboardToday === 0 && newSales.length === 0) {
      d = period === 7 ? [0, 0, 0, 0, 0, 0, 0] : Array(30).fill(0);
    } else {
      const base = period === 7 ? [0, 0, 0, 0, 0, 0] : Array(29).fill(0);
      d = [...base, totalDashboardToday];
    }
    const max = Math.max(...d, 1000) * 1.15;
    const step = 264 / (d.length - 1);
    const pts = d.map((v, i) => [40 + i * step, 136 - (v / max) * 96]);
    const svgPath = pts.map((pt, i) => (i === 0 ? 'M' : 'L') + pt[0].toFixed(1) + ' ' + pt[1].toFixed(1)).join(' ');
    const svgArea = svgPath + ` L${pts[pts.length - 1][0].toFixed(1)} 136 L40 136 Z`;
    const lastY = pts[pts.length - 1][1];
    const totalP = d.reduce((a, b) => a + b, 0);
    return { pts, svgPath, svgArea, lastY, totalP, d };
  }, [period, totalDashboardToday, newSales.length]);

  // Panier en cours
  const cartLines = useMemo(() => {
    return Object.keys(cart).map((id) => {
      const prod = products.find((p) => p.id === Number(id));
      return prod ? { ...prod, qty: cart[id] } : null;
    }).filter(Boolean);
  }, [cart, products]);

  const totalCartCount = useMemo(() => cartLines.reduce((acc, l) => acc + l.qty, 0), [cartLines]);
  const subtotal = useMemo(() => cartLines.reduce((acc, l) => acc + l.p * l.qty, 0), [cartLines]);
  const discountVal = Math.min(Math.max(Number(discount) || 0, 0), subtotal);
  const totalToPay = subtotal - discountVal;

  const handleAddToCart = (prod) => {
    if (isAccountExpired) {
      setExpiredTab('plans');
      showToast('Essai ou abonnement expiré : choisissez un plan pour vendre.');
      return;
    }
    const currentQty = cart[prod.id] || 0;
    if (currentQty + 1 > prod.s) {
      showToast(`Stock insuffisant : ${prod.s} max`);
      return;
    }
    setCart((prev) => ({ ...prev, [prod.id]: currentQty + 1 }));
  };

  const handleRemoveFromCart = (id) => {
    setCart((prev) => {
      const next = { ...prev };
      if (next[id] > 1) next[id] -= 1;
      else delete next[id];
      return next;
    });
  };

  // --- ENCAISSEMENT : AJOUT AUTOMATIQUE AU PRIX DU DASHBOARD ---
  const handleValidateSale = () => {
    if (isAccountExpired || !requireFeature('unlimitedSales', 'Abonnement requis pour vendre')) {
      setExpiredTab('plans');
      return;
    }
    if (!cartLines.length) return;
    const rcv = Number(receivedAmount) || 0;
    if (paymentMethod === 'Espèces' && rcv < totalToPay) {
      showToast(`Montant reçu insuffisant (${fmt(rcv)} FCFA vs ${fmt(totalToPay)} FCFA)`);
      return;
    }
    if (paymentMethod === 'Mobile Money' && String(receivedAmount).replace(/\D/g, '').length < 8) {
      showToast('Entrez un numéro Mobile Money valide (8 chiffres minimum)');
      return;
    }

    // Décrémenter l'inventaire
    setProducts((prev) =>
      prev.map((p) => {
        const inCart = cart[p.id];
        return inCart ? { ...p, s: p.s - inCart } : p;
      })
    );

    const now = new Date();
    const no = `FAC-${String(initialBaseCount + newSales.length + 1).padStart(4, '0')}`;
    const newSale = {
      no,
      cl: client,
      t: now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
      date: now.toLocaleDateString('fr-FR'),
      pay: paymentMethod,
      tot: totalToPay,
      sub: subtotal,
      d: discountVal,
      rcv: paymentMethod === 'Espèces' ? rcv : totalToPay,
      chg: paymentMethod === 'Espèces' ? Math.max(0, rcv - totalToPay) : 0,
      items: cartLines.map((l) => ({ n: l.n, p: l.p, q: l.qty })),
      dashboardTotalAfter: totalDashboardToday + totalToPay // Enregistre le nouveau cumul exact
    };

    // Ajout en tête de liste : incrémente immédiatement le dashboard
    setNewSales((prev) => [newSale, ...prev]);
    setLastCompletedSale(newSale);
    setShowSaleModal(true);
    setCart({});
    setDiscount('');
    setReceivedAmount('');
    showToast(`Vente validée ! +${fmt(totalToPay)} FCFA ajoutés aux ventes du jour ✓`);

    // Synchronisation automatique de la vente dans Supabase
    supabase.from('sales').insert({
      ticket_no: no,
      client_name: client,
      time: newSale.t,
      date: newSale.date,
      payment_method: paymentMethod,
      total: totalToPay,
      subtotal: subtotal,
      discount: discountVal,
      amount_received: newSale.rcv,
      change_returned: newSale.chg,
      dashboard_total_after: newSale.dashboardTotalAfter,
      cashier: ROLES[role]?.label || role,
      items: newSale.items
    }).then(({ error }) => {
      if (!error) setDbStatus('connected');
    });

    // Mise à jour des stocks décrémentés dans Supabase
    cartLines.forEach((l) => {
      const prod = products.find((p) => p.id === l.id);
      if (prod) {
        const remaining = Math.max(0, prod.s - l.qty);
        supabase.from('products').update({ s: remaining }).eq('id', l.id).then();
      }
    });
  };

  const handleAddProduct = async () => {
    if (isAccountExpired) {
      setExpiredTab('plans');
      showToast('Essai ou abonnement expiré : choisissez un plan pour ajouter un produit.');
      return;
    }
    if (!requireLimit('products', products.length, 'Limite de produits atteinte')) {
      return;
    }
    const serverCheck = await verifyServerAction({
      resource: 'products',
      currentCount: products.length
    });
    if (!serverCheck.allowed) return;

    const pSell = Number(newProdSell);
    const pBuy = Number(newProdBuy) || 0;
    const pStock = Number(newProdStock) || 0;
    const pMin = Number(newProdMin) || 5;

    if (!newProdName.trim()) {
      showToast('Le nom du produit est requis');
      return;
    }
    if (!pSell || pSell <= 0) {
      showToast('Le prix de vente doit être supérieur à 0');
      return;
    }

    const newId = Math.max(0, ...products.map((p) => p.id)) + 1;
    setProducts((prev) => [
      ...prev,
      { id: newId, n: newProdName.trim(), p: pSell, buy: pBuy, s: pStock, min: pMin }
    ]);

    // Enregistrement du produit dans Supabase
    supabase.from('products').insert({
      id: newId,
      n: newProdName.trim(),
      p: pSell,
      buy: pBuy,
      s: pStock,
      min: pMin
    }).then(({ error }) => {
      if (!error) setDbStatus('connected');
    });

    setNewProdName('');
    setNewProdBuy('');
    setNewProdSell('');
    setNewProdStock('');
    setShowNewProd(false);
    showToast('Produit ajouté à l\'inventaire ✓');
  };

  const handleAddClient = () => {
    if (!requireFeature('clientBook', 'Carnet clients réservé au plan Pro')) {
      return;
    }
    if (!newClientName.trim()) {
      showToast('Le nom du client est requis');
      return;
    }
    const newClientObj = { n: newClientName.trim(), tel: newClientTel.trim() };
    setClients((prev) => [...prev, newClientObj]);
    setClient(newClientName.trim());

    // Enregistrement du client dans Supabase
    supabase.from('clients').insert(newClientObj).then(({ error }) => {
      if (!error) setDbStatus('connected');
    });

    setNewClientName('');
    setNewClientTel('');
    setShowNewClientForm(false);
    showToast('Client enregistré ✓');
  };

  const handleSelectShop = (co, st) => {
    setCurrentShop({ co, st });
    setShowShopModal(false);
    showToast(`Magasin actif : ${st} (${co}) ✓`);
  };

  const handleAddShop = async (e) => {
    if (e) e.preventDefault();
    if (!requireLimit('shops', totalStoresCount, 'Limite de boutiques atteinte')) {
      return;
    }
    const serverCheck = await verifyServerAction({
      resource: 'shops',
      currentCount: totalStoresCount
    });
    if (!serverCheck.allowed) return;

    let name = newShopName.trim();
    if (!name) {
      showToast('Saisissez le nom du magasin ou de la boutique');
      return;
    }
    if (name.toLowerCase().startsWith(newShopType.toLowerCase() + ' ')) {
      name = name.slice(newShopType.length + 1).trim();
    }
    const fullName = `${newShopType} ${name}`;

    setShops((prev) => {
      const exists = prev.find((s) => s.co === newShopCompany);
      if (exists) {
        if (exists.st.some((item) => item.toLowerCase() === fullName.toLowerCase())) {
          showToast('Ce point de vente existe déjà');
          return prev;
        }
        return prev.map((s) => s.co === newShopCompany ? { ...s, st: [...s.st, fullName] } : s);
      } else {
        return [...prev, { co: newShopCompany, st: [fullName] }];
      }
    });

    setCurrentShop({ co: newShopCompany, st: fullName });
    setNewShopName('');
    setShowAddShopForm(false);
    setShowShopModal(false);
    showToast(`${fullName} ajouté à ${newShopCompany} ✓`);
  };

  const handleReceiveStock = (productId, qtyToReceive) => {
    if (isAccountExpired || !requireFeature('unlimitedSales', 'Abonnement requis pour gérer le stock')) {
      setExpiredTab('plans');
      return;
    }
    const qty = parseInt(qtyToReceive, 10);
    if (!qty || isNaN(qty) || qty <= 0) {
      showToast('Veuillez saisir une quantité valide à réceptionner (ex: 20, 50)');
      return;
    }
    const product = products.find((p) => p.id === productId);
    if (!product) return;

    const newQty = product.s + qty;
    setProducts((prev) => prev.map((x) => x.id === productId ? { ...x, s: newQty } : x));
    supabase.from('products').update({ s: newQty }).eq('id', productId).then();

    setRestockQtyInputs((prev) => ({ ...prev, [productId]: '' }));
    showToast(`+${qty} ${product.n} réceptionné(s) en stock ✓`);
  };

  const handleExportSalesCsv = () => {
    if (!requireFeature('exportExcelPdf', 'Export Excel/PDF réservé au plan Business')) {
      return;
    }
    try {
      const headers = ['Ticket', 'Date', 'Heure', 'Client', 'Moyen de paiement', 'Sous-total', 'Remise', 'Total FCFA'];
      const rows = newSales.map((s) => [
        s.no,
        s.date,
        s.t,
        `"${String(s.cl || '').replace(/"/g, '""')}"`,
        s.pay === 'Espèces' || s.pay === 'Carte bancaire' ? s.pay : 'Mobile Money',
        s.sub,
        s.d || 0,
        s.tot
      ]);
      const csv = '\uFEFF' + [headers.join(';'), ...rows.map((r) => r.join(';'))].join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `StockPilot-Ventes-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast('Export Excel (.csv) téléchargé ✓');
    } catch {
      showToast('Impossible d’exporter le fichier');
    }
  };

  const handleExportSummaryPdf = () => {
    if (!requireFeature('exportExcelPdf', 'Export Excel/PDF réservé au plan Business')) {
      return;
    }
    downloadReceipt(
      {
        no: `BILAN-${new Date().toISOString().slice(0, 10)}`,
        date: new Date().toLocaleDateString('fr-FR'),
        t: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
        cl: currentShop.co,
        pay: 'Synthèse multi-canaux',
        sub: totalDashboardToday,
        d: 0,
        tot: totalDashboardToday,
        rcv: totalDashboardToday,
        chg: 0,
        items: newSales.slice(0, 20).map((s) => ({
          q: 1,
          n: `${s.no} (${s.pay === 'Espèces' || s.pay === 'Carte bancaire' ? s.pay : 'Mobile Money'})`,
          p: s.tot
        }))
      },
      showToast
    );
  };

  const lowStockProducts = products.filter((p) => p.s <= p.min);
  const stockAlertsAllowed = canUse(subscriptionInfo, 'stockAlerts').allowed;
  const profitMarginsAllowed = canUse(subscriptionInfo, 'profitMargins').allowed;
  const clientBookAllowed = canUse(subscriptionInfo, 'clientBook').allowed;
  const roleDelegationAllowed = canUse(subscriptionInfo, 'roleDelegation').allowed;
  const prioritySupportAllowed = canUse(subscriptionInfo, 'priorityWhatsappSupport').allowed;

  // --- RENDU CONDITIONNEL : AUTH ou APP ---
  // Pendant la vérification de session, on affiche un écran de chargement
  if (authLoading) {
    return (
      <div style={{
        minHeight: '100vh',
        background: '#0d1117',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexDirection: 'column',
        gap: '1rem'
      }}>
        <div style={{
          width: 48, height: 48,
          background: 'linear-gradient(135deg, #4ddc17, #3ab510)',
          borderRadius: 14,
          display: 'flex', alignItems: 'center', justifyContent: 'center'
        }}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
            <rect x="2" y="7" width="20" height="14" rx="2" fill="white" opacity="0.3"/>
            <path d="M8 7V5a4 4 0 0 1 8 0v2" stroke="white" strokeWidth="2" strokeLinecap="round"/>
            <path d="M12 12v4m-2-2h4" stroke="white" strokeWidth="2" strokeLinecap="round"/>
          </svg>
        </div>
        <p style={{ color: 'rgba(255,255,255,0.4)', fontSize: '0.9rem', margin: 0 }}>
          Chargement de StockPilot…
        </p>
      </div>
    );
  }

  // Si pas de session active, récupération de mot de passe, ou entreprise non créée (ex: première connexion Google) → afficher AuthPage
  const needsCompanySetup = Boolean(supabaseSession) && !hasCompanyName;

  if (!supabaseSession || isPasswordRecovery || needsCompanySetup) {
    return (
      <AuthPage
        initialMode={
          isPasswordRecovery
            ? 'new_password'
            : needsCompanySetup
              ? 'create_company'
              : 'login'
        }
        session={supabaseSession}
        onAuthSuccess={(session) => setSupabaseSession(session)}
        onSignOut={handleSignOut}
        onPasswordResetComplete={() => {
          setIsPasswordRecovery(false);
          if (window.location.pathname === '/reset-password' || window.location.hash) {
            window.history.replaceState({}, document.title, '/');
          }
        }}
      />
    );
  }

  // Attendre la vérification du statut d'abonnement pour ne jamais flasher les autres pages si expiré
  if (!subscriptionChecked) {
    return (
      <div style={{
        minHeight: '100vh',
        background: '#ffffff',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexDirection: 'column',
        gap: '0.85rem',
        color: '#0f172a',
        fontFamily: 'Inter, system-ui, -apple-system, sans-serif'
      }}>
        <p style={{ margin: 0, fontSize: '0.95rem', fontWeight: 600, color: '#64748b' }}>
          Vérification de votre abonnement…
        </p>
      </div>
    );
  }

  // ABONNEMENT OU ESSAI EXPIRÉ (aucune période de grâce) :
  // Page blanche exclusive affichant les plans d'abonnement (et accès lecture seule aux anciennes factures).
  // Aucun accès au tableau de bord, à la vente, au stock, à l'ajout de produits ni aux autres fonctionnalités.
  if (isAccountExpired) {
    return (
      <div
        style={{
          minHeight: '100vh',
          background: '#ffffff',
          color: '#0f172a',
          colorScheme: 'light',
          '--bg': '#f8fafc',
          '--card': '#ffffff',
          '--ink': '#0f172a',
          '--mute': '#475569',
          '--line': '#e2e8f0',
          padding: '24px 16px 40px',
          fontFamily: 'Inter, system-ui, -apple-system, sans-serif'
        }}
      >
        <div style={{ maxWidth: 960, margin: '0 auto' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 12,
              paddingBottom: 18,
              marginBottom: 20,
              borderBottom: '1px solid #e2e8f0'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 11,
                  background: '#054a29',
                  color: '#4ddc17',
                  display: 'grid',
                  placeItems: 'center',
                  flexShrink: 0
                }}
              >
                <Crown size={20} />
              </div>
              <div>
                <div style={{ fontSize: 17, fontWeight: 800, color: '#0f172a', lineHeight: 1.2 }}>
                  StockPilot
                </div>
                <div style={{ fontSize: 12, color: '#64748b' }}>
                  {currentShop.co}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleSignOut}
              style={{
                padding: '9px 14px',
                borderRadius: 10,
                border: '1px solid #e2e8f0',
                background: '#ffffff',
                color: '#334155',
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer'
              }}
            >
              Se déconnecter
            </button>
          </div>

          <div style={{ textAlign: 'center', maxWidth: 580, margin: '0 auto 20px' }}>
            <h1 style={{ margin: '0 0 8px', fontSize: 24, fontWeight: 800, color: '#0f172a' }}>
              {subscriptionInfo.expiredType === 'trial'
                ? `Votre essai gratuit de ${TRIAL_DAYS} jours est terminé`
                : 'Votre abonnement est expiré'}
            </h1>
            <p style={{ margin: 0, fontSize: 14.5, color: '#475569', lineHeight: 1.55 }}>
              {subscriptionInfo.expiredType === 'trial'
                ? "Choisissez un plan d'abonnement ci-dessous pour continuer à utiliser StockPilot. L'accès au tableau de bord, à la vente et au stock est suspendu jusqu'au paiement."
                : "Veuillez vous réabonner ci-dessous pour retrouver immédiatement l'accès complet à votre boutique StockPilot."}
            </p>
          </div>

          {/* Bascule exclusive : Plans d'abonnement / Anciennes factures (lecture seule) */}
          <div
            role="tablist"
            aria-label="Options de compte expiré"
            style={{
              display: 'flex',
              justifyContent: 'center',
              gap: 8,
              flexWrap: 'wrap',
              marginBottom: 22
            }}
          >
            <button
              type="button"
              role="tab"
              aria-selected={expiredTab === 'plans'}
              onClick={() => setExpiredTab('plans')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 7,
                padding: '10px 16px',
                borderRadius: 999,
                border: expiredTab === 'plans' ? '1.5px solid #054a29' : '1px solid #cbd5e1',
                background: expiredTab === 'plans' ? '#054a29' : '#ffffff',
                color: expiredTab === 'plans' ? '#ffffff' : '#334155',
                fontSize: 13.5,
                fontWeight: 700,
                cursor: 'pointer'
              }}
            >
              <Crown size={15} />
              <span>Plans d&apos;abonnement</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={expiredTab === 'invoices'}
              onClick={() => setExpiredTab('invoices')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 7,
                padding: '10px 16px',
                borderRadius: 999,
                border: expiredTab === 'invoices' ? '1.5px solid #054a29' : '1px solid #cbd5e1',
                background: expiredTab === 'invoices' ? '#054a29' : '#ffffff',
                color: expiredTab === 'invoices' ? '#ffffff' : '#334155',
                fontSize: 13.5,
                fontWeight: 700,
                cursor: 'pointer'
              }}
            >
              <Receipt size={15} />
              <span>Mes anciennes factures ({newSales.length})</span>
            </button>
          </div>

          {expiredTab === 'plans' ? (
            <SubscriptionView
              isLockedWall
              session={supabaseSession}
              companyName={currentShop.co}
              subscription={subscriptionInfo}
              payments={subscriptionPayments}
              currentUsage={{
                products: products.length,
                shops: totalStoresCount,
                users: 1
              }}
              initialPlan={initialSubPlan}
              initialStep="plans"
              pendingReturnRef={pendingReturnRef}
              onClearPendingReturnRef={() => setPendingReturnRef('')}
              onSubscriptionUpdated={handleSubscriptionUpdated}
              onGoToDashboard={() => setCurrentTab('accueil')}
              notify={showToast}
            />
          ) : (
            <div
              style={{
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: 18,
                padding: '20px 16px',
                maxWidth: 760,
                margin: '0 auto'
              }}
            >
              <div
                style={{
                  background: '#fef2f2',
                  border: '1px solid #fecaca',
                  borderRadius: 12,
                  padding: '10px 14px',
                  marginBottom: 16,
                  fontSize: 13,
                  color: '#7f1d1d',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 10
                }}
              >
                <span>
                  Accès en <b>lecture seule</b> à vos anciennes factures uniquement. Pour vendre ou gérer votre stock, activez un abonnement.
                </span>
                <button
                  type="button"
                  onClick={() => setExpiredTab('plans')}
                  style={{
                    padding: '7px 12px',
                    borderRadius: 8,
                    background: '#054a29',
                    color: '#ffffff',
                    fontSize: 12.5,
                    fontWeight: 700,
                    border: 0,
                    cursor: 'pointer',
                    whiteSpace: 'nowrap'
                  }}
                >
                  Voir les plans
                </button>
              </div>

              <h2 style={{ margin: '0 0 12px', fontSize: 17, fontWeight: 800, color: '#0f172a' }}>
                Mes anciennes factures
              </h2>

              {newSales.length === 0 ? (
                <p style={{ margin: '12px 0', fontSize: 14, color: '#64748b', textAlign: 'center' }}>
                  Aucune ancienne facture enregistrée pour le moment.
                </p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {newSales.map((s, idx) => (
                    <div
                      key={s.no || idx}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        gap: 10,
                        padding: '12px 14px',
                        borderRadius: 12,
                        border: '1px solid #e2e8f0',
                        background: '#f8fafc'
                      }}
                    >
                      <div style={{ minWidth: 160 }}>
                        <div style={{ fontSize: 14, fontWeight: 800, color: '#0f172a' }}>
                          {s.no || `Facture #${idx + 1}`}
                        </div>
                        <div style={{ fontSize: 12.5, color: '#64748b', marginTop: 2 }}>
                          {s.date || '—'}{s.t ? ` · ${s.t}` : ''} · {s.cl || 'Client de passage'} · {s.pay || '—'}
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <strong style={{ fontSize: 14.5, color: '#0f172a', whiteSpace: 'nowrap' }}>
                          {fmt(s.tot)} FCFA
                        </strong>
                        <button
                          type="button"
                          onClick={() => downloadReceipt(s, showToast)}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 6,
                            padding: '8px 12px',
                            borderRadius: 9,
                            border: '1px solid #cbd5e1',
                            background: '#ffffff',
                            color: '#0f172a',
                            fontSize: 12.5,
                            fontWeight: 700,
                            cursor: 'pointer',
                            whiteSpace: 'nowrap'
                          }}
                        >
                          <Download size={14} />
                          <span>PDF</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className={`toast ${toast ? 'on' : ''}`}>{toast}</div>
        </div>
      </div>
    );
  }

  return (
    <div className="app">
      {/* HEADER PRINCIPAL : STYLE FIDÈLE À LA MAQUETTE */}
      <header id="dh">
        <div className="top">
          <button
            className="ib"
            onClick={() => setShowSideMenu(true)}
            aria-label="Ouvrir le menu"
            title="Menu"
            style={{ marginRight: 8 }}
          >
            <Menu size={20} />
          </button>
          <div
            className="logo"
            onClick={() => setCurrentTab('accueil')}
            style={{ cursor: 'pointer' }}
            title="Retour à l'accueil"
          >
            <i>
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M21 8 12 3 3 8v8l9 5 9-5z"/>
                <path d="m3 8 9 5 9-5M12 13v8"/>
              </svg>
            </i>
            <span>StockPilot</span>
          </div>

          <div className="header-actions">
            {/* Icône unique : voir les plans disponibles */}
            <button
              className="ib"
              onClick={() => {
                setInitialSubPlan(null);
                setInitialSubStep('plans');
                setCurrentTab('parametres');
              }}
              aria-label="Voir les plans disponibles"
              title="Voir les plans d'abonnement"
            >
              <Crown size={18} />
            </button>
          </div>
        </div>

        {/* LIGNE BOUTIQUE & ADMIN (CHANGER OU AJOUTER UNE BOUTIQUE) */}
        <div id="modeWrap" style={{ display: 'flex', gap: 8, marginTop: 14 }}>
          <button
            className="shop"
            id="shop"
            onClick={() => {
              setShowAddShopForm(false);
              setShowShopModal(true);
            }}
            title="Changer de boutique ou ajouter un magasin"
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              <Store size={16} />
              <span>{currentShop.co} · {currentShop.st}</span>
            </div>
            <span style={{ opacity: 0.8 }}>▾</span>
          </button>
          <button
            className="shop"
            id="modeB"
            onClick={() => {
              if (multiRolesEnabled) {
                setShowRoleModal(true);
              } else {
                setCurrentTab('plus');
                showToast('Mode Admin seul actif. Activez les autres profils dans Paramètres.');
              }
            }}
            title={multiRolesEnabled ? 'Changer de profil ou code PIN' : 'Mode Administrateur actif'}
          >
            <Shield size={16} />
            <span>{role === 'proprietaire' ? 'Admin' : role === 'gestionnaire' ? 'Gest.' : 'Caissier'}</span>
          </button>
        </div>

        {/* PRIX DU DASHBOARD (VENTES DU JOUR) */}
        <div className="lbl" id="dl">Ventes du jour · {new Date().toLocaleDateString('fr-FR')}</div>
        <div>
          <span className="big" id="hT">{hideAmounts ? '••••••' : fmt(totalDashboardToday)}</span>{' '}
          <small className="big"><small>FCFA</small></small>
          {totalDashboardToday > 0 ? (
            <span className="trend" id="trd">▲ +{fmt(totalDashboardToday)} FCFA</span>
          ) : (
            <span className="trend" id="trd" style={{ background: 'rgba(255, 255, 255, 0.2)', color: '#fff' }}>
              Nouveau compte · 0 FCFA
            </span>
          )}
        </div>

        <div style={{ marginTop: 8, display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
          <button
            type="button"
            className="trial"
            onClick={() => {
              setInitialSubPlan(null);
              setInitialSubStep('plans');
              setCurrentTab('parametres');
            }}
            style={{
              border: 0,
              cursor: 'pointer'
            }}
            title="Voir les plans d'abonnement et gérer votre formule"
          >
            {subscriptionInfo.state === 'actif'
              ? `${subscriptionInfo.planName} · ${subscriptionInfo.daysRemaining} j restants`
              : `Essai gratuit · ${subscriptionInfo.daysRemaining} jours restants`}
          </button>
          {currentPermissions.canClose && (
            <button
              className="trial"
              id="closeDay"
              style={{
                border: 0,
                cursor: 'pointer',
                background: 'rgba(255, 255, 255, 0.2)',
                color: '#fff'
              }}
              onClick={() => {
                if (requireFeature('dailyClosure', 'Mode lecture seule actif')) {
                  setShowCloseModal(true);
                }
              }}
              title="Clôturer la journée de caisse"
            >
              Clôturer la journée
            </button>
          )}
        </div>
      </header>

      {/* BANNIÈRES RAPPELS J-3 / J-1 (plus de période de grâce : expiration = page de réabonnement exclusive) */}
      {(subscriptionInfo.reminderLevel === 'J-3' ||
        subscriptionInfo.reminderLevel === 'J-1') &&
        currentTab !== 'abonnement' &&
        currentTab !== 'parametres' && (
          <div
            className="sp-reminder-banner"
            style={{
              background: 'rgba(5, 150, 105, 0.1)',
              border: '1.5px solid rgba(5, 150, 105, 0.4)'
            }}
          >
            <div style={{ fontSize: 13, lineHeight: 1.45, color: 'var(--ink)' }}>
              <b style={{ color: '#059669' }}>Rappel {subscriptionInfo.reminderLevel} :</b> votre {subscriptionInfo.state === 'essai' ? 'essai gratuit' : 'abonnement'} arrive à échéance dans <b>{subscriptionInfo.daysRemaining} jour(s)</b>. Sans renouvellement, l&apos;accès sera redirigé vers la page d&apos;abonnement.
            </div>
            <button
              type="button"
              className="qb"
              onClick={() => {
                setInitialSubPlan(subscriptionInfo.plan !== 'essai' ? subscriptionInfo.plan : 'pro');
                setInitialSubStep('plans');
                setCurrentTab('parametres');
              }}
              style={{
                background: '#054a29',
                color: '#fff',
                fontWeight: 700,
                padding: '9px 14px',
                minHeight: 40,
                flexShrink: 0,
                whiteSpace: 'nowrap'
              }}
            >
              {subscriptionInfo.state === 'essai' ? 'Choisir un plan' : 'Renouveler'}
            </button>
          </div>
        )}

      {/* =========================================================
          VUE 1 : ACCUEIL / TABLEAU DE BORD
          ========================================================= */}
      {currentTab === 'accueil' && (
        <main className="dashboard-grid">
          {/* Les plans/abonnements sont désormais dans l'onglet Paramètres */}


          {/* CARTE DE BIENVENUE SI COMPTE VIERGE (0 PRODUIT) */}
          {products.length === 0 && (
            <div
              className="card"
              style={{
                background: 'linear-gradient(135deg, rgba(5, 74, 41, 0.08), rgba(77, 220, 23, 0.12))',
                border: '1.5px solid rgba(77, 220, 23, 0.35)',
                padding: '1.5rem',
                borderRadius: '1.25rem',
                marginBottom: '1rem',
                textAlign: 'center'
              }}
            >
              <div
                style={{
                  width: 52,
                  height: 52,
                  borderRadius: '50%',
                  background: '#054a29',
                  color: '#4ddc17',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  marginBottom: '0.75rem'
                }}
              >
                <PackagePlus size={28} />
              </div>
              <h3 style={{ margin: '0 0 0.5rem', fontSize: '1.2rem', color: 'var(--ink)' }}>
                Bienvenue dans votre boutique {currentShop.co} !
              </h3>
              <p
                style={{
                  color: 'var(--mute)',
                  fontSize: '0.92rem',
                  maxWidth: 480,
                  margin: '0 auto 1.25rem',
                  lineHeight: 1.5
                }}
              >
                Votre compte est configuré et prêt. Il ne contient pour l'instant aucune donnée : vos chiffres, graphiques et statistiques apparaîtront au fur et à mesure que vous enregistrerez vos produits et vos encaissements.
              </p>
              <button
                onClick={() => {
                  if (!requireLimit('products', products.length, 'Limite de produits atteinte')) return;
                  setCurrentTab('stock');
                  setShowNewProd(true);
                }}
                style={{
                  background: 'linear-gradient(135deg, #054a29, #097341)',
                  color: '#fff',
                  border: 'none',
                  borderRadius: '999px',
                  padding: '0.8rem 1.8rem',
                  fontWeight: 700,
                  fontSize: '0.95rem',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  boxShadow: '0 6px 16px rgba(5, 74, 41, 0.25)'
                }}
              >
                <Plus size={18} />
                <span>Ajouter mon premier produit</span>
              </button>
            </div>
          )}

          {/* Ligne 1 : KPI */}
          <div className="grid2">
            <div className="card kpi">
              <div className="t">Ventes réalisées</div>
              <div className="v">{totalSalesCountToday} <small>aujourd’hui</small></div>
            </div>
            <div className="card kpi">
              <div className="t">Panier moyen</div>
              <div className="v">{hideAmounts ? '••••' : fmt(avgBasket)} <small>FCFA</small></div>
            </div>
          </div>

          {/* RACCOURCIS EXACTEMENT COMME SUR L'IMAGE (4 BOUTONS CARRES) */}
          <div className="card short">
            <button className="main" onClick={() => setCurrentTab('vente')} title="Vente / Caisse">
              <span><ShoppingCart size={22} strokeWidth={2.4} /></span>
              Vente
            </button>

            <button
              onClick={() => {
                if (!requireFeature('unlimitedSales', 'Mode lecture seule actif')) return;
                setModalRestockQty('');
                setShowRestockModal(true);
              }}
              title="Entrée en stock (saisir au clavier sans limitation)"
            >
              <span><ArrowDown size={22} strokeWidth={2.4} /></span>
              Entrée
            </button>

            {/* Bouton Scanner retiré à la demande */}

            <button onClick={() => setCurrentTab('stock')} title="Inventaire">
              <span><ClipboardList size={22} strokeWidth={2.4} /></span>
              Inventaire
            </button>
          </div>

          {/* Carte Évolution des ventes */}
          <div className="card">
            <div className="row">
              <h2>Évolution des ventes</h2>
              <div className="seg" role="group" aria-label="Période">
                <button aria-pressed={period === 7} onClick={() => setPeriod(7)}>7 j</button>
                <button
                  aria-pressed={period === 30}
                  onClick={() => {
                    if (requireFeature('reports30d', 'Rapports 30 jours réservés au plan Pro')) {
                      setPeriod(30);
                    }
                  }}
                >
                  30 j
                </button>
              </div>
            </div>
            <div style={{ color: 'var(--mute)', fontSize: 13, marginTop: 4 }}>
              Total sur {period} jours : <b>{hideAmounts ? '••••••' : `${fmt(chartPoints.totalP)} FCFA`}</b>
            </div>

            <div className="chart-container" style={{ marginTop: 8 }}>
              <svg className="chart" viewBox="0 0 320 160">
                <defs>
                  <linearGradient id="chartGradV2" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#0bb35f" stopOpacity="0.35" />
                    <stop offset="100%" stopColor="#0bb35f" stopOpacity="0" />
                  </linearGradient>
                </defs>
                {/* Lignes repères avec labels */}
                <line x1="40" x2="306" y1="20" y2="20" stroke="var(--line)" strokeDasharray="3 4" />
                <text x="34" y="24" fontSize="10" fill="var(--mute)" textAnchor="end">{hideAmounts ? '' : '250 k'}</text>
                <line x1="40" x2="306" y1="60" y2="60" stroke="var(--line)" strokeDasharray="3 4" />
                <text x="34" y="64" fontSize="10" fill="var(--mute)" textAnchor="end">{hideAmounts ? '' : '150 k'}</text>
                <line x1="40" x2="306" y1="100" y2="100" stroke="var(--line)" strokeDasharray="3 4" />
                <text x="34" y="104" fontSize="10" fill="var(--mute)" textAnchor="end">{hideAmounts ? '' : '50 k'}</text>

                {/* Courbe remplie et trait dynamiques */}
                <path
                  d={chartPoints.svgArea}
                  fill="url(#chartGradV2)"
                />
                <path
                  d={chartPoints.svgPath}
                  fill="none"
                  stroke="#0bb35f"
                  strokeWidth="3"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {/* Point final */}
                <circle cx="304" cy={chartPoints.lastY} r="5" fill="#4ddc17" stroke="#054a29" strokeWidth="2.5" />
                {!hideAmounts && (
                  <text x="304" y={Math.max(16, chartPoints.lastY - 10)} fontSize="11" fontWeight="700" fill="var(--ink)" textAnchor="end">
                    {fmt(totalDashboardToday)}
                  </text>
                )}

                {/* Labels des jours */}
                <text x="40" y="152" fontSize="10" fill="var(--mute)" textAnchor="start">Lun</text>
                <text x="84" y="152" fontSize="10" fill="var(--mute)" textAnchor="middle">Mar</text>
                <text x="128" y="152" fontSize="10" fill="var(--mute)" textAnchor="middle">Mer</text>
                <text x="172" y="152" fontSize="10" fill="var(--mute)" textAnchor="middle">Jeu</text>
                <text x="216" y="152" fontSize="10" fill="var(--mute)" textAnchor="middle">Ven</text>
                <text x="260" y="152" fontSize="10" fill="var(--mute)" textAnchor="middle">Sam</text>
                <text x="304" y="152" fontSize="10" fill="var(--mute)" textAnchor="end">Dim</text>
              </svg>
            </div>
          </div>

          {/* Alerte Produits sous le seuil (Pro / Business / Essai) */}
          {lowStockProducts.length > 0 && stockAlertsAllowed && (
            <button
              className="alert"
              onClick={() => setCurrentTab('stock')}
              style={{
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                padding: 14,
                borderRadius: 16,
                background: 'var(--warnbg)',
                color: 'var(--warn)',
                border: '1px solid rgba(180, 83, 9, 0.25)',
                textAlign: 'left',
                width: '100%',
                margin: '12px 0'
              }}
            >
              <span style={{ fontSize: 24, flexShrink: 0 }}>⚠️</span>
              <span className="grow">
                <b style={{ display: 'block', fontSize: 14 }}>
                  {lowStockProducts.length} produit{lowStockProducts.length > 1 ? 's' : ''} sous le seuil d'alerte
                </b>
                <span style={{ fontWeight: 400, fontSize: 12, opacity: 0.9 }}>
                  {lowStockProducts.slice(0, 3).map((p) => p.n).join(', ')}
                  {lowStockProducts.length > 3 ? ` et ${lowStockProducts.length - 3} autre(s)` : ''} · touchez pour réapprovisionner
                </span>
              </span>
              <span style={{ fontSize: 18, opacity: 0.8 }}>›</span>
            </button>
          )}

          {/* Modes de paiement du jour (libellés génériques uniquement) */}
          <div className="card">
            <div className="row">
              <h2>Modes de paiement du jour</h2>
            </div>
            <div style={{ marginTop: 10 }}>
              {(() => {
                const espAmt = paymentBreakdown['Espèces'] || 0;
                const espPct = totalDashboardToday > 0 ? Math.round((espAmt / totalDashboardToday) * 100) : 0;
                const mmAmt = paymentBreakdown['Mobile Money'] || 0;
                const mmPct = totalDashboardToday > 0 ? Math.round((mmAmt / totalDashboardToday) * 100) : 0;
                const cardAmt = paymentBreakdown['Carte bancaire'] || 0;
                const cardPct = totalDashboardToday > 0 ? Math.round((cardAmt / totalDashboardToday) * 100) : 0;
                return (
                  <>
                    {/* Espèces */}
                    <div style={{ padding: '8px 0' }}>
                      <div className="row" style={{ marginBottom: 6 }}>
                        <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
                          <i className="sw" style={{ background: '#054a29', width: 9, height: 9, borderRadius: '50%' }}></i>
                          Espèces
                        </span>
                        <span>
                          <b style={{ fontWeight: 800 }}>{hideAmounts ? '••••••' : fmt(espAmt)}</b>{' '}
                          <small style={{ color: 'var(--mute)' }}>FCFA</small>{' '}
                          <span style={{ color: 'var(--mute)', fontSize: 12, marginLeft: 6, fontWeight: 600 }}>{espPct} %</span>
                        </span>
                      </div>
                      <div style={{ height: 8, borderRadius: 99, background: 'var(--bg)', overflow: 'hidden' }}>
                        <div style={{ width: `${espPct}%`, height: '100%', background: '#047857', borderRadius: 99, transition: 'width 0.3s' }}></div>
                      </div>
                    </div>

                    {/* Mobile Money */}
                    <div style={{ padding: '8px 0', borderTop: '1px solid var(--line)' }}>
                      <div className="row" style={{ marginBottom: 6 }}>
                        <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
                          <i className="sw" style={{ background: '#4ddc17', width: 9, height: 9, borderRadius: '50%' }}></i>
                          Mobile Money
                        </span>
                        <span>
                          <b style={{ fontWeight: 800 }}>{hideAmounts ? '••••••' : fmt(mmAmt)}</b>{' '}
                          <small style={{ color: 'var(--mute)' }}>FCFA</small>{' '}
                          <span style={{ color: 'var(--mute)', fontSize: 12, marginLeft: 6, fontWeight: 600 }}>{mmPct} %</span>
                        </span>
                      </div>
                      <div style={{ height: 8, borderRadius: 99, background: 'var(--bg)', overflow: 'hidden' }}>
                        <div style={{ width: `${mmPct}%`, height: '100%', background: '#4ddc17', borderRadius: 99, transition: 'width 0.3s' }}></div>
                      </div>
                    </div>

                    {/* Carte bancaire */}
                    <div style={{ padding: '8px 0', borderTop: '1px solid var(--line)' }}>
                      <div className="row" style={{ marginBottom: 6 }}>
                        <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
                          <i className="sw" style={{ background: '#3b82f6', width: 9, height: 9, borderRadius: '50%' }}></i>
                          Carte bancaire
                        </span>
                        <span>
                          <b style={{ fontWeight: 800 }}>{hideAmounts ? '••••••' : fmt(cardAmt)}</b>{' '}
                          <small style={{ color: 'var(--mute)' }}>FCFA</small>{' '}
                          <span style={{ color: 'var(--mute)', fontSize: 12, marginLeft: 6, fontWeight: 600 }}>{cardPct} %</span>
                        </span>
                      </div>
                      <div style={{ height: 8, borderRadius: 99, background: 'var(--bg)', overflow: 'hidden' }}>
                        <div style={{ width: `${cardPct}%`, height: '100%', background: '#3b82f6', borderRadius: 99, transition: 'width 0.3s' }}></div>
                      </div>
                    </div>
                  </>
                );
              })()}
            </div>
          </div>

          {/* Produits les plus vendus (Dynamique) */}
          <div className="card">
            <div className="row">
              <h2>Produits les plus vendus</h2>
              {topSoldProducts.length > 0 && (
                <button
                  onClick={() => setCurrentTab('stock')}
                  style={{
                    color: '#34d399',
                    fontWeight: 700,
                    fontSize: 13,
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer'
                  }}
                >
                  Voir tout
                </button>
              )}
            </div>
            {topSoldProducts.length === 0 ? (
              <div style={{ padding: '1.25rem 0.5rem', textAlign: 'center', color: 'var(--mute)', fontSize: 13 }}>
                <p style={{ margin: '0 0 4px', fontWeight: 600, color: 'var(--ink)' }}>Aucune vente enregistrée pour le moment</p>
                <span style={{ fontSize: 12, opacity: 0.8 }}>Vos articles les plus demandés s'afficheront ici au fur et à mesure de vos encaissements.</span>
              </div>
            ) : (
              <ul className="list">
                {topSoldProducts.map((p, idx) => {
                  const prodMatch = products.find((x) => x.n === p.name);
                  const stockRemaining = prodMatch ? prodMatch.s : 0;
                  const isLow = prodMatch ? prodMatch.s <= prodMatch.min : p.isLow;
                  return (
                    <li key={idx}>
                      <span className="av">{(p.name || 'P').charAt(0).toUpperCase()}</span>
                      <div className="grow">
                        <b>{p.name}</b>
                        <span>{p.count} vendu{p.count > 1 ? 's' : ''}{prodMatch ? ` · reste ${stockRemaining}` : ''}</span>
                      </div>
                      {isLow ? (
                        <span className="tag bad" style={{ background: '#e11010', color: '#fff', padding: '3px 9px', borderRadius: 99, fontWeight: 700 }}>
                          Stock bas
                        </span>
                      ) : (
                        <span className="tag ok" style={{ background: '#4ddc17', color: '#0a2e12', padding: '3px 9px', borderRadius: 99, fontWeight: 700 }}>
                          OK
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </main>
      )}

      {/* =========================================================
          VUE 2 : CAISSE & VENTE
          ========================================================= */}
      {currentTab === 'vente' && (
        <main className="pos-layout">
          {/* Catalogue */}
          <div className="card pos-catalog">
            <div className="row">
              <h2>Catalogue Produits</h2>
              <span className="tag ok">{products.length} articles</span>
            </div>

            <div className="search-bar-wrap" style={{ marginTop: 12, marginBottom: 14 }}>
              <div style={{ position: 'relative', width: '100%' }}>
                <Search size={16} className="search-icon-inside" />
                <input
                  className="fld fld-with-icon"
                  placeholder="Rechercher un produit..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </div>

            {products.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '3rem 1rem', color: 'var(--mute)' }}>
                <Package size={48} style={{ opacity: 0.4, marginBottom: 12 }} />
                <h3 style={{ margin: '0 0 6px', color: 'var(--ink)' }}>Votre inventaire est vide</h3>
                <p style={{ margin: '0 auto 16px', maxWidth: 360, fontSize: 13, lineHeight: 1.5 }}>
                  Pour commencer à enregistrer des encaissements, ajoutez d'abord vos premiers articles en rayon.
                </p>
                <button
                  className="qb"
                  onClick={() => {
                    setCurrentTab('stock');
                    setShowNewProd(true);
                  }}
                  style={{
                    background: 'var(--pri)',
                    color: '#fff',
                    border: 'none',
                    padding: '8px 18px',
                    fontWeight: 700,
                    borderRadius: 99,
                    cursor: 'pointer'
                  }}
                >
                  + Ajouter un produit
                </button>
              </div>
            ) : (
              <div className="product-grid">
                {products
                  .filter((p) => p.n.toLowerCase().includes(search.toLowerCase()))
                  .map((p) => (
                    <button
                      key={p.id}
                      className="product-card-btn"
                      onClick={() => handleAddToCart(p)}
                      disabled={p.s <= 0}
                    >
                      <div className="prod-badge-circle">{p.n[0]}</div>
                      <div className="prod-info">
                        <b>{p.n}</b>
                        <div className="prod-price">{fmt(p.p)} FCFA</div>
                        <div className="prod-stock" style={{ color: p.s <= p.min ? 'var(--bad)' : 'var(--mute)' }}>
                          {p.s <= 0
                            ? 'Rupture'
                            : currentPermissions.canViewStock
                              ? `Stock : ${p.s}${cart[p.id] ? ` (${cart[p.id]})` : ''}`
                              : cart[p.id] ? `Dans panier (${cart[p.id]})` : 'En rayon'}
                        </div>
                      </div>
                    </button>
                  ))}
              </div>
            )}
          </div>

          {/* Panier & Checkout */}
          <div className="card pos-checkout">
            <div className="row">
              <h2>Panier en cours</h2>
              {totalCartCount > 0 && (
                <span className="tag ok">{totalCartCount} article{totalCartCount > 1 ? 's' : ''}</span>
              )}
            </div>

            <div className="cart-scroll-area">
              {cartLines.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '24px 0', color: 'var(--mute)' }}>
                  <ShoppingCart size={36} style={{ margin: '0 auto 8px', opacity: 0.3 }} />
                  <p>Panier vide.<br />Touchez un produit pour l'ajouter.</p>
                </div>
              ) : (
                cartLines.map((l) => (
                  <div className="ln" key={l.id}>
                    <div className="grow">
                      <b>{l.n}</b>
                      <span>{fmt(l.p)} × {l.qty} = {fmt(l.p * l.qty)} FCFA</span>
                    </div>
                    <div className="qty">
                      <button onClick={() => handleRemoveFromCart(l.id)}><Minus size={14} /></button>
                      <b>{l.qty}</b>
                      <button className="pl" onClick={() => handleAddToCart(l)}><Plus size={14} /></button>
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="tr" style={{ marginTop: 12, borderTop: '1px solid var(--line)', paddingTop: 10 }}>
              <span>Sous-total</span>
              <b>{fmt(subtotal)} FCFA</b>
            </div>
            {discountVal > 0 && (
              <div className="tr" style={{ color: 'var(--bad)' }}>
                <span>Remise</span>
                <b>− {fmt(discountVal)} FCFA</b>
              </div>
            )}
            <div className="tr t" style={{ fontSize: 18, marginTop: 4 }}>
              <span>Total à payer</span>
              <span style={{ color: 'var(--blue)' }}>{fmt(totalToPay)} FCFA</span>
            </div>

            <div style={{ marginTop: 14 }}>
              <label className="fl">Client</label>
              <div style={{ display: 'flex', gap: 6 }}>
                <select className="fld" value={client} onChange={(e) => setClient(e.target.value)}>
                  {clients.map((c, i) => (
                    <option key={i} value={c.n}>{c.n}</option>
                  ))}
                </select>
                <button
                  className="qb"
                  onClick={() => {
                    if (!requireFeature('clientBook', 'Carnet clients réservé au plan Pro')) return;
                    setShowNewClientForm(!showNewClientForm);
                  }}
                  style={{ whiteSpace: 'nowrap' }}
                >
                  + Nouveau
                </button>
              </div>

              {showNewClientForm && (
                <div style={{ background: 'var(--bg)', padding: 10, borderRadius: 12, marginTop: 8 }}>
                  <input
                    className="fld"
                    placeholder="Nom du client"
                    value={newClientName}
                    onChange={(e) => setNewClientName(e.target.value)}
                  />
                  <input
                    className="fld"
                    placeholder="Numéro de téléphone"
                    value={newClientTel}
                    onChange={(e) => setNewClientTel(e.target.value)}
                    style={{ marginTop: 6 }}
                  />
                  <button className="cta" onClick={handleAddClient} style={{ padding: 10, fontSize: 13 }}>
                    Enregistrer ce client
                  </button>
                </div>
              )}

              <label className="fl">Remise en FCFA (facultatif)</label>
              <input
                className="fld"
                type="number"
                min="0"
                placeholder="0"
                value={discount}
                onChange={(e) => setDiscount(e.target.value)}
              />

              <div className="fl">Mode de règlement</div>
              <div className="pm">
                {['Espèces', 'Mobile Money', 'Carte bancaire'].map((m) => (
                  <button
                    key={m}
                    aria-pressed={paymentMethod === m}
                    onClick={() => { setPaymentMethod(m); setReceivedAmount(''); }}
                  >
                    {m}
                  </button>
                ))}
              </div>

              <label className="fl">
                {paymentMethod === 'Espèces'
                  ? 'Montant reçu en espèces (FCFA)'
                  : paymentMethod === 'Mobile Money'
                    ? 'Numéro Mobile Money du client'
                    : 'Référence de paiement par carte (facultatif)'}
              </label>
              <input
                className="fld"
                type={paymentMethod === 'Espèces' ? 'number' : paymentMethod === 'Mobile Money' ? 'tel' : 'text'}
                placeholder={
                  paymentMethod === 'Espèces'
                    ? String(totalToPay)
                    : paymentMethod === 'Mobile Money'
                      ? 'Ex: 90123456'
                      : 'Ex: Ticket TPE'
                }
                value={receivedAmount}
                onChange={(e) => setReceivedAmount(e.target.value)}
              />

              {paymentMethod === 'Espèces' && Number(receivedAmount) >= totalToPay && totalToPay > 0 && (
                <div style={{ marginTop: 8, fontWeight: 700, color: 'var(--ok)' }}>
                  Monnaie à rendre : {fmt(Number(receivedAmount) - totalToPay)} FCFA
                </div>
              )}

              <button
                className="cta"
                disabled={cartLines.length === 0}
                onClick={handleValidateSale}
              >
                Valider l'encaissement de {fmt(totalToPay)} FCFA →
              </button>
            </div>
          </div>
        </main>
      )}

      {/* =========================================================
          VUE 3 : INVENTAIRE & STOCKS PLEINE LARGEUR (Masqué pour le Caissier)
          ========================================================= */}
      {currentTab === 'stock' && currentPermissions.canViewStock && (
        <main className="fullwidth-layout">
          <div className="card">
            <div className="row">
              <div>
                <h2>Inventaire des Produits</h2>
                <span style={{ fontSize: 13, color: 'var(--mute)' }}>{products.length} articles en gestion</span>
              </div>
              {currentPermissions.canEditStock && (
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    className="qb"
                    style={{ borderColor: 'var(--pri)', color: 'var(--pri)', fontWeight: 600 }}
                    onClick={() => {
                      if (!requireFeature('unlimitedSales', 'Mode lecture seule actif')) return;
                      setModalRestockQty('');
                      setShowRestockModal(true);
                    }}
                  >
                    + Entrée de stock
                  </button>
                  <button
                    className="qb"
                    onClick={() => {
                      if (!showNewProd && !requireLimit('products', products.length, 'Limite de produits atteinte')) return;
                      setShowNewProd(!showNewProd);
                    }}
                  >
                    {showNewProd ? 'Fermer' : '+ Nouveau produit'}
                  </button>
                </div>
              )}
            </div>

            {showNewProd && (
              <div style={{ background: 'var(--bg)', padding: 14, borderRadius: 14, marginTop: 14 }}>
                <input
                  className="fld"
                  placeholder="Nom de l'article"
                  value={newProdName}
                  onChange={(e) => setNewProdName(e.target.value)}
                />
                <div className="input-grid-2" style={{ marginTop: 8 }}>
                  <input
                    className="fld"
                    type="number"
                    placeholder="Prix d'achat FCFA"
                    value={newProdBuy}
                    onChange={(e) => setNewProdBuy(e.target.value)}
                  />
                  <input
                    className="fld"
                    type="number"
                    placeholder="Prix de vente FCFA"
                    value={newProdSell}
                    onChange={(e) => setNewProdSell(e.target.value)}
                  />
                </div>
                <div className="input-grid-2" style={{ marginTop: 8 }}>
                  <input
                    className="fld"
                    type="number"
                    placeholder="Quantité en stock initial"
                    value={newProdStock}
                    onChange={(e) => setNewProdStock(e.target.value)}
                  />
                  <input
                    className="fld"
                    type="number"
                    placeholder="Seuil minimum d'alerte"
                    value={newProdMin}
                    onChange={(e) => setNewProdMin(e.target.value)}
                  />
                </div>
                <button className="cta" onClick={handleAddProduct} style={{ padding: 12, fontSize: 14 }}>
                  Enregistrer l'article dans l'inventaire
                </button>
              </div>
            )}

            {/* GRILLE D'INVENTAIRE */}
            {products.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '3.5rem 1rem', color: 'var(--mute)' }}>
                <Package size={52} style={{ opacity: 0.35, marginBottom: 12 }} />
                <h3 style={{ margin: '0 0 8px', color: 'var(--ink)' }}>Aucun produit dans l'inventaire</h3>
                <p style={{ margin: '0 auto 20px', maxWidth: 420, fontSize: 13, lineHeight: 1.5 }}>
                  Votre boutique ne contient encore aucun article. Cliquez ci-dessous pour enregistrer vos premiers produits avec leur prix d'achat, prix de vente et quantité.
                </p>
                <button
                  className="cta"
                  onClick={() => {
                    if (requireLimit('products', products.length, 'Limite de produits atteinte')) {
                      setShowNewProd(true);
                    }
                  }}
                  style={{ maxWidth: 280, margin: '0 auto' }}
                >
                  + Enregistrer mon premier produit
                </button>
              </div>
            ) : (
              <div className="stock-full-grid">
                {products.map((p) => {
                  const isLow = p.s <= p.min;
                  return (
                    <div className="stock-card-item" key={p.id}>
                      <div className="stock-item-header">
                        <span className="av">{p.n[0]}</span>
                        <div className="grow">
                          <b>{p.n}</b>
                          <span className="stock-price-tag">Vente : {fmt(p.p)} FCFA</span>
                        </div>
                        <span className={`tag ${isLow ? 'bad' : 'ok'}`}>
                          {p.s} en stock
                        </span>
                      </div>

                      <div className="stock-item-body">
                        {currentPermissions.canViewBuy && profitMarginsAllowed && (
                          <div className="stock-meta-row">
                            <span>Achat fournisseur :</span>
                            <b>{fmt(p.buy)} FCFA</b>
                          </div>
                        )}
                        <div className="stock-meta-row">
                          <span>Seuil d'alerte :</span>
                          <span>{p.min} unités</span>
                        </div>

                        <div className="bar" style={{ height: 8, margin: '10px 0 12px' }}>
                          <i style={{ width: `${Math.min(100, (p.s / (p.min * 3)) * 100)}%`, background: isLow ? 'var(--bad)' : 'var(--blue)' }}></i>
                        </div>

                        {currentPermissions.canEditStock && (
                          <div style={{ display: 'flex', gap: 6, marginTop: 10 }}>
                            <input
                              type="number"
                              min="1"
                              className="fld"
                              style={{ width: '85px', padding: '8px 6px', textAlign: 'center', fontSize: 13 }}
                              placeholder="Qté"
                              value={restockQtyInputs[p.id] !== undefined ? restockQtyInputs[p.id] : ''}
                              onChange={(e) => setRestockQtyInputs({ ...restockQtyInputs, [p.id]: e.target.value })}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  handleReceiveStock(p.id, restockQtyInputs[p.id]);
                                }
                              }}
                            />
                            <button
                              className="qb"
                              style={{ flex: 1, padding: '8px 10px', fontSize: 13, fontWeight: 700 }}
                              onClick={() => handleReceiveStock(p.id, restockQtyInputs[p.id])}
                            >
                              + Réceptionner
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </main>
      )}

      {/* =========================================================
          VUE 4 : RAPPORTS ET CLÔTURES (Masqué si non autorisé)
          ========================================================= */}
      {currentTab === 'reports' && currentPermissions.canViewReports && (
        <main className="fullwidth-layout">
          <div className="card">
            <div className="row" style={{ flexWrap: 'wrap', gap: 10 }}>
              <h2 style={{ margin: 0 }}>Synthèse Financière du Jour</h2>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button type="button" className="qb" onClick={handleExportSalesCsv}>
                  <Download size={14} style={{ marginRight: 4, verticalAlign: 'middle' }} />
                  Exporter Excel (.csv)
                </button>
                <button type="button" className="qb" onClick={handleExportSummaryPdf}>
                  <Download size={14} style={{ marginRight: 4, verticalAlign: 'middle' }} />
                  Exporter PDF
                </button>
              </div>
            </div>
            <div className="grid2" style={{ marginTop: 12 }}>
              <div className="card kpi" style={{ margin: 0 }}>
                <div className="t">Chiffre d'affaires encaissé total</div>
                <div className="v">{fmt(totalDashboardToday)} <small>FCFA</small></div>
              </div>
              <div className="card kpi" style={{ margin: 0 }}>
                <div className="t">Transactions réalisées</div>
                <div className="v">{totalSalesCountToday} <small>tickets</small></div>
              </div>
            </div>
          </div>

          <div className="card" style={{ marginTop: 14 }}>
            <h2>Historique Complet des Ventes Récentes</h2>
            {newSales.length === 0 ? (
              <p style={{ color: 'var(--mute)', margin: '14px 0', fontSize: 13 }}>
                Aucune vente récente enregistrée. Les transactions apparaîtront ici dès que vous validerez vos encaissements.
              </p>
            ) : (
              <ul className="list">
                {newSales.map((s, idx) => (
                  <li key={idx}>
                    <span className="av"><Receipt size={18} /></span>
                    <div className="grow">
                      <b>{s.no} · {s.cl}</b>
                      <span>{s.date} à {s.t} · {s.pay}</span>
                    </div>
                    <div style={{ textAlign: 'right', display: 'flex', alignItems: 'center', gap: 10 }}>
                      <b style={{ whiteSpace: 'nowrap', fontSize: 16 }}>{fmt(s.tot)} FCFA</b>
                      <button
                        className="btn-icon-receipt"
                        onClick={() => downloadReceipt(s, showToast)}
                        title={`Télécharger le reçu PDF ${s.no}`}
                      >
                        <Download size={16} />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="card" style={{ marginTop: 14 }}>
            <h2>Clôtures de Caisse Archivées</h2>
            {closedDays.length === 0 ? (
              <p style={{ color: 'var(--mute)', margin: '14px 0', fontSize: 13 }}>
                Aucune clôture de caisse archivée pour le moment.
              </p>
            ) : (
              <ul className="list">
                {closedDays.map((c, idx) => (
                  <li key={idx}>
                    <div className="grow">
                      <b>Journée du {c.date}</b>
                      <span>{c.n} ventes · clôturé par {c.by}</span>
                    </div>
                    <b>{fmt(c.tot)} FCFA</b>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </main>
      )}

      {/* =========================================================
          VUE ADMIN : CONSOLE SUPER ADMINISTRATEUR
          Route dédiée /admin — protégée côté serveur (403 si non super_admin)
          Jamais affichée dans le menu client classique
          ========================================================= */}
      {currentTab === 'admin' && (
        <AdminConsole
          onLogout={handleSignOut}
          currentUser={currentUser}
        />
      )}

      {currentTab === 'plus' && (
        <main className="fullwidth-layout">
          {/* CARTE ACCÈS DIRECT ABONNEMENT & FORMULES */}
          <div className="card" style={{ marginBottom: 14, border: '1.5px solid rgba(5, 150, 105, 0.35)', background: 'rgba(5, 150, 105, 0.05)' }}>
            <div className="row" style={{ flexWrap: 'wrap', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                <span className="av" style={{ background: '#059669', color: '#fff', flexShrink: 0, marginTop: 2 }}>
                  <Crown size={18} />
                </span>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  <h2 style={{ margin: 0, fontSize: 16, lineHeight: 1.2 }}>Mon Abonnement & Formules</h2>
                  <span style={{ fontSize: 12, color: 'var(--mute)', lineHeight: 1.4 }}>
                    Statut : <b>{subscriptionInfo.planName}</b> · Starter 3 000 / Pro 5 000 / Business 15 000 FCFA
                  </span>
                </div>
              </div>
              <button
                type="button"
                className="cta"
                style={{ width: 'auto', margin: 0, padding: '10px 16px', fontSize: 13, background: '#059669' }}
                onClick={() => {
                  setInitialSubPlan(null);
                  setInitialSubStep('plans');
                  setCurrentTab('parametres');
                }}
              >
                Gérer mon abonnement
              </button>
            </div>
          </div>

          {prioritySupportAllowed && (
            <div className="card" style={{ marginBottom: 14, border: '1px solid rgba(5, 150, 105, 0.35)' }}>
              <div className="row" style={{ flexWrap: 'wrap', gap: 10 }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: 15 }}>Support WhatsApp prioritaire (Business)</h2>
                  <span style={{ fontSize: 12, color: 'var(--mute)' }}>Assistance dédiée incluse dans votre formule</span>
                </div>
                <button
                  type="button"
                  className="qb"
                  onClick={() => {
                    const msg = `Bonjour support StockPilot, je contacte l'assistance prioritaire pour l'entreprise ${currentShop.co}.`;
                    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
                  }}
                >
                  Contacter sur WhatsApp
                </button>
              </div>
            </div>
          )}

          <div className="card">
            <div className="row">
              <h2>Carnet d'Adresses Clients</h2>
              {!clientBookAllowed && (
                <button
                  type="button"
                  className="qb"
                  onClick={() => {
                    setInitialSubPlan('pro');
                    setInitialSubStep('plans');
                    setCurrentTab('parametres');
                  }}
                >
                  Passer au plan supérieur
                </button>
              )}
            </div>
            {clientBookAllowed ? (
              <ul className="list">
                {clients.map((c, idx) => (
                  <li key={idx}>
                    <span className="av"><User size={18} /></span>
                    <div className="grow">
                      <b>{c.n}</b>
                      <span>{c.tel || 'Aucun numéro de téléphone enregistré'}</span>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p style={{ fontSize: 13, color: 'var(--mute)', margin: '10px 0 0' }}>
                Le carnet d’adresses clients complet est inclus dès le plan <b>Pro</b> (5 000 FCFA/mois).
              </p>
            )}
          </div>

          {/* SÉLECTEUR DE PROFIL */}
          <div className="card" style={{ marginTop: 14 }}>
            <div className="row" style={{ gap: 12, alignItems: 'center', marginBottom: 10 }}>
              <div className="grow">
                <h2 style={{ margin: 0 }}>Modes &amp; Profils Utilisateurs</h2>
                <p style={{ fontSize: 13, color: 'var(--mute)', margin: '6px 0 0' }}>
                  {multiRolesEnabled
                    ? <>Profil actif : <b>{ROLES[role].label}</b> ({ROLES[role].badge})</>
                    : 'Mode Administrateur seul actif par défaut.'}
                </p>
              </div>
              <label
                style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer', flexShrink: 0 }}
                title="Activer les profils Caissier, Gestionnaire et Administrateur"
              >
                <input
                  type="checkbox"
                  checked={multiRolesEnabled}
                  onChange={(e) => {
                    const enabled = e.target.checked;
                    setMultiRolesEnabled(enabled);
                    try {
                      localStorage.setItem('sp_multi_roles_enabled', String(enabled));
                    } catch {}
                    if (!enabled) {
                      setRole('proprietaire');
                      try {
                        localStorage.setItem('sp_active_role', 'proprietaire');
                      } catch {}
                      showToast('Mode Administrateur seul activé.');
                    } else {
                      showToast('Autres modes (Caissier, Gestionnaire, Admin) activés.');
                    }
                  }}
                  style={{ width: 20, height: 20, accentColor: 'var(--blue)' }}
                />
              </label>
            </div>

            {multiRolesEnabled ? (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10, marginTop: 12 }}>
                {Object.keys(ROLES).map((k) => (
                  <button
                    key={k}
                    className="qb"
                    style={{
                      padding: 12,
                      background: role === k ? 'var(--blue)' : 'var(--bg)',
                      color: role === k ? '#fff' : 'var(--ink)',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: 4
                    }}
                    onClick={() => handleSelectRole(k)}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      {k === 'proprietaire' && role !== 'proprietaire' && <Lock size={12} />}
                      {k === 'proprietaire' && role === 'proprietaire' && <ShieldCheck size={12} />}
                      <b>{ROLES[k].label}</b>
                    </div>
                    <span style={{ fontSize: 10, opacity: 0.8 }}>
                      {k === 'caissier' ? 'Vente seule' : k === 'gestionnaire' ? 'Stock & Caisse' : 'Accès Total'}
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <p style={{ fontSize: 12, color: 'var(--mute)', margin: '4px 0 0', lineHeight: 1.45 }}>
                Cochez l&apos;option ci-dessus si vous souhaitez activer les autres modes (<b>Caissier</b>, <b>Gestionnaire</b> et <b>Administrateur</b>).
              </p>
            )}
          </div>

          {/* CENTRE DE DÉLÉGATION DES DROITS : RÉSERVÉ À L'ADMINISTRATEUR */}
          {role === 'proprietaire' ? (
            <div className="card" style={{ marginTop: 14 }}>
              <div className="row" style={{ flexWrap: 'wrap', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <span className="av" style={{ background: 'rgba(16, 185, 129, 0.15)', color: '#059669' }}>
                    <ShieldCheck size={20} />
                  </span>
                  <div>
                    <h2 style={{ margin: 0 }}>Centre de Délégation des Droits</h2>
                    <span style={{ fontSize: 13, color: 'var(--mute)' }}>
                      {roleDelegationAllowed
                        ? "En tant qu'Administrateur, vous décidez qui peut voir quoi dans l'application."
                        : 'La personnalisation fine des droits est incluse dans le plan Business (15 000 FCFA/mois).'}
                    </span>
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {!roleDelegationAllowed && (
                    <button
                      type="button"
                      className="qb"
                      style={{ background: '#059669', color: '#fff', fontSize: 12 }}
                      onClick={() => {
                        setInitialSubPlan('business');
                        setInitialSubStep('plans');
                        setCurrentTab('parametres');
                      }}
                    >
                      Passer au plan supérieur
                    </button>
                  )}
                  <button
                    className="qb"
                    onClick={() => setShowChangePinModal(true)}
                    style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 }}
                  >
                    <KeyRound size={14} />
                    <span>Changer PIN Admin</span>
                  </button>
                </div>
              </div>

              {/* SECTION RÔLE CAISSIER */}
              <div className="perm-role-box">
                <div className="perm-role-header">
                  <div>
                    <b style={{ fontSize: 15 }}>Rôle : {ROLES.caissier.label}</b>
                    <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--mute)' }}>
                      Le <b>STOCK</b> est masqué au caissier par défaut. Activez uniquement les droits délégués.
                    </p>
                  </div>
                  <span className="tag" style={{ background: 'rgba(59, 130, 246, 0.1)', color: 'var(--blue)' }}>
                    {Object.values(permissions.caissier || {}).filter(Boolean).length} droit(s) accordé(s)
                  </span>
                </div>

                {PERMISSION_DEFINITIONS.map((perm) => {
                  const isActive = !!permissions.caissier?.[perm.key];
                  return (
                    <div className="perm-row" key={perm.key}>
                      <div className="perm-label-wrap">
                        <b>{perm.label}</b>
                        <span>{perm.desc}</span>
                      </div>
                      <button
                        className={`perm-toggle-btn ${isActive ? 'active' : 'inactive'}`}
                        onClick={() => handleTogglePermission('caissier', perm.key)}
                        title="Cliquer pour autoriser ou révoquer"
                      >
                        {isActive ? <Check size={14} strokeWidth={2.5} /> : <X size={14} strokeWidth={2.5} />}
                        <span>{isActive ? 'Autorisé' : 'Masqué / Bloqué'}</span>
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* SECTION RÔLE GESTIONNAIRE */}
              <div className="perm-role-box" style={{ marginTop: 14 }}>
                <div className="perm-role-header">
                  <div>
                    <b style={{ fontSize: 15 }}>Rôle : {ROLES.gestionnaire.label}</b>
                    <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--mute)' }}>
                      Gestion courante de boutique : stocks, inventaires, clôtures de caisse.
                    </p>
                  </div>
                  <span className="tag ok">
                    {Object.values(permissions.gestionnaire || {}).filter(Boolean).length} droit(s) accordé(s)
                  </span>
                </div>

                {PERMISSION_DEFINITIONS.map((perm) => {
                  const isActive = !!permissions.gestionnaire?.[perm.key];
                  return (
                    <div className="perm-row" key={perm.key}>
                      <div className="perm-label-wrap">
                        <b>{perm.label}</b>
                        <span>{perm.desc}</span>
                      </div>
                      <button
                        className={`perm-toggle-btn ${isActive ? 'active' : 'inactive'}`}
                        onClick={() => handleTogglePermission('gestionnaire', perm.key)}
                        title="Cliquer pour autoriser ou révoquer"
                      >
                        {isActive ? <Check size={14} strokeWidth={2.5} /> : <X size={14} strokeWidth={2.5} />}
                        <span>{isActive ? 'Autorisé' : 'Masqué / Bloqué'}</span>
                      </button>
                    </div>
                  );
                })}
              </div>

              <div style={{ marginTop: 14, display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
                <button
                  className="qb"
                  onClick={handleResetPermissions}
                  style={{ color: 'var(--mute)', fontSize: 12 }}
                >
                  Rétablir les permissions d'origine
                </button>
              </div>
            </div>
          ) : (
            /* PANNEAU VERROUILLÉ POUR NON-ADMIN (CAISSIER OU GESTIONNAIRE) */
            <div className="card" style={{ marginTop: 14 }}>
              <div className="admin-lock-banner">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#d97706', fontWeight: 700 }}>
                  <Lock size={18} />
                  <span>Délégation des Droits & Contrôle d'Accès Sécurisé</span>
                </div>
                <p style={{ margin: 0, fontSize: 13, color: 'var(--ink)', lineHeight: 1.5 }}>
                  <b>Seul l'Administrateur peut déléguer qui peut voir quoi dans l'application.</b><br />
                  Vous êtes actuellement connecté avec le profil : <b>{ROLES[role].label}</b>.
                </p>
              </div>

              <h3 style={{ fontSize: 14, margin: '14px 0 8px' }}>Autorisations actives pour votre profil :</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {PERMISSION_DEFINITIONS.map((perm) => {
                  const isGranted = !!currentPermissions[perm.key];
                  return (
                    <div
                      key={perm.key}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '10px 14px',
                        background: 'var(--bg)',
                        borderRadius: 10
                      }}
                    >
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                        <b style={{ fontSize: 13, color: 'var(--ink)' }}>{perm.label}</b>
                        <span style={{ fontSize: 11, color: 'var(--mute)' }}>{perm.desc}</span>
                      </div>
                      <span
                        className={`tag ${isGranted ? 'ok' : 'bad'}`}
                        style={{ fontSize: 11, padding: '4px 9px' }}
                      >
                        {isGranted ? '✓ Autorisé' : '✗ Masqué / Refusé'}
                      </span>
                    </div>
                  );
                })}
              </div>

              <button
                className="cta"
                onClick={() => handleSelectRole('proprietaire')}
                style={{
                  marginTop: 16,
                  padding: 12,
                  fontSize: 14,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8
                }}
              >
                <KeyRound size={16} />
                <span>Déverrouiller Administrateur avec le Code PIN</span>
              </button>
            </div>
          )}

          {/* CARTE INSTALLATION APPLICATION MOBILE (PWA SANS STORE) */}
          {!isPwaInstalled && (
            <div className="card" style={{ marginTop: 14, border: '1.5px solid rgba(5, 150, 105, 0.35)', background: 'rgba(5, 150, 105, 0.05)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#059669', fontWeight: 700, fontSize: 16 }}>
                <Smartphone size={20} />
                <span>Installer StockPilot sur Mobile (Android / iPhone)</span>
              </div>
              <p style={{ fontSize: 13, color: 'var(--mute)', margin: '8px 0 14px', lineHeight: 1.5 }}>
                Installez StockPilot directement sur l'écran d'accueil de votre téléphone en mode plein écran, sans passer par le Play Store ni l'App Store.
              </p>
              <button
                type="button"
                onClick={async () => {
                  const res = await triggerInstall();
                  if (res === 'accepted') {
                    showToast('StockPilot installé sur votre appareil ✓');
                  }
                }}
                style={{
                  background: '#059669',
                  color: '#fff',
                  border: 'none',
                  padding: '12px 20px',
                  borderRadius: 12,
                  fontWeight: 700,
                  fontSize: 14,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8
                }}
              >
                <Download size={16} />
                <span>
                  {canNativeInstall
                    ? "Installer l'application maintenant"
                    : isIos
                      ? "Comment installer sur iPhone / iPad"
                      : "Installer sur Android / Ordinateur"}
                </span>
              </button>
            </div>
          )}

          {/* CARTE REMISE À ZÉRO COMPLÈTE */}
          <div className="card" style={{ marginTop: 14, border: '1.5px solid rgba(239, 68, 68, 0.3)', background: 'rgba(239, 68, 68, 0.04)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#dc2626', fontWeight: 700, fontSize: 16 }}>
              <RotateCcw size={20} />
              <span>Remise à Zéro Totale de la Boutique</span>
            </div>
            <p style={{ fontSize: 13, color: 'var(--mute)', margin: '8px 0 14px', lineHeight: 1.5 }}>
              Cette action remet instantanément tout le tableau de bord à <b>0 FCFA</b>, efface tout historique résiduel et vide l'inventaire. Aucun produit ne sera affiché tant que vous n'aurez pas réceptionné de nouveaux articles.
            </p>
            <button
              onClick={handleResetAllData}
              style={{
                background: '#dc2626',
                color: '#fff',
                border: 'none',
                padding: '12px 20px',
                borderRadius: 12,
                fontWeight: 700,
                fontSize: 14,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 8
              }}
            >
              <RotateCcw size={16} />
              <span>Réinitialiser toutes les données à 0</span>
            </button>
          </div>
        </main>
      )}

      {/* =========================================================
          VUE 6 : ABONNEMENT & PAIEMENT SÉCURISÉ
          ========================================================= */}
      {(currentTab === 'parametres' || currentTab === 'abonnement') && (
        <SubscriptionView
          key={`${initialSubPlan || 'sub'}-${initialSubStep}`}
          session={supabaseSession}
          companyName={currentShop.co}
          subscription={subscriptionInfo}
          payments={subscriptionPayments}
          currentUsage={{
            products: products.length,
            shops: totalStoresCount,
            users: 1
          }}
          initialPlan={initialSubPlan}
          initialStep={initialSubStep}
          pendingReturnRef={pendingReturnRef}
          onClearPendingReturnRef={() => setPendingReturnRef('')}
          onSubscriptionUpdated={handleSubscriptionUpdated}
          onGoToDashboard={() => setCurrentTab('accueil')}
          notify={showToast}
        />
      )}

      {/* ÉCRAN / MODAL DE BIENVENUE APRÈS ABONNEMENT */}
      {welcomeSubscription && (
        <div className="ov" style={{ zIndex: 1100 }}>
          <div
            className="card modal-content-wrap"
            style={{
              maxWidth: 440,
              textAlign: 'center',
              background: '#ffffff',
              color: '#0f172a',
              padding: '28px 24px',
              borderRadius: 20
            }}
          >
            <div
              style={{
                width: 60,
                height: 60,
                borderRadius: '50%',
                background: '#dcfce7',
                color: '#059669',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: 14
              }}
            >
              <CheckCircle2 size={32} />
            </div>
            <h2 style={{ margin: '0 0 8px', fontSize: 22, fontWeight: 800, color: '#064e3b' }}>
              Bienvenue dans StockPilot !
            </h2>
            <p style={{ margin: '0 0 20px', fontSize: 14.5, color: '#475569', lineHeight: 1.55 }}>
              Merci pour votre abonnement à la formule <b>{welcomeSubscription.planName}</b>.
              {welcomeSubscription.endsAt ? (
                <>
                  {' '}Votre accès complet est actif jusqu&apos;au{' '}
                  <b>{new Date(welcomeSubscription.endsAt).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })}</b>.
                </>
              ) : (
                <> Votre accès complet à toutes vos pages est maintenant actif.</>
              )}
            </p>
            <button
              type="button"
              className="cta"
              style={{
                width: '100%',
                margin: 0,
                minHeight: 46,
                background: 'linear-gradient(135deg, #054a29, #097341)',
                color: '#ffffff'
              }}
              onClick={() => {
                setWelcomeSubscription(null);
                setCurrentTab('accueil');
              }}
            >
              Accéder à mon tableau de bord
            </button>
          </div>
        </div>
      )}

      {/* MODAL LIMITE OU FONCTIONNALITÉ PLAN SUPÉRIEUR */}
      {upgradePrompt && (
        <div className="ov" onClick={() => setUpgradePrompt(null)}>
          <div className="card modal-content-wrap" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 440 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
              <span className="av" style={{ background: '#059669', color: '#fff' }}>
                <Crown size={20} />
              </span>
              <h2 style={{ margin: 0, fontSize: 18 }}>{upgradePrompt.title}</h2>
            </div>
            <p style={{ margin: '10px 0 18px', fontSize: 14, color: 'var(--mute)', lineHeight: 1.55 }}>
              {upgradePrompt.message}
            </p>
            <button
              type="button"
              className="cta"
              style={{ background: 'linear-gradient(135deg, #054a29, #097341)' }}
              onClick={() => {
                setInitialSubPlan(upgradePrompt.targetPlan || 'pro');
                setInitialSubStep('plans');
                setUpgradePrompt(null);
                setCurrentTab('parametres');
              }}
            >
              Passer au plan supérieur
            </button>
            <button
              type="button"
              className="cta"
              style={{ background: 'var(--bg)', color: 'var(--ink)', marginTop: 8 }}
              onClick={() => setUpgradePrompt(null)}
            >
              Fermer
            </button>
          </div>
        </div>
      )}

      {/* MODAL CLÔTURE DE JOURNÉE */}
      {showLogoutModal && (
        <div className="ov" onClick={() => setShowLogoutModal(false)}>
          <div className="card modal-content-wrap" onClick={(e) => e.stopPropagation()}>
            <h2>Se déconnecter ?</h2>
            <p style={{ margin: '14px 0', color: 'var(--mute)', fontSize: 14, lineHeight: 1.6 }}>
              Voulez-vous vraiment vous déconnecter de votre compte{' '}
              <b>{supabaseSession?.user?.email || currentShop.co}</b> ?
            </p>
            <button
              className="cta"
              style={{ background: '#ef4444', color: '#fff' }}
              onClick={handleSignOut}
            >
              Oui, me déconnecter
            </button>
            <button
              className="cta"
              style={{ background: 'var(--bg)', color: 'var(--ink)', marginTop: 8 }}
              onClick={() => setShowLogoutModal(false)}
            >
              Annuler
            </button>
          </div>
        </div>
      )}

      {showCloseModal && (
        <div className="ov">
          <div className="card modal-content-wrap">
            <h2>Clôturer la journée ?</h2>
            <p style={{ margin: '14px 0', color: 'var(--mute)', fontSize: 14, lineHeight: 1.6 }}>
              Total encaissé aujourd'hui : <b>{fmt(totalDashboardToday)} FCFA</b> ({totalSalesCountToday} ventes).<br />
              Toutes les transactions seront archivées dans l'historique et la caisse repartira à 0 FCFA.
            </p>
            <button
              className="cta"
              onClick={() => {
                const now = new Date();
                const closureObj = {
                  date: now.toLocaleDateString('fr-FR'),
                  tot: totalDashboardToday,
                  n: totalSalesCountToday,
                  by: ROLES[role].label
                };
                setClosedDays((prev) => [closureObj, ...prev]);
                supabase.from('cash_closures').insert({
                  date: closureObj.date,
                  tot: closureObj.tot,
                  n: closureObj.n,
                  closed_by: closureObj.by
                }).then();
                setInitialBaseAmount(0);
                setInitialBaseCount(0);
                setNewSales([]);
                setShowCloseModal(false);
                showToast('Journée clôturée et archivée avec succès ✓ Caisse remise à 0 FCFA');
              }}
            >
              Confirmer la clôture
            </button>
            <button
              className="cta"
              style={{ background: 'var(--bg)', color: 'var(--ink)', marginTop: 8 }}
              onClick={() => setShowCloseModal(false)}
            >
              Annuler
            </button>
          </div>
        </div>
      )}

      {/* =========================================================
          MODAL SUCCÈS VENTE — AVEC PRIX TOTAL DU DASHBOARD & REÇU DIRECT
          ========================================================= */}
      {showSaleModal && lastCompletedSale && (
        <div className="ov">
          <div className="card modal-content-wrap">
            <div className="chk"><CheckCircle2 size={36} /></div>
            <h2>Paiement validé !</h2>
            
            {/* RÉCAPITULATIF PRÉCIS DE LA VENTE */}
            <div style={{ margin: '14px 0', background: 'var(--bg)', padding: 14, borderRadius: 14, textAlign: 'left', fontSize: 13, lineHeight: 1.8 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--mute)' }}>Référence :</span>
                <b>{lastCompletedSale.no}</b>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--mute)' }}>Client :</span>
                <b>{lastCompletedSale.cl}</b>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--mute)' }}>Règlement :</span>
                <b>{lastCompletedSale.pay}</b>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px solid var(--line)', marginTop: 8, paddingTop: 6 }}>
                <span style={{ fontWeight: 700 }}>Montant de cette vente :</span>
                <b style={{ color: 'var(--blue)', fontSize: 16 }}>+{fmt(lastCompletedSale.tot)} FCFA</b>
              </div>
              {lastCompletedSale.pay === 'Espèces' && lastCompletedSale.chg > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--ok)' }}>
                  <span>Monnaie rendue :</span>
                  <b>{fmt(lastCompletedSale.chg)} FCFA</b>
                </div>
              )}
            </div>

            {/* ENCART SPÉCIAL : NOUVEAU TOTAL DU DASHBOARD EN DIRECT */}
            <div style={{ background: 'var(--okbg)', color: 'var(--ok)', padding: 12, borderRadius: 14, marginBottom: 12, textAlign: 'center' }}>
              <span style={{ fontSize: 12, display: 'block', fontWeight: 600 }}>Nouveau total des ventes du jour sur le dashboard :</span>
              <b style={{ fontSize: 20 }}>{fmt(totalDashboardToday)} FCFA</b>
              <small style={{ display: 'block', fontSize: 11, marginTop: 2 }}>
                ({fmt(initialBaseAmount)} initial + {fmt(newSalesSum)} nouvelles ventes)
              </small>
            </div>

            {/* BOUTON 1 : TÉLÉCHARGER LE REÇU CLIENT DIRECTEMENT */}
            <button
              className="cta"
              style={{ background: 'var(--blue)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, marginBottom: 8 }}
              onClick={() => downloadReceipt(lastCompletedSale, showToast)}
            >
              <Download size={18} />
              <span>Télécharger le reçu client (PDF)</span>
            </button>

            {/* BOUTON 2 : VOIR SUR LE DASHBOARD & NOUVELLE VENTE */}
            <button
              className="cta"
              style={{ background: 'var(--yellow)', color: '#111', marginTop: 4, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
              onClick={() => {
                setShowSaleModal(false);
                setCurrentTab('accueil'); // Bascule immédiatement vers l'accueil où le total est déjà actualisé !
                showToast(`Dashboard actualisé : ${fmt(totalDashboardToday)} FCFA (${totalSalesCountToday} ventes)`);
              }}
            >
              <span>Voir sur le Dashboard (+{fmt(lastCompletedSale.tot)} FCFA)</span>
              <ArrowRight size={16} />
            </button>
          </div>
        </div>
      )}

      {/* NAVIGATION PRINCIPALE (BOTTOM BAR SUR MOBILE & SIDEBAR ELEGANTE SUR DESKTOP) */}
      <nav aria-label="Navigation principale">
        {/* LOGO DE MARQUE (EN TÊTE DE LA SIDEBAR SUR DESKTOP) */}
        <div className="nav-brand" onClick={() => setCurrentTab('accueil')} title="StockPilot - Retour à l'accueil">
          <div className="nav-brand-icon">
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 8 12 3 3 8v8l9 5 9-5z"/>
              <path d="m3 8 9 5 9-5M12 13v8"/>
            </svg>
          </div>
          <div className="nav-brand-text">
            <span className="nav-brand-title">StockPilot</span>
            <span className="nav-brand-sub">SaaS v2.1</span>
          </div>
        </div>

        <button
          className="nav-btn-accueil"
          aria-current={currentTab === 'accueil' ? 'page' : undefined}
          onClick={() => setCurrentTab('accueil')}
          title="Accueil"
        >
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M3 10.5 12 3l9 7.5"/>
            <path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5"/>
          </svg>
          <span>Accueil</span>
        </button>

        <button
          className="nav-btn-stock"
          aria-current={currentTab === 'stock' ? 'page' : undefined}
          onClick={() => setCurrentTab('stock')}
          title="Gestion du Stock"
        >
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M21 8 12 3 3 8v8l9 5 9-5z"/>
            <path d="m3 8 9 5 9-5M12 13v8"/>
          </svg>
          <span>Stock</span>
        </button>

        <button
          className="sell nav-btn-sell"
          aria-current={currentTab === 'vente' ? 'page' : undefined}
          onClick={() => setCurrentTab('vente')}
          aria-label="Nouvelle vente"
          title="Nouvelle vente / Caisse"
        >
          <em>
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <circle cx="9" cy="20" r="1.4"/>
              <circle cx="18" cy="20" r="1.4"/>
              <path d="M2 3h3l2.7 12.4a1 1 0 0 0 1 .8h9.2a1 1 0 0 0 1-.8L21 7H6"/>
            </svg>
          </em>
          <span>Vente</span>
        </button>

        <button
          className="nav-btn-reports"
          aria-current={currentTab === 'reports' ? 'page' : undefined}
          onClick={() => setCurrentTab('reports')}
          title="Rapports financiers et statistiques"
        >
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M3 3v18h18"/>
            <path d="M18 17V9M13 17V5M8 17v-3"/>
          </svg>
          <span>Rapports</span>
        </button>

        <button
          className="nav-btn-parametres"
          aria-current={currentTab === 'parametres' || currentTab === 'abonnement' ? 'page' : undefined}
          onClick={() => setCurrentTab('parametres')}
          title="Paramètres et abonnement"
        >
          <Settings size={20} />
          <span>Paramètres</span>
        </button>

        <button
          className="nav-btn-plus"
          aria-current={currentTab === 'plus' ? 'page' : undefined}
          onClick={() => setCurrentTab('plus')}
          title="Plus d'options et paramètres"
        >
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="3" y="3" width="7" height="7" rx="1.5"/>
            <rect x="14" y="3" width="7" height="7" rx="1.5"/>
            <rect x="3" y="14" width="7" height="7" rx="1.5"/>
            <rect x="14" y="14" width="7" height="7" rx="1.5"/>
          </svg>
          <span>Plus</span>
        </button>

        {isSuperAdminUser && (
          <button
            className="nav-btn-admin"
            aria-current={currentTab === 'admin' ? 'page' : undefined}
            onClick={() => setCurrentTab('admin')}
            title="Console Administrateur (Super Admin)"
          >
            <Shield size={20} />
            <span>Admin</span>
          </button>
        )}
      </nav>

      {/* MODAL SÉLECTEUR DE PROFIL RESPONSIVE & MOBILE-FIRST */}
      {showRoleModal && (
        <div className="ov">
          <div className="card modal-content-wrap role-modal-mobile">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span className="av" style={{ background: 'rgba(59, 130, 246, 0.15)', color: 'var(--blue)' }}>
                  <ArrowRightLeft size={20} />
                </span>
                <div>
                  <h2 style={{ margin: 0, fontSize: 18 }}>Changer de Profil</h2>
                  <span style={{ fontSize: 12, color: 'var(--mute)' }}>Basculez entre Gestionnaire, Admin et Caissier</span>
                </div>
              </div>
              <button
                className="ib"
                style={{ background: 'var(--bg)', color: 'var(--ink)' }}
                onClick={() => setShowRoleModal(false)}
              >
                ✕
              </button>
            </div>

            <div className="role-options-list">
              {/* CARTE GESTIONNAIRE */}
              <button
                className={`role-option-card ${role === 'gestionnaire' ? 'selected' : ''}`}
                onClick={() => {
                  setShowRoleModal(false);
                  handleSelectRole('gestionnaire');
                }}
              >
                <div className="role-opt-icon gestionnaire-icon">
                  <Briefcase size={22} />
                </div>
                <div className="role-opt-info">
                  <div className="role-opt-header">
                    <b>Gestionnaire</b>
                    {role === 'gestionnaire' && <span className="tag ok">Actif</span>}
                  </div>
                  <p>Accès complet aux Stocks, Réassorts, Inventaire, Rapports et Clôtures de caisse.</p>
                </div>
              </button>

              {/* CARTE ADMINISTRATEUR */}
              <button
                className={`role-option-card ${role === 'proprietaire' ? 'selected' : ''}`}
                onClick={() => {
                  setShowRoleModal(false);
                  handleSelectRole('proprietaire');
                }}
              >
                <div className="role-opt-icon admin-icon">
                  <Crown size={22} />
                </div>
                <div className="role-opt-info">
                  <div className="role-opt-header">
                    <b>Administrateur</b>
                    {role === 'proprietaire' ? (
                      <span className="tag ok">Actif</span>
                    ) : (
                      <span className="tag" style={{ background: 'rgba(217, 119, 6, 0.15)', color: '#d97706' }}>
                        <Lock size={10} style={{ marginRight: 3 }} /> PIN Requis
                      </span>
                    )}
                  </div>
                  <p>Contrôle total, délégation exclusive des droits, marges et configuration du magasin.</p>
                </div>
              </button>

              {/* CARTE CAISSIER */}
              <button
                className={`role-option-card ${role === 'caissier' ? 'selected' : ''}`}
                onClick={() => {
                  setShowRoleModal(false);
                  handleSelectRole('caissier');
                }}
              >
                <div className="role-opt-icon caissier-icon">
                  <User size={22} />
                </div>
                <div className="role-opt-info">
                  <div className="role-opt-header">
                    <b>Caissier</b>
                    {role === 'caissier' && <span className="tag ok">Actif</span>}
                  </div>
                  <p>Vente au comptoir et encaissement. Le Stock et les Rapports restent masqués.</p>
                </div>
              </button>
            </div>

            <button
              className="qb"
              style={{ width: '100%', marginTop: 14, padding: 12, textAlign: 'center' }}
              onClick={() => setShowRoleModal(false)}
            >
              Fermer
            </button>
          </div>
        </div>
      )}

      {/* MODAL SCANNER CODE-BARRES / QR INTERACTIF (MOBILE-FACE) */}
      {showScannerModal && (
        <div className="ov">
          <div className="card modal-content-wrap" style={{ maxWidth: 440 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span className="av" style={{ background: 'var(--blue)', color: '#fff' }}>
                  <ScanBarcode size={20} />
                </span>
                <div>
                  <h2 style={{ margin: 0, fontSize: 18 }}>Scanner Code-Barres / QR</h2>
                  <span style={{ fontSize: 12, color: 'var(--mute)' }}>Lecteur optique & bipeur de caisse</span>
                </div>
              </div>
              <button
                className="ib"
                style={{ background: 'var(--bg)', color: 'var(--ink)' }}
                onClick={() => setShowScannerModal(false)}
              >
                ✕
              </button>
            </div>

            {/* VISEUR DE CAMÉRA OPTIQUE ANIMÉ */}
            <div className="scanner-viewfinder">
              <div className="scanner-laser"></div>
              <div className="scanner-reticle">
                <ScanBarcode size={44} strokeWidth={1.5} style={{ opacity: 0.35, color: '#fff' }} />
                <span style={{ color: '#10b981', fontSize: 12, fontWeight: 700, marginTop: 8 }}>
                  Viseur actif · Pointez le code-barres
                </span>
              </div>
            </div>

            {/* BISEUR DIRECT D'ARTICLES (SIMULATION RAPIDE DE DOUCHETTE) */}
            <div style={{ marginTop: 14 }}>
              <label style={{ fontSize: 12, fontWeight: 700, color: 'var(--mute)', display: 'block', marginBottom: 6 }}>
                Biper instantanément un article au panier :
              </label>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 8, maxHeight: 180, overflowY: 'auto' }}>
                {products.map((p) => (
                  <button
                    key={p.id}
                    className="qb"
                    disabled={p.s <= 0}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'flex-start',
                      padding: '10px 12px',
                      borderRadius: 12,
                      background: 'var(--bg)',
                      border: '1px solid var(--line)'
                    }}
                    onClick={() => {
                      handleAddToCart(p);
                      showToast(`Bip ! +1 ${p.n} ajouté au panier ✓`);
                    }}
                  >
                    <b style={{ fontSize: 13, color: 'var(--ink)' }}>{p.n}</b>
                    <span style={{ fontSize: 11, color: 'var(--blue)', fontWeight: 700 }}>{fmt(p.p)} FCFA</span>
                  </button>
                ))}
              </div>
            </div>

            <div style={{ display: 'flex', gap: 10, marginTop: 18 }}>
              <button
                className="qb"
                style={{ flex: 1, padding: 12 }}
                onClick={() => setShowScannerModal(false)}
              >
                Fermer
              </button>
              <button
                className="cta"
                style={{ flex: 1.5, padding: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
                onClick={() => {
                  setShowScannerModal(false);
                  setCurrentTab('vente');
                }}
              >
                <ShoppingCart size={16} />
                <span>Voir le Panier ({totalCartCount})</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL SÉCURISÉ : SAISIE DU CODE PIN ADMINISTRATEUR */}
      {showPinModal && (
        <div className="ov">
          <div className="card modal-content-wrap">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
              <span className="av" style={{ background: 'rgba(59, 130, 246, 0.15)', color: 'var(--blue)' }}>
                <KeyRound size={22} />
              </span>
              <div>
                <h2 style={{ margin: 0, fontSize: 18 }}>Accès Administrateur</h2>
                <span style={{ fontSize: 12, color: 'var(--mute)' }}>Authentification requise pour gérer les délégations</span>
              </div>
            </div>

            <p style={{ fontSize: 13, color: 'var(--mute)', margin: '8px 0 16px', lineHeight: 1.5 }}>
              Entrez le code PIN Administrateur pour modifier les autorisations et déléguer les droits d'accès.
              {!hasCustomAdminPin && (
                <>
                  <br />
                  <small style={{ color: 'var(--blue)', fontWeight: 600 }}>Code PIN par défaut : 1234</small>
                </>
              )}
            </p>

            <input
              type="password"
              className="fld pin-input-large"
              placeholder="••••"
              maxLength={8}
              autoFocus
              value={pinInput}
              onChange={(e) => {
                setPinInput(e.target.value);
                setPinError('');
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleVerifyPin();
              }}
            />

            {pinError && (
              <div style={{ color: 'var(--bad)', fontSize: 12, marginTop: 8, fontWeight: 600, textAlign: 'center' }}>
                {pinError}
              </div>
            )}

            <div style={{ display: 'flex', gap: 10, marginTop: 18 }}>
              <button
                className="qb"
                style={{ flex: 1, padding: 12 }}
                onClick={() => {
                  setShowPinModal(false);
                  setPinInput('');
                  setPinError('');
                }}
              >
                Annuler
              </button>
              <button
                className="cta"
                style={{ flex: 1.5, padding: 12 }}
                onClick={handleVerifyPin}
              >
                Déverrouiller
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL MODIFIER LE CODE PIN ADMINISTRATEUR */}
      {showChangePinModal && (
        <div className="ov">
          <div className="card modal-content-wrap">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
              <span className="av" style={{ background: 'rgba(16, 185, 129, 0.15)', color: '#059669' }}>
                <ShieldCheck size={22} />
              </span>
              <div>
                <h2 style={{ margin: 0, fontSize: 18 }}>Modifier le PIN Admin</h2>
                <span style={{ fontSize: 12, color: 'var(--mute)' }}>Sécurisation du profil Administrateur</span>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginTop: 14 }}>
              <div>
                <label style={{ fontSize: 12, color: 'var(--mute)', display: 'block', marginBottom: 4 }}>
                  Ancien Code PIN
                </label>
                <input
                  type="password"
                  className="fld"
                  placeholder="Ancien code PIN..."
                  value={oldPinInput}
                  onChange={(e) => setOldPinInput(e.target.value)}
                />
              </div>

              <div>
                <label style={{ fontSize: 12, color: 'var(--mute)', display: 'block', marginBottom: 4 }}>
                  Nouveau Code PIN (4 chiffres ou plus)
                </label>
                <input
                  type="password"
                  className="fld"
                  placeholder="Nouveau code PIN..."
                  value={newPinInput}
                  onChange={(e) => setNewPinInput(e.target.value)}
                />
              </div>

              {changePinError && (
                <div style={{ color: 'var(--bad)', fontSize: 12, fontWeight: 600 }}>
                  {changePinError}
                </div>
              )}
            </div>

            <div style={{ display: 'flex', gap: 10, marginTop: 18 }}>
              <button
                className="qb"
                style={{ flex: 1, padding: 12 }}
                onClick={() => {
                  setShowChangePinModal(false);
                  setOldPinInput('');
                  setNewPinInput('');
                  setChangePinError('');
                }}
              >
                Annuler
              </button>
              <button
                className="cta"
                style={{ flex: 1.5, padding: 12 }}
                onClick={handleChangePin}
              >
                Enregistrer le PIN
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL MULTI-BOUTIQUES ET MAGASINS */}
      {showShopModal && (
        <div className="ov" onClick={() => setShowShopModal(false)}>
          <div className="card modal-content-wrap" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 440 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span className="av" style={{ background: 'rgba(77, 220, 23, 0.15)', color: '#4ddc17' }}>
                  <Store size={22} />
                </span>
                <div>
                  <h2 style={{ margin: 0, fontSize: 18 }}>Entreprise & Magasins</h2>
                  <span style={{ fontSize: 12, color: 'var(--mute)' }}>Changez de magasin ou ajoutez-en un</span>
                </div>
              </div>
              <button
                className="qb"
                style={{ width: 32, height: 32, padding: 0, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                onClick={() => setShowShopModal(false)}
              >
                ✕
              </button>
            </div>

            {/* LISTE DES BOUTIQUES & MAGASINS */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14, margin: '14px 0', maxHeight: '55vh', overflowY: 'auto' }}>
              {shops.map((s, idx) => (
                <div key={idx} style={{ background: 'var(--bg)', borderRadius: 12, padding: 12, border: '1px solid var(--border)' }}>
                  <div style={{ fontWeight: 800, fontSize: 13, color: 'var(--mute)', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 8, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Briefcase size={14} />
                    <span>{s.co}</span>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {s.st.map((store, sIdx) => {
                      const isActive = currentShop.co === s.co && currentShop.st === store;
                      return (
                        <button
                          key={sIdx}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            padding: '10px 12px',
                            borderRadius: 8,
                            border: isActive ? '1.5px solid #4ddc17' : '1px solid var(--border)',
                            background: isActive ? 'rgba(77, 220, 23, 0.12)' : 'var(--card-bg, #fff)',
                            color: 'var(--text)',
                            cursor: 'pointer',
                            textAlign: 'left',
                            fontWeight: isActive ? 700 : 500,
                            transition: 'all 0.15s ease'
                          }}
                          onClick={() => handleSelectShop(s.co, store)}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <Store size={16} color={isActive ? '#4ddc17' : 'var(--mute)'} />
                            <span>{store}</span>
                          </div>
                          {isActive ? (
                            <span style={{ fontSize: 11, background: '#4ddc17', color: '#052e0a', padding: '2px 8px', borderRadius: 12, fontWeight: 800 }}>
                              Actif
                            </span>
                          ) : (
                            <span style={{ fontSize: 11, color: 'var(--mute)' }}>Choisir</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            {/* FORMULAIRE D'AJOUT D'UN NOUVEAU POINT DE VENTE */}
            {!showAddShopForm ? (
              <button
                className="qb"
                style={{ width: '100%', padding: 12, fontWeight: 700, borderColor: '#4ddc17', color: 'var(--text)' }}
                onClick={() => {
                  if (requireLimit('shops', totalStoresCount, 'Limite de boutiques atteinte')) {
                    setShowAddShopForm(true);
                  }
                }}
              >
                + Ajouter une boutique ou un magasin
              </button>
            ) : (
              <form onSubmit={handleAddShop} style={{ background: 'var(--bg)', padding: 12, borderRadius: 12, border: '1px dashed #4ddc17', marginTop: 10 }}>
                <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 10, color: 'var(--text)' }}>
                  Nouveau point de vente
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div>
                    <label style={{ fontSize: 11, color: 'var(--mute)', display: 'block', marginBottom: 3 }}>
                      Entreprise / Enseigne parente
                    </label>
                    <select
                      className="fld"
                      value={newShopCompany}
                      onChange={(e) => setNewShopCompany(e.target.value)}
                    >
                      {shops.map((s, i) => (
                        <option key={i} value={s.co}>{s.co}</option>
                      ))}
                    </select>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '110px 1fr', gap: 6 }}>
                    <div>
                      <label style={{ fontSize: 11, color: 'var(--mute)', display: 'block', marginBottom: 3 }}>
                        Type
                      </label>
                      <select
                        className="fld"
                        value={newShopType}
                        onChange={(e) => setNewShopType(e.target.value)}
                      >
                        <option value="Magasin">Magasin</option>
                        <option value="Boutique">Boutique</option>
                        <option value="Dépôt">Dépôt</option>
                        <option value="Rayon">Rayon</option>
                        <option value="Point de vente">Point</option>
                      </select>
                    </div>
                    <div>
                      <label style={{ fontSize: 11, color: 'var(--mute)', display: 'block', marginBottom: 3 }}>
                        Nom (ex: Rayon Express, Dépôt Nord)
                      </label>
                      <input
                        className="fld"
                        placeholder="Ex: Rayon Express..."
                        value={newShopName}
                        onChange={(e) => setNewShopName(e.target.value)}
                        autoFocus
                      />
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                    <button
                      type="button"
                      className="qb"
                      style={{ flex: 1, padding: 8 }}
                      onClick={() => setShowAddShopForm(false)}
                    >
                      Annuler
                    </button>
                    <button
                      type="submit"
                      className="cta"
                      style={{ flex: 1.5, padding: 8 }}
                    >
                      Enregistrer
                    </button>
                  </div>
                </div>
              </form>
            )}

            <div style={{ marginTop: 14 }}>
              <button
                className="qb"
                style={{ width: '100%', padding: 10 }}
                onClick={() => setShowShopModal(false)}
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL ENTRÉE DE STOCK / RÉCEPTION (SAISIE LIBRE AU CLAVIER SANS LIMITE DE 10) */}
      {showRestockModal && (
        <div className="ov" onClick={() => setShowRestockModal(false)}>
          <div className="card modal-content-wrap" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 440 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <span className="av" style={{ background: 'rgba(77, 220, 23, 0.15)', color: '#4ddc17' }}>
                  <PackagePlus size={22} />
                </span>
                <div>
                  <h2 style={{ margin: 0, fontSize: 18 }}>Entrée en stock</h2>
                  <span style={{ fontSize: 12, color: 'var(--mute)' }}>Réception libre de marchandise</span>
                </div>
              </div>
              <button
                className="qb"
                style={{ width: 32, height: 32, padding: 0, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                onClick={() => setShowRestockModal(false)}
              >
                ✕
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12, margin: '14px 0' }}>
              <div>
                <label style={{ fontSize: 12, color: 'var(--mute)', display: 'block', marginBottom: 4 }}>
                  Sélectionner l'article
                </label>
                <select
                  className="fld"
                  value={modalRestockProduct}
                  onChange={(e) => setModalRestockProduct(Number(e.target.value))}
                >
                  {products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.n} (Stock actuel : {p.s} unités)
                    </option>
                  ))}
                </select>
              </div>

              {(() => {
                const selectedProd = products.find((p) => p.id === modalRestockProduct) || products[0];
                const inputNum = parseInt(modalRestockQty, 10) || 0;
                const projectedStock = selectedProd ? selectedProd.s + inputNum : 0;
                return (
                  <>
                    <div style={{ background: 'var(--bg)', padding: 12, borderRadius: 10, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div>
                        <div style={{ fontSize: 12, color: 'var(--mute)' }}>Stock actuel</div>
                        <div style={{ fontSize: 18, fontWeight: 800 }}>{selectedProd?.s || 0} unités</div>
                      </div>
                      <div style={{ fontSize: 20, color: 'var(--mute)' }}>➔</div>
                      <div style={{ textAlign: 'right' }}>
                        <div style={{ fontSize: 12, color: '#4ddc17', fontWeight: 600 }}>Nouveau stock estimé</div>
                        <div style={{ fontSize: 18, fontWeight: 800, color: '#4ddc17' }}>
                          {projectedStock} unités
                        </div>
                      </div>
                    </div>

                    <div>
                      <label style={{ fontSize: 12, fontWeight: 700, color: 'var(--text)', display: 'block', marginBottom: 4 }}>
                        Quantité reçue (saisie libre au clavier)
                      </label>
                      <input
                        type="number"
                        min="1"
                        autoFocus
                        className="fld"
                        style={{ fontSize: 18, fontWeight: 700, padding: 12, textAlign: 'center' }}
                        placeholder="Ex: 25, 50, 100..."
                        value={modalRestockQty}
                        onChange={(e) => setModalRestockQty(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            handleReceiveStock(selectedProd.id, modalRestockQty);
                            setShowRestockModal(false);
                          }
                        }}
                      />
                    </div>

                    {/* BOUTONS RAPIDES D'AJOUT POUR LE CONFORT */}
                    <div style={{ display: 'flex', gap: 6 }}>
                      {[5, 10, 20, 50, 100].map((step) => (
                        <button
                          key={step}
                          type="button"
                          className="qb"
                          style={{ flex: 1, padding: '6px 0', fontSize: 12, fontWeight: 700 }}
                          onClick={() => {
                            const currentVal = parseInt(modalRestockQty, 10) || 0;
                            setModalRestockQty(String(currentVal + step));
                          }}
                        >
                          +{step}
                        </button>
                      ))}
                    </div>
                  </>
                );
              })()}
            </div>

            <div style={{ display: 'flex', gap: 10, marginTop: 14 }}>
              <button
                className="qb"
                style={{ flex: 1, padding: 12 }}
                onClick={() => setShowRestockModal(false)}
              >
                Annuler
              </button>
              <button
                className="cta"
                style={{ flex: 1.5, padding: 12 }}
                onClick={() => {
                  handleReceiveStock(modalRestockProduct, modalRestockQty);
                  setShowRestockModal(false);
                }}
              >
                Enregistrer la réception
              </button>
            </div>
          </div>
        </div>
      )}

      <PwaInstallModal
        mode={guideMode}
        isInAppBrowser={isInAppBrowser}
        onClose={closeGuide}
      />

      {/* Tiroir menu latéral */}
      {showSideMenu && (
        <>
          <div
            className="ov"
            onClick={() => setShowSideMenu(false)}
            style={{ background: 'rgba(0,0,0,0.45)', zIndex: 1000 }}
          />
          <div
            className="card"
            style={{
              position: 'fixed',
              top: 0,
              left: 0,
              bottom: 0,
              width: 'min(320px, 85vw)',
              zIndex: 1001,
              borderRadius: '0 16px 16px 0',
              padding: 20,
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: 16
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <h3 style={{ margin: 0 }}>Menu</h3>
              <button className="ib" onClick={() => setShowSideMenu(false)} aria-label="Fermer">
                <X size={18} />
              </button>
            </div>

            <div style={{ padding: 12, borderRadius: 12, background: 'var(--bg)', display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{ width: 40, height: 40, borderRadius: '50%', background: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', fontWeight: 700 }}>
                {(supabaseSession?.user?.email || 'U')[0].toUpperCase()}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {supabaseSession?.user?.user_metadata?.company_name || supabaseSession?.user?.email || 'Compte'}
                </div>
                <div style={{ fontSize: 12, color: 'var(--mute)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {supabaseSession?.user?.email || 'Non connecté'}
                </div>
              </div>
            </div>

            <button
              className="cta"
              style={{ background: '#059669', color: '#fff' }}
              onClick={() => {
                setShowSideMenu(false);
                setTheme(theme === 'dark' ? 'light' : 'dark');
              }}
            >
              {theme === 'dark' ? 'Thème clair' : 'Thème sombre'}
            </button>

            <button
              className="cta"
              style={{ background: 'var(--bg)', color: 'var(--ink)' }}
              onClick={() => {
                setShowSideMenu(false);
                setHideAmounts(!hideAmounts);
              }}
            >
              {hideAmounts ? 'Afficher les montants' : 'Masquer les montants'}
            </button>

            <button
              className="cta"
              style={{ background: 'var(--bg)', color: 'var(--ink)' }}
              onClick={() => {
                setShowSideMenu(false);
                showToast('Aucune nouvelle notification');
              }}
            >
              Notifications
            </button>

            <button
              className="cta"
              style={{ background: '#eab308', color: '#fff' }}
              onClick={() => {
                setShowSideMenu(false);
                handleResetAllData();
              }}
            >
              Réinitialiser les données
            </button>

            <button
              className="cta"
              style={{ background: '#ef4444', color: '#fff' }}
              onClick={() => {
                setShowSideMenu(false);
                setShowLogoutModal(true);
              }}
            >
              Se déconnecter
            </button>

            <button
              className="cta"
              style={{
                background: 'linear-gradient(135deg, #054a29, #097341)',
                color: '#fff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8
              }}
              onClick={() => {
                setShowSideMenu(false);
                setInitialSubPlan(null);
                setInitialSubStep('plans');
                setCurrentTab('parametres');
              }}
            >
              <Crown size={18} color="#FFD400" />
              <span>Plans d&apos;abonnement</span>
            </button>
          </div>
        </>
      )}

      <div className={`toast ${toast ? 'on' : ''}`}>{toast}</div>
    </div>
  );
}
