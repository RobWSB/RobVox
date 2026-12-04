/**
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Download, MoreVertical, PlusSquare, Share } from 'lucide-react';
import {
  clearCapturedInstallPrompt,
  getCapturedInstallPrompt,
  subscribeCapturedInstallPrompt,
  type BeforeInstallPromptEvent,
} from '../services/pwa';
import {
  computeDismissUntilTimestamp,
  detectInstallPlatform,
  isRunningStandalone,
  resolveInstallClickAction,
  shouldShowInstallBanner,
  type InstallPlatform,
} from '../utils/installPrompt';
import {
  BROWSER_IMPORTS_STORAGE_KEY,
  INSTALLED_IMPORTS_STORAGE_KEY,
  evaluateImportAccess,
  evaluatePiperVoiceAccess,
  evaluatePlusVoiceAccess,
  getInstalledFreeUsage,
  parseImportCounter,
  type ImportAccessEvaluation,
  type InstalledFreeUsageInfo,
  type PlusVoiceAccessEvaluation,
} from '../utils/planLimits';
import { PLAN_CONFIG, type CommercialPlanId } from '../config/planConfig';
import {
  checkAndConsumeCameraCapture,
  checkAndConsumeFreeNarrationPage,
  checkAndConsumeOfflineNarrationPage,
  checkAndConsumeTranslatedPage,
  createInitialMonthlyUsage,
  evaluateBasicSlotAvailability,
  evaluateFeatureAccess,
  getCurrentCycleKey,
  getEffectivePlan,
  hasReachedFreeNarrationLimitForNextPage,
  reconcileBasicSlotsWithBooks,
  recordBookDeletedFromBasicSlot,
  recordBookImportedIntoBasicSlot,
  resetMonthlyCountersForTesting,
  rolloverMonthlyUsageIfNeeded,
  shouldWarnBeforeDeletingBookInBasic,
  type BasicSlotAvailability,
  type CommercialFeatureId,
  type FeatureAccessResult,
  type MonthlyPlanUsageState,
  type QuotaConsumptionResult,
} from '../services/planManager';
import {
  applyOwnerFailedAttempt,
  clearOwnerFailedAttempts,
  createOwnerAuthRecord,
  evaluateOwnerLockout,
  updateOwnerPassword,
  verifyOwnerPassword,
  type OwnerAuthRecord,
} from '../services/ownerAuth';
import {
  getMonthlyPlanUsage,
  getOwnerAuthRecord,
  saveMonthlyPlanUsage,
  saveOwnerAuthRecord,
} from '../services/storage';
import {
  captureAppScreenshot,
  collectSafeDiagnostics,
  installAppErrorCapture,
  type SanitizedAppDiagnostics,
} from '../services/supportService';
import { BottomSheet } from '../components/BottomSheet';
import { InstallGateModal } from '../components/InstallGateModal';
import { PlusLimitModal } from '../components/PlusLimitModal';
import { OwnerAccessModal } from '../components/OwnerAccessModal';
import { SupportReportModal } from '../components/SupportReportModal';
import { RobVoxLogo } from '../components/RobVoxLogo';
import { useI18n } from './I18nContext';
import type { AppBundleEdition } from '../utils/appEdition';

const BANNER_DISMISS_STORAGE_KEY = 'robvox_install_banner_dismissed_until';

interface AppInstallContextValue {
  isInstalled: boolean;
  isOnline: boolean;
  hasNativePrompt: boolean;
  platform: InstallPlatform;
  /** Active effective plan (`free` | `basic` | `plus`, factoring Owner Simulator) */
  planStatus: CommercialPlanId;
  activePlan: CommercialPlanId;
  realPlan: CommercialPlanId;
  ownerModeActive: boolean;
  ownerAuthRecord: OwnerAuthRecord | null;
  monthlyUsage: MonthlyPlanUsageState;
  basicSlotInfo: BasicSlotAvailability;
  piperVoiceAccess: { allowed: boolean; requiredPlan: 'basic' | null; lockedReason: string | null };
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
  openPlusLimitModal: (highlightedFeature?: CommercialFeatureId) => void;
  closePlusLimitModal: () => void;
  openOwnerModal: () => void;
  openSupportModal: (params?: {
    currentScreen?: string;
    activeVoiceEngine?: string;
    appBundleEdition?: AppBundleEdition;
  }) => Promise<void>;
  canAccessFeature: (feature: CommercialFeatureId) => FeatureAccessResult;
  checkImportAccess: (
    incomingFileCount?: number,
    currentShelfBookCount?: number
  ) => ImportAccessEvaluation;
  recordSuccessfulImport: (importedCount?: number, importedBookIds?: string[]) => void;
  recordDeletedBook: (bookId: string) => void;
  syncShelfBooksToSlots: (bookIds: string[]) => void;
  checkDeleteSlotSwapWarning: (bookId: string) => boolean;
  consumeFreeNarrationPage: (bookId: string, pageNumber: number) => QuotaConsumptionResult;
  hasReachedFreeNarrationLimitNext: (bookId: string, nextPageNumber: number) => boolean;
  consumeOfflineNarrationPage: (pageKey: string) => QuotaConsumptionResult;
  consumeCameraCapture: () => QuotaConsumptionResult;
  consumeTranslatedPage: (pageKey: string) => QuotaConsumptionResult;
  triggerInstall: () => Promise<boolean>;
  dismissBanner: () => void;
}

const AppInstallContext = createContext<AppInstallContextValue | null>(null);

interface AppInstallProviderProps {
  children: ReactNode;
  hasValidConsent?: boolean;
  onRequestInstallConsent?: () => Promise<boolean>;
  onAppInstalled?: () => void;
}

function readDismissedUntil(): number | null {
  try {
    const raw = window.localStorage.getItem(BANNER_DISMISS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function readPersistedImportCount(key: string): number {
  try {
    return parseImportCounter(window.localStorage.getItem(key));
  } catch {
    return 0;
  }
}

function detectIsStandaloneInstalled(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  return isRunningStandalone({
    matchMediaStandalone: window.matchMedia?.('(display-mode: standalone)')?.matches ?? false,
    navigatorStandalone: nav.standalone,
    referrer: typeof document !== 'undefined' ? document.referrer : '',
  });
}

export function AppInstallProvider({
  children,
  hasValidConsent = true,
  onRequestInstallConsent,
  onAppInstalled,
}: AppInstallProviderProps) {
  const { t, language } = useI18n();
  const [isInstalled, setIsInstalled] = useState<boolean>(() => detectIsStandaloneInstalled());
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(() =>
    getCapturedInstallPrompt()
  );
  const [dismissedUntilMs, setDismissedUntilMs] = useState<number | null>(() =>
    readDismissedUntil()
  );
  const [browserImportsCount, setBrowserImportsCount] = useState<number>(() =>
    readPersistedImportCount(BROWSER_IMPORTS_STORAGE_KEY)
  );
  const [installedImportsCount, setInstalledImportsCount] = useState<number>(() =>
    readPersistedImportCount(INSTALLED_IMPORTS_STORAGE_KEY)
  );

  // Encrypted vault state for Owner Mode and Monthly 3-Plan Usage
  const [ownerAuthRecord, setOwnerAuthRecord] = useState<OwnerAuthRecord | null>(null);
  const [monthlyUsage, setMonthlyUsage] = useState<MonthlyPlanUsageState>(() =>
    createInitialMonthlyUsage()
  );
  const monthlyUsageRef = useRef<MonthlyPlanUsageState>(monthlyUsage);
  const shelfBookIdsRef = useRef<string[]>([]);

  const realPlan: CommercialPlanId = PLAN_CONFIG.defaultUserPlan;
  const ownerModeActive = Boolean(ownerAuthRecord?.ownerModeEnabled);
  const activePlan = useMemo<CommercialPlanId>(
    () =>
      getEffectivePlan({
        realPlan,
        ownerModeActive,
        ownerSimulatedPlan: ownerAuthRecord?.simulatedPlan ?? 'plus',
      }),
    [ownerAuthRecord?.simulatedPlan, ownerModeActive, realPlan]
  );

  // Modals
  const [isPrompting, setIsPrompting] = useState(false);
  const [activeGuide, setActiveGuide] = useState<'ios-guide' | 'browser-guide' | null>(null);
  const [installGateOpen, setInstallGateOpen] = useState(false);
  const [plusLimitOpen, setPlusLimitOpen] = useState(false);
  const [highlightedFeature, setHighlightedFeature] = useState<CommercialFeatureId | null>(null);
  const [ownerModalOpen, setOwnerModalOpen] = useState(false);

  // Support Report Modal (screenshot lives strictly in volatile React state / RAM)
  const [supportModalOpen, setSupportModalOpen] = useState(false);
  const [supportScreenshot, setSupportScreenshot] = useState<string | null>(null);
  const [supportDiagnostics, setSupportDiagnostics] = useState<SanitizedAppDiagnostics | null>(null);

  const platform = useMemo<InstallPlatform>(
    () =>
      detectInstallPlatform(
        typeof navigator !== 'undefined' ? navigator.userAgent : '',
        typeof navigator !== 'undefined' ? navigator.maxTouchPoints : 0
      ),
    []
  );

  useEffect(() => {
    installAppErrorCapture();
  }, []);

  // Reactive network online/offline monitor
  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Load encrypted Owner credentials & Monthly Plan Usage from IndexedDB vault
  useEffect(() => {
    let active = true;
    Promise.all([getOwnerAuthRecord(), getMonthlyPlanUsage()])
      .then(([savedOwner, savedUsage]) => {
        if (!active) return;
        if (savedOwner) {
          setOwnerAuthRecord(savedOwner);
        }
        const currentCycle = getCurrentCycleKey();
        const hydrated = savedUsage
          ? rolloverMonthlyUsageIfNeeded(savedUsage, currentCycle)
          : createInitialMonthlyUsage(currentCycle, shelfBookIdsRef.current);
        monthlyUsageRef.current = hydrated;
        setMonthlyUsage(hydrated);
        if (!savedUsage || hydrated.cycleKey !== savedUsage.cycleKey) {
          void saveMonthlyPlanUsage(hydrated).catch(() => undefined);
        }
      })
      .catch(() => {
        // Keep safe initial defaults on restricted storage
      });
    return () => {
      active = false;
    };
  }, []);

  const persistMonthlyUsage = useCallback((next: MonthlyPlanUsageState) => {
    monthlyUsageRef.current = next;
    setMonthlyUsage(next);
    void saveMonthlyPlanUsage(next).catch(() => undefined);
  }, []);

  // Listen for PWA prompt + standalone mode transitions
  useEffect(() => {
    const unsubscribe = subscribeCapturedInstallPrompt((ev) => {
      setDeferredPrompt(ev);
    });

    const handleInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      setActiveGuide(null);
      setInstallGateOpen(false);
      onAppInstalled?.();
    };

    window.addEventListener('appinstalled', handleInstalled);

    const mediaQuery = window.matchMedia?.('(display-mode: standalone)');
    const handleDisplayChange = () => {
      const standalone = detectIsStandaloneInstalled();
      setIsInstalled(standalone);
      if (standalone) {
        setActiveGuide(null);
        setInstallGateOpen(false);
      }
    };
    mediaQuery?.addEventListener?.('change', handleDisplayChange);

    return () => {
      unsubscribe();
      window.removeEventListener('appinstalled', handleInstalled);
      mediaQuery?.removeEventListener?.('change', handleDisplayChange);
    };
  }, [onAppInstalled]);

  const dismissBanner = useCallback(() => {
    const nextUntil = computeDismissUntilTimestamp(Date.now());
    setDismissedUntilMs(nextUntil);
    try {
      window.localStorage.setItem(BANNER_DISMISS_STORAGE_KEY, String(nextUntil));
    } catch {
      // Ignore storage quota / private mode
    }
  }, []);

  const openInstallGate = useCallback(() => {
    if (!isInstalled) {
      setInstallGateOpen(true);
    }
  }, [isInstalled]);

  const closeInstallGate = useCallback(() => {
    setInstallGateOpen(false);
  }, []);

  const openPlusLimitModal = useCallback((feature?: CommercialFeatureId) => {
    setHighlightedFeature(feature ?? null);
    setPlusLimitOpen(true);
  }, []);

  const closePlusLimitModal = useCallback(() => {
    setPlusLimitOpen(false);
  }, []);

  const openOwnerModal = useCallback(() => {
    setOwnerModalOpen(true);
  }, []);

  const openSupportModal = useCallback(
    async (params?: {
      currentScreen?: string;
      activeVoiceEngine?: string;
      appBundleEdition?: AppBundleEdition;
    }) => {
      const screenshot = await captureAppScreenshot();
      const diagnostics = collectSafeDiagnostics({
        activePlan,
        appBundleEdition: params?.appBundleEdition ?? 'light',
        uiLanguage: language,
        activeVoiceEngine: params?.activeVoiceEngine ?? 'device',
        currentScreen: params?.currentScreen ?? 'app',
      });
      setSupportScreenshot(screenshot);
      setSupportDiagnostics(diagnostics);
      setSupportModalOpen(true);
    },
    [activePlan, language]
  );

  const closeSupportModal = useCallback(() => {
    setSupportModalOpen(false);
    // Immediately clear temporary screenshot from RAM on close
    setSupportScreenshot(null);
    setSupportDiagnostics(null);
  }, []);

  const canAccessFeature = useCallback(
    (feature: CommercialFeatureId): FeatureAccessResult =>
      evaluateFeatureAccess(activePlan, feature),
    [activePlan]
  );

  const syncShelfBooksToSlots = useCallback(
    (bookIds: string[]) => {
      shelfBookIdsRef.current = bookIds;
      const rolled = rolloverMonthlyUsageIfNeeded(monthlyUsageRef.current);
      const reconciled = reconcileBasicSlotsWithBooks(rolled, bookIds);
      if (reconciled !== monthlyUsageRef.current) {
        persistMonthlyUsage(reconciled);
      }
    },
    [persistMonthlyUsage]
  );

  const checkImportAccess = useCallback(
    (incomingFileCount = 1, currentShelfBookCount?: number): ImportAccessEvaluation => {
      const rolled = rolloverMonthlyUsageIfNeeded(monthlyUsageRef.current);
      return evaluateImportAccess({
        planStatus: activePlan,
        isInstalled,
        browserImportsCount,
        installedImportsCount,
        incomingFileCount,
        monthlyUsage: rolled,
        currentShelfBookCount: currentShelfBookCount ?? shelfBookIdsRef.current.length,
      });
    },
    [activePlan, browserImportsCount, installedImportsCount, isInstalled]
  );

  const recordSuccessfulImport = useCallback(
    (importedCount = 1, importedBookIds: string[] = []) => {
      if (importedCount <= 0) return;

      // Track Basic slot assignment
      if (importedBookIds.length > 0) {
        let nextUsage = rolloverMonthlyUsageIfNeeded(monthlyUsageRef.current);
        for (const id of importedBookIds) {
          const res = recordBookImportedIntoBasicSlot(nextUsage, id);
          nextUsage = res.updated;
        }
        persistMonthlyUsage(nextUsage);
      }

      if (activePlan !== 'free') return;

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
    [activePlan, isInstalled, persistMonthlyUsage]
  );

  const recordDeletedBook = useCallback(
    (bookId: string) => {
      const rolled = rolloverMonthlyUsageIfNeeded(monthlyUsageRef.current);
      const next = recordBookDeletedFromBasicSlot(rolled, bookId);
      if (next !== monthlyUsageRef.current) {
        persistMonthlyUsage(next);
      }
    },
    [persistMonthlyUsage]
  );

  const checkDeleteSlotSwapWarning = useCallback(
    (bookId: string): boolean => {
      const rolled = rolloverMonthlyUsageIfNeeded(monthlyUsageRef.current);
      return shouldWarnBeforeDeletingBookInBasic(activePlan, rolled, bookId);
    },
    [activePlan]
  );

  const consumeFreeNarrationPage = useCallback(
    (bookId: string, pageNumber: number): QuotaConsumptionResult => {
      const rolled = rolloverMonthlyUsageIfNeeded(monthlyUsageRef.current);
      const res = checkAndConsumeFreeNarrationPage(activePlan, rolled, bookId, pageNumber);
      if (res.updatedState !== monthlyUsageRef.current) {
        persistMonthlyUsage(res.updatedState);
      }
      return res;
    },
    [activePlan, persistMonthlyUsage]
  );

  const hasReachedFreeNarrationLimitNext = useCallback(
    (bookId: string, nextPageNumber: number): boolean =>
      hasReachedFreeNarrationLimitForNextPage(
        activePlan,
        monthlyUsageRef.current,
        bookId,
        nextPageNumber
      ),
    [activePlan]
  );

  const consumeOfflineNarrationPage = useCallback(
    (pageKey: string): QuotaConsumptionResult => {
      const rolled = rolloverMonthlyUsageIfNeeded(monthlyUsageRef.current);
      const res = checkAndConsumeOfflineNarrationPage(activePlan, rolled, pageKey);
      if (res.updatedState !== monthlyUsageRef.current) {
        persistMonthlyUsage(res.updatedState);
      }
      return res;
    },
    [activePlan, persistMonthlyUsage]
  );

  const consumeCameraCapture = useCallback((): QuotaConsumptionResult => {
    const rolled = rolloverMonthlyUsageIfNeeded(monthlyUsageRef.current);
    const res = checkAndConsumeCameraCapture(activePlan, rolled);
    if (res.updatedState !== monthlyUsageRef.current) {
      persistMonthlyUsage(res.updatedState);
    }
    return res;
  }, [activePlan, persistMonthlyUsage]);

  const consumeTranslatedPage = useCallback(
    (pageKey: string): QuotaConsumptionResult => {
      const rolled = rolloverMonthlyUsageIfNeeded(monthlyUsageRef.current);
      const res = checkAndConsumeTranslatedPage(activePlan, rolled, pageKey);
      if (res.updatedState !== monthlyUsageRef.current) {
        persistMonthlyUsage(res.updatedState);
      }
      return res;
    },
    [activePlan, persistMonthlyUsage]
  );

  // Owner Auth handlers (strictly PBKDF2 + encrypted vault)
  const handleSetupOwnerPassword = useCallback(
    async (pwd: string): Promise<{ ok: boolean; error?: string }> => {
      try {
        const record = await createOwnerAuthRecord(pwd);
        await saveOwnerAuthRecord(record);
        setOwnerAuthRecord(record);
        return { ok: true };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Falha ao salvar credencial no cofre.',
        };
      }
    },
    []
  );

  const handleVerifyOwnerPassword = useCallback(
    async (
      pwd: string
    ): Promise<{ ok: boolean; error?: string; lockedSeconds?: number }> => {
      if (!ownerAuthRecord) {
        return { ok: false, error: 'Nenhuma senha configurada ainda.' };
      }
      const lockCheck = evaluateOwnerLockout(ownerAuthRecord, Date.now());
      if (lockCheck.isLocked) {
        return {
          ok: false,
          lockedSeconds: lockCheck.remainingSeconds,
          error: `Acesso bloqueado temporariamente. Aguarde ${lockCheck.remainingSeconds}s.`,
        };
      }

      const valid = await verifyOwnerPassword(pwd, ownerAuthRecord);
      if (!valid) {
        const failed = applyOwnerFailedAttempt(ownerAuthRecord, Date.now());
        await saveOwnerAuthRecord(failed.updated).catch(() => undefined);
        setOwnerAuthRecord(failed.updated);
        if (failed.lockedNow) {
          return {
            ok: false,
            lockedSeconds: 30,
            error: '5 tentativas incorretas. Aguarde 30 segundos para tentar novamente.',
          };
        }
        return {
          ok: false,
          error: `Senha incorreta. Restam ${failed.remainingAttempts} tentativa(s).`,
        };
      }

      const unlockedRecord: OwnerAuthRecord = {
        ...clearOwnerFailedAttempts(ownerAuthRecord),
        ownerModeEnabled: true,
      };
      await saveOwnerAuthRecord(unlockedRecord);
      setOwnerAuthRecord(unlockedRecord);
      return { ok: true };
    },
    [ownerAuthRecord]
  );

  const handleSelectSimulatedPlan = useCallback(
    async (simPlan: CommercialPlanId) => {
      if (!ownerAuthRecord) return;
      const next: OwnerAuthRecord = {
        ...ownerAuthRecord,
        ownerModeEnabled: true,
        simulatedPlan: simPlan,
      };
      await saveOwnerAuthRecord(next);
      setOwnerAuthRecord(next);
    },
    [ownerAuthRecord]
  );

  const handleDisableOwnerMode = useCallback(async () => {
    if (!ownerAuthRecord) return;
    const next: OwnerAuthRecord = {
      ...ownerAuthRecord,
      ownerModeEnabled: false,
    };
    await saveOwnerAuthRecord(next);
    setOwnerAuthRecord(next);
  }, [ownerAuthRecord]);

  const handleChangeOwnerPassword = useCallback(
    async (
      currentPwd: string,
      newPwd: string
    ): Promise<{ ok: boolean; error?: string }> => {
      if (!ownerAuthRecord) return { ok: false, error: 'Configuração não encontrada.' };
      const res = await updateOwnerPassword(currentPwd, newPwd, ownerAuthRecord);
      if (!res.ok || !res.updatedRecord) {
        return { ok: false, error: 'A senha atual informada está incorreta.' };
      }
      await saveOwnerAuthRecord(res.updatedRecord);
      setOwnerAuthRecord(res.updatedRecord);
      return { ok: true };
    },
    [ownerAuthRecord]
  );

  const handleResetMonthlyCounters = useCallback(async () => {
    const reset = resetMonthlyCountersForTesting(
      monthlyUsageRef.current,
      shelfBookIdsRef.current
    );
    persistMonthlyUsage(reset);
    setBrowserImportsCount(0);
    setInstalledImportsCount(0);
    try {
      window.localStorage.setItem(BROWSER_IMPORTS_STORAGE_KEY, '0');
      window.localStorage.setItem(INSTALLED_IMPORTS_STORAGE_KEY, '0');
    } catch {
      // Ignore storage errors
    }
  }, [persistMonthlyUsage]);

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
        planStatus: activePlan,
        isInstalled,
        installedImportsCount,
      }),
    [activePlan, installedImportsCount, isInstalled]
  );

  const basicSlotInfo = useMemo(
    () => evaluateBasicSlotAvailability(monthlyUsage, shelfBookIdsRef.current.length),
    [monthlyUsage]
  );

  const piperVoiceAccess = useMemo(
    () => evaluatePiperVoiceAccess({ planStatus: activePlan }),
    [activePlan]
  );

  const plusVoiceAccess = useMemo(
    () => evaluatePlusVoiceAccess({ planStatus: activePlan }),
    [activePlan]
  );

  const value = useMemo<AppInstallContextValue>(
    () => ({
      isInstalled,
      isOnline,
      hasNativePrompt: Boolean(deferredPrompt),
      platform,
      planStatus: activePlan,
      activePlan,
      realPlan,
      ownerModeActive,
      ownerAuthRecord,
      monthlyUsage,
      basicSlotInfo,
      piperVoiceAccess,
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
      openOwnerModal,
      openSupportModal,
      canAccessFeature,
      checkImportAccess,
      recordSuccessfulImport,
      recordDeletedBook,
      syncShelfBooksToSlots,
      checkDeleteSlotSwapWarning,
      consumeFreeNarrationPage,
      hasReachedFreeNarrationLimitNext,
      consumeOfflineNarrationPage,
      consumeCameraCapture,
      consumeTranslatedPage,
      triggerInstall,
      dismissBanner,
    }),
    [
      activePlan,
      basicSlotInfo,
      browserImportsCount,
      canAccessFeature,
      checkDeleteSlotSwapWarning,
      checkImportAccess,
      closeInstallGate,
      closePlusLimitModal,
      consumeCameraCapture,
      consumeFreeNarrationPage,
      consumeOfflineNarrationPage,
      consumeTranslatedPage,
      deferredPrompt,
      dismissBanner,
      freeUsage,
      hasReachedFreeNarrationLimitNext,
      installGateOpen,
      installedImportsCount,
      isInstalled,
      isOnline,
      isPrompting,
      monthlyUsage,
      openInstallGate,
      openOwnerModal,
      openPlusLimitModal,
      openSupportModal,
      ownerAuthRecord,
      ownerModeActive,
      piperVoiceAccess,
      platform,
      plusLimitOpen,
      plusVoiceAccess,
      realPlan,
      recordDeletedBook,
      recordSuccessfulImport,
      shouldShowBanner,
      syncShelfBooksToSlots,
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

      {/* Commercial 3-Plan Comparison Modal (Free, Básico Mensal, Plus Mensal) */}
      <PlusLimitModal
        open={plusLimitOpen}
        onClose={closePlusLimitModal}
        activePlan={activePlan}
        highlightedFeature={highlightedFeature}
      />

      {/* Secret Owner Mode Modal (zero visible hints anywhere in UI) */}
      <OwnerAccessModal
        open={ownerModalOpen}
        onClose={() => setOwnerModalOpen(false)}
        ownerAuthRecord={ownerAuthRecord}
        allowLocalSetup={PLAN_CONFIG.allowLocalOwnerSetup}
        onSetupPassword={handleSetupOwnerPassword}
        onVerifyPassword={handleVerifyOwnerPassword}
        onSelectSimulatedPlan={handleSelectSimulatedPlan}
        onResetMonthlyCounters={handleResetMonthlyCounters}
        onDisableOwnerMode={handleDisableOwnerMode}
        onChangePassword={handleChangeOwnerPassword}
      />

      {/* Pre-Implanted Support Report Modal with RAM-only Auto-Screenshot */}
      <SupportReportModal
        open={supportModalOpen}
        onClose={closeSupportModal}
        screenshotDataUrl={supportScreenshot}
        diagnostics={supportDiagnostics}
        onRemoveScreenshot={() => setSupportScreenshot(null)}
      />

      {/* Friendly Guided Install Sheet */}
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
