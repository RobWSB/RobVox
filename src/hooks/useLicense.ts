import { useCallback, useEffect, useState } from 'react';
import { hasFeature, type FeatureKey, type LicenseTier } from '../config/features';
import {
  lerLicencaDoCache,
  obterLicencaAtual,
  type LicenseSnapshot,
} from '../authService.js';

export function useLicense(userId: string | null) {
  const [snapshot, setSnapshot] = useState<LicenseSnapshot>(() => {
    const cached = lerLicencaDoCache();
    if (cached) return { ...cached, source: 'cache_offline' };
    return {
      tier: 'free',
      status: 'inactive',
      email: null,
      upgraded_at: null,
      source: 'default',
    };
  });
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    const licenca = await obterLicencaAtual();
    setSnapshot(licenca);
    setLoading(false);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);

    void obterLicencaAtual().then((licenca) => {
      if (cancelled) return;
      setSnapshot(licenca);
      setLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [userId]);

  const tier: LicenseTier = snapshot.tier;

  return {
    tier,
    status: snapshot.status,
    email: snapshot.email,
    upgradedAt: snapshot.upgraded_at ?? null,
    source: snapshot.source ?? 'default',
    loading,
    refresh,
    canUse: (feature: FeatureKey) => hasFeature(tier, feature),
    isPlus: tier === 'plus',
    isBasicOrAbove: tier === 'basic' || tier === 'plus',
  };
}
