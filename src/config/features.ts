export type LicenseTier = 'free' | 'basic' | 'plus';

export type FeatureKey =
  | 'pdf_offline'
  | 'tts_sanitized'
  | 'custom_folders'
  | 'reading_3d'
  | 'inline_figures'
  | 'custom_accent_color'
  | 'captures_camera'
  | 'custom_dictionary'
  | 'multi_bookmarks'
  | 'audio_export'
  | 'scientific_search'
  | 'public_library_tts';

export const TIER_FEATURES: Record<LicenseTier, Record<FeatureKey, boolean>> = {
  free: {
    pdf_offline: true,
    tts_sanitized: true,
    custom_folders: false,
    reading_3d: false,
    inline_figures: false,
    custom_accent_color: false,
    captures_camera: false,
    custom_dictionary: false,
    multi_bookmarks: false,
    audio_export: false,
    scientific_search: false,
    public_library_tts: false,
  },
  basic: {
    pdf_offline: true,
    tts_sanitized: true,
    custom_folders: true,
    reading_3d: false,
    inline_figures: false,
    custom_accent_color: false,
    captures_camera: false,
    custom_dictionary: false,
    multi_bookmarks: false,
    audio_export: false,
    scientific_search: false,
    public_library_tts: false,
  },
  plus: {
    pdf_offline: true,
    tts_sanitized: true,
    custom_folders: true,
    reading_3d: true,
    inline_figures: true,
    custom_accent_color: true,
    captures_camera: true,
    custom_dictionary: true,
    multi_bookmarks: true,
    audio_export: true,
    scientific_search: true,
    public_library_tts: true,
  },
};

export function hasFeature(tier: LicenseTier, feature: FeatureKey): boolean {
  return Boolean(TIER_FEATURES[tier]?.[feature]);
}
