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
import { supabase } from '../supabaseClient.js';
import {
  ativarCodigoSeriePlus,
  derivarCodigoSeriePlus,
  excluirMinhaConta,
  formatarContadorDispositivos,
  lerLicencaDoCache,
  listarMeusDispositivos,
  obterLicencaAtual,
  obterOuGerarDeviceId,
  obterResumoDispositivosPlus,
  registrarDispositivoAtual,
  removerDispositivoUsuario,
  sair,
  type ActivatePlusSerialResult,
  type DeviceRegistrationStatus,
  type LicenseDeviceRecord,
  type LicenseSnapshot,
  type LicenseSource,
  type PlusDevicesSummary,
} from '../authService.js';
import { hasFeature, type FeatureKey, type LicenseTier } from '../config/features';
import { FeatureUpgradeModal } from '../components/FeatureUpgradeModal';
import { DeleteAccountConfirmModal } from '../components/DeleteAccountConfirmModal';
import { useAppInstall } from './AppInstallContext';

interface LicenseContextValue {
  userId: string | null;
  userEmail: string | null;
  deviceId: string;
  licenseStatus: string;
  licenseSource: LicenseSource;
  upgradedAt: string | null;
  plusSerialCode: string | null;
  plusDevicesSummary: PlusDevicesSummary;
  licenseDevices: LicenseDeviceRecord[];
  deviceStatus: DeviceRegistrationStatus | null;
  deviceSlotsLabel: string;
  loadingDevices: boolean;
  tier: LicenseTier;
  loading: boolean;
  canUse: (feature: FeatureKey) => boolean;
  isPlus: boolean;
  isBasicOrAbove: boolean;
  refreshLicense: () => Promise<LicenseSnapshot>;
  refreshMyDevices: () => Promise<LicenseDeviceRecord[]>;
  registerDeviceNow: () => Promise<DeviceRegistrationStatus>;
  removeUserDevice: (deviceRowId: string) => Promise<void>;
  activatePlusSerial: (serialCode: string) => Promise<ActivatePlusSerialResult>;
  signOutAccount: () => Promise<void>;
  deleteAccount: () => Promise<void>;
  openDeleteAccountModal: () => void;
  requestUpgrade: (feature: FeatureKey) => void;
}

const AUTO_REVALIDATE_COOLDOWN_MS = 4000;

const TIER_RANK: Record<LicenseTier, number> = {
  free: 0,
  basic: 1,
  plus: 2,
};

function resolveEffectiveTier(
  supabaseTier: LicenseTier,
  appPlan: LicenseTier,
  ownerModeActive: boolean
): LicenseTier {
  if (ownerModeActive) return appPlan;
  return TIER_RANK[appPlan] > TIER_RANK[supabaseTier] ? appPlan : supabaseTier;
}

const LicenseContext = createContext<LicenseContextValue | null>(null);

export function LicenseProvider({ children }: { children: ReactNode }) {
  const { activePlan, ownerModeActive, openPlusLimitModal } = useAppInstall();
  const deviceId = useMemo(() => obterOuGerarDeviceId(), []);
  const initialCache = useMemo(() => lerLicencaDoCache(), []);
  const [userId, setUserId] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(initialCache?.email ?? null);
  const [supabaseLicense, setSupabaseLicense] = useState<LicenseSnapshot>(
    initialCache ?? {
      tier: 'free',
      status: 'inactive',
      email: null,
      upgraded_at: null,
      license_id: null,
      serial_code: null,
      active_devices: [],
      max_devices: 1,
      activated_via_serial: false,
      source: 'default',
    }
  );
  const [loading, setLoading] = useState(true);
  const [licenseDevices, setLicenseDevices] = useState<LicenseDeviceRecord[]>([]);
  const [deviceStatus, setDeviceStatus] = useState<DeviceRegistrationStatus | null>(null);
  const [loadingDevices, setLoadingDevices] = useState(false);
  const [upgradeFeature, setUpgradeFeature] = useState<FeatureKey | null>(null);
  const [deleteAccountModalOpen, setDeleteAccountModalOpen] = useState(false);
  const syncInFlightRef = useRef(false);
  const lastAutoSyncAtRef = useRef(0);

  const refreshMyDevices = useCallback(async (): Promise<LicenseDeviceRecord[]> => {
    setLoadingDevices(true);
    try {
      const devices = await listarMeusDispositivos();
      setLicenseDevices(devices);
      return devices;
    } finally {
      setLoadingDevices(false);
    }
  }, []);

  const registerDeviceNow = useCallback(async (): Promise<DeviceRegistrationStatus> => {
    const status = await registrarDispositivoAtual();
    setDeviceStatus(status);
    if (!status.offlineFallback) {
      await refreshMyDevices();
    }
    return status;
  }, [refreshMyDevices]);

  const removeUserDevice = useCallback(
    async (deviceRowId: string): Promise<void> => {
      await removerDispositivoUsuario(deviceRowId);
      setLicenseDevices((prev) => prev.filter((item) => item.id !== deviceRowId));
      await refreshMyDevices();
    },
    [refreshMyDevices]
  );

  const syncCurrentLicense = useCallback(
    async (opts?: { silent?: boolean; forceRefresh?: boolean }): Promise<LicenseSnapshot> => {
      const silent = Boolean(opts?.silent);
      const forceRefresh = opts?.forceRefresh !== false;
      syncInFlightRef.current = true;
      if (!silent) {
        setLoading(true);
      }
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        const user = session?.user ?? null;
        setUserId(user?.id ?? null);

        const licenca = await obterLicencaAtual(supabase, { forceRefresh });
        lastAutoSyncAtRef.current = Date.now();
        setSupabaseLicense(licenca);
        setUserEmail(licenca.email ?? user?.email ?? null);

        if (user?.id) {
          void refreshMyDevices();
        } else {
          setLicenseDevices([]);
          setDeviceStatus(null);
        }

        return licenca;
      } catch {
        const cached = lerLicencaDoCache();
        if (cached) {
          const offlineFallback: LicenseSnapshot = { ...cached, source: 'cache_fallback' };
          setSupabaseLicense(offlineFallback);
          setUserEmail(cached.email ?? null);
          return offlineFallback;
        }
        const fallback: LicenseSnapshot = {
          tier: 'free',
          status: 'inactive',
          email: null,
          upgraded_at: null,
          expires_at: null,
          license_id: null,
          serial_code: null,
          active_devices: [],
          max_devices: 1,
          activated_via_serial: false,
          source: 'default',
        };
        setUserId(null);
        setUserEmail(null);
        setLicenseDevices([]);
        setDeviceStatus(null);
        setSupabaseLicense(fallback);
        return fallback;
      } finally {
        syncInFlightRef.current = false;
        if (!silent) {
          setLoading(false);
        }
      }
    },
    [refreshMyDevices]
  );

  const refreshLicense = useCallback(
    () => syncCurrentLicense({ silent: false, forceRefresh: true }),
    [syncCurrentLicense]
  );

  // Verifica sessão ativa e aplica permissões do tier (`free`, `basic`, `plus`) ao abrir o app,
  // ao voltar online e ao retornar ao primeiro plano (PWA / Web / APK Android via Capacitor)
  useEffect(() => {
    let active = true;

    void syncCurrentLicense({ silent: false, forceRefresh: true });

    const triggerForegroundRevalidation = () => {
      if (!active || syncInFlightRef.current) return;
      if (Date.now() - lastAutoSyncAtRef.current < AUTO_REVALIDATE_COOLDOWN_MS) return;
      void syncCurrentLicense({ silent: true, forceRefresh: true });
    };

    const handleOnline = () => {
      if (active) void syncCurrentLicense({ silent: true, forceRefresh: true });
    };
    const handleLicenseUpdated = () => {
      if (active) void syncCurrentLicense({ silent: true, forceRefresh: true });
    };
    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        triggerForegroundRevalidation();
      }
    };
    const handleWindowFocus = () => {
      triggerForegroundRevalidation();
    };
    const handlePageShow = () => {
      triggerForegroundRevalidation();
    };
    const handleAppResume = () => {
      triggerForegroundRevalidation();
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('robvox:license-updated', handleLicenseUpdated);
    window.addEventListener('focus', handleWindowFocus);
    window.addEventListener('pageshow', handlePageShow);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    document.addEventListener('resume', handleAppResume);

    const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      const nextUserId = session?.user?.id ?? null;
      setUserId(nextUserId);
      setUserEmail(session?.user?.email ?? null);
      if (!nextUserId) {
        setLicenseDevices([]);
        setDeviceStatus(null);
        const cached = lerLicencaDoCache();
        if (cached?.activated_via_serial && cached.tier === 'plus') {
          setSupabaseLicense(cached);
          setUserEmail(cached.email ?? null);
          setLoading(false);
          return;
        }
        setSupabaseLicense({
          tier: 'free',
          status: 'inactive',
          email: null,
          upgraded_at: null,
          expires_at: null,
          license_id: null,
          serial_code: null,
          active_devices: [],
          max_devices: 1,
          activated_via_serial: false,
          source: 'default',
        });
        setLoading(false);
        return;
      }
      void obterLicencaAtual(supabase, { forceRefresh: true }).then((licenca) => {
        if (!active) return;
        lastAutoSyncAtRef.current = Date.now();
        setSupabaseLicense(licenca);
        setUserEmail(licenca.email ?? session?.user?.email ?? null);
        setLoading(false);
        void refreshMyDevices();
      });
    });

    return () => {
      active = false;
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('robvox:license-updated', handleLicenseUpdated);
      window.removeEventListener('focus', handleWindowFocus);
      window.removeEventListener('pageshow', handlePageShow);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      document.removeEventListener('resume', handleAppResume);
      authListener?.subscription?.unsubscribe();
    };
  }, [refreshMyDevices, syncCurrentLicense]);

  const activatePlusSerial = useCallback(
    async (serialCode: string): Promise<ActivatePlusSerialResult> => {
      const result = await ativarCodigoSeriePlus(serialCode);
      if (result.ok && result.licenca) {
        setSupabaseLicense(result.licenca);
        if (result.licenca.email) {
          setUserEmail(result.licenca.email);
        }
      }
      return result;
    },
    []
  );

  const signOutAccount = useCallback(async () => {
    await sair();
    setUserId(null);
    setUserEmail(null);
    setLicenseDevices([]);
    setDeviceStatus(null);
    setSupabaseLicense({
      tier: 'free',
      status: 'inactive',
      email: null,
      upgraded_at: null,
      license_id: null,
      serial_code: null,
      active_devices: [],
      max_devices: 1,
      activated_via_serial: false,
      source: 'default',
    });
  }, []);

  const deleteAccount = useCallback(async () => {
    await excluirMinhaConta();
    setUserId(null);
    setUserEmail(null);
    setLicenseDevices([]);
    setDeviceStatus(null);
    setSupabaseLicense({
      tier: 'free',
      status: 'inactive',
      email: null,
      upgraded_at: null,
      license_id: null,
      serial_code: null,
      active_devices: [],
      max_devices: 1,
      activated_via_serial: false,
      source: 'default',
    });
  }, []);

  const openDeleteAccountModal = useCallback(() => {
    setDeleteAccountModalOpen(true);
  }, []);

  const effectiveTier = resolveEffectiveTier(supabaseLicense.tier, activePlan, ownerModeActive);

  const plusSerialCode = useMemo(() => {
    if (effectiveTier !== 'plus') return null;
    if (supabaseLicense.serial_code) return supabaseLicense.serial_code;
    return derivarCodigoSeriePlus(
      supabaseLicense.license_id ?? userId ?? userEmail ?? deviceId
    );
  }, [deviceId, effectiveTier, supabaseLicense.license_id, supabaseLicense.serial_code, userEmail, userId]);

  const plusDevicesSummary = useMemo(() => {
    const base = obterResumoDispositivosPlus(
      effectiveTier === 'plus'
        ? { ...supabaseLicense, tier: 'plus', status: 'active' }
        : supabaseLicense,
      deviceId
    );
    if (licenseDevices.length > 0 && effectiveTier === 'plus') {
      const activeCount = Math.min(3, licenseDevices.length);
      return {
        ...base,
        activeCount,
        remainingSlots: Math.max(0, 3 - activeCount),
        label: formatarContadorDispositivos('plus', activeCount, 3),
      };
    }
    return base;
  }, [deviceId, effectiveTier, licenseDevices.length, supabaseLicense]);

  const deviceSlotsLabel = useMemo(() => {
    const maxSlots =
      deviceStatus?.max_slots && deviceStatus.max_slots > 0
        ? deviceStatus.max_slots
        : effectiveTier === 'plus'
          ? 3
          : 1;
    const usedSlots =
      licenseDevices.length > 0
        ? licenseDevices.length
        : typeof deviceStatus?.used_slots === 'number'
          ? deviceStatus.used_slots
          : effectiveTier === 'plus'
            ? plusDevicesSummary.activeCount
            : userId || userEmail
              ? 1
              : 0;
    return formatarContadorDispositivos(effectiveTier, usedSlots, maxSlots);
  }, [
    deviceStatus?.max_slots,
    deviceStatus?.used_slots,
    effectiveTier,
    licenseDevices.length,
    plusDevicesSummary.activeCount,
    userEmail,
    userId,
  ]);

  const canUse = useCallback(
    (feature: FeatureKey) => hasFeature(effectiveTier, feature),
    [effectiveTier]
  );

  const requestUpgrade = useCallback((feature: FeatureKey) => {
    setUpgradeFeature(feature);
  }, []);

  const value = useMemo<LicenseContextValue>(
    () => ({
      userId,
      userEmail,
      deviceId,
      licenseStatus: supabaseLicense.status,
      licenseSource: supabaseLicense.source ?? 'default',
      upgradedAt: supabaseLicense.upgraded_at ?? null,
      plusSerialCode,
      plusDevicesSummary,
      licenseDevices,
      deviceStatus,
      deviceSlotsLabel,
      loadingDevices,
      tier: effectiveTier,
      loading,
      canUse,
      isPlus: effectiveTier === 'plus',
      isBasicOrAbove: effectiveTier === 'basic' || effectiveTier === 'plus',
      refreshLicense,
      refreshMyDevices,
      registerDeviceNow,
      removeUserDevice,
      activatePlusSerial,
      signOutAccount,
      deleteAccount,
      openDeleteAccountModal,
      requestUpgrade,
    }),
    [
      activatePlusSerial,
      canUse,
      deleteAccount,
      deviceId,
      deviceSlotsLabel,
      deviceStatus,
      effectiveTier,
      licenseDevices,
      loading,
      loadingDevices,
      openDeleteAccountModal,
      plusDevicesSummary,
      plusSerialCode,
      refreshLicense,
      refreshMyDevices,
      registerDeviceNow,
      removeUserDevice,
      requestUpgrade,
      signOutAccount,
      supabaseLicense.source,
      supabaseLicense.status,
      supabaseLicense.upgraded_at,
      userEmail,
      userId,
    ]
  );

  return (
    <LicenseContext.Provider value={value}>
      {children}
      <FeatureUpgradeModal
        open={upgradeFeature !== null}
        feature={upgradeFeature}
        tier={effectiveTier}
        onClose={() => setUpgradeFeature(null)}
        onProceedToPlans={() => openPlusLimitModal()}
      />
      <DeleteAccountConfirmModal
        open={deleteAccountModalOpen}
        userEmail={userEmail}
        onClose={() => setDeleteAccountModalOpen(false)}
        onConfirmDelete={deleteAccount}
      />
    </LicenseContext.Provider>
  );
}

export function useAppLicense(): LicenseContextValue {
  const ctx = useContext(LicenseContext);
  if (!ctx) {
    throw new Error('useAppLicense must be used inside LicenseProvider');
  }
  return ctx;
}
