import { useState, useEffect, useCallback } from 'react';

/**
 * Hook centralisé pour gérer l'installation de la Progressive Web App (PWA)
 * sur Android (via beforeinstallprompt) et iOS (via guide Safari).
 */
export function usePwaInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [isInstalled, setIsInstalled] = useState(() => {
    try {
      return (
        window.matchMedia('(display-mode: standalone)').matches ||
        window.navigator.standalone === true
      );
    } catch {
      return false;
    }
  });
  const [showIosGuide, setShowIosGuide] = useState(false);
  const [showManualGuide, setShowManualGuide] = useState(false);

  const isIos = (() => {
    try {
      return /iphone|ipad|ipod/i.test(window.navigator.userAgent);
    } catch {
      return false;
    }
  })();

  useEffect(() => {
    const handleBeforeInstallPrompt = (event) => {
      event.preventDefault();
      setDeferredPrompt(event);
    };

    const handleAppInstalled = () => {
      setDeferredPrompt(null);
      setIsInstalled(true);
      setShowIosGuide(false);
      setShowManualGuide(false);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const triggerInstall = useCallback(async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice?.outcome === 'accepted') {
        setDeferredPrompt(null);
        setIsInstalled(true);
        return 'accepted';
      }
      return 'dismissed';
    }

    if (isIos) {
      setShowIosGuide((prev) => !prev);
      return 'ios_guide';
    }

    setShowManualGuide((prev) => !prev);
    return 'manual_guide';
  }, [deferredPrompt, isIos]);

  return {
    canNativeInstall: Boolean(deferredPrompt),
    isInstalled,
    isIos,
    showIosGuide,
    showManualGuide,
    triggerInstall
  };
}
