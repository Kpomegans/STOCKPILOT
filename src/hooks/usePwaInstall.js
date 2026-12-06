import { useState, useEffect, useCallback } from 'react';

/**
 * Hook centralisé pour gérer l'installation de la Progressive Web App (PWA)
 * sur Android (via beforeinstallprompt) et iOS (via fenêtre d'instructions Safari).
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
  const [guideMode, setGuideMode] = useState(null); // null | 'ios' | 'android_manual'

  const isIos = (() => {
    try {
      const ua = window.navigator.userAgent || '';
      const iPadOs =
        window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1;
      return /iphone|ipad|ipod/i.test(ua) || iPadOs;
    } catch {
      return false;
    }
  })();

  const isInAppBrowser = (() => {
    try {
      const ua = window.navigator.userAgent || '';
      return /WhatsApp|FBAN|FBAV|Instagram|Line|MicroMessenger|Snapchat|CriOS/i.test(ua);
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
      setGuideMode(null);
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
        setGuideMode(null);
        return 'accepted';
      }
      return 'dismissed';
    }

    if (isIos) {
      setGuideMode('ios');
      return 'ios_guide';
    }

    setGuideMode('android_manual');
    return 'manual_guide';
  }, [deferredPrompt, isIos]);

  const closeGuide = useCallback(() => {
    setGuideMode(null);
  }, []);

  return {
    canNativeInstall: Boolean(deferredPrompt),
    isInstalled,
    isIos,
    isInAppBrowser,
    guideMode,
    triggerInstall,
    closeGuide
  };
}
