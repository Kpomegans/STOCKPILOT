import React, { useState, useEffect } from 'react';
import { supabase } from '../lib/supabase';
import { usePwaInstall } from '../hooks/usePwaInstall';
import PwaInstallModal from '../components/PwaInstallModal';
import './AuthPage.css';

/**
 * Page d'authentification Neumorphic StockPilot
 * Conforme exactement à la maquette fournie par l'utilisateur :
 * - Carte douce neumorphic blanc cassé
 * - Bouton thème sombre / clair en haut à droite
 * - Badge circulaire avec cube vert 3D
 * - Titre StockPilot + sous-titre
 * - Titre "Connexion"
 * - Inputs incurvés (inset) avec icônes
 * - Checkbox "Rester connecté" & lien "Mot de passe oublié ?"
 * - Bouton vert forêt "Se connecter"
 * - Séparateur "ou"
 * - Bouton Neumorphic "Continuer avec Google"
 * - Lien "Créer mon entreprise"
 * - Mention de sécurité
 * - NOUVEAU : Écran de confirmation d'activation après création de compte
 */
export default function AuthPage({ onAuthSuccess, initialMode = 'login', onPasswordResetComplete, session = null, onSignOut }) {
  const [mode, setMode] = useState(initialMode); // 'login' | 'register' | 'reset' | 'activation_pending' | 'new_password' | 'create_company'

  useEffect(() => {
    if (initialMode) {
      setMode(initialMode);
    }
  }, [initialMode]);

  // Thème sombre / clair
  const [isDark, setIsDark] = useState(() => {
    try {
      return localStorage.getItem('sp-theme') === 'dark';
    } catch {
      return false;
    }
  });

  // Formulaire
  const [identifier, setIdentifier] = useState(() => {
    try {
      return localStorage.getItem('sp-remember-email') || '';
    } catch {
      return '';
    }
  });
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [phone, setPhone] = useState('');
  const [registeredEmail, setRegisteredEmail] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);

  // État UI
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [showResetPrompt, setShowResetPrompt] = useState(false);

  const {
    canNativeInstall,
    isInstalled: isPwaInstalled,
    isIos,
    isInAppBrowser,
    guideMode,
    triggerInstall,
    closeGuide
  } = usePwaInstall();

  // Synchronisation du thème dans le DOM et le localStorage
  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.setAttribute('data-theme', 'dark');
      try { localStorage.setItem('sp-theme', 'dark'); } catch {}
    } else {
      root.removeAttribute('data-theme');
      try { localStorage.setItem('sp-theme', 'light'); } catch {}
    }
  }, [isDark]);

  // Pré-remplir le nom complet si l'utilisateur vient de Google OAuth
  useEffect(() => {
    if (mode === 'create_company' && session?.user) {
      const googleName =
        session.user.user_metadata?.full_name ||
        session.user.user_metadata?.name ||
        '';
      if (googleName && !fullName) {
        setFullName(googleName);
      }
      setError('');
      setSuccessMsg('');
    }
  }, [mode, session]);

  // --- GESTION DES ERREURS HASH (Lien expiré, etc.) ---
  useEffect(() => {
    const handleHashError = () => {
      const hash = window.location.hash;
      if (hash && hash.includes('error_code=otp_expired')) {
        setError("Ce lien de connexion a expiré. Veuillez demander un nouveau lien.");
        setShowResetPrompt(true);
        // Nettoyer le hash pour ne pas le retraiter
        window.history.replaceState({}, document.title, window.location.pathname);
      }
    };
    handleHashError();
  }, []);

  const toggleTheme = () => {
    setIsDark(!isDark);
  };

  const switchMode = (newMode) => {
    setMode(newMode);
    setError('');
    setSuccessMsg('');
    setShowResetPrompt(false);
    setPassword('');
    setConfirmPassword('');
  };

  // --- SOUMISSION CONNEXION ---
  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    setShowResetPrompt(false);

    const idVal = identifier.trim();
    if (!idVal) {
      setError('Veuillez saisir votre e-mail ou numéro de téléphone.');
      return;
    }
    if (!password) {
      setError('Veuillez saisir votre mot de passe.');
      return;
    }

    setLoading(true);

    // Mémoriser l'identifiant si "Rester connecté" est coché
    try {
      if (rememberMe) {
        localStorage.setItem('sp-remember-email', idVal);
      } else {
        localStorage.removeItem('sp-remember-email');
      }
    } catch {}

    try {
      const emailToUse = idVal.includes('@')
        ? idVal.toLowerCase()
        : `${idVal.replace(/\s+/g, '')}@stockpilot.local`;

      const { data, error: err } = await supabase.auth.signInWithPassword({
        email: emailToUse,
        password: password,
      });

      if (err) {
        console.warn('Supabase Auth response:', err.message);
        if (err.message.includes('Email not confirmed') || err.message.includes('not confirmed')) {
          setRegisteredEmail(emailToUse);
          setError("Validation requise : Votre adresse e-mail n'a pas encore été confirmée. Veuillez ouvrir votre boîte e-mail et cliquer sur le lien de validation pour activer votre compte.");
          setShowResetPrompt(false);
        } else if (err.message.includes('Invalid login credentials')) {
          setError('Identifiant ou mot de passe incorrect.');
          setShowResetPrompt(true);
        } else if (err.message.includes('Too many requests')) {
          setError('Trop de tentatives. Veuillez patienter quelques minutes.');
          setShowResetPrompt(false);
        } else {
          setError(err.message || 'Erreur lors de la connexion.');
          setShowResetPrompt(true);
        }
        return;
      }

      if (data?.session && onAuthSuccess) {
        onAuthSuccess(data.session);
      }
    } catch (exc) {
      console.error(exc);
      setError('Impossible de joindre le serveur. Vérifiez votre connexion.');
      setShowResetPrompt(true);
    } finally {
      setLoading(false);
    }
  };

  // --- INSCRIPTION (CRÉER MON ENTREPRISE AVEC VÉRIFICATION STRICTE) ---
  const handleRegister = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    const trimmedName = fullName.trim();
    const trimmedCompany = companyName.trim();
    const trimmedEmail = identifier.trim().toLowerCase();
    const trimmedPhone = phone.trim();

    // 1. Vérification Nom complet
    if (!trimmedName || trimmedName.length < 2) {
      setError('Veuillez renseigner un nom complet valide (au moins 2 caractères).');
      return;
    }

    // 2. Vérification Nom entreprise
    if (!trimmedCompany || trimmedCompany.length < 2) {
      setError("Veuillez renseigner le nom de votre entreprise ou boutique.");
      return;
    }

    // 3. Vérification Téléphone
    const cleanPhone = trimmedPhone.replace(/[\s\-\+\(\)]/g, '');
    if (!cleanPhone || cleanPhone.length < 8) {
      setError("Veuillez renseigner un numéro de téléphone ou WhatsApp valide (au moins 8 chiffres).");
      return;
    }

    // 4. Vérification format E-mail rigoureux (vérification que c'est un vrai email pour recevoir le message)
    const emailRegex = /^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/;
    if (!trimmedEmail || !emailRegex.test(trimmedEmail)) {
      setError("Veuillez renseigner une adresse e-mail valide (ex: contact@entreprise.tg) pour recevoir votre lien de confirmation.");
      return;
    }

    // 5. Vérification Mot de passe
    if (password.length < 8) {
      setError('Le mot de passe doit comporter au moins 8 caractères.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Les mots de passe saisis ne correspondent pas.');
      return;
    }

    setLoading(true);
    try {
      const { data, error: err } = await supabase.auth.signUp({
        email: trimmedEmail,
        password,
        options: {
          data: {
            full_name: trimmedName,
            company_name: trimmedCompany,
            phone: trimmedPhone
          },
          emailRedirectTo: window.location.origin
        }
      });

      if (err) {
        if (err.message.includes('User already registered') || err.message.includes('already exists')) {
          setError('Un compte existe déjà avec cette adresse e-mail. Veuillez vous connecter.');
        } else {
          setError(err.message || "Erreur lors de la création du compte.");
        }
        return;
      }

      // Si Supabase indique que le compte existe déjà (identities vide)
      if (data?.user?.identities && data.user.identities.length === 0) {
        setError('Cette adresse e-mail est déjà associée à un compte. Connectez-vous.');
        return;
      }

      // EXIGENCE STRICTE : Déconnecter immédiatement toute session temporaire !
      // Le compte DOIT impérativement être validé par le lien envoyé sur l'email avant toute première utilisation.
      try {
        await supabase.auth.signOut();
      } catch {}

      setRegisteredEmail(trimmedEmail);
      setMode('activation_pending');
    } catch {
      setError('Une erreur inattendue est survenue.');
    } finally {
      setLoading(false);
    }
  };

  // --- RENVOYER L'E-MAIL DE VALIDATION ---
  const handleResendActivation = async () => {
    const targetEmail = registeredEmail || identifier;
    if (!targetEmail || !targetEmail.includes('@')) {
      setError("Veuillez renseigner une adresse e-mail valide.");
      return;
    }
    setLoading(true);
    setError('');
    setSuccessMsg('');
    try {
      const { error: err } = await supabase.auth.resend({
        type: 'signup',
        email: targetEmail.trim().toLowerCase(),
        options: {
          emailRedirectTo: window.location.origin
        }
      });
      if (err) {
        setError("Erreur : " + err.message);
      } else {
        setSuccessMsg(`Un nouvel e-mail de validation a été envoyé à ${targetEmail}. Veuillez consulter votre boîte de réception.`);
      }
    } catch {
      setError("Impossible d'envoyer l'e-mail. Vérifiez votre connexion.");
    } finally {
      setLoading(false);
    }
  };

  // --- RÉINITIALISATION MOT DE PASSE ---
  const handleReset = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    const targetEmail = identifier.trim().toLowerCase();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/;
    if (!targetEmail || !emailRegex.test(targetEmail)) {
      return setError('Veuillez entrer une adresse e-mail valide.');
    }

    setLoading(true);
    try {
      const { error: err } = await supabase.auth.resetPasswordForEmail(targetEmail, {
        redirectTo: window.location.origin,
      });

      if (err) {
        console.error('Erreur resetPasswordForEmail :', err);
        const msg = (err.message || '').toLowerCase();
        if (msg.includes('rate limit') || msg.includes('too many') || err.status === 429) {
          setError("Trop de demandes envoyées. Veuillez patienter quelques minutes avant de réessayer.");
        } else if (msg.includes('fetch') || msg.includes('network')) {
          setError("Impossible de joindre le serveur d'authentification (vérifiez que votre projet Supabase est actif).");
        } else {
          setError(`Erreur lors de l'envoi du lien : ${err.message}`);
        }
      } else {
        setSuccessMsg(
          `Si un compte existe pour ${targetEmail}, un lien de réinitialisation vient d'être envoyé. Vérifiez votre boîte de réception (et les spams).`
        );
      }
    } catch (exc) {
      console.error('Exception resetPasswordForEmail :', exc);
      setError("Serveur d'authentification injoignable. Vérifiez votre connexion ou l'état de votre projet Supabase.");
    } finally {
      setLoading(false);
    }
  };

  // --- DÉFINITION DU NOUVEAU MOT DE PASSE (APRÈS CLIC SUR LE LIEN E-MAIL) ---
  const handleUpdatePassword = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    if (password.length < 8) {
      return setError('Le nouveau mot de passe doit comporter au moins 8 caractères.');
    }
    if (password !== confirmPassword) {
      return setError('Les mots de passe saisis ne correspondent pas.');
    }

    setLoading(true);
    try {
      const { error: err } = await supabase.auth.updateUser({ password });
      if (err) {
        setError(`Impossible de mettre à jour le mot de passe : ${err.message}`);
      } else {
        setSuccessMsg('Mot de passe mis à jour avec succès ! Redirection vers votre espace...');
        setPassword('');
        setConfirmPassword('');
        setTimeout(() => {
          if (onPasswordResetComplete) {
            onPasswordResetComplete();
          } else {
            switchMode('login');
          }
        }, 1200);
      }
    } catch {
      setError('Impossible de joindre le serveur. Vérifiez votre connexion.');
    } finally {
      setLoading(false);
    }
  };

  // --- GOOGLE OAUTH / GOOGLE IDENTITY SERVICES (GRATUIT, SANS DOMAINE SUPABASE VISIBLE) ---
  // Si VITE_GOOGLE_CLIENT_ID est défini, utilise Google Identity Services (signInWithIdToken)
  // pour éviter d'afficher vdxztgrzzuatksbacgny.supabase.co sur l'écran Google.
  // Sinon, repli automatique sur supabase.auth.signInWithOAuth pour ne jamais bloquer la connexion.
  const loadGoogleIdentityScript = () =>
    new Promise((resolve, reject) => {
      if (window.google?.accounts?.id) {
        resolve(window.google.accounts.id);
        return;
      }
      const existing = document.querySelector('script[data-google-gsi="true"]');
      if (existing) {
        existing.addEventListener('load', () => resolve(window.google?.accounts?.id));
        existing.addEventListener('error', () => reject(new Error('Impossible de charger Google Identity Services')));
        return;
      }
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;
      script.dataset.googleGsi = 'true';
      script.onload = () => resolve(window.google?.accounts?.id);
      script.onerror = () => reject(new Error('Impossible de charger Google Identity Services'));
      document.head.appendChild(script);
    });

  const generateNoncePair = async () => {
    const rawNonce = Array.from(crypto.getRandomValues(new Uint8Array(32)))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    const encoded = new TextEncoder().encode(rawNonce);
    const hashBuffer = await crypto.subtle.digest('SHA-256', encoded);
    const hashedNonce = Array.from(new Uint8Array(hashBuffer))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    return { rawNonce, hashedNonce };
  };

  const fallbackGoogleOAuth = async () => {
    const { error: err } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: window.location.origin,
        queryParams: {
          access_type: 'offline',
          prompt: 'consent',
        }
      }
    });
    if (err) {
      console.error('Google OAuth erreur :', err.message);
      setError(
        'La connexion avec Google a échoué : ' + err.message +
        '\nVérifiez que Google OAuth est activé dans votre Supabase.'
      );
    }
  };

  const handleGoogle = async () => {
    setError('');
    setLoading(true);
    try {
      const googleClientId =
        import.meta.env.VITE_GOOGLE_CLIENT_ID ||
        '895310864944-76916mf71v7ham4h4rlt56a6gkp2sfo8.apps.googleusercontent.com';

      if (googleClientId) {
        try {
          const gsi = await loadGoogleIdentityScript();
          if (gsi && window.crypto?.subtle) {
            const { rawNonce, hashedNonce } = await generateNoncePair();
            let handled = false;

            await new Promise((resolve) => {
              gsi.initialize({
                client_id: googleClientId,
                nonce: hashedNonce,
                callback: async (response) => {
                  handled = true;
                  if (!response?.credential) {
                    setError('Connexion Google annulée.');
                    resolve();
                    return;
                  }
                  const { data, error: idErr } = await supabase.auth.signInWithIdToken({
                    provider: 'google',
                    token: response.credential,
                    nonce: rawNonce
                  });
                  if (idErr) {
                    console.error('Google signInWithIdToken erreur :', idErr.message);
                    setError('La connexion Google a échoué : ' + idErr.message);
                  } else if (data?.session && onAuthSuccess) {
                    onAuthSuccess(data.session);
                  }
                  resolve();
                }
              });

              gsi.prompt((notification) => {
                if (
                  !handled &&
                  (notification.isNotDisplayed() || notification.isSkippedMoment())
                ) {
                  // Si le navigateur bloque le prompt One Tap, basculer proprement sur OAuth classique
                  fallbackGoogleOAuth().finally(resolve);
                }
              });
            });
            return;
          }
        } catch (gsiErr) {
          console.warn('Repli OAuth classique (GSI indisponible) :', gsiErr);
        }
      }

      await fallbackGoogleOAuth();
    } catch (e) {
      console.error('Google OAuth exception :', e);
      setError('Impossible de lancer la connexion Google. Vérifiez votre connexion internet.');
    } finally {
      setLoading(false);
    }
  };

  // --- CRÉATION D'ENTREPRISE POUR UTILISATEUR GOOGLE ---
  const handleCreateCompany = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');

    const trimmedCompany = companyName.trim();
    const trimmedName = fullName.trim();
    const trimmedPhone = phone.trim();

    if (!trimmedCompany || trimmedCompany.length < 2) {
      setError("Veuillez renseigner le nom de votre entreprise ou boutique (au moins 2 caractères).");
      return;
    }

    if (!trimmedName || trimmedName.length < 2) {
      setError('Veuillez renseigner votre nom complet (au moins 2 caractères).');
      return;
    }

    setLoading(true);
    try {
      const { data, error: err } = await supabase.auth.updateUser({
        data: {
          company_name: trimmedCompany,
          full_name: trimmedName,
          ...(trimmedPhone ? { phone: trimmedPhone } : {})
        }
      });

      if (err) {
        setError(err.message || "Impossible d'enregistrer votre entreprise. Veuillez réessayer.");
        return;
      }

      const { data: sessionData } = await supabase.auth.getSession();
      const updatedSession = sessionData?.session || (session && data?.user ? { ...session, user: data.user } : null);

      if (updatedSession && onAuthSuccess) {
        onAuthSuccess(updatedSession);
      }
    } catch {
      setError('Impossible de joindre le serveur. Vérifiez votre connexion internet.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={`sp-auth-wrapper ${isDark ? 'sp-dark-mode' : ''}`}>
      {/* ── CARTE NEUMORPHIC CENTRALE ── */}
      <div className="sp-auth-card">

        {/* Bouton bascule de thème en haut à droite (Lune / Soleil) */}
        <button
          type="button"
          className="sp-theme-toggle"
          onClick={toggleTheme}
          aria-label={isDark ? "Activer le mode clair" : "Activer le mode sombre"}
          title={isDark ? "Passer en thème clair" : "Passer en thème sombre"}
        >
          {isDark ? (
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="5"/>
              <line x1="12" y1="1" x2="12" y2="3"/>
              <line x1="12" y1="21" x2="12" y2="23"/>
              <line x1="4.22" y1="4.22" x2="5.64" y2="5.64"/>
              <line x1="18.36" y1="18.36" x2="19.78" y2="19.78"/>
              <line x1="1" y1="12" x2="3" y2="12"/>
              <line x1="21" y1="12" x2="23" y2="12"/>
              <line x1="4.22" y1="19.78" x2="5.64" y2="18.36"/>
              <line x1="18.36" y1="5.64" x2="19.78" y2="4.22"/>
            </svg>
          ) : (
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>
            </svg>
          )}
        </button>

        {/* ── LOGO AVEC BADGE CIRCULAIRE & CUBE VERT ── */}
        <div className="sp-brand-header">
          <div className="sp-cube-badge">
            <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="#059669" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/>
              <path d="m3.3 7 8.7 5 8.7-5"/>
              <path d="M12 22V12"/>
            </svg>
          </div>

          <h1 className="sp-brand-title">StockPilot</h1>
          <p className="sp-brand-subtitle">Stock, ventes et facturation</p>
        </div>

        {/* ══════════════════════════════════════════════════
            MODE 1 : CONNEXION
            ══════════════════════════════════════════════════ */}
        {mode === 'login' && (
          <form className="sp-form" onSubmit={handleLogin}>
            <h2 className="sp-section-heading">Connexion</h2>

            {error && (
              <div className="sp-alert sp-alert-error">
                <span className="sp-alert-icon">⚠️</span>
                <span>{error}</span>
              </div>
            )}
            {successMsg && (
              <div className="sp-alert sp-alert-success">
                <span className="sp-alert-icon">✓</span>
                <span>{successMsg}</span>
              </div>
            )}

            {/* Lien pour renvoyer le mail si non activé */}
            {error && error.includes("activé") && (
              <div style={{ textAlign: 'center', marginBottom: 12 }}>
                <button
                  type="button"
                  className="sp-link-action"
                  onClick={handleResendActivation}
                  style={{ fontSize: '0.85rem' }}
                >
                  Renvoyer l'e-mail de confirmation
                </button>
              </div>
            )}

            {showResetPrompt && (
              <div className="sp-recovery-box">
                <p>
                  Identifiant introuvable ou mot de passe incorrect.<br />
                  <b>Vous pouvez réinitialiser votre mot de passe par e-mail en toute sécurité.</b>
                </p>
                <button
                  type="button"
                  className="sp-recovery-btn"
                  onClick={() => switchMode('reset')}
                >
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect width="20" height="16" x="2" y="4" rx="3"/>
                    <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>
                  </svg>
                  <span>Réinitialiser mon mot de passe par e-mail →</span>
                </button>
              </div>
            )}

            {/* Champ 1 : E-mail ou téléphone */}
            <div className="sp-input-group">
              <span className="sp-input-icon">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <rect width="20" height="16" x="2" y="4" rx="3"/>
                  <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>
                </svg>
              </span>
              <input
                type="text"
                className="sp-neu-input"
                placeholder="E-mail ou téléphone"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                required
                autoComplete="username"
              />
            </div>

            {/* Champ 2 : Mot de passe avec bouton œil */}
            <div className="sp-input-group">
              <span className="sp-input-icon">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <rect width="18" height="11" x="3" y="11" rx="2" ry="2"/>
                  <path d="M7 11V7a5 5 0 0 1 10 0v4"/>
                </svg>
              </span>
              <input
                type={showPassword ? 'text' : 'password'}
                className="sp-neu-input"
                placeholder="Mot de passe"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                autoComplete="current-password"
              />
              <button
                type="button"
                className="sp-eye-toggle"
                onClick={() => setShowPassword(!showPassword)}
                aria-label={showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"}
                tabIndex={-1}
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  {showPassword ? (
                    <>
                      <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/>
                      <line x1="2" y1="2" x2="22" y2="22"/>
                    </>
                  ) : (
                    <>
                      <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/>
                      <circle cx="12" cy="12" r="3"/>
                    </>
                  )}
                </svg>
              </button>
            </div>

            {/* Ligne d'options : Rester connecté & Mot de passe oublié ? */}
            <div className="sp-options-row">
              <label className="sp-checkbox-label">
                <input
                  type="checkbox"
                  className="sp-custom-checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                />
                <span className="sp-checkbox-box" />
                <span className="sp-checkbox-text">Rester connecté</span>
              </label>

              <button
                type="button"
                className="sp-link-forgot"
                onClick={() => switchMode('reset')}
              >
                Mot de passe oublié ?
              </button>
            </div>

            {/* Bouton Vert principal : Se connecter */}
            <button type="submit" className="sp-btn-primary" disabled={loading}>
              {loading ? (
                <span className="sp-btn-spinner" />
              ) : (
                <span>Se connecter</span>
              )}
            </button>

            {/* Séparateur fin avec "ou" */}
            <div className="sp-divider">
              <span className="sp-divider-line" />
              <span className="sp-divider-text">ou</span>
              <span className="sp-divider-line" />
            </div>

            {/* Bouton Neumorphic : Continuer avec Google */}
            <button
              type="button"
              className="sp-btn-google"
              onClick={handleGoogle}
              disabled={loading}
            >
              <svg width="19" height="19" viewBox="0 0 24 24" className="sp-google-icon">
                <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
                <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
                <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
              </svg>
              <span>Continuer avec Google</span>
            </button>

            {/* Lien d'inscription : Pas encore de compte ? Créer mon entreprise */}
            <div className="sp-switch-box">
              <span>Pas encore de compte ? </span>
              <button
                type="button"
                className="sp-link-action"
                onClick={() => switchMode('register')}
              >
                Créer mon entreprise
              </button>
            </div>

            {/* Mention de sécurité en bas */}
            <footer className="sp-security-footer">
              Connexion sécurisée · Les données de chaque entreprise sont isolées.
            </footer>

            {!isPwaInstalled && (
              <div style={{ marginTop: '0.9rem', textAlign: 'center' }}>
                <button
                  type="button"
                  onClick={triggerInstall}
                  style={{
                    background: 'rgba(5, 150, 105, 0.09)',
                    border: '1px solid rgba(5, 150, 105, 0.28)',
                    borderRadius: 999,
                    padding: '8px 16px',
                    color: '#047857',
                    fontSize: '0.83rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6
                  }}
                >
                  <span>📱</span>
                  <span>
                    {canNativeInstall
                      ? "Installer l'application sur ce téléphone"
                      : isIos
                        ? "Installer sur iPhone (sans App Store)"
                        : "Installer l'application mobile (PWA)"}
                  </span>
                </button>
              </div>
            )}
          </form>
        )}

        {/* ══════════════════════════════════════════════════
            MODE 2 : CRÉER MON ENTREPRISE
            ══════════════════════════════════════════════════ */}
        {mode === 'register' && (
          <form className="sp-form" onSubmit={handleRegister}>
            <h2 className="sp-section-heading">Créer mon entreprise</h2>
            <p className="sp-section-sub">Essai gratuit 30 jours sans carte bancaire</p>

            {error && (
              <div className="sp-alert sp-alert-error">
                <span className="sp-alert-icon">⚠️</span>
                <span>{error}</span>
              </div>
            )}

            {/* Nom complet */}
            <div className="sp-input-group">
              <span className="sp-input-icon">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/>
                  <circle cx="12" cy="7" r="4"/>
                </svg>
              </span>
              <input
                type="text"
                className="sp-neu-input"
                placeholder="Nom complet"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
              />
            </div>

            {/* Nom de l'entreprise */}
            <div className="sp-input-group">
              <span className="sp-input-icon">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>
                  <polyline points="9 22 9 12 15 12 15 22"/>
                </svg>
              </span>
              <input
                type="text"
                className="sp-neu-input"
                placeholder="Nom de votre entreprise"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                required
              />
            </div>

            {/* Numéro WhatsApp / Téléphone */}
            <div className="sp-input-group">
              <span className="sp-input-icon">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>
                </svg>
              </span>
              <input
                type="tel"
                className="sp-neu-input"
                placeholder="Numéro WhatsApp ou Téléphone (ex: 90 12 34 56)"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                required
              />
            </div>

            {/* E-mail professionnel à valider */}
            <div className="sp-input-group">
              <span className="sp-input-icon">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <rect width="20" height="16" x="2" y="4" rx="3"/>
                  <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>
                </svg>
              </span>
              <input
                type="email"
                className="sp-neu-input"
                placeholder="E-mail professionnel (pour validation)"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                required
              />
            </div>

            {/* Mot de passe */}
            <div className="sp-input-group">
              <span className="sp-input-icon">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <rect width="18" height="11" x="3" y="11" rx="2" ry="2"/>
                  <path d="M7 11V7a5 5 0 0 1 10 0v4"/>
                </svg>
              </span>
              <input
                type={showPassword ? 'text' : 'password'}
                className="sp-neu-input"
                placeholder="Mot de passe (8 car. min)"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
              <button
                type="button"
                className="sp-eye-toggle"
                onClick={() => setShowPassword(!showPassword)}
                tabIndex={-1}
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/>
                  <circle cx="12" cy="12" r="3"/>
                </svg>
              </button>
            </div>

            {/* Confirmer mot de passe */}
            <div className="sp-input-group">
              <span className="sp-input-icon">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <rect width="18" height="11" x="3" y="11" rx="2" ry="2"/>
                  <path d="M7 11V7a5 5 0 0 1 10 0v4"/>
                </svg>
              </span>
              <input
                type={showPassword ? 'text' : 'password'}
                className="sp-neu-input"
                placeholder="Confirmer le mot de passe"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
              />
            </div>

            {/* Bouton créer */}
            <button type="submit" className="sp-btn-primary" disabled={loading}>
              {loading ? <span className="sp-btn-spinner" /> : <span>Créer mon entreprise</span>}
            </button>

            {/* Séparateur */}
            <div className="sp-divider">
              <span className="sp-divider-line" />
              <span className="sp-divider-text">ou</span>
              <span className="sp-divider-line" />
            </div>

            <button
              type="button"
              className="sp-btn-google"
              onClick={handleGoogle}
              disabled={loading}
            >
              <svg width="19" height="19" viewBox="0 0 24 24" className="sp-google-icon">
                <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
                <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
                <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
              </svg>
              <span>Continuer avec Google</span>
            </button>

            {/* Retour connexion */}
            <div className="sp-switch-box">
              <span>Déjà un compte ? </span>
              <button
                type="button"
                className="sp-link-action"
                onClick={() => switchMode('login')}
              >
                Se connecter
              </button>
            </div>
          </form>
        )}

        {/* ══════════════════════════════════════════════════
            MODE 3 : ACTIVATION EN ATTENTE (MESSAGE DE CONFIRMATION)
            ══════════════════════════════════════════════════ */}
        {mode === 'activation_pending' && (
          <div className="sp-form sp-activation-wrap">
            <div className="sp-activation-badge">
              <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="#059669" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <rect width="20" height="16" x="2" y="4" rx="3"/>
                <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>
              </svg>
            </div>

            <h2 className="sp-section-heading" style={{ margin: '0.85rem 0 0.35rem' }}>Activation du compte</h2>
            <p className="sp-section-sub">Un e-mail de confirmation vous a été envoyé</p>

            <div className="sp-activation-box">
              <p className="sp-activation-lead">
                Félicitations <b>{fullName || 'Responsable'}</b> ! Les informations de votre entreprise <b>{companyName || 'StockPilot'}</b> ont été enregistrées avec succès.
              </p>
              <div style={{ margin: '10px 0', padding: '10px 14px', borderRadius: 12, background: 'rgba(5, 150, 105, 0.08)', fontSize: '0.85rem', lineHeight: 1.6, textAlign: 'left' }}>
                <div>🏢 <b>Entreprise :</b> {companyName || 'Non précisé'}</div>
                <div>👤 <b>Responsable :</b> {fullName || 'Non précisé'}</div>
                {phone && <div>📞 <b>Téléphone :</b> {phone}</div>}
                <div>✉️ <b>E-mail :</b> {registeredEmail || identifier}</div>
              </div>
              <p className="sp-activation-desc" style={{ marginTop: 12 }}>
                Pour vérifier vos informations et activer votre compte, un message contenant votre lien de confirmation a été expédié à :
              </p>
              <div className="sp-activation-email-pill">
                {registeredEmail || identifier}
              </div>
              <p className="sp-activation-note">
                🔒 <b>Validation obligatoire :</b> L'accès reste bloqué tant que vous n'avez pas cliqué sur le lien de confirmation reçu dans votre boîte e-mail. Dès validation, votre boutique s'ouvrira totalement vierge (0 article, 0 FCFA de vente) : vous pourrez alors enregistrer vos premiers produits et vos chiffres s'afficheront en temps réel.
              </p>
            </div>

            {error && (
              <div className="sp-alert sp-alert-error" style={{ margin: '0 0 1rem' }}>
                <span className="sp-alert-icon">⚠️</span>
                <span>{error}</span>
              </div>
            )}
            {successMsg && (
              <div className="sp-alert sp-alert-success" style={{ margin: '0 0 1rem' }}>
                <span className="sp-alert-icon">✓</span>
                <span>{successMsg}</span>
              </div>
            )}

            <button
              type="button"
              className="sp-btn-primary"
              onClick={() => {
                setIdentifier(registeredEmail || identifier);
                switchMode('login');
                setSuccessMsg('Une fois le lien e-mail cliqué, saisissez votre mot de passe pour vous connecter.');
              }}
            >
              <span>Se connecter à mon compte</span>
            </button>

            <div className="sp-switch-box" style={{ marginTop: '1.25rem' }}>
              <span>Vous n'avez pas reçu l'e-mail ? </span>
              <button
                type="button"
                className="sp-link-action"
                onClick={handleResendActivation}
              >
                Renvoyer le lien
              </button>
            </div>
          </div>
        )}

        {/* ══════════════════════════════════════════════════
            MODE 4 : MOT DE PASSE OUBLIÉ
            ══════════════════════════════════════════════════ */}
        {mode === 'reset' && (
          <form className="sp-form" onSubmit={handleReset}>
            <button
              type="button"
              className="sp-back-link"
              onClick={() => switchMode('login')}
            >
              ← Retour à la connexion
            </button>

            <h2 className="sp-section-heading">Réinitialisation</h2>
            <p className="sp-section-sub">Entrez votre e-mail pour recevoir un lien sécurisé</p>

            {error && (
              <div className="sp-alert sp-alert-error">
                <span className="sp-alert-icon">⚠️</span>
                <span>{error}</span>
              </div>
            )}
            {successMsg && (
              <div className="sp-alert sp-alert-success">
                <span className="sp-alert-icon">✓</span>
                <span>{successMsg}</span>
              </div>
            )}

            <div className="sp-input-group">
              <span className="sp-input-icon">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <rect width="20" height="16" x="2" y="4" rx="3"/>
                  <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>
                </svg>
              </span>
              <input
                type="email"
                className="sp-neu-input"
                placeholder="Votre e-mail professionnel"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                required
              />
            </div>

            <button type="submit" className="sp-btn-primary" disabled={loading}>
              {loading ? <span className="sp-btn-spinner" /> : <span>Envoyer le lien</span>}
            </button>

            <div className="sp-switch-box">
              <button
                type="button"
                className="sp-link-action"
                onClick={() => switchMode('login')}
              >
                Revenir à la page de connexion
              </button>
            </div>
          </form>
        )}

        {/* ══════════════════════════════════════════════════
            MODE 5 : NOUVEAU MOT DE PASSE (RÉCUPÉRATION)
            ══════════════════════════════════════════════════ */}
        {mode === 'new_password' && (
          <form className="sp-form" onSubmit={handleUpdatePassword}>
            <h2 className="sp-section-heading">Nouveau mot de passe</h2>
            <p className="sp-section-sub">Choisissez un nouveau mot de passe sécurisé pour votre compte</p>

            {error && (
              <div className="sp-alert sp-alert-error">
                <span className="sp-alert-icon">⚠️</span>
                <span>{error}</span>
              </div>
            )}
            {successMsg && (
              <div className="sp-alert sp-alert-success">
                <span className="sp-alert-icon">✓</span>
                <span>{successMsg}</span>
              </div>
            )}

            <div className="sp-input-group">
              <span className="sp-input-icon">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <rect width="18" height="11" x="3" y="11" rx="2" ry="2"/>
                  <path d="M7 11V7a5 5 0 0 1 10 0v4"/>
                </svg>
              </span>
              <input
                type={showPassword ? 'text' : 'password'}
                className="sp-neu-input sp-input-pwd"
                placeholder="Nouveau mot de passe (min. 8 caractères)"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                autoComplete="new-password"
              />
              <button
                type="button"
                className="sp-eye-toggle"
                onClick={() => setShowPassword(!showPassword)}
                aria-label="Afficher / masquer le mot de passe"
              >
                <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/>
                  <circle cx="12" cy="12" r="3"/>
                </svg>
              </button>
            </div>

            <div className="sp-input-group">
              <span className="sp-input-icon">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <rect width="18" height="11" x="3" y="11" rx="2" ry="2"/>
                  <path d="M7 11V7a5 5 0 0 1 10 0v4"/>
                </svg>
              </span>
              <input
                type={showPassword ? 'text' : 'password'}
                className="sp-neu-input sp-input-pwd"
                placeholder="Confirmer le nouveau mot de passe"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
                autoComplete="new-password"
              />
            </div>

            <button type="submit" className="sp-btn-primary" disabled={loading}>
              {loading ? <span className="sp-btn-spinner" /> : <span>Enregistrer le mot de passe</span>}
            </button>
          </form>
        )}

        {/* ══════════════════════════════════════════════════
            MODE 6 : CRÉATION D'ENTREPRISE (APRÈS CONNEXION GOOGLE)
            ══════════════════════════════════════════════════ */}
        {mode === 'create_company' && (
          <form className="sp-form" onSubmit={handleCreateCompany}>
            <h2 className="sp-section-heading">Créer mon entreprise</h2>
            <p className="sp-section-sub">
              {session?.user?.email
                ? `Connecté avec ${session.user.email}. Renseignez votre entreprise pour accéder à StockPilot.`
                : "Renseignez le nom de votre entreprise pour accéder à l'application."}
            </p>

            {error && (
              <div className="sp-alert sp-alert-error">
                <span className="sp-alert-icon">⚠️</span>
                <span>{error}</span>
              </div>
            )}
            {successMsg && (
              <div className="sp-alert sp-alert-success">
                <span className="sp-alert-icon">✓</span>
                <span>{successMsg}</span>
              </div>
            )}

            {/* Nom de l'entreprise */}
            <div className="sp-input-group">
              <span className="sp-input-icon">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>
                  <polyline points="9 22 9 12 15 12 15 22"/>
                </svg>
              </span>
              <input
                type="text"
                className="sp-neu-input"
                placeholder="Nom de votre entreprise"
                value={companyName}
                onChange={(e) => setCompanyName(e.target.value)}
                autoFocus
                required
              />
            </div>

            {/* Nom complet */}
            <div className="sp-input-group">
              <span className="sp-input-icon">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/>
                  <circle cx="12" cy="7" r="4"/>
                </svg>
              </span>
              <input
                type="text"
                className="sp-neu-input"
                placeholder="Nom complet"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
              />
            </div>

            {/* Numéro WhatsApp / Téléphone (optionnel) */}
            <div className="sp-input-group">
              <span className="sp-input-icon">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>
                </svg>
              </span>
              <input
                type="tel"
                className="sp-neu-input"
                placeholder="Numéro WhatsApp ou Téléphone (optionnel)"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </div>

            <button type="submit" className="sp-btn-primary" disabled={loading}>
              {loading ? <span className="sp-btn-spinner" /> : <span>Créer mon entreprise et continuer</span>}
            </button>

            <div className="sp-switch-box">
              <span>Mauvais compte ? </span>
              <button
                type="button"
                className="sp-link-action"
                onClick={async () => {
                  if (onSignOut) {
                    await onSignOut();
                  } else {
                    await supabase.auth.signOut();
                  }
                }}
              >
                Se déconnecter
              </button>
            </div>
          </form>
        )}

      </div>
      <PwaInstallModal
        mode={guideMode}
        isInAppBrowser={isInAppBrowser}
        onClose={closeGuide}
      />
    </div>
  );
}
