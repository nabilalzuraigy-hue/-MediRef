import { useCallback, useEffect, useRef, useState } from 'react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export type PWAInstallStatus =
  | 'idle'
  | 'installing'
  | 'manual_guide'
  | 'installed';

const INSTALLED_STORAGE_KEY = 'mediref_app_installed_v1';

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isStandalone, setIsStandalone] = useState<boolean>(false);
  const [hasCompletedInstall, setHasCompletedInstall] = useState<boolean>(() => {
    try {
      return localStorage.getItem(INSTALLED_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [isIOS, setIsIOS] = useState<boolean>(false);
  const [installStatus, setInstallStatus] = useState<PWAInstallStatus>('idle');
  const [showSuccessModal, setShowSuccessModal] = useState<boolean>(false);

  const installTimerRef = useRef<number | null>(null);
  const deferredPromptRef = useRef<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    const checkStandalone = () => {
      const standaloneMatch =
        window.matchMedia('(display-mode: standalone)').matches ||
        (window.navigator as unknown as { standalone?: boolean }).standalone ===
          true;
      setIsStandalone(standaloneMatch);
    };

    checkStandalone();

    const userAgent = window.navigator.userAgent.toLowerCase();
    const isIOSDevice =
      /iphone|ipad|ipod/.test(userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    setIsIOS(isIOSDevice);

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      const promptEvent = e as BeforeInstallPromptEvent;
      deferredPromptRef.current = promptEvent;
      setDeferredPrompt(promptEvent);
    };

    const handleAppInstalled = () => {
      if (installTimerRef.current !== null) {
        window.clearTimeout(installTimerRef.current);
        installTimerRef.current = null;
      }
      deferredPromptRef.current = null;
      setDeferredPrompt(null);
      setHasCompletedInstall(true);
      setInstallStatus('installed');
      setShowSuccessModal(true);
      try {
        localStorage.setItem(INSTALLED_STORAGE_KEY, '1');
      } catch {
        // Ignore storage errors
      }
    };

    const mediaQuery = window.matchMedia('(display-mode: standalone)');
    const handleDisplayChange = () => checkStandalone();

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    mediaQuery.addEventListener?.('change', handleDisplayChange);

    return () => {
      window.removeEventListener(
        'beforeinstallprompt',
        handleBeforeInstallPrompt
      );
      window.removeEventListener('appinstalled', handleAppInstalled);
      mediaQuery.removeEventListener?.('change', handleDisplayChange);
      if (installTimerRef.current !== null) {
        window.clearTimeout(installTimerRef.current);
      }
    };
  }, []);

  const markInstallComplete = useCallback(() => {
    if (installTimerRef.current !== null) {
      window.clearTimeout(installTimerRef.current);
      installTimerRef.current = null;
    }
    setHasCompletedInstall(true);
    setInstallStatus('installed');
    setShowSuccessModal(true);
    try {
      localStorage.setItem(INSTALLED_STORAGE_KEY, '1');
    } catch {
      // Ignore storage errors
    }
  }, []);

  const install = useCallback(async () => {
    const promptEvent = deferredPromptRef.current;

    if (promptEvent) {
      setInstallStatus('installing');
      try {
        await promptEvent.prompt();
        const { outcome } = await promptEvent.userChoice;
        if (outcome === 'accepted') {
          deferredPromptRef.current = null;
          setDeferredPrompt(null);
          installTimerRef.current = window.setTimeout(() => {
            markInstallComplete();
          }, 1800);
          return true;
        } else {
          setInstallStatus('idle');
          return false;
        }
      } catch {
        setInstallStatus('manual_guide');
        return false;
      }
    }

    // Fallback when native prompt isn't exposed (iOS Safari or restricted iframe)
    setInstallStatus('installing');
    installTimerRef.current = window.setTimeout(() => {
      setInstallStatus('manual_guide');
    }, 650);
    return false;
  }, [markInstallComplete]);

  const closeManualGuide = useCallback(() => {
    setInstallStatus('idle');
  }, []);

  const closeSuccessModal = useCallback(() => {
    setShowSuccessModal(false);
    setInstallStatus('installed');
  }, []);

  return {
    isInstallable: !!deferredPrompt,
    isInstalled: isStandalone,
    hasCompletedInstall,
    isIOS,
    installStatus,
    showSuccessModal,
    install,
    markInstallComplete,
    closeManualGuide,
    closeSuccessModal,
  };
}
