import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { supabase } from '../supabaseClient.js';
import {
  lerLicencaDoCache,
  obterLicencaAtual,
  sair,
  type LicenseSnapshot,
} from '../authService.js';
import { hasFeature, type FeatureKey, type LicenseTier } from '../config/features';
import { FeatureUpgradeModal } from '../components/FeatureUpgradeModal';
import { useAppInstall } from './AppInstallContext';

interface LicenseContextValue {
  userId: string | null;
  userEmail: string | null;
  licenseStatus: string;
  upgradedAt: string | null;
  tier: LicenseTier;
  loading: boolean;
  canUse: (feature: FeatureKey) => boolean;
  isPlus: boolean;
  isBasicOrAbove: boolean;
  refreshLicense: () => Promise<LicenseSnapshot>;
  signOutAccount: () => Promise<void>;
  requestUpgrade: (feature: FeatureKey) => void;
}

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
  const initialCache = useMemo(() => lerLicencaDoCache(), []);
  const [userId, setUserId] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(initialCache?.email ?? null);
  const [supabaseLicense, setSupabaseLicense] = useState<LicenseSnapshot>(
    initialCache ?? {
      tier: 'free',
      status: 'inactive',
      email: null,
      upgraded_at: null,
      source: 'default',
    }
  );
  const [loading, setLoading] = useState(true);
  const [upgradeFeature, setUpgradeFeature] = useState<FeatureKey | null>(null);

  const syncCurrentLicense = useCallback(async (): Promise<LicenseSnapshot> => {
    setLoading(true);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      const user = session?.user ?? null;
      setUserId(user?.id ?? null);

      const licenca = await obterLicencaAtual();
      setSupabaseLicense(licenca);
      setUserEmail(licenca.email ?? user?.email ?? null);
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
        source: 'default',
      };
      setUserId(null);
      setUserEmail(null);
      setSupabaseLicense(fallback);
      return fallback;
    } finally {
      setLoading(false);
    }
  }, []);

  // Verifica sessão ativa e aplica permissões do tier (`free`, `basic`, `plus`) ao abrir o app
  // (inclusive offline via cache local) e revalida automaticamente ao voltar online
  useEffect(() => {
    let active = true;

    void syncCurrentLicense();

    const handleOnline = () => {
      if (active) void syncCurrentLicense();
    };
    window.addEventListener('online', handleOnline);

    const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      const nextUserId = session?.user?.id ?? null;
      setUserId(nextUserId);
      setUserEmail(session?.user?.email ?? null);
      if (!nextUserId) {
        setSupabaseLicense({
          tier: 'free',
          status: 'inactive',
          email: null,
          upgraded_at: null,
          source: 'default',
        });
        setLoading(false);
        return;
      }
      void obterLicencaAtual().then((licenca) => {
        if (!active) return;
        setSupabaseLicense(licenca);
        setUserEmail(licenca.email ?? session?.user?.email ?? null);
        setLoading(false);
      });
    });

    return () => {
      active = false;
      window.removeEventListener('online', handleOnline);
      authListener?.subscription?.unsubscribe();
    };
  }, [syncCurrentLicense]);

  const signOutAccount = useCallback(async () => {
    await sair();
    setUserId(null);
    setUserEmail(null);
    setSupabaseLicense({
      tier: 'free',
      status: 'inactive',
      email: null,
      upgraded_at: null,
      source: 'default',
    });
  }, []);

  const effectiveTier = resolveEffectiveTier(supabaseLicense.tier, activePlan, ownerModeActive);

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
      licenseStatus: supabaseLicense.status,
      upgradedAt: supabaseLicense.upgraded_at ?? null,
      tier: effectiveTier,
      loading,
      canUse,
      isPlus: effectiveTier === 'plus',
      isBasicOrAbove: effectiveTier === 'basic' || effectiveTier === 'plus',
      refreshLicense: syncCurrentLicense,
      signOutAccount,
      requestUpgrade,
    }),
    [
      canUse,
      effectiveTier,
      loading,
      requestUpgrade,
      signOutAccount,
      supabaseLicense.status,
      supabaseLicense.upgraded_at,
      syncCurrentLicense,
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
