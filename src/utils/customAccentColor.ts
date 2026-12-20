import type { ThemeProfile } from '../types/robvox';
import {
  CUSTOM_THEME_HEX_STORAGE_KEY,
  THEME_COLOR_PRESETS,
  applyHarmonicThemeToDocument,
  contrastRatio,
  generateHarmonicThemePalette,
  hexToHsl,
  hexToRgb,
  hslToHex,
  loadSavedCustomThemeHex,
  normalizeHex,
  relativeLuminance,
  rgbToHex,
  saveCustomThemeHex,
} from './themePalette';

export const CUSTOM_ACCENT_STORAGE_KEY = CUSTOM_THEME_HEX_STORAGE_KEY;

export interface AccentPreset {
  readonly id: string;
  readonly label: string;
  readonly hex: string;
  readonly description?: string;
}

export const ACCENT_COLOR_PRESETS: readonly AccentPreset[] = THEME_COLOR_PRESETS;

export interface AdaptiveAccentTokens {
  accent: string;
  accentHover: string;
  accentSoft: string;
  accentContrast: string;
  secondaryAccent: string;
  brandBtnBg: string;
  brandBtnHover: string;
  brandBtnFg: string;
  brandBarGradient: string;
  karaokeBg: string;
  karaokeRing: string;
}

export {
  hexToRgb,
  rgbToHex,
  hexToHsl,
  hslToHex,
  relativeLuminance,
  contrastRatio,
};

export function normalizeAccentHex(raw: string | null | undefined): string | null {
  return normalizeHex(raw);
}

/**
 * Generates an accessible, contrast-safe CSS custom property palette from any hex color
 * for both dark (`audio-dark`) and light (`editorial`, `study`) themes.
 * Delegates to the full harmonic theme generator in `themePalette.ts`.
 */
export function computeAdaptiveAccentPalette(
  rawHex: string,
  isDarkTheme: boolean
): AdaptiveAccentTokens {
  const palette = generateHarmonicThemePalette(rawHex, isDarkTheme ? 'dark' : 'light');
  return {
    accent: palette.accent,
    accentHover: palette.accentHover,
    accentSoft: palette.accentSoftSolid,
    accentContrast: palette.onAccent,
    secondaryAccent: palette.secondaryAccent,
    brandBtnBg: palette.gradient,
    brandBtnHover: palette.gradientHover,
    brandBtnFg: palette.onGradient,
    brandBarGradient: palette.barGradient,
    karaokeBg: palette.karaokeBg,
    karaokeRing: palette.karaokeRing,
  };
}

export function loadSavedCustomAccentHex(): string | null {
  return loadSavedCustomThemeHex();
}

export function saveCustomAccentHex(hex: string | null): void {
  saveCustomThemeHex(hex);
}

export function applyCustomAccentToDocument(
  hex: string | null,
  theme: ThemeProfile,
  editorialSepia = false
): void {
  applyHarmonicThemeToDocument(hex, theme, editorialSepia);
}
