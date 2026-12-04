import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { Download, MoreVertical, PlusSquare, Share } from 'lucide-react';
import { BottomSheet } from '../components/BottomSheet';
import { InstallGateModal } from '../components/InstallGateModal';
import { PlusLimitModal } from '../components/PlusLimitModal';
import { RobVoxLogo } from '../components/RobVoxLogo';
import { useI18n } from './I18nContext';
import {
  clearCapturedInstallPrompt,
  getCapturedInstallPrompt,
  subscribeCapturedInstallPrompt,
  type BeforeInstallPromptEvent,
} from '../services/pwa';
import {
  INSTALL_DISMISS_STORAGE_KEY,
  computeDismissUntilTimestamp,
  detectInstallPlatform,
  isRunningStandalone,
  parseDismissedUntil,
  resolveInstallClickAction,
  shouldShowInstallBanner,
  type InstallPlatform,
} from '../utils/installPrompt';
import {
  BROWSER_IMPORTS_STORAGE_KEY,
  INSTALLED_IMPORTS_STORAGE_KEY,
  PLAN_STATUS_STORAGE_KEY,
  evaluateImportAccess,
  evaluatePlusVoiceAccess,
  getInstalledFreeUsage,
  parseImportCounter,
  parsePlanStatus,
  type ImportAccessEvaluation,
  type InstalledFreeUsageInfo,
  type PlanStatus,
  type PlusVoiceAccessEvaluation,
} from '../utils/planLimits';

type GuideKind = 'ios-guide' | 'browser-guide' | null;

interface AppInstallContextValue {
  isInstalled: boolean;
  hasNativePrompt: boolean;
  platform: InstallPlatform;
  planStatus: PlanStatus;
  plusVoiceAccess: PlusVoiceAccessEvaluation;
  shouldShowBanner: boolean;
  isPrompting: boolean;
  browserImportsCount: number;
  installedImportsCount: number;
  freeUsage: InstalledFreeUsageInfo;
  installGateOpen: boolean;
  plusLimitOpen: boolean;
  openInstallGate: () => void;
  closeInstallGate: () => void;
  openPlusLimitModal: () => void;
  closePlusLimitModal: () => void;
  checkImportAccess: (incomingFileCount?: number) => ImportAccessEvaluation;
  recordSuccessfulImport: (importedCount?: number) => void;
  triggerInstall: () => Promise<boolean>;
  dismissBanner: () => void;
}

const AppInstallContext = createContext<AppInstallContextValue | null>(null);

function readInitialStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const matchMediaStandalone =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(display-mode: standalone)').matches;
  const navigatorStandalone =
    (window.navigator as unknown as { standalone?: boolean }).standalone === true;
  return isRunningStandalone({
    matchMediaStandalone,
    navigatorStandalone,
    referrer: typeof document !== 'undefined' ? document.referrer : '',
  });
}

function readInitialPlatform(): InstallPlatform {
  if (typeof window === 'undefined') return 'desktop';
  return detectInstallPlatform(
    window.navigator.userAgent || '',
    window.navigator.maxTouchPoints || 0
  );
}

function readStoredDismissedUntil(): number | null {
  if (typeof window === 'undefined') return null;
  try {
    return parseDismissedUntil(window.localStorage.getItem(INSTALL_DISMISS_STORAGE_KEY));
  } catch {
    return null;
  }
}

function readStoredCounter(key: string): number {
  if (typeof window === 'undefined') return 0;
  try {
    return parseImportCounter(window.localStorage.getItem(key));
  } catch {
    return 0;
  }
}

function readStoredPlanStatus(): PlanStatus {
  if (typeof window === 'undefined') return 'free';
  try {
    return parsePlanStatus(window.localStorage.getItem(PLAN_STATUS_STORAGE_KEY));
  } catch {
    return 'free';
  }
}

interface AppInstallProviderProps {
  children: ReactNode;
  hasValidConsent?: boolean;
  onRequestInstallConsent?: () => Promise<boolean>;
  onAppInstalled?: () => void;
}

export function AppInstallProvider({
  children,
  hasValidConsent = true,
  onRequestInstallConsent,
  onAppInstalled,
}: AppInstallProviderProps) {
  const { t } = useI18n();
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(() =>
    getCapturedInstallPrompt()
  );
  const [isInstalled, setIsInstalled] = useState<boolean>(() => readInitialStandalone());
  const [platform] = useState<InstallPlatform>(() => readInitialPlatform());
  const [planStatus] = useState<PlanStatus>(() => readStoredPlanStatus());
  const [dismissedUntilMs, setDismissedUntilMs] = useState<number | null>(() =>
    readStoredDismissedUntil()
  );
  const [browserImportsCount, setBrowserImportsCount] = useState<number>(() =>
    readStoredCounter(BROWSER_IMPORTS_STORAGE_KEY)
  );
  const [installedImportsCount, setInstalledImportsCount] = useState<number>(() =>
    readStoredCounter(INSTALLED_IMPORTS_STORAGE_KEY)
  );
  const [installGateOpen, setInstallGateOpen] = useState(false);
  const [plusLimitOpen, setPlusLimitOpen] = useState(false);
  const [isPrompting, setIsPrompting] = useState(false);
  const [activeGuide, setActiveGuide] = useState<GuideKind>(null);

  useEffect(() => {
    setIsInstalled(readInitialStandalone());
    setDeferredPrompt(getCapturedInstallPrompt());

    const unsubscribe = subscribeCapturedInstallPrompt((evt) => {
      setDeferredPrompt(evt);
    });

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      setActiveGuide(null);
      setInstallGateOpen(false);
      clearCapturedInstallPrompt();
      onAppInstalled?.();
    };

    const standaloneQuery =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(display-mode: standalone)')
        : null;
    const handleDisplayModeChange = (e: MediaQueryListEvent) => {
      if (e.matches) {
        setIsInstalled(true);
        setActiveGuide(null);
        setInstallGateOpen(false);
        onAppInstalled?.();
      }
    };

    window.addEventListener('appinstalled', handleAppInstalled);
    if (standaloneQuery && typeof standaloneQuery.addEventListener === 'function') {
      standaloneQuery.addEventListener('change', handleDisplayModeChange);
    }

    return () => {
      unsubscribe();
      window.removeEventListener('appinstalled', handleAppInstalled);
      if (standaloneQuery && typeof standaloneQuery.removeEventListener === 'function') {
        standaloneQuery.removeEventListener('change', handleDisplayModeChange);
      }
    };
  }, [onAppInstalled]);

  const dismissBanner = useCallback(() => {
    const until = computeDismissUntilTimestamp(Date.now());
    setDismissedUntilMs(until);
    try {
      window.localStorage.setItem(INSTALL_DISMISS_STORAGE_KEY, String(until));
    } catch {
      // Ignore storage quota or private-mode restrictions
    }
  }, []);

  const openInstallGate = useCallback(() => {
    if (isInstalled) return;
    setActiveGuide(null);
    setPlusLimitOpen(false);
    setInstallGateOpen(true);
  }, [isInstalled]);

  const closeInstallGate = useCallback(() => {
    setInstallGateOpen(false);
  }, []);

  const openPlusLimitModal = useCallback(() => {
    setActiveGuide(null);
    setInstallGateOpen(false);
    setPlusLimitOpen(true);
  }, []);

  const closePlusLimitModal = useCallback(() => {
    setPlusLimitOpen(false);
  }, []);

  const checkImportAccess = useCallback(
    (incomingFileCount = 1): ImportAccessEvaluation =>
      evaluateImportAccess({
        planStatus,
        isInstalled,
        browserImportsCount,
        installedImportsCount,
        incomingFileCount,
      }),
    [browserImportsCount, installedImportsCount, isInstalled, planStatus]
  );

  const recordSuccessfulImport = useCallback(
    (importedCount = 1) => {
      if (planStatus === 'pro' || importedCount <= 0) return;

      if (isInstalled) {
        setInstalledImportsCount((prev) => {
          const next = prev + importedCount;
          try {
            window.localStorage.setItem(INSTALLED_IMPORTS_STORAGE_KEY, String(next));
          } catch {
            // Ignore storage restrictions
          }
          return next;
        });
      } else {
        setBrowserImportsCount((prev) => {
          const next = prev + importedCount;
          try {
            window.localStorage.setItem(BROWSER_IMPORTS_STORAGE_KEY, String(next));
          } catch {
            // Ignore storage restrictions
          }
          return next;
        });
      }
    },
    [isInstalled, planStatus]
  );

  const triggerInstallForGate = useCallback(async (): Promise<
    'accepted' | 'dismissed' | 'ios-guide' | 'browser-guide'
  > => {
    if (isInstalled) {
      setInstallGateOpen(false);
      return 'accepted';
    }

    if (!hasValidConsent && onRequestInstallConsent) {
      const confirmed = await onRequestInstallConsent();
      if (!confirmed) return 'dismissed';
    }

    const currentPrompt = deferredPrompt ?? getCapturedInstallPrompt();
    const action = resolveInstallClickAction({
      hasDeferredPrompt: Boolean(currentPrompt),
      platform,
    });

    if (action === 'native-prompt' && currentPrompt) {
      setIsPrompting(true);
      try {
        await currentPrompt.prompt();
        const choice = await currentPrompt.userChoice;
        clearCapturedInstallPrompt();
        setDeferredPrompt(null);
        if (choice.outcome === 'accepted') {
          setIsInstalled(true);
          setInstallGateOpen(false);
          onAppInstalled?.();
          return 'accepted';
        }
        return 'dismissed';
      } catch {
        return platform === 'ios-safari' ? 'ios-guide' : 'browser-guide';
      } finally {
        setIsPrompting(false);
      }
    }

    return action === 'ios-guide' ? 'ios-guide' : 'browser-guide';
  }, [deferredPrompt, hasValidConsent, isInstalled, onAppInstalled, onRequestInstallConsent, platform]);

  const triggerInstall = useCallback(async (): Promise<boolean> => {
    if (isInstalled) return true;

    if (!hasValidConsent && onRequestInstallConsent) {
      const confirmed = await onRequestInstallConsent();
      if (!confirmed) return false;
    }

    const currentPrompt = deferredPrompt ?? getCapturedInstallPrompt();
    const action = resolveInstallClickAction({
      hasDeferredPrompt: Boolean(currentPrompt),
      platform,
    });

    if (action === 'native-prompt' && currentPrompt) {
      setIsPrompting(true);
      try {
        await currentPrompt.prompt();
        const choice = await currentPrompt.userChoice;
        clearCapturedInstallPrompt();
        setDeferredPrompt(null);
        if (choice.outcome === 'accepted') {
          setIsInstalled(true);
          setInstallGateOpen(false);
          onAppInstalled?.();
          return true;
        }
        return false;
      } catch {
        setActiveGuide(platform === 'ios-safari' ? 'ios-guide' : 'browser-guide');
        return false;
      } finally {
        setIsPrompting(false);
      }
    }

    setActiveGuide(action === 'ios-guide' ? 'ios-guide' : 'browser-guide');
    return false;
  }, [deferredPrompt, hasValidConsent, isInstalled, onAppInstalled, onRequestInstallConsent, platform]);

  const shouldShowBanner = useMemo(
    () =>
      shouldShowInstallBanner({
        isInstalled,
        dismissedUntilMs,
        nowMs: Date.now(),
      }),
    [dismissedUntilMs, isInstalled]
  );

  const freeUsage = useMemo(
    () =>
      getInstalledFreeUsage({
        planStatus,
        isInstalled,
        installedImportsCount,
      }),
    [installedImportsCount, isInstalled, planStatus]
  );

  const plusVoiceAccess = useMemo(
    () => evaluatePlusVoiceAccess({ planStatus }),
    [planStatus]
  );

  const value = useMemo<AppInstallContextValue>(
    () => ({
      isInstalled,
      hasNativePrompt: Boolean(deferredPrompt),
      platform,
      planStatus,
      plusVoiceAccess,
      shouldShowBanner,
      isPrompting,
      browserImportsCount,
      installedImportsCount,
      freeUsage,
      installGateOpen,
      plusLimitOpen,
      openInstallGate,
      closeInstallGate,
      openPlusLimitModal,
      closePlusLimitModal,
      checkImportAccess,
      recordSuccessfulImport,
      triggerInstall,
      dismissBanner,
    }),
    [
      browserImportsCount,
      checkImportAccess,
      closeInstallGate,
      closePlusLimitModal,
      deferredPrompt,
      dismissBanner,
      freeUsage,
      installGateOpen,
      installedImportsCount,
      isInstalled,
      isPrompting,
      openInstallGate,
      openPlusLimitModal,
      planStatus,
      platform,
      plusLimitOpen,
      plusVoiceAccess,
      recordSuccessfulImport,
      shouldShowBanner,
      triggerInstall,
    ]
  );

  return (
    <AppInstallContext.Provider value={value}>
      {children}

      {/* Stage 1 -> Stage 2: Mandatory Install Modal for 2nd+ PDF imports in browser */}
      <InstallGateModal
        open={installGateOpen && !isInstalled}
        platform={platform}
        isPrompting={isPrompting}
        onClose={closeInstallGate}
        onInstallClick={triggerInstallForGate}
      />

      {/* Stage 3: Free Limit Reached Modal (6th+ PDF in installed app, future RobVox Plus) */}
      <PlusLimitModal open={plusLimitOpen} onClose={closePlusLimitModal} />

      {/* Friendly Guided Install Sheet (for InstallBanner / Settings shortcuts) */}
      <BottomSheet
        open={activeGuide !== null && !isInstalled}
        onClose={() => setActiveGuide(null)}
        title={
          activeGuide === 'ios-guide'
            ? t('installGuideTitleIos')
            : t('installGuideTitleBrowser')
        }
        subtitle={t('installGuideSubtitle')}
        maxWidthClass="md:max-w-md"
      >
        <div
          className="space-y-4"
          data-testid="install-guide-modal"
          data-guide-kind={activeGuide ?? ''}
        >
          {/* Branded mini header */}
          <div className="flex items-center gap-3.5 p-3.5 rounded-2xl rv-brand-surface">
            <RobVoxLogo size={46} className="shrink-0 rounded-xl shadow-md" />
            <div className="min-w-0">
              <p className="text-sm font-bold rv-brand-text-gradient">RobVox</p>
              <p className="text-xs text-[#D1D5DB] leading-snug">
                {t('installGuideBannerDesc')}
              </p>
            </div>
          </div>

          {activeGuide === 'ios-guide' ? (
            <ol className="space-y-2.5">
              <li className="flex items-start gap-3 p-3.5 rounded-2xl bg-rv-surface border border-rv-border">
                <span className="w-9 h-9 rounded-xl bg-rv-accent-soft text-rv-accent flex items-center justify-center shrink-0">
                  <Share className="w-4 h-4" aria-hidden="true" />
                </span>
                <p className="text-sm text-rv-text leading-relaxed pt-1">
                  <strong className="font-semibold">1.</strong> {t('installGuideIosStep1')}
                </p>
              </li>
              <li className="flex items-start gap-3 p-3.5 rounded-2xl bg-rv-surface border border-rv-border">
                <span className="w-9 h-9 rounded-xl bg-rv-accent-soft text-rv-accent flex items-center justify-center shrink-0">
                  <PlusSquare className="w-4 h-4" aria-hidden="true" />
                </span>
                <p className="text-sm text-rv-text leading-relaxed pt-1">
                  <strong className="font-semibold">2.</strong> {t('installGuideIosStep2')}
                </p>
              </li>
            </ol>
          ) : (
            <ol className="space-y-2.5">
              <li className="flex items-start gap-3 p-3.5 rounded-2xl bg-rv-surface border border-rv-border">
                <span className="w-9 h-9 rounded-xl bg-rv-accent-soft text-rv-accent flex items-center justify-center shrink-0">
                  <MoreVertical className="w-4 h-4" aria-hidden="true" />
                </span>
                <p className="text-sm text-rv-text leading-relaxed pt-1">
                  <strong className="font-semibold">1.</strong> {t('installGuideBrowserStep1')}
                </p>
              </li>
              <li className="flex items-start gap-3 p-3.5 rounded-2xl bg-rv-surface border border-rv-border">
                <span className="w-9 h-9 rounded-xl bg-rv-accent-soft text-rv-accent flex items-center justify-center shrink-0">
                  <Download className="w-4 h-4" aria-hidden="true" />
                </span>
                <p className="text-sm text-rv-text leading-relaxed pt-1">
                  <strong className="font-semibold">2.</strong> {t('installGuideBrowserStep2')}
                </p>
              </li>
            </ol>
          )}

          <p className="text-xs text-rv-muted leading-relaxed">
            {t('installGuideFooter')}
          </p>

          <button
            type="button"
            onClick={() => setActiveGuide(null)}
            data-testid="install-guide-close"
            className="w-full min-h-[46px] rounded-2xl rv-brand-cta text-sm font-semibold active:scale-[0.98] transition-transform cursor-pointer"
          >
            {t('commonUnderstood')}
          </button>
        </div>
      </BottomSheet>
    </AppInstallContext.Provider>
  );
}

export function useAppInstall(): AppInstallContextValue {
  const ctx = useContext(AppInstallContext);
  if (!ctx) {
    throw new Error('useAppInstall deve ser usado dentro de AppInstallProvider.');
  }
  return ctx;
}
