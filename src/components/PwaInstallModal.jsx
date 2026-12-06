import React, { useState } from 'react';

/**
 * Fenêtre modale claire expliquant l'installation mobile directe sans App Store / Play Store.
 * Sur iOS (iPhone/iPad), Apple impose d'utiliser le menu Partager -> Sur l'écran d'accueil dans Safari.
 */
export default function PwaInstallModal({ mode, isInAppBrowser, onClose }) {
  const [copied, setCopied] = useState(false);

  if (!mode) return null;

  const isIos = mode === 'ios';
  const currentUrl = typeof window !== 'undefined' ? window.location.origin : '';

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(currentUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Installer StockPilot sur votre téléphone"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        background: 'rgba(15, 23, 42, 0.62)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: 400,
          background: '#ffffff',
          color: '#0f172a',
          borderRadius: 22,
          padding: '22px 20px',
          boxShadow: '0 24px 60px rgba(0,0,0,0.28)',
          fontFamily: 'Inter, system-ui, sans-serif'
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span
              style={{
                width: 38,
                height: 38,
                borderRadius: 10,
                background: 'linear-gradient(135deg, #054a29, #0bb35f)',
                color: '#fff',
                display: 'grid',
                placeItems: 'center',
                fontSize: 18,
                fontWeight: 800
              }}
            >
              📱
            </span>
            <div>
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>
                {isIos ? 'Installer sur iPhone / iPad' : 'Installer StockPilot'}
              </h3>
              <p style={{ margin: 0, fontSize: 12, color: '#64748b' }}>
                Sans App Store ni Play Store
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            style={{
              background: '#f1f5f9',
              border: 'none',
              width: 32,
              height: 32,
              borderRadius: '50%',
              cursor: 'pointer',
              fontSize: 16,
              fontWeight: 700,
              color: '#334155'
            }}
          >
            ✕
          </button>
        </div>

        {isIos ? (
          <div style={{ fontSize: 13.5, lineHeight: 1.5, color: '#1e293b' }}>
            <p style={{ margin: '0 0 12px', color: '#475569', fontSize: 12.5 }}>
              Sur iPhone, Apple ne permet pas aux sites d'installer l'application en un clic automatique. Suivez ces 3 gestes simples :
            </p>

            {isInAppBrowser && (
              <div
                style={{
                  background: '#fef3c7',
                  border: '1px solid #f59e0b',
                  color: '#92400e',
                  borderRadius: 12,
                  padding: '10px 12px',
                  fontSize: 12.5,
                  marginBottom: 12
                }}
              >
                <b>Attention :</b> Vous n'êtes pas dans Safari. Copiez le lien ci-dessous puis ouvrez-le dans <b>Safari</b> pour voir « Sur l'écran d'accueil ».
              </div>
            )}

            <ol style={{ margin: '0 0 14px', paddingLeft: 18, display: 'grid', gap: 8 }}>
              <li>
                Ouvrez le site dans <b>Safari</b> (l'icône boussole bleue sur iPhone).
              </li>
              <li>
                Appuyez sur le bouton <b>Partager ↑</b> (le carré avec une flèche vers le haut en bas de l'écran).
              </li>
              <li>
                Faites défiler vers le bas, touchez <b>« Sur l'écran d'accueil »</b>, puis appuyez sur <b>Ajouter</b>.
              </li>
            </ol>
          </div>
        ) : (
          <div style={{ fontSize: 13.5, lineHeight: 1.5, color: '#1e293b' }}>
            <ol style={{ margin: '0 0 14px', paddingLeft: 18, display: 'grid', gap: 8 }}>
              <li>
                Ouvrez cette page dans <b>Google Chrome</b> (évitez le navigateur intégré de WhatsApp ou Facebook).
              </li>
              <li>
                Appuyez sur le menu <b>⋮</b> (3 points en haut à droite).
              </li>
              <li>
                Sélectionnez <b>« Installer l'application »</b> ou <b>« Ajouter à l'écran d'accueil »</b>.
              </li>
            </ol>
          </div>
        )}

        <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
          <button
            type="button"
            onClick={handleCopyUrl}
            style={{
              flex: 1,
              background: '#ecfdf5',
              color: '#047857',
              border: '1px solid #a7f3d0',
              borderRadius: 12,
              padding: '11px 12px',
              fontSize: 13,
              fontWeight: 700,
              cursor: 'pointer'
            }}
          >
            {copied ? '✓ Lien copié !' : 'Copier le lien du site'}
          </button>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: '#059669',
              color: '#fff',
              border: 'none',
              borderRadius: 12,
              padding: '11px 18px',
              fontSize: 13,
              fontWeight: 700,
              cursor: 'pointer'
            }}
          >
            Compris
          </button>
        </div>
      </div>
    </div>
  );
}
