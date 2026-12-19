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
import { Download, Laptop, MoreVertical, PlusSquare, Share, ShieldAlert, Smartphone, Tablet } from 'lucide-react';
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
  getFreeBrowserTrialUsage,
  getInstalledFreeUsage,
  parseImportCounter,
  type BrowserFreeTrialUsageInfo,
  type ImportAccessEvaluation,
  type InstalledFreeUsageInfo,
  type PlusVoiceAccessEvaluation,
} from '../utils/planLimits';
import { PLAN_CONFIG, type CommercialPlanId } from '../config/planConfig';
import {
  DISTRIBUTION_CONFIG,
  detectIsDesktopDevice,
  getDetectedEnvironmentLabel,
  resolveDistributionChannel,
  shouldRedirectWebInstallToPlayStore,
  type DistributionChannel,
} from '../config/distributionConfig';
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
  getFreeBrowserTrialDeleteWarning,
  hasReachedFreeNarrationLimitForNextPage,
  reconcileBasicSlotsWithBooks,
  recordBookDeletedFromBasicSlot,
  recordBookImportedIntoBasicSlot,
  recordFreeBrowserTrialImport,
  resetMonthlyCountersForTesting,
  rolloverMonthlyUsageIfNeeded,
  shouldWarnBeforeDeletingBookInBasic,
  type BasicSlotAvailability,
  type BrowserTrialDeleteWarningKind,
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
  getDeviceProfile,
  type DeviceIdentityRecord,
  type UserRegistrationRecord,
} from '../services/deviceIdentity';
import {
  generateBetaKey,
  isBetaAccessActive,
  validateBetaKey,
  type ActiveBetaAccessRecord,
  type BetaDurationDays,
  type BetaKeyValidationStatus,
  type GeneratedBetaKeyHistoryEntry,
} from '../services/betaAccessService';
import { detectInstalledOfficialApp } from '../services/nativeAppDetectionService';
import {
  getActiveBetaAccessRecord,
  getDeviceIdentityRecord,
  getMonthlyPlanUsage,
  getOwnerAuthRecord,
  getOwnerBetaHistory,
  getOwnerSimulationFlags,
  getUserRegistrationRecord,
  saveActiveBetaAccessRecord,
  saveDeviceIdentityRecord,
  saveMonthlyPlanUsage,
  saveOwnerAuthRecord,
  saveOwnerBetaHistory,
  saveOwnerSimulationFlags,
  saveUserRegistrationRecord,
  type OwnerSimulationFlags,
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
import { MiniRegistrationModal } from '../components/MiniRegistrationModal';
import { BetaActivationModal } from '../components/BetaActivationModal';
import { SubscriberLoginModal } from '../components/SubscriberLoginModal';
import { OfficialAppInstalledModal } from '../components/OfficialAppInstalledModal';
import { RobVoxLogo } from '../components/RobVoxLogo';
import { useI18n } from './I18nContext';
import type { AppBundleEdition } from '../utils/appEdition';
import {
  bindDeviceSlotPermanently,
  clearSavedOnlineLicenseState,
  detectCurrentDevicePlatformSlot,
  getCurrentDeviceFriendlyName,
  loadSavedOnlineLicense,
  lookupOnlineLicense,
  refreshOnlineLicenseFromCloud,
  resolvePersistentDeviceSerial,
  saveOnlineLicenseState,
} from '../services/licenseService';
import {
  SLOT_BINDING_CONFIRMATION_MESSAGE,
  detectActivationCodeKind,
  evaluateLicenseSlot,
  getPlatformSlotLabel,
  normalizeActivationCode,
  validateOfflineBetaCode,
  type ActiveOnlineLicenseState,
  type DevicePlatformSlot,
  type LicenseRecordRow,
} from '../utils/licenseLogic';

const BANNER_DISMISS_STORAGE_KEY = 'robvox_install_banner_dismissed_until';

interface AppInstallContextValue {
  isInstalled: boolean;
  isDesktopDevice: boolean;
  detectedEnvironmentLabel: string;
  isOnline: boolean;
  hasNativePrompt: boolean;
  platform: InstallPlatform;
  /** Active effective plan (`free` | `basic` | `plus`, factoring Owner Simulator & Beta Tester) */
  planStatus: CommercialPlanId;
  activePlan: CommercialPlanId;
  realPlan: CommercialPlanId;
  ownerModeActive: boolean;
  ownerAuthRecord: OwnerAuthRecord | null;
  serialNumber: string;
  devicePlatformSlot: DevicePlatformSlot;
  onlineLicense: ActiveOnlineLicenseState | null;
  userRegistration: UserRegistrationRecord | null;
  betaAccess: ActiveBetaAccessRecord | null;
  isBetaActive: boolean;
  distributionChannel: DistributionChannel;
  monthlyUsage: MonthlyPlanUsageState;
  basicSlotInfo: BasicSlotAvailability;
  piperVoiceAccess: { allowed: boolean; requiredPlan: 'basic' | null; lockedReason: string | null };
  plusVoiceAccess: PlusVoiceAccessEvaluation;
  shouldShowBanner: boolean;
  isPrompting: boolean;
  browserImportsCount: number;
  browserTrialImportsUsed: number;
  installedImportsCount: number;
  freeUsage: InstalledFreeUsageInfo;
  browserTrialUsage: BrowserFreeTrialUsageInfo;
  installGateOpen: boolean;
  plusLimitOpen: boolean;
  browserTrialSlotNoticeOpen: boolean;
  openInstallGate: () => void;
  closeInstallGate: () => void;
  openPlusLimitModal: (
    highlightedFeature?: CommercialFeatureId,
    customBanner?: 'browser-trial-exhausted' | null
  ) => void;
  closePlusLimitModal: () => void;
  openBrowserTrialSlotNotice: () => void;
  closeBrowserTrialSlotNotice: () => void;
  openOwnerModal: () => void;
  openMiniRegistrationModal: (options?: {
    contextSubtitle?: string;
    onCompleted?: (record: UserRegistrationRecord) => void;
  }) => void;
  openBetaActivationModal: () => void;
  openSubscriberLoginModal: () => void;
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
  getBrowserTrialDeleteWarningKind: (bookId: string) => BrowserTrialDeleteWarningKind;
  consumeFreeNarrationPage: (bookId: string, pageNumber: number) => QuotaConsumptionResult;
  hasReachedFreeNarrationLimitNext: (bookId: string, nextPageNumber: number) => boolean;
  consumeOfflineNarrationPage: (pageKey: string) => QuotaConsumptionResult;
  consumeCameraCapture: () => QuotaConsumptionResult;
  consumeTranslatedPage: (pageKey: string) => QuotaConsumptionResult;
  triggerInstall: () => Promise<boolean>;
  dismissBanner: () => void;
  activateUnifiedCode: (
    rawCode: string
  ) => Promise<{ ok: boolean; status: 'activated' | 'confirm-required' | 'error'; message: string }>;
  refreshOnlineLicenseStatus: () => Promise<void>;
  deactivateOnlineLicenseLocal: () => void;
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

  // Encrypted vault state for Identity, Registration, Beta Access, Online 3-Device License, Owner Mode & Monthly Usage
  const [deviceIdentity, setDeviceIdentity] = useState<DeviceIdentityRecord | null>(null);
  const [onlineLicense, setOnlineLicense] = useState<ActiveOnlineLicenseState | null>(() =>
    loadSavedOnlineLicense()
  );
  const [pendingSlotBinding, setPendingSlotBinding] = useState<{
    row: LicenseRecordRow;
    platform: DevicePlatformSlot;
    busy: boolean;
    error: string | null;
  } | null>(null);
  const [userRegistration, setUserRegistration] = useState<UserRegistrationRecord | null>(null);
  const [betaAccess, setBetaAccess] = useState<ActiveBetaAccessRecord | null>(null);
  const [betaExpiredNoticeOpen, setBetaExpiredNoticeOpen] = useState(false);
  const [ownerAuthRecord, setOwnerAuthRecord] = useState<OwnerAuthRecord | null>(null);
  const [ownerBetaHistory, setOwnerBetaHistory] = useState<GeneratedBetaKeyHistoryEntry[]>([]);
  const [ownerSimFlags, setOwnerSimFlags] = useState<OwnerSimulationFlags>({
    simulatedChannel: null,
    simulateOfficialAppInstalled: false,
  });
  const [monthlyUsage, setMonthlyUsage] = useState<MonthlyPlanUsageState>(() =>
    createInitialMonthlyUsage()
  );
  const monthlyUsageRef = useRef<MonthlyPlanUsageState>(monthlyUsage);
  const shelfBookIdsRef = useRef<string[]>([]);

  const devicePlatformSlot = useMemo<DevicePlatformSlot>(() => detectCurrentDevicePlatformSlot(), []);
  const serialNumber = deviceIdentity?.serialNumber ?? '';
  const realPlan: CommercialPlanId = PLAN_CONFIG.defaultUserPlan;
  const ownerModeActive =
    PLAN_CONFIG.allowLocalOwnerSetup && Boolean(ownerAuthRecord?.ownerModeEnabled);
  const isBetaActive = useMemo(
    () => (serialNumber ? isBetaAccessActive(betaAccess, serialNumber) : false),
    [betaAccess, serialNumber]
  );

  const effectiveRealPlan: CommercialPlanId =
    onlineLicense?.plan === 'plus' || isBetaActive
      ? 'plus'
      : onlineLicense?.plan === 'basic'
        ? 'basic'
        : realPlan;
  const activePlan = useMemo<CommercialPlanId>(
    () =>
      getEffectivePlan({
        realPlan: effectiveRealPlan,
        ownerModeActive,
        ownerSimulatedPlan: ownerAuthRecord?.simulatedPlan ?? 'plus',
      }),
    [effectiveRealPlan, ownerAuthRecord?.simulatedPlan, ownerModeActive]
  );

  const distributionChannel = useMemo<DistributionChannel>(
    () =>
      resolveDistributionChannel({
        ownerSimulatedChannel: ownerModeActive ? ownerSimFlags.simulatedChannel : null,
      }),
    [ownerModeActive, ownerSimFlags.simulatedChannel]
  );

  // Modals
  const [isPrompting, setIsPrompting] = useState(false);
  const [activeGuide, setActiveGuide] = useState<'ios-guide' | 'browser-guide' | null>(null);
  const [installGateOpen, setInstallGateOpen] = useState(false);
  const [plusLimitOpen, setPlusLimitOpen] = useState(false);
  const [highlightedFeature, setHighlightedFeature] = useState<CommercialFeatureId | null>(null);
  const [plusLimitCustomBanner, setPlusLimitCustomBanner] = useState<
    'browser-trial-exhausted' | null
  >(null);
  const [browserTrialSlotNoticeOpen, setBrowserTrialSlotNoticeOpen] = useState(false);
  const [ownerModalOpen, setOwnerModalOpen] = useState(false);
  const [miniRegOpen, setMiniRegOpen] = useState(false);
  const [miniRegContextSubtitle, setMiniRegContextSubtitle] = useState<string | null>(null);
  const pendingMiniRegCallbackRef = useRef<((record: UserRegistrationRecord) => void) | null>(null);
  const [betaModalOpen, setBetaModalOpen] = useState(false);
  const [subscriberLoginOpen, setSubscriberLoginOpen] = useState(false);
  const [officialAppModalOpen, setOfficialAppModalOpen] = useState(false);
  const [officialAppSimulated, setOfficialAppSimulated] = useState(false);
  const [officialAppDismissedSession, setOfficialAppDismissedSession] = useState(false);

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

  const isDesktopDevice = useMemo<boolean>(() => detectIsDesktopDevice(), []);
  const detectedEnvironmentLabel = useMemo<string>(
    () => getDetectedEnvironmentLabel(isDesktopDevice),
    [isDesktopDevice]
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

  // Load encrypted Device Identity (auto-generate silently on first launch), Registration, Beta, Owner & Monthly Usage
  useEffect(() => {
    let active = true;
    Promise.all([
      getDeviceIdentityRecord(),
      getUserRegistrationRecord(),
      getActiveBetaAccessRecord(),
      getOwnerAuthRecord(),
      getOwnerBetaHistory(),
      getOwnerSimulationFlags(),
      getMonthlyPlanUsage(),
    ])
      .then(
        async ([
          savedIdentity,
          savedReg,
          savedBeta,
          savedOwner,
          savedBetaHist,
          savedSimFlags,
          savedUsage,
        ]) => {
          if (!active) return;

          // Ensure permanent device Serial Number exists silently (reads AndroidDevice.getDeviceId() first on APK)
          const persistentSerial = resolvePersistentDeviceSerial(savedIdentity?.serialNumber);
          let resolvedIdentity = savedIdentity;
          if (!resolvedIdentity || resolvedIdentity.serialNumber !== persistentSerial) {
            resolvedIdentity = {
              serialNumber: persistentSerial,
              installedAt: resolvedIdentity?.installedAt ?? Date.now(),
            };
            void saveDeviceIdentityRecord(resolvedIdentity).catch(() => undefined);
          }
          setDeviceIdentity(resolvedIdentity);

          if (savedReg) {
            setUserRegistration(savedReg);
          }

          // Check Beta access expiration (cleanly revert to Free without deleting books/notes)
          if (savedBeta) {
            if (isBetaAccessActive(savedBeta, resolvedIdentity.serialNumber, Date.now())) {
              setBetaAccess(savedBeta);
            } else {
              setBetaAccess(null);
              void saveActiveBetaAccessRecord(null).catch(() => undefined);
              setBetaExpiredNoticeOpen(true);
            }
          }

          if (savedOwner) {
            setOwnerAuthRecord(savedOwner);
          }
          if (savedBetaHist.length > 0) {
            setOwnerBetaHistory(savedBetaHist);
          }
          setOwnerSimFlags(savedSimFlags);

          const currentCycle = getCurrentCycleKey();
          const hydrated = savedUsage
            ? rolloverMonthlyUsageIfNeeded(savedUsage, currentCycle)
            : createInitialMonthlyUsage(currentCycle, shelfBookIdsRef.current);
          monthlyUsageRef.current = hydrated;
          setMonthlyUsage(hydrated);
          if (typeof hydrated.browserTrialImportsUsed === 'number') {
            setBrowserImportsCount(hydrated.browserTrialImportsUsed);
          }
          if (!savedUsage || hydrated.cycleKey !== savedUsage.cycleKey) {
            void saveMonthlyPlanUsage(hydrated).catch(() => undefined);
          }
        }
      )
      .catch(() => {
        // Ensure a valid in-memory serial even on restricted private-mode storage
        if (active) {
          setDeviceIdentity((prev) =>
            prev ?? { serialNumber: resolvePersistentDeviceSerial(), installedAt: Date.now() }
          );
        }
      });
    return () => {
      active = false;
    };
  }, []);

  // Refresh active online 3-device license slot statuses in background when online
  useEffect(() => {
    if (!onlineLicense || !isOnline) return;
    let active = true;
    void refreshOnlineLicenseFromCloud(onlineLicense).then((refreshed) => {
      if (!active) return;
      if (!refreshed) {
        setOnlineLicense(null);
      } else if (
        refreshed.slots.phone_device_id !== onlineLicense.slots.phone_device_id ||
        refreshed.slots.tablet_device_id !== onlineLicense.slots.tablet_device_id ||
        refreshed.slots.desktop_device_id !== onlineLicense.slots.desktop_device_id ||
        refreshed.plan !== onlineLicense.plan
      ) {
        setOnlineLicense(refreshed);
      }
    });
    return () => {
      active = false;
    };
  }, [isOnline, onlineLicense?.licenseKey]);

  // Pre-configured Play Store official app detection (Mobile Web only — suppressed on desktop/laptop)
  useEffect(() => {
    if (officialAppDismissedSession) return;
    let active = true;
    const simulateInstalled = ownerModeActive && ownerSimFlags.simulateOfficialAppInstalled;
    detectInstalledOfficialApp({
      channel: distributionChannel,
      simulateInstalled,
      isDesktop: isDesktopDevice,
    })
      .then((res) => {
        if (!active) return;
        if (res.detected) {
          setOfficialAppSimulated(res.simulated);
          setOfficialAppModalOpen(true);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [
    distributionChannel,
    isDesktopDevice,
    officialAppDismissedSession,
    ownerModeActive,
    ownerSimFlags.simulateOfficialAppInstalled,
  ]);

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

  const openPlusLimitModal = useCallback(
    (feature?: CommercialFeatureId, customBanner?: 'browser-trial-exhausted' | null) => {
      setHighlightedFeature(feature ?? null);
      setPlusLimitCustomBanner(customBanner ?? null);
      setPlusLimitOpen(true);
    },
    []
  );

  const closePlusLimitModal = useCallback(() => {
    setPlusLimitOpen(false);
    setPlusLimitCustomBanner(null);
  }, []);

  const openBrowserTrialSlotNotice = useCallback(() => {
    setBrowserTrialSlotNoticeOpen(true);
  }, []);

  const closeBrowserTrialSlotNotice = useCallback(() => {
    setBrowserTrialSlotNoticeOpen(false);
  }, []);

  const openOwnerModal = useCallback(() => {
    if (!PLAN_CONFIG.allowLocalOwnerSetup) return;
    setOwnerModalOpen(true);
  }, []);

  const openMiniRegistrationModal = useCallback(
    (options?: {
      contextSubtitle?: string;
      onCompleted?: (record: UserRegistrationRecord) => void;
    }) => {
      setMiniRegContextSubtitle(options?.contextSubtitle ?? null);
      pendingMiniRegCallbackRef.current = options?.onCompleted ?? null;
      setMiniRegOpen(true);
    },
    []
  );

  const openBetaActivationModal = useCallback(() => {
    setBetaModalOpen(true);
  }, []);

  const openSubscriberLoginModal = useCallback(() => {
    setSubscriberLoginOpen(true);
  }, []);

  const handleSaveUserRegistration = useCallback(async (record: UserRegistrationRecord) => {
    await saveUserRegistrationRecord(record);
    setUserRegistration(record);
    setMiniRegOpen(false);
    const cb = pendingMiniRegCallbackRef.current;
    pendingMiniRegCallbackRef.current = null;
    cb?.(record);
  }, []);

  const handleSubmitBetaKey = useCallback(
    async (
      key: string
    ): Promise<{
      ok: boolean;
      status: BetaKeyValidationStatus | 'registration-required';
      expiresAt?: number;
    }> => {
      const result = await validateBetaKey({
        key,
        deviceSerialNumber: serialNumber,
      });
      if (!result.valid || !result.expiresAt) {
        return { ok: false, status: result.status };
      }

      const betaRecord: ActiveBetaAccessRecord = {
        betaKey: key.trim().toUpperCase(),
        serialNumber,
        tier: 'plus',
        activatedAt: Date.now(),
        expiresAt: result.expiresAt,
      };

      // Conditional Mini Registration is mandatory before completing Beta activation
      if (!userRegistration) {
        setBetaModalOpen(false);
        openMiniRegistrationModal({
          contextSubtitle: t('miniRegBetaContextSubtitle'),
          onCompleted: () => {
            void saveActiveBetaAccessRecord(betaRecord).catch(() => undefined);
            setBetaAccess(betaRecord);
          },
        });
        return { ok: false, status: 'registration-required', expiresAt: result.expiresAt };
      }

      await saveActiveBetaAccessRecord(betaRecord);
      setBetaAccess(betaRecord);
      return { ok: true, status: 'valid', expiresAt: result.expiresAt };
    },
    [openMiniRegistrationModal, serialNumber, t, userRegistration]
  );

  // Unified License / Code Activation: handles Online Supabase 3-Device keys (RVX-BAS-... / RVX-PLS-...)
  // AND Offline Beta Mathematical codes (RVX-B15, RVX-B30, RVX-VIP, RVX-DEV) + Legacy HMAC Beta keys.
  const activateUnifiedCode = useCallback(
    async (
      rawCode: string
    ): Promise<{ ok: boolean; status: 'activated' | 'confirm-required' | 'error'; message: string }> => {
      const code = normalizeActivationCode(rawCode);
      if (!code) {
        return { ok: false, status: 'error', message: 'Digite uma licença ou código de ativação.' };
      }

      const activeSerial = serialNumber || resolvePersistentDeviceSerial();
      const kind = detectActivationCodeKind(code);

      // 1. Offline Beta Mathematical Codes (`RVX-B15-XXXX`, `RVX-B30-XXXX`, `RVX-VIP-XXXX`, `RVX-DEV-XXXX`)
      if (
        kind === 'offline-beta-15' ||
        kind === 'offline-beta-30' ||
        kind === 'offline-beta-vip' ||
        kind === 'offline-beta-dev'
      ) {
        const res = validateOfflineBetaCode(code, activeSerial, Date.now());
        if (!res.valid || !res.expiresAt) {
          if (res.reason === 'wrong-device') {
            return {
              ok: false,
              status: 'error',
              message: `Este código (${code}) está vinculado exclusivamente a outro número de série.`,
            };
          }
          return {
            ok: false,
            status: 'error',
            message: 'Código Beta inválido. Confira os caracteres e tente novamente.',
          };
        }

        const betaRecord: ActiveBetaAccessRecord = {
          betaKey: code,
          serialNumber: activeSerial,
          tier: 'plus',
          activatedAt: Date.now(),
          expiresAt: res.expiresAt,
        };
        await saveActiveBetaAccessRecord(betaRecord);
        setBetaAccess(betaRecord);
        return {
          ok: true,
          status: 'activated',
          message: `${res.label ?? 'Código Beta'} ativado com sucesso! Recursos Plus liberados.`,
        };
      }

      // 2. Legacy HMAC Beta keys (`RVXB-...`)
      if (kind === 'legacy-hmac-beta') {
        const legacyRes = await handleSubmitBetaKey(code);
        if (legacyRes.ok) {
          return {
            ok: true,
            status: 'activated',
            message: 'Chave Beta ativada com sucesso! Recursos Plus liberados.',
          };
        }
        if (legacyRes.status === 'registration-required') {
          return {
            ok: true,
            status: 'confirm-required',
            message: 'Complete o cadastro rápido para concluir a ativação.',
          };
        }
        return {
          ok: false,
          status: 'error',
          message:
            legacyRes.status === 'wrong-device'
              ? 'Esta chave Beta pertence a outro aparelho.'
              : legacyRes.status === 'expired'
                ? 'Esta chave Beta expirou.'
                : 'Chave Beta inválida.',
        };
      }

      // 3. Online Supabase 3-Device License (`RVX-BAS-...` / `RVX-PLS-...`)
      if (kind === 'online-basic' || kind === 'online-plus') {
        const lookup = await lookupOnlineLicense(code);
        if (!lookup.ok || !lookup.row) {
          return {
            ok: false,
            status: 'error',
            message: lookup.error || 'Licença não encontrada.',
          };
        }

        const evaluation = evaluateLicenseSlot(lookup.row, devicePlatformSlot, activeSerial);
        if (evaluation.status === 'inactive' || evaluation.status === 'occupied-by-other') {
          return {
            ok: false,
            status: 'error',
            message: evaluation.message,
          };
        }

        if (evaluation.status === 'already-bound-here') {
          const activeState: ActiveOnlineLicenseState = {
            licenseKey: lookup.row.license_key,
            plan: lookup.row.plan,
            boundPlatform: devicePlatformSlot,
            deviceId: activeSerial,
            activatedAt: Date.now(),
            lastSyncedAt: Date.now(),
            slots: {
              phone_device_id: lookup.row.phone_device_id ?? null,
              tablet_device_id: lookup.row.tablet_device_id ?? null,
              desktop_device_id: lookup.row.desktop_device_id ?? null,
              phone_device_name: lookup.row.phone_device_name ?? null,
              tablet_device_name: lookup.row.tablet_device_name ?? null,
              desktop_device_name: lookup.row.desktop_device_name ?? null,
            },
          };
          saveOnlineLicenseState(activeState);
          setOnlineLicense(activeState);
          return {
            ok: true,
            status: 'activated',
            message: `Licença ${lookup.row.plan === 'plus' ? 'Plus' : 'Básico'} reconhecida neste aparelho!`,
          };
        }

        // Empty slot: open mandatory permanent-lock confirmation modal
        setPendingSlotBinding({
          row: lookup.row,
          platform: devicePlatformSlot,
          busy: false,
          error: null,
        });
        return {
          ok: true,
          status: 'confirm-required',
          message: 'Confirme a vinculação permanente deste aparelho.',
        };
      }

      return {
        ok: false,
        status: 'error',
        message: 'Formato não reconhecido. Use RVX-BAS-..., RVX-PLS-... ou um código Beta (RVX-B15/B30/VIP/DEV).',
      };
    },
    [devicePlatformSlot, handleSubmitBetaKey, serialNumber]
  );

  const handleConfirmPendingSlotBinding = useCallback(async () => {
    if (!pendingSlotBinding) return;
    setPendingSlotBinding((prev) => (prev ? { ...prev, busy: true, error: null } : null));

    const activeSerial = serialNumber || resolvePersistentDeviceSerial();
    const res = await bindDeviceSlotPermanently({
      licenseKey: pendingSlotBinding.row.license_key,
      platform: pendingSlotBinding.platform,
      deviceId: activeSerial,
      deviceName: getCurrentDeviceFriendlyName(),
    });

    if (!res.ok || !res.activeState) {
      setPendingSlotBinding((prev) =>
        prev
          ? {
              ...prev,
              busy: false,
              error: res.error || 'Não foi possível vincular este aparelho.',
            }
          : null
      );
      return;
    }

    setOnlineLicense(res.activeState);
    setPendingSlotBinding(null);
  }, [pendingSlotBinding, serialNumber]);

  const refreshOnlineLicenseStatus = useCallback(async () => {
    if (!onlineLicense) return;
    const refreshed = await refreshOnlineLicenseFromCloud(onlineLicense);
    setOnlineLicense(refreshed);
  }, [onlineLicense]);

  const deactivateOnlineLicenseLocal = useCallback(() => {
    clearSavedOnlineLicenseState();
    setOnlineLicense(null);
  }, []);

  const handleOwnerGenerateBetaKey = useCallback(
    async (params: {
      targetSerial: string;
      testerLabel: string;
      durationDays: BetaDurationDays;
    }): Promise<{ ok: boolean; entry?: GeneratedBetaKeyHistoryEntry; error?: string }> => {
      try {
        const generated = await generateBetaKey({
          serialNumber: params.targetSerial,
          durationDays: params.durationDays,
        });
        const entry: GeneratedBetaKeyHistoryEntry = {
          id: `beta-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          betaKey: generated.betaKey,
          targetSerial: generated.targetSerial,
          testerLabel: params.testerLabel,
          durationDays: params.durationDays,
          createdAt: Date.now(),
          expiresAt: generated.expiresAt,
        };
        const updatedHistory = [entry, ...ownerBetaHistory].slice(0, 50);
        await saveOwnerBetaHistory(updatedHistory);
        setOwnerBetaHistory(updatedHistory);
        return { ok: true, entry };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Falha ao gerar Chave Beta.',
        };
      }
    },
    [ownerBetaHistory]
  );

  const handleChangeSimulatedChannel = useCallback(
    async (channel: DistributionChannel | null) => {
      const next: OwnerSimulationFlags = {
        ...ownerSimFlags,
        simulatedChannel: channel,
      };
      await saveOwnerSimulationFlags(next);
      setOwnerSimFlags(next);
    },
    [ownerSimFlags]
  );

  const handleToggleSimulateOfficialAppInstalled = useCallback(
    async (enabled: boolean) => {
      const next: OwnerSimulationFlags = {
        ...ownerSimFlags,
        simulateOfficialAppInstalled: enabled,
      };
      await saveOwnerSimulationFlags(next);
      setOwnerSimFlags(next);
      if (enabled) {
        setOfficialAppDismissedSession(false);
      } else {
        setOfficialAppModalOpen(false);
      }
    },
    [ownerSimFlags]
  );

  const openSupportModal = useCallback(
    async (params?: {
      currentScreen?: string;
      activeVoiceEngine?: string;
      appBundleEdition?: AppBundleEdition;
    }) => {
      const [screenshot, deviceProfile] = await Promise.all([
        captureAppScreenshot(),
        getDeviceProfile(),
      ]);
      const diagPlan = isBetaActive && !ownerModeActive ? 'beta' : activePlan;
      const diagnostics = collectSafeDiagnostics({
        serialNumber,
        activePlan: diagPlan,
        betaExpiresAtIso:
          isBetaActive && betaAccess?.expiresAt
            ? new Date(betaAccess.expiresAt).toISOString()
            : null,
        distributionChannel,
        appBundleEdition: params?.appBundleEdition ?? 'light',
        uiLanguage: language,
        activeVoiceEngine: params?.activeVoiceEngine ?? 'device',
        currentScreen: params?.currentScreen ?? 'app',
        deviceProfile,
        userIdentity: userRegistration
          ? { name: userRegistration.fullName, email: userRegistration.email }
          : null,
      });
      setSupportScreenshot(screenshot);
      setSupportDiagnostics(diagnostics);
      setSupportModalOpen(true);
    },
    [
      activePlan,
      betaAccess?.expiresAt,
      distributionChannel,
      isBetaActive,
      language,
      ownerModeActive,
      serialNumber,
      userRegistration,
    ]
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

      let nextUsage = rolloverMonthlyUsageIfNeeded(monthlyUsageRef.current);
      let usageChanged = false;

      // Track Basic slot assignment
      if (importedBookIds.length > 0) {
        for (const id of importedBookIds) {
          const res = recordBookImportedIntoBasicSlot(nextUsage, id);
          nextUsage = res.updated;
        }
        usageChanged = true;
      }

      // Track Free browser trial imports strictly inside the AES-GCM encrypted vault
      if (activePlan === 'free' && !isInstalled) {
        const idsToTrack =
          importedBookIds.length > 0
            ? importedBookIds
            : Array.from({ length: importedCount }, (_, i) => `trial-${Date.now()}-${i}`);
        nextUsage = recordFreeBrowserTrialImport(nextUsage, idsToTrack);
        usageChanged = true;

        const nextTrialTotal = nextUsage.browserTrialImportsUsed ?? 0;
        setBrowserImportsCount(nextTrialTotal);
        try {
          window.localStorage.setItem(BROWSER_IMPORTS_STORAGE_KEY, String(nextTrialTotal));
        } catch {
          // Ignore storage restrictions
        }
      }

      if (usageChanged) {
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

  const getBrowserTrialDeleteWarningKind = useCallback(
    (bookId: string): BrowserTrialDeleteWarningKind => {
      const rolled = rolloverMonthlyUsageIfNeeded(monthlyUsageRef.current);
      return getFreeBrowserTrialDeleteWarning({
        plan: activePlan,
        isInstalled,
        state: rolled,
        bookId,
      });
    },
    [activePlan, isInstalled]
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

  // Owner Auth handlers (strictly PBKDF2 + encrypted vault, DEV-only — disabled in production)
  const handleSetupOwnerPassword = useCallback(
    async (pwd: string): Promise<{ ok: boolean; error?: string }> => {
      if (!PLAN_CONFIG.allowLocalOwnerSetup) {
        return {
          ok: false,
          error: 'O Modo Proprietário local está desativado em produção.',
        };
      }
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
      if (!PLAN_CONFIG.allowLocalOwnerSetup) {
        return { ok: false, error: 'O Modo Proprietário local está desativado em produção.' };
      }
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
      if (!PLAN_CONFIG.allowLocalOwnerSetup || !ownerAuthRecord) return;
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
      if (!PLAN_CONFIG.allowLocalOwnerSetup) {
        return { ok: false, error: 'O Modo Proprietário local está desativado em produção.' };
      }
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
    if (isInstalled || distributionChannel === 'play_store') return true;

    if (
      shouldRedirectWebInstallToPlayStore(distributionChannel, undefined, isDesktopDevice) &&
      DISTRIBUTION_CONFIG.playStoreUrl
    ) {
      window.location.href = DISTRIBUTION_CONFIG.playStoreUrl;
      return true;
    }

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
  }, [
    deferredPrompt,
    distributionChannel,
    hasValidConsent,
    isDesktopDevice,
    isInstalled,
    onAppInstalled,
    onRequestInstallConsent,
    platform,
  ]);

  const shouldShowBanner = useMemo(
    () =>
      !isDesktopDevice &&
      shouldShowInstallBanner({
        isInstalled,
        dismissedUntilMs,
        nowMs: Date.now(),
      }),
    [dismissedUntilMs, isDesktopDevice, isInstalled]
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

  const browserTrialImportsUsed = Math.max(
    0,
    monthlyUsage.browserTrialImportsUsed ?? browserImportsCount
  );

  const browserTrialUsage = useMemo(
    () =>
      getFreeBrowserTrialUsage({
        planStatus: activePlan,
        isInstalled,
        browserTrialImportsUsed,
        activeBrowserTrialBooksCount: monthlyUsage.browserTrialActiveBookIds?.length ?? 0,
      }),
    [
      activePlan,
      browserTrialImportsUsed,
      isInstalled,
      monthlyUsage.browserTrialActiveBookIds?.length,
    ]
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
      isDesktopDevice,
      detectedEnvironmentLabel,
      isOnline,
      hasNativePrompt: Boolean(deferredPrompt),
      platform,
      planStatus: activePlan,
      activePlan,
      realPlan,
      ownerModeActive,
      ownerAuthRecord,
      serialNumber,
      devicePlatformSlot,
      onlineLicense,
      userRegistration,
      betaAccess,
      isBetaActive,
      distributionChannel,
      monthlyUsage,
      basicSlotInfo,
      piperVoiceAccess,
      plusVoiceAccess,
      shouldShowBanner: shouldShowBanner && distributionChannel !== 'play_store',
      isPrompting,
      browserImportsCount,
      browserTrialImportsUsed,
      installedImportsCount,
      freeUsage,
      browserTrialUsage,
      installGateOpen,
      plusLimitOpen,
      browserTrialSlotNoticeOpen,
      openInstallGate,
      closeInstallGate,
      openPlusLimitModal,
      closePlusLimitModal,
      openBrowserTrialSlotNotice,
      closeBrowserTrialSlotNotice,
      openOwnerModal,
      openMiniRegistrationModal,
      openBetaActivationModal,
      openSubscriberLoginModal,
      openSupportModal,
      canAccessFeature,
      checkImportAccess,
      recordSuccessfulImport,
      recordDeletedBook,
      syncShelfBooksToSlots,
      checkDeleteSlotSwapWarning,
      getBrowserTrialDeleteWarningKind,
      consumeFreeNarrationPage,
      hasReachedFreeNarrationLimitNext,
      consumeOfflineNarrationPage,
      consumeCameraCapture,
      consumeTranslatedPage,
      triggerInstall,
      dismissBanner,
      activateUnifiedCode,
      refreshOnlineLicenseStatus,
      deactivateOnlineLicenseLocal,
    }),
    [
      activateUnifiedCode,
      activePlan,
      basicSlotInfo,
      betaAccess,
      browserImportsCount,
      browserTrialImportsUsed,
      browserTrialSlotNoticeOpen,
      browserTrialUsage,
      canAccessFeature,
      checkDeleteSlotSwapWarning,
      checkImportAccess,
      closeBrowserTrialSlotNotice,
      closeInstallGate,
      closePlusLimitModal,
      consumeCameraCapture,
      consumeFreeNarrationPage,
      consumeOfflineNarrationPage,
      consumeTranslatedPage,
      deactivateOnlineLicenseLocal,
      deferredPrompt,
      detectedEnvironmentLabel,
      devicePlatformSlot,
      dismissBanner,
      distributionChannel,
      freeUsage,
      getBrowserTrialDeleteWarningKind,
      hasReachedFreeNarrationLimitNext,
      installGateOpen,
      installedImportsCount,
      isBetaActive,
      isDesktopDevice,
      isInstalled,
      isOnline,
      isPrompting,
      monthlyUsage,
      onlineLicense,
      openBetaActivationModal,
      openBrowserTrialSlotNotice,
      openInstallGate,
      openMiniRegistrationModal,
      openOwnerModal,
      openPlusLimitModal,
      openSubscriberLoginModal,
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
      refreshOnlineLicenseStatus,
      serialNumber,
      shouldShowBanner,
      syncShelfBooksToSlots,
      triggerInstall,
      userRegistration,
    ]
  );

  return (
    <AppInstallContext.Provider value={value}>
      {children}

      {/* Stage 1 -> Stage 2: Optional Install Modal (never blocks desktop users) */}
      <InstallGateModal
        open={installGateOpen && !isInstalled && !isDesktopDevice && distributionChannel !== 'play_store'}
        platform={platform}
        isPrompting={isPrompting}
        onClose={closeInstallGate}
        onInstallClick={triggerInstallForGate}
      />

      {/* Friendly Free Browser Trial Slot-Occupied Notice (1 active PDF at a time, 1 swap left) */}
      <BottomSheet
        open={browserTrialSlotNoticeOpen}
        onClose={closeBrowserTrialSlotNotice}
        title={t('browserTrialSlotOccupiedTitle')}
        subtitle={t('browserTrialSlotOccupiedSubtitle')}
        maxWidthClass="md:max-w-md"
        zIndexClass="z-[72]"
      >
        <div className="space-y-4" data-testid="browser-trial-slot-modal">
          <div className="flex items-center gap-3.5 p-3.5 rounded-2xl rv-brand-surface">
            <RobVoxLogo size={42} className="shrink-0 rounded-xl shadow-md" />
            <p className="text-xs text-[#D1D5DB] leading-relaxed">
              {t('browserTrialSlotOccupiedBody')}
            </p>
          </div>
          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              onClick={() => {
                closeBrowserTrialSlotNotice();
                openPlusLimitModal('pdf-import');
              }}
              data-testid="browser-trial-slot-see-plans"
              className="w-full min-h-[46px] rounded-2xl rv-brand-cta text-sm font-semibold active:scale-[0.98] transition-transform cursor-pointer"
            >
              {t('browserTrialSeePlansCta')}
            </button>
            <button
              type="button"
              onClick={closeBrowserTrialSlotNotice}
              data-testid="browser-trial-slot-close"
              className="w-full min-h-[44px] rounded-2xl bg-rv-surface border border-rv-border text-sm font-semibold text-rv-text hover:bg-rv-hover active:scale-[0.98] transition-transform cursor-pointer"
            >
              {t('commonUnderstood')}
            </button>
          </div>
        </div>
      </BottomSheet>

      {/* Commercial 3-Plan Comparison Modal (Free, Básico Mensal, Plus Mensal) */}
      <PlusLimitModal
        open={plusLimitOpen}
        onClose={closePlusLimitModal}
        activePlan={activePlan}
        highlightedFeature={highlightedFeature}
        distributionChannel={distributionChannel}
        isDesktopDevice={isDesktopDevice}
        customBannerText={
          plusLimitCustomBanner === 'browser-trial-exhausted'
            ? t('browserTrialExhaustedBanner')
            : null
        }
        onOpenSubscriberLogin={openSubscriberLoginModal}
      />

      {/* Secret Owner Mode Modal (DEV-only — never rendered/activatable in production) */}
      <OwnerAccessModal
        open={ownerModalOpen && PLAN_CONFIG.allowLocalOwnerSetup}
        onClose={() => setOwnerModalOpen(false)}
        ownerAuthRecord={ownerAuthRecord}
        allowLocalSetup={PLAN_CONFIG.allowLocalOwnerSetup}
        deviceSerialNumber={serialNumber}
        betaHistory={ownerBetaHistory}
        simulatedChannel={ownerSimFlags.simulatedChannel}
        simulateOfficialAppInstalled={ownerSimFlags.simulateOfficialAppInstalled}
        detectedEnvironmentLabel={detectedEnvironmentLabel}
        browserTrialImportsUsed={browserTrialImportsUsed}
        onSetupPassword={handleSetupOwnerPassword}
        onVerifyPassword={handleVerifyOwnerPassword}
        onSelectSimulatedPlan={handleSelectSimulatedPlan}
        onResetMonthlyCounters={handleResetMonthlyCounters}
        onDisableOwnerMode={handleDisableOwnerMode}
        onChangePassword={handleChangeOwnerPassword}
        onGenerateBetaKey={handleOwnerGenerateBetaKey}
        onChangeSimulatedChannel={handleChangeSimulatedChannel}
        onToggleSimulateOfficialAppInstalled={handleToggleSimulateOfficialAppInstalled}
      />

      {/* Conditional Mini Registration Modal (Basic, Plus, Beta only — never forced in Free) */}
      <MiniRegistrationModal
        open={miniRegOpen}
        onClose={() => {
          setMiniRegOpen(false);
          pendingMiniRegCallbackRef.current = null;
        }}
        serialNumber={serialNumber}
        existingRegistration={userRegistration}
        contextSubtitle={miniRegContextSubtitle}
        onSave={handleSaveUserRegistration}
      />

      {/* Cross-Platform Passwordless Subscriber Access Modal */}
      <SubscriberLoginModal
        open={subscriberLoginOpen}
        onClose={() => setSubscriberLoginOpen(false)}
        defaultEmail={userRegistration?.email ?? ''}
      />

      {/* Pre-Configured Official Play Store App Detection & Duplicate Icon Prevention Modal */}
      <OfficialAppInstalledModal
        open={
          officialAppModalOpen &&
          distributionChannel === 'web' &&
          (!isDesktopDevice || officialAppSimulated)
        }
        simulated={officialAppSimulated}
        onContinueWeb={() => {
          setOfficialAppModalOpen(false);
          setOfficialAppDismissedSession(true);
        }}
      />

      {/* Gentle Beta Expiration Notice (preserves 100% of local PDFs, highlights & notes) */}
      <BottomSheet
        open={betaExpiredNoticeOpen}
        onClose={() => setBetaExpiredNoticeOpen(false)}
        title={t('betaExpiredModalTitle')}
        subtitle={t('betaExpiredModalSubtitle')}
        maxWidthClass="md:max-w-md"
        zIndexClass="z-[76]"
      >
        <div className="space-y-4" data-testid="beta-expired-notice-modal">
          <p className="text-sm text-rv-muted leading-relaxed">{t('betaExpiredModalBody')}</p>
          <button
            type="button"
            onClick={() => setBetaExpiredNoticeOpen(false)}
            className="w-full min-h-[46px] rounded-2xl rv-brand-cta text-sm font-semibold cursor-pointer"
          >
            {t('commonUnderstood')}
          </button>
        </div>
      </BottomSheet>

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

      {/* Mandatory Permanent 3-Device Slot Lock Confirmation Modal */}
      <BottomSheet
        open={pendingSlotBinding !== null}
        onClose={() => {
          if (!pendingSlotBinding?.busy) setPendingSlotBinding(null);
        }}
        title="Confirmar Vinculação Permanente"
        subtitle={
          pendingSlotBinding
            ? `Licença ${pendingSlotBinding.row.plan === 'plus' ? 'Plus' : 'Básico'} • Vaga: ${getPlatformSlotLabel(pendingSlotBinding.platform)}`
            : ''
        }
        maxWidthClass="md:max-w-md"
        zIndexClass="z-[84]"
      >
        {pendingSlotBinding && (
          <div className="space-y-4" data-testid="license-slot-confirm-modal">
            <div className="p-4 rounded-2xl bg-rv-surface border border-rv-accent/40 space-y-3">
              <div className="flex items-start gap-3">
                <span className="w-10 h-10 rounded-xl bg-rv-accent-soft text-rv-accent flex items-center justify-center shrink-0">
                  {pendingSlotBinding.platform === 'phone' ? (
                    <Smartphone className="w-5 h-5" aria-hidden="true" />
                  ) : pendingSlotBinding.platform === 'tablet' ? (
                    <Tablet className="w-5 h-5" aria-hidden="true" />
                  ) : (
                    <Laptop className="w-5 h-5" aria-hidden="true" />
                  )}
                </span>
                <p className="text-xs text-rv-text leading-relaxed">
                  {SLOT_BINDING_CONFIRMATION_MESSAGE}
                </p>
              </div>
              <div className="pt-2 border-t border-rv-border/70 flex items-center justify-between text-[11px] text-rv-muted">
                <span>Vaga selecionada:</span>
                <strong className="text-rv-accent">
                  {getPlatformSlotLabel(pendingSlotBinding.platform)} ({serialNumber})
                </strong>
              </div>
            </div>

            {pendingSlotBinding.error && (
              <div
                role="alert"
                className="flex items-start gap-2 p-3 rounded-xl bg-rv-danger-soft text-rv-danger border border-rv-danger/30 text-xs"
              >
                <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{pendingSlotBinding.error}</span>
              </div>
            )}

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              <button
                type="button"
                disabled={pendingSlotBinding.busy}
                onClick={() => setPendingSlotBinding(null)}
                data-testid="license-slot-confirm-cancel"
                className="flex-1 min-h-[46px] rounded-2xl border border-rv-border bg-rv-surface text-sm font-semibold text-rv-text hover:bg-rv-hover active:scale-[0.98] transition-transform cursor-pointer disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={pendingSlotBinding.busy}
                onClick={() => void handleConfirmPendingSlotBinding()}
                data-testid="license-slot-confirm-accept"
                className="flex-1 min-h-[46px] rounded-2xl rv-brand-cta text-sm font-semibold active:scale-[0.98] transition-transform cursor-pointer disabled:opacity-50"
              >
                {pendingSlotBinding.busy ? 'Vinculando...' : 'Vincular Agora'}
              </button>
            </div>
          </div>
        )}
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
