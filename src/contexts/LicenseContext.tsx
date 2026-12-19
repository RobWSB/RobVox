import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { getSupabaseClient } from '../services/supabaseClient';
import { useLicense } from '../hooks/useLicense';
import { hasFeature, type FeatureKey, type LicenseTier } from '../config/features';
import { FeatureUpgradeModal } from '../components/FeatureUpgradeModal';
import { useAppInstall } from './AppInstallContext';

interface LicenseContextValue {
  userId: string | null;
  tier: LicenseTier;
  loading: boolean;
  canUse: (feature: FeatureKey) => boolean;
  isPlus: boolean;
  isBasicOrAbove: boolean;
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
  const [userId, setUserId] = useState<string | null>(null);
  const [upgradeFeature, setUpgradeFeature] = useState<FeatureKey | null>(null);

  useEffect(() => {
    let active = true;
    const supabase = getSupabaseClient();

    void supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!active) return;
        setUserId(data.session?.user?.id ?? null);
      })
      .catch(() => {
        if (active) setUserId(null);
      });

    const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!active) return;
      setUserId(session?.user?.id ?? null);
    });

    return () => {
      active = false;
      authListener?.subscription?.unsubscribe();
    };
  }, []);

  const license = useLicense(userId);
  const effectiveTier = resolveEffectiveTier(license.tier, activePlan, ownerModeActive);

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
      tier: effectiveTier,
      loading: license.loading,
      canUse,
      isPlus: effectiveTier === 'plus',
      isBasicOrAbove: effectiveTier === 'basic' || effectiveTier === 'plus',
      requestUpgrade,
    }),
    [canUse, effectiveTier, license.loading, requestUpgrade, userId]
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
