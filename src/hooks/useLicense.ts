import { useCallback, useEffect, useState } from 'react';
import { hasFeature, type FeatureKey, type LicenseTier } from '../config/features';
import {
  LICENSE_CACHE_KEY,
  obterLicencaAtual,
  type LicenseSnapshot,
} from '../authService.js';

export function useLicense(userId: string | null) {
  const [tier, setTier] = useState<LicenseTier>(() => {
    try {
      const cached = localStorage.getItem(LICENSE_CACHE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached) as { userId: string; tier: LicenseTier };
        if (parsed.userId === userId) return parsed.tier;
      }
    } catch {
      // ignora erro de leitura no cache local
    }
    return 'free';
  });

  const [snapshot, setSnapshot] = useState<LicenseSnapshot>({
    tier: 'free',
    status: 'inactive',
    email: null,
    upgraded_at: null,
  });
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    if (!userId) {
      setTier('free');
      setSnapshot({ tier: 'free', status: 'inactive', email: null, upgraded_at: null });
      setLoading(false);
      return;
    }

    setLoading(true);
    const licenca = await obterLicencaAtual();
    setTier(licenca.tier);
    setSnapshot(licenca);
    setLoading(false);
  }, [userId]);

  useEffect(() => {
    let cancelled = false;

    if (!userId) {
      setTier('free');
      setSnapshot({ tier: 'free', status: 'inactive', email: null, upgraded_at: null });
      setLoading(false);
      return;
    }

    setLoading(true);
    void obterLicencaAtual().then((licenca) => {
      if (cancelled) return;
      setTier(licenca.tier);
      setSnapshot(licenca);
      setLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [userId]);

  return {
    tier,
    status: snapshot.status,
    email: snapshot.email,
    upgradedAt: snapshot.upgraded_at ?? null,
    loading,
    refresh,
    canUse: (feature: FeatureKey) => hasFeature(tier, feature),
    isPlus: tier === 'plus',
    isBasicOrAbove: tier === 'basic' || tier === 'plus',
  };
}
