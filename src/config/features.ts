export type LicenseTier = 'free' | 'basic' | 'plus';

export type FeatureKey =
  | 'pdf_offline'
  | 'tts_sanitized'
  | 'reading_3d'
  | 'inline_figures'
  | 'custom_dictionary'
  | 'multi_bookmarks'
  | 'audio_export';

export const TIER_FEATURES: Record<LicenseTier, Record<FeatureKey, boolean>> = {
  free: {
    pdf_offline: true,
    tts_sanitized: true,
    reading_3d: false,
    inline_figures: false,
    custom_dictionary: false,
    multi_bookmarks: false,
    audio_export: false,
  },
  basic: {
    pdf_offline: true,
    tts_sanitized: true,
    reading_3d: false,
    inline_figures: false,
    custom_dictionary: false,
    multi_bookmarks: false,
    audio_export: false,
  },
  plus: {
    pdf_offline: true,
    tts_sanitized: true,
    reading_3d: true,
    inline_figures: true,
    custom_dictionary: true,
    multi_bookmarks: true,
    audio_export: true,
  },
};

export function hasFeature(tier: LicenseTier, feature: FeatureKey): boolean {
  return Boolean(TIER_FEATURES[tier]?.[feature]);
}
