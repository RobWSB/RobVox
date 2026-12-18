import { useEffect, useState } from 'react';
import { getSupabaseClient } from '../services/supabaseClient';
import { hasFeature, type FeatureKey, type LicenseTier } from '../config/features';

const CACHE_KEY = 'robvox_license_cache';

export function useLicense(userId: string | null) {
  const [tier, setTier] = useState<LicenseTier>(() => {
    try {
      const cached = localStorage.getItem(CACHE_KEY);
      if (cached) {
        const parsed = JSON.parse(cached) as { userId: string; tier: LicenseTier };
        if (parsed.userId === userId) return parsed.tier;
      }
    } catch {
      // ignora erro de leitura no cache local
    }
    return 'free';
  });

  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!userId) {
      setTier('free');
      setLoading(false);
      return;
    }

    let cancelled = false;

    async function fetchLicense() {
      const supabase = getSupabaseClient();
      const { data, error } = await supabase
        .from('user_licenses')
        .select('tier')
        .eq('user_id', userId)
        .single();

      if (!cancelled && !error && data?.tier) {
        const nextTier = data.tier as LicenseTier;
        setTier(nextTier);
        localStorage.setItem(CACHE_KEY, JSON.stringify({ userId, tier: nextTier }));
      }
      if (!cancelled) setLoading(false);
    }

    fetchLicense();
    return () => {
      cancelled = true;
    };
  }, [userId]);

  return {
    tier,
    loading,
    canUse: (feature: FeatureKey) => hasFeature(tier, feature),
    isPlus: tier === 'plus',
    isBasicOrAbove: tier === 'basic' || tier === 'plus',
  };
}
