import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App.jsx';
import AdminConsoleApp from './components/admin/AdminConsoleApp.jsx';
import { initPostHog } from './lib/posthog.js';
import './index.css';

// Initialisation sécurisée de PostHog (si VITE_POSTHOG_PROJECT_TOKEN est défini)
initPostHog();

// Filet de sécurité anti-écran blanc (mobile iOS/Android & desktop)
class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage: error && error.message ? String(error.message) : 'Erreur inattendue'
    };
  }

  componentDidCatch(error) {
    console.error('Erreur critique StockPilot :', error);
  }

  handleHardReload = async () => {
    try {
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister()));
      }
    } catch {
      // Ignorer les erreurs de nettoyage en navigation privée
    }
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            minHeight: '100vh',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 24,
            background: '#EEF2FC',
            color: '#17213D',
            textAlign: 'center',
            fontFamily: 'system-ui, -apple-system, sans-serif'
          }}
        >
          <div
            style={{
              maxWidth: 380,
              width: '100%',
              background: '#FFFFFF',
              borderRadius: 20,
              padding: 24,
              boxShadow: '0 8px 24px rgba(23, 33, 61, 0.08)'
            }}
          >
            <h1 style={{ fontSize: 18, fontWeight: 700, marginBottom: 8 }}>
              StockPilot doit être rechargé
            </h1>
            <p style={{ fontSize: 13, color: '#667085', marginBottom: 16 }}>
              Une version obsolète ou une erreur d&apos;affichage a été détectée.
            </p>
            <p
              style={{
                fontSize: 11,
                color: '#B91C1C',
                background: '#FEE2E2',
                borderRadius: 10,
                padding: '8px 10px',
                marginBottom: 18,
                wordBreak: 'break-word'
              }}
            >
              {this.state.errorMessage}
            </p>
            <button
              type="button"
              onClick={this.handleHardReload}
              style={{
                width: '100%',
                minHeight: 46,
                borderRadius: 12,
                background: '#1717F5',
                color: '#FFFFFF',
                fontWeight: 600,
                fontSize: 14,
                border: 'none',
                cursor: 'pointer'
              }}
            >
              Recharger et vider le cache
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

// Enregistrement et mise à jour forcée du Service Worker PWA (mobile Android / iOS)
if ('serviceWorker' in navigator) {
  let reloadingForSw = false;

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloadingForSw) return;
    try {
      if (sessionStorage.getItem('sp-sw-reloaded') === 'v23') return;
      sessionStorage.setItem('sp-sw-reloaded', 'v23');
    } catch {
      // Ignore en navigation privée
    }
    reloadingForSw = true;
    window.location.reload();
  });

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('/sw.js', { updateViaCache: 'none' })
      .then((registration) => {
        registration.update().catch(() => undefined);
      })
      .catch((err) => {
        console.warn('Échec enregistrement Service Worker PWA :', err);
      });
  });
}

const isAdminRoute =
  typeof window !== 'undefined' &&
  (window.location.pathname === '/admin' || window.location.pathname.startsWith('/admin/'));

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <AppErrorBoundary>
      {isAdminRoute ? <AdminConsoleApp /> : <App />}
    </AppErrorBoundary>
  </React.StrictMode>
);
