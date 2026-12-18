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
import type { FeatureKey, LicenseTier } from '../config/features';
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

const LicenseContext = createContext<LicenseContextValue | null>(null);

export function LicenseProvider({ children }: { children: ReactNode }) {
  const { openPlusLimitModal } = useAppInstall();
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

  const requestUpgrade = useCallback((feature: FeatureKey) => {
    setUpgradeFeature(feature);
  }, []);

  const value = useMemo<LicenseContextValue>(
    () => ({
      userId,
      tier: license.tier,
      loading: license.loading,
      canUse: license.canUse,
      isPlus: license.isPlus,
      isBasicOrAbove: license.isBasicOrAbove,
      requestUpgrade,
    }),
    [
      license.canUse,
      license.isBasicOrAbove,
      license.isPlus,
      license.loading,
      license.tier,
      requestUpgrade,
      userId,
    ]
  );

  return (
    <LicenseContext.Provider value={value}>
      {children}
      <FeatureUpgradeModal
        open={upgradeFeature !== null}
        feature={upgradeFeature}
        tier={license.tier}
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
