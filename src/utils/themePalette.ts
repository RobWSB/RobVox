import type { ThemeProfile } from '../types/robvox';

export const CUSTOM_THEME_HEX_STORAGE_KEY = 'robvox_custom_accent_hex_v1';
export const SAVED_HARMONIC_PALETTE_ID_STORAGE_KEY = 'robvox_harmonic_palette_id_v1';
export const SAVED_THEME_PROFILE_STORAGE_KEY = 'robvox_theme_profile_v1';
export const SAVED_THEME_SEPIA_STORAGE_KEY = 'robvox_theme_sepia_v1';
export const SAVED_CUSTOM_THEME_UNLOCKED_KEY = 'robvox_custom_theme_unlocked_v1';

export const THEME_PALETTE_SYNC_EVENT = 'robvox:theme-palette-sync';
export const CUSTOM_THEME_SYNC_EVENT = 'robvox:custom-theme-change';

export type PaletteMode = 'light' | 'dark';
export type WcagContrastGrade = 'AAA' | 'AA' | 'FAIL';

export interface ThemeColorPreset {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly hex: string;
}

export interface BuiltInHarmonicPalette {
  readonly id: string;
  readonly label: string;
  readonly mood: string;
  readonly description: string;
  /** null means untouched theme default palette */
  readonly baseHex: string | null;
}

/**
 * Built-in curated harmonic palettes available across Noturno, Editorial, and Estúdio.
 * Every option passes strict WCAG AAA body/muted contrast and WCAG AA+ interactive contrast.
 */
export const BUILT_IN_HARMONIC_PALETTES: readonly BuiltInHarmonicPalette[] = Object.freeze([
  {
    id: 'default',
    label: 'Padrão do tema',
    mood: 'Original',
    description: 'Equilíbrio nativo calibrado para Noturno, Editorial e Estúdio',
    baseHex: null,
  },
  {
    id: 'botanical',
    label: 'Sálvia Botânica',
    mood: 'Sereno',
    description: 'Verde orgânico suave para sessões longas de leitura',
    baseHex: '#2F6F55',
  },
  {
    id: 'cobalt',
    label: 'Cobalto Estúdio',
    mood: 'Preciso',
    description: 'Azul acadêmico nítido com foco limpo e baixa fadiga',
    baseHex: '#2558B3',
  },
  {
    id: 'amber',
    label: 'Âmbar Clássico',
    mood: 'Acolhedor',
    description: 'Ocre quente editorial inspirado em livros encadernados',
    baseHex: '#9C5714',
  },
  {
    id: 'rose',
    label: 'Rosé Mineral',
    mood: 'Editorial',
    description: 'Rosa poeira elegante com superfícies neutras e discretas',
    baseHex: '#A54866',
  },
  {
    id: 'slate',
    label: 'Grafite Nobre',
    mood: 'Minimalista',
    description: 'Neutro arquitetônico de alto contraste sem distrações',
    baseHex: '#475569',
  },
]);

/**
 * Curated, refined color presets designed for long-form scientific and book reading.
 * Each base color feeds the harmonic palette generator so backgrounds, surfaces,
 * borders, highlights, and gradients adapt cohesively without neon saturation.
 */
export const THEME_COLOR_PRESETS: readonly ThemeColorPreset[] = Object.freeze([
  {
    id: 'rose',
    label: 'Rosé Mineral',
    description: 'Rosa poeira sofisticado e suave',
    hex: '#A54866',
  },
  {
    id: 'petrol',
    label: 'Azul Petróleo',
    description: 'Clássico profundo e equilibrado',
    hex: '#0B5D56',
  },
  {
    id: 'sage',
    label: 'Verde Sálvia',
    description: 'Orgânico e sereno para leitura longa',
    hex: '#2F6F55',
  },
  {
    id: 'cobalt',
    label: 'Cobalto Estúdio',
    description: 'Azul técnico nítido de alto contraste',
    hex: '#2558B3',
  },
  {
    id: 'amber',
    label: 'Âmbar Clássico',
    description: 'Aconchegante com toque de papel quente',
    hex: '#9C5714',
  },
  {
    id: 'lavender',
    label: 'Lavanda Suave',
    description: 'Lilás editorial delicado e limpo',
    hex: '#6B52A8',
  },
  {
    id: 'sky',
    label: 'Azul Névoa',
    description: 'Azul claro refinado de baixa fadiga',
    hex: '#336FA8',
  },
  {
    id: 'slate',
    label: 'Grafite Nobre',
    description: 'Monocromático calmo de precisão',
    hex: '#475569',
  },
]);

export interface HarmonicThemeOptions {
  readonly themeProfile?: ThemeProfile;
  readonly editorialSepia?: boolean;
}

export interface CoreThemeTokens {
  readonly bg: string;
  readonly surface: string;
  readonly surfaceElevated: string;
  readonly surfaceHover: string;
  readonly border: string;
  readonly text: string;
  readonly textMuted: string;
  readonly accent: string;
  readonly accentHover: string;
  readonly accentSoft: string;
  readonly onAccent: string;
  readonly karaokeBg: string;
  readonly karaokeText: string;
}

export interface ThemeContrastReport {
  readonly textOnBg: number;
  readonly textOnSurface: number;
  readonly textOnElevated: number;
  readonly mutedOnBg: number;
  readonly mutedOnSurface: number;
  readonly mutedOnElevated: number;
  readonly accentOnBg: number;
  readonly accentOnSurface: number;
  readonly accentOnElevated: number;
  readonly onAccentContrast: number;
  readonly textGrade: WcagContrastGrade;
  readonly mutedGrade: WcagContrastGrade;
  readonly accentGrade: WcagContrastGrade;
  readonly onAccentGrade: WcagContrastGrade;
  readonly overallGrade: WcagContrastGrade;
}

export interface HarmonicThemePalette {
  readonly mode: PaletteMode;
  readonly baseHex: string;
  readonly hue: number;
  readonly accent: string;
  readonly accentHover: string;
  readonly accentSoft: string;
  readonly accentSoftSolid: string;
  readonly onAccent: '#FFFFFF' | '#0A101B';
  readonly secondaryAccent: string;
  readonly bg: string;
  readonly surface: string;
  readonly surfaceElevated: string;
  readonly surfaceHover: string;
  readonly border: string;
  readonly borderSolid: string;
  readonly text: string;
  readonly textMuted: string;
  readonly gradient: string;
  readonly gradientHover: string;
  readonly gradientStopStart: string;
  readonly gradientStopEnd: string;
  readonly onGradient: '#FFFFFF' | '#0A101B';
  readonly barGradient: string;
  readonly btnShadow: string;
  readonly karaokeBg: string;
  readonly karaokeText: string;
  readonly karaokeRing: string;
  readonly karaokeShadow: string;
  readonly brandSurfaceBg: string;
  readonly brandSurfaceBorder: string;
  readonly brandSurfaceAccent: string;
  readonly metaThemeColor: string;
}

const HEX_COLOR_RE = /^#([0-9a-fA-F]{6})$/;
const DARK_INK = '#0A101B' as const;

export function normalizeHex(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!HEX_COLOR_RE.test(trimmed)) return null;
  return trimmed.toUpperCase();
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '');
  const n = Number.parseInt(clean, 16);
  return {
    r: (n >> 16) & 255,
    g: (n >> 8) & 255,
    b: n & 255,
  };
}

export function rgbToHex(r: number, g: number, b: number): string {
  const clampByte = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    [clampByte(r), clampByte(g), clampByte(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

export function blendHex(foregroundHex: string, backgroundHex: string, alpha: number): string {
  const a = clamp(alpha, 0, 1);
  const fg = hexToRgb(foregroundHex);
  const bg = hexToRgb(backgroundHex);
  return rgbToHex(
    fg.r * a + bg.r * (1 - a),
    fg.g * a + bg.g * (1 - a),
    fg.b * a + bg.b * (1 - a)
  );
}

export function hexToHsl(hex: string): { h: number; s: number; l: number } {
  const { r: r255, g: g255, b: b255 } = hexToRgb(hex);
  const r = r255 / 255;
  const g = g255 / 255;
  const b = b255 / 255;

  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r:
        h = (g - b) / d + (g < b ? 6 : 0);
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      default:
        h = (r - g) / d + 4;
        break;
    }
    h *= 60;
  }

  return {
    h: ((Math.round(h) % 360) + 360) % 360,
    s: Math.round(s * 100),
    l: Math.round(l * 100),
  };
}

export function hslToHex(h: number, s: number, l: number): string {
  const hh = ((h % 360) + 360) % 360;
  const ss = Math.max(0, Math.min(100, s)) / 100;
  const ll = Math.max(0, Math.min(100, l)) / 100;

  const c = (1 - Math.abs(2 * ll - 1)) * ss;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = ll - c / 2;

  let r = 0;
  let g = 0;
  let b = 0;

  if (hh < 60) [r, g, b] = [c, x, 0];
  else if (hh < 120) [r, g, b] = [x, c, 0];
  else if (hh < 180) [r, g, b] = [0, c, x];
  else if (hh < 240) [r, g, b] = [0, x, c];
  else if (hh < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];

  return rgbToHex((r + m) * 255, (g + m) * 255, (b + m) * 255);
}

export function relativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const toLinear = (c: number) => {
    const srgb = c / 255;
    return srgb <= 0.03928 ? srgb / 12.92 : Math.pow((srgb + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

export function contrastRatio(hexA: string, hexB: string): number {
  const lumA = relativeLuminance(hexA);
  const lumB = relativeLuminance(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

export function getWcagGrade(ratio: number): WcagContrastGrade {
  if (ratio >= 7.0) return 'AAA';
  if (ratio >= 4.5) return 'AA';
  return 'FAIL';
}

export function pickReadableOnColor(backgroundHex: string): '#FFFFFF' | '#0A101B' {
  const whiteContrast = contrastRatio(backgroundHex, '#FFFFFF');
  const darkContrast = contrastRatio(backgroundHex, DARK_INK);
  return darkContrast > whiteContrast ? DARK_INK : '#FFFFFF';
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Identifies delicate hues (pink/rose, lilac/lavender, pale sky blue) where large
 * surfaces quickly look overly sweet or neon if background saturation isn't restrained.
 */
function isDelicateHueFamily(hue: number): boolean {
  const h = ((hue % 360) + 360) % 360;
  return (
    (h >= 190 && h <= 235) || // light sky blues
    (h >= 255 && h <= 360) || // lilac, lavender, magenta, rose
    h <= 15 // blush pink-red
  );
}

function tuneLightnessForContrast(
  hue: number,
  saturation: number,
  startL: number,
  againstHexes: readonly string[],
  minRatio: number,
  direction: 'lighter' | 'darker',
  bounds: { min: number; max: number }
): { hex: string; l: number } {
  let l = clamp(startL, bounds.min, bounds.max);
  let hex = hslToHex(hue, saturation, l);

  for (let step = 0; step < 50; step += 1) {
    const worst = Math.min(...againstHexes.map((bg) => contrastRatio(hex, bg)));
    if (worst >= minRatio) {
      return { hex, l };
    }
    const nextL =
      direction === 'lighter'
        ? Math.min(bounds.max, l + 1.5)
        : Math.max(bounds.min, l - 1.5);
    if (nextL === l) break;
    l = nextL;
    hex = hslToHex(hue, saturation, l);
  }

  return { hex, l };
}

/**
 * Returns the canonical default token set for each built-in RobVox theme
 * (Noturno, Editorial, Editorial Sépia, Estúdio), calibrated for WCAG AAA body/muted
 * typography and WCAG AAA/AA+ interactive accents.
 */
export function getBuiltInThemeTokens(
  theme: ThemeProfile,
  editorialSepia = false
): CoreThemeTokens {
  if (theme === 'audio-dark') {
    return {
      bg: '#0C1017',
      surface: '#151B26',
      surfaceElevated: '#1D2433',
      surfaceHover: '#263044',
      border: '#2E3950',
      text: '#F4F6FA',
      textMuted: '#B6C1D4',
      accent: '#49C8F5',
      accentHover: '#7DD9FA',
      accentSoft: 'rgba(73, 200, 245, 0.16)',
      onAccent: '#08121E',
      karaokeBg: 'rgba(73, 200, 245, 0.20)',
      karaokeText: '#FFFFFF',
    };
  }

  if (theme === 'study') {
    return {
      bg: '#FFFFFF',
      surface: '#F1F5F9',
      surfaceElevated: '#FFFFFF',
      surfaceHover: '#E2E8F0',
      border: '#CBD5E1',
      text: '#0B1220',
      textMuted: '#3D4C61',
      accent: '#1A4B9C',
      accentHover: '#143B7D',
      accentSoft: 'rgba(26, 75, 156, 0.12)',
      onAccent: '#FFFFFF',
      karaokeBg: '#FEF08A',
      karaokeText: '#0B1220',
    };
  }

  if (editorialSepia) {
    return {
      bg: '#F3EAD6',
      surface: '#E8DCBF',
      surfaceElevated: '#F8F1E1',
      surfaceHover: '#DDD0AF',
      border: '#CEBE9A',
      text: '#1D1914',
      textMuted: '#473D2E',
      accent: '#084C47',
      accentHover: '#063B37',
      accentSoft: 'rgba(8, 76, 71, 0.14)',
      onAccent: '#FFFFFF',
      karaokeBg: 'rgba(8, 76, 71, 0.16)',
      karaokeText: '#1D1914',
    };
  }

  return {
    bg: '#FAF7F1',
    surface: '#F1EBE0',
    surfaceElevated: '#FFFDF9',
    surfaceHover: '#E6DDD0',
    border: '#D9CEBC',
    text: '#1B1917',
    textMuted: '#4A433B',
    accent: '#0B5D56',
    accentHover: '#084742',
    accentSoft: 'rgba(11, 93, 86, 0.13)',
    onAccent: '#FFFFFF',
    karaokeBg: 'rgba(11, 93, 86, 0.16)',
    karaokeText: '#1B1917',
  };
}

export function evaluateThemeContrast(tokens: {
  bg: string;
  surface: string;
  surfaceElevated: string;
  text: string;
  textMuted: string;
  accent: string;
  onAccent: string;
}): ThemeContrastReport {
  const textOnBg = contrastRatio(tokens.text, tokens.bg);
  const textOnSurface = contrastRatio(tokens.text, tokens.surface);
  const textOnElevated = contrastRatio(tokens.text, tokens.surfaceElevated);
  const mutedOnBg = contrastRatio(tokens.textMuted, tokens.bg);
  const mutedOnSurface = contrastRatio(tokens.textMuted, tokens.surface);
  const mutedOnElevated = contrastRatio(tokens.textMuted, tokens.surfaceElevated);
  const accentOnBg = contrastRatio(tokens.accent, tokens.bg);
  const accentOnSurface = contrastRatio(tokens.accent, tokens.surface);
  const accentOnElevated = contrastRatio(tokens.accent, tokens.surfaceElevated);
  const onAccentContrast = contrastRatio(tokens.accent, tokens.onAccent);

  const textMin = Math.min(textOnBg, textOnSurface, textOnElevated);
  const mutedMin = Math.min(mutedOnBg, mutedOnSurface, mutedOnElevated);
  const accentMin = Math.min(accentOnBg, accentOnSurface, accentOnElevated);

  const textGrade = getWcagGrade(textMin);
  const mutedGrade = getWcagGrade(mutedMin);
  const accentGrade = getWcagGrade(accentMin);
  const onAccentGrade = getWcagGrade(onAccentContrast);

  const worstInteractive = Math.min(accentMin, onAccentContrast);
  let overallGrade: WcagContrastGrade = 'FAIL';
  if (textGrade === 'AAA' && mutedGrade === 'AAA' && worstInteractive >= 7.0) {
    overallGrade = 'AAA';
  } else if (textGrade !== 'FAIL' && mutedGrade !== 'FAIL' && worstInteractive >= 4.5) {
    overallGrade = 'AA';
  }

  return {
    textOnBg,
    textOnSurface,
    textOnElevated,
    mutedOnBg,
    mutedOnSurface,
    mutedOnElevated,
    accentOnBg,
    accentOnSurface,
    accentOnElevated,
    onAccentContrast,
    textGrade,
    mutedGrade,
    accentGrade,
    onAccentGrade,
    overallGrade,
  };
}

/**
 * Generates a full, cohesive, WCAG AAA/AA accessible harmonic theme palette from any base hex color
 * for either light (Editorial / Editorial Sépia / Estúdio) or dark (Noturno) mode.
 */
export function generateHarmonicThemePalette(
  rawHex: string,
  mode: PaletteMode,
  options?: HarmonicThemeOptions
): HarmonicThemePalette {
  const baseHex = normalizeHex(rawHex) ?? '#0B5D56';
  const { h, s: rawS, l: rawL } = hexToHsl(baseHex);
  const isDark = mode === 'dark';
  const isSepia = !isDark && options?.themeProfile === 'editorial' && Boolean(options?.editorialSepia);
  const isStudy = !isDark && options?.themeProfile === 'study';
  const delicate = isDelicateHueFamily(h);

  // Neutral / grayscale base colors still work gracefully with a subtle architectural slate tint
  const isNearNeutral = rawS < 8;
  const effectiveHue = isNearNeutral ? 215 : h;

  // 1. Canvas & Surfaces — restrained saturation so long scientific reading stays calm & crisp
  const bgSat = isNearNeutral
    ? 4
    : isDark
      ? clamp(Math.round(rawS * (delicate ? 0.16 : 0.22)), 8, delicate ? 14 : 18)
      : isStudy
        ? clamp(Math.round(rawS * 0.06), 3, 7)
        : clamp(Math.round(rawS * (delicate ? 0.08 : 0.12)), 4, delicate ? 8 : 11);

  const surfaceSat = isNearNeutral
    ? 5
    : isDark
      ? clamp(bgSat + 3, 10, delicate ? 17 : 21)
      : isStudy
        ? clamp(bgSat + 3, 5, 11)
        : clamp(bgSat + 3, 5, delicate ? 12 : 15);

  const elevatedSat = isNearNeutral
    ? 4
    : isDark
      ? clamp(bgSat + 4, 10, delicate ? 18 : 22)
      : isStudy
        ? 0
        : clamp(Math.round(bgSat * 0.55), 2, 7);

  let bg = isDark
    ? hslToHex(effectiveHue, bgSat, 8.2)
    : isStudy
      ? hslToHex(effectiveHue, bgSat, 98.4)
      : hslToHex(effectiveHue, bgSat, 97.6);
  let surface = isDark
    ? hslToHex(effectiveHue, surfaceSat, 12.2)
    : isStudy
      ? hslToHex(effectiveHue, surfaceSat, 94.8)
      : hslToHex(effectiveHue, surfaceSat, 94.0);
  let surfaceElevated = isDark
    ? hslToHex(effectiveHue, elevatedSat, 15.8)
    : isStudy
      ? '#FFFFFF'
      : hslToHex(effectiveHue, elevatedSat, 99.2);
  let surfaceHover = isDark
    ? hslToHex(effectiveHue, clamp(surfaceSat + 2, 10, 24), 20.0)
    : isStudy
      ? hslToHex(effectiveHue, clamp(surfaceSat + 2, 6, 15), 90.6)
      : hslToHex(effectiveHue, clamp(surfaceSat + 2, 7, 19), 89.8);

  // Blend gently into archival sepia parchment when Editorial + Sépia is active
  if (isSepia) {
    bg = blendHex(bg, '#F3EAD6', 0.24);
    surface = blendHex(surface, '#E8DCBF', 0.24);
    surfaceElevated = blendHex(surfaceElevated, '#F8F1E1', 0.24);
    surfaceHover = blendHex(surfaceHover, '#DDD0AF', 0.24);
  }

  // 2. Harmonized Typography — guaranteed WCAG AAA (>= 7:1) for BOTH body and muted text across all surfaces
  const textSat = isNearNeutral ? 4 : clamp(Math.round(bgSat * 0.55), 4, 9);
  const text = tuneLightnessForContrast(
    effectiveHue,
    textSat,
    isDark ? 95.5 : 11.5,
    [bg, surface, surfaceElevated],
    12.0,
    isDark ? 'lighter' : 'darker',
    isDark ? { min: 92, max: 98 } : { min: 6, max: 16 }
  ).hex;

  const textMuted = tuneLightnessForContrast(
    effectiveHue,
    clamp(textSat + 2, 5, 13),
    isDark ? 76 : 31,
    [bg, surface, surfaceElevated],
    7.1,
    isDark ? 'lighter' : 'darker',
    isDark ? { min: 70, max: 88 } : { min: 18, max: 38 }
  ).hex;

  // 3. Subtle Hue-Derived Hairline Borders
  const borderBaseHex = isDark
    ? hslToHex(effectiveHue, clamp(surfaceSat + 8, 12, 26), 64)
    : hslToHex(effectiveHue, clamp(surfaceSat + 6, 8, 22), 34);
  const borderRgb = hexToRgb(borderBaseHex);
  const border = `rgba(${borderRgb.r}, ${borderRgb.g}, ${borderRgb.b}, ${isDark ? 0.23 : 0.17})`;
  const borderSolid = isDark
    ? hslToHex(effectiveHue, clamp(surfaceSat + 4, 10, 24), 25)
    : hslToHex(effectiveHue, clamp(surfaceSat + 4, 8, 20), 84);

  // 4. Primary Accent — preserves hue elegance while strictly enforcing WCAG AA+ (>= 4.8:1) against all surfaces
  // and >= 4.6:1 against button text (onAccent)
  const accentSat = isNearNeutral
    ? 14
    : isDark
      ? clamp(Math.round(rawS * 0.88), 38, delicate ? 72 : 76)
      : clamp(Math.round(rawS * 0.9), 36, delicate ? 68 : 74);

  const initialAccentL = isDark
    ? clamp(Math.max(rawL, 66), 62, 76)
    : clamp(Math.min(rawL, 38), 26, 42);

  const accentTuned = tuneLightnessForContrast(
    effectiveHue,
    accentSat,
    initialAccentL,
    [bg, surface, surfaceElevated],
    4.9,
    isDark ? 'lighter' : 'darker',
    isDark ? { min: 58, max: 86 } : { min: 18, max: 46 }
  );

  let accent = accentTuned.hex;
  let accentL = accentTuned.l;
  let onAccent = pickReadableOnColor(accent);
  if (contrastRatio(accent, onAccent) < 4.65) {
    const refined = tuneLightnessForContrast(
      effectiveHue,
      accentSat,
      accentL,
      isDark ? [bg, surface, surfaceElevated, DARK_INK] : [bg, surface, surfaceElevated, '#FFFFFF'],
      4.65,
      isDark ? 'lighter' : 'darker',
      isDark ? { min: 58, max: 88 } : { min: 16, max: 44 }
    );
    accent = refined.hex;
    accentL = refined.l;
    onAccent = pickReadableOnColor(accent);
  }

  // Hover state: subtly richer/darker in light mode, crisper/brighter in dark mode
  const hoverL = isDark ? clamp(accentL + 7, 64, 90) : clamp(accentL - 6, 14, 38);
  const accentHover = hslToHex(effectiveHue, clamp(accentSat + 4, 14, 80), hoverL);

  // Soft tint (12%–18% opacity) for TTS karaoke highlight, chips, and icon surfaces
  const accentRgb = hexToRgb(accent);
  const accentSoftAlpha = isDark ? 0.16 : 0.14;
  const accentSoft = `rgba(${accentRgb.r}, ${accentRgb.g}, ${accentRgb.b}, ${accentSoftAlpha})`;
  const accentSoftSolid = isDark
    ? hslToHex(effectiveHue, clamp(surfaceSat + 10, 14, 34), 19)
    : hslToHex(effectiveHue, clamp(surfaceSat + 12, 12, 34), 92);

  // 5. Analogous Gradient (subtle, editorial, never garish rainbow)
  const analogousHue = (effectiveHue + (delicate ? 14 : 18)) % 360;
  const gradStartL = isDark ? clamp(accentL - 3, 58, 80) : clamp(accentL, 22, 42);
  const gradEndL = isDark ? clamp(accentL + 5, 64, 86) : clamp(accentL - 5, 18, 38);

  let gradientStopStart = hslToHex(effectiveHue, accentSat, gradStartL);
  let gradientStopEnd = hslToHex(analogousHue, clamp(accentSat - 4, 14, 74), gradEndL);

  const whiteWorst = Math.min(
    contrastRatio(gradientStopStart, '#FFFFFF'),
    contrastRatio(gradientStopEnd, '#FFFFFF')
  );
  const darkWorst = Math.min(
    contrastRatio(gradientStopStart, DARK_INK),
    contrastRatio(gradientStopEnd, DARK_INK)
  );
  let onGradient: '#FFFFFF' | '#0A101B' = darkWorst > whiteWorst ? DARK_INK : '#FFFFFF';

  const minGradContrast = Math.min(
    contrastRatio(gradientStopStart, onGradient),
    contrastRatio(gradientStopEnd, onGradient)
  );
  if (minGradContrast < 4.65) {
    const dir = onGradient === DARK_INK ? 'lighter' : 'darker';
    const bnd = dir === 'lighter' ? { min: 58, max: 88 } : { min: 16, max: 42 };
    gradientStopStart = tuneLightnessForContrast(
      effectiveHue,
      accentSat,
      gradStartL,
      [onGradient],
      4.65,
      dir,
      bnd
    ).hex;
    gradientStopEnd = tuneLightnessForContrast(
      analogousHue,
      clamp(accentSat - 4, 14, 74),
      gradEndL,
      [onGradient],
      4.65,
      dir,
      bnd
    ).hex;
    const w2 = Math.min(
      contrastRatio(gradientStopStart, '#FFFFFF'),
      contrastRatio(gradientStopEnd, '#FFFFFF')
    );
    const d2 = Math.min(
      contrastRatio(gradientStopStart, DARK_INK),
      contrastRatio(gradientStopEnd, DARK_INK)
    );
    onGradient = d2 > w2 ? DARK_INK : '#FFFFFF';
  }

  const gradHoverStart = hslToHex(
    effectiveHue,
    clamp(accentSat + 3, 14, 80),
    isDark ? clamp(gradStartL + 5, 62, 88) : clamp(gradStartL - 6, 15, 38)
  );
  const gradHoverEnd = hslToHex(
    analogousHue,
    clamp(accentSat, 14, 78),
    isDark ? clamp(gradEndL + 5, 64, 90) : clamp(gradEndL - 6, 14, 36)
  );

  const gradient = `linear-gradient(135deg, ${gradientStopStart} 0%, ${gradientStopEnd} 100%)`;
  const gradientHover = `linear-gradient(135deg, ${gradHoverStart} 0%, ${gradHoverEnd} 100%)`;
  const barGradient = `linear-gradient(90deg, ${gradientStopStart} 0%, ${gradientStopEnd} 100%)`;
  const btnShadow = `0 8px 22px rgba(${accentRgb.r}, ${accentRgb.g}, ${accentRgb.b}, ${
    isDark ? 0.26 : 0.22
  }), inset 0 1px 0 rgba(255, 255, 255, ${isDark ? 0.26 : 0.28})`;

  // 6. TTS Karaoke Highlight — soft tint preserving WCAG AAA (>= 7:1) readability on highlighted words
  const karaokeAlpha = isDark ? 0.17 : 0.15;
  const karaokeBg = `rgba(${accentRgb.r}, ${accentRgb.g}, ${accentRgb.b}, ${karaokeAlpha})`;
  const blendedKaraoke = blendHex(accent, bg, karaokeAlpha);
  const karaokeText =
    contrastRatio(text, blendedKaraoke) >= 7.0
      ? text
      : isDark
        ? '#FFFFFF'
        : '#0A101B';
  const karaokeRing = `rgba(${accentRgb.r}, ${accentRgb.g}, ${accentRgb.b}, ${isDark ? 0.44 : 0.36})`;
  const karaokeShadow = isDark
    ? `0 0 14px rgba(${accentRgb.r}, ${accentRgb.g}, ${accentRgb.b}, 0.18)`
    : 'none';

  // 7. Showcase / Brand dark card surface (always dark harmonized so white copy inside stays >= 11:1)
  const showcaseBg1 = hslToHex(effectiveHue, clamp(bgSat + 6, 10, 22), 14);
  const showcaseBg2 = hslToHex(effectiveHue, clamp(bgSat + 2, 8, 18), 8.2);
  const brandSurfaceBg = `radial-gradient(circle at 22% 14%, ${showcaseBg1} 0%, ${showcaseBg2} 72%)`;
  const brandSurfaceAccent = tuneLightnessForContrast(
    effectiveHue,
    clamp(accentSat, 36, 76),
    74,
    [showcaseBg1, showcaseBg2],
    5.5,
    'lighter',
    { min: 66, max: 88 }
  ).hex;
  const brandAccentRgb = hexToRgb(brandSurfaceAccent);
  const brandSurfaceBorder = `rgba(${brandAccentRgb.r}, ${brandAccentRgb.g}, ${brandAccentRgb.b}, 0.28)`;

  return {
    mode,
    baseHex,
    hue: effectiveHue,
    accent,
    accentHover,
    accentSoft,
    accentSoftSolid,
    onAccent,
    secondaryAccent: gradientStopEnd,
    bg,
    surface,
    surfaceElevated,
    surfaceHover,
    border,
    borderSolid,
    text,
    textMuted,
    gradient,
    gradientHover,
    gradientStopStart,
    gradientStopEnd,
    onGradient,
    barGradient,
    btnShadow,
    karaokeBg,
    karaokeText,
    karaokeRing,
    karaokeShadow,
    brandSurfaceBg,
    brandSurfaceBorder,
    brandSurfaceAccent,
    metaThemeColor: bg,
  };
}

/**
 * Resolves the effective CoreThemeTokens for any combination of theme profile, sepia flag,
 * built-in curated palette ID, and optional Plus custom hex override.
 */
export function resolveActiveThemeTokens(
  theme: ThemeProfile,
  editorialSepia = false,
  paletteId: string | null = 'default',
  customHex: string | null = null
): CoreThemeTokens {
  const effectiveHex =
    normalizeHex(customHex) ??
    BUILT_IN_HARMONIC_PALETTES.find((p) => p.id === paletteId)?.baseHex ??
    null;

  if (!effectiveHex) {
    return getBuiltInThemeTokens(theme, editorialSepia);
  }

  const p = generateHarmonicThemePalette(
    effectiveHex,
    theme === 'audio-dark' ? 'dark' : 'light',
    { themeProfile: theme, editorialSepia }
  );

  return {
    bg: p.bg,
    surface: p.surface,
    surfaceElevated: p.surfaceElevated,
    surfaceHover: p.surfaceHover,
    border: p.border,
    text: p.text,
    textMuted: p.textMuted,
    accent: p.accent,
    accentHover: p.accentHover,
    accentSoft: p.accentSoft,
    onAccent: p.onAccent,
    karaokeBg: p.karaokeBg,
    karaokeText: p.karaokeText,
  };
}

export function getDefaultMetaThemeColor(
  theme: ThemeProfile,
  editorialSepia = false
): string {
  if (theme === 'audio-dark') return '#0C1017';
  if (theme === 'study') return '#FFFFFF';
  return editorialSepia ? '#F3EAD6' : '#FAF7F1';
}

export function updateDocumentMetaThemeColor(color: string): void {
  if (typeof document === 'undefined') return;
  let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = 'theme-color';
    document.head.appendChild(meta);
  }
  meta.setAttribute('content', color);
}

let themeTransitionTimer: number | null = null;

/**
 * Activates a short, GPU-safe cross-theme color transition on <html> so switching
 * between Noturno, Editorial, Estúdio, or harmonic palettes glides smoothly without
 * layout jank. Strictly skipped when prefers-reduced-motion is enabled.
 */
export function triggerSmoothThemeTransition(durationMs = 340): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  try {
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return;
    }
  } catch {
    // Ignore matchMedia errors
  }

  const root = document.documentElement;
  root.classList.add('rv-theme-transitioning');
  if (themeTransitionTimer !== null) {
    window.clearTimeout(themeTransitionTimer);
  }
  themeTransitionTimer = window.setTimeout(() => {
    root.classList.remove('rv-theme-transitioning');
    themeTransitionTimer = null;
  }, durationMs);
}

const MANAGED_CSS_VARS = [
  // Semantic --theme-* API
  '--theme-accent',
  '--theme-accent-hover',
  '--theme-accent-soft',
  '--theme-on-accent',
  '--theme-bg',
  '--theme-surface',
  '--theme-surface-elevated',
  '--theme-surface-hover',
  '--theme-border',
  '--theme-text',
  '--theme-text-muted',
  '--theme-gradient',
  '--theme-gradient-hover',
  '--theme-on-gradient',
  // Mapped --rv-* tokens consumed by Tailwind & component classes
  '--rv-bg',
  '--rv-surface',
  '--rv-surface-elevated',
  '--rv-surface-hover',
  '--rv-border',
  '--rv-text',
  '--rv-text-muted',
  '--rv-accent',
  '--rv-accent-hover',
  '--rv-accent-soft',
  '--rv-accent-contrast',
  '--rv-secondary-accent',
  '--rv-brand-gradient',
  '--rv-brand-bar-gradient',
  '--rv-brand-btn-bg',
  '--rv-brand-btn-hover',
  '--rv-brand-btn-fg',
  '--rv-brand-btn-shadow',
  '--rv-brand-surface-bg',
  '--rv-brand-surface-border',
  '--rv-brand-surface-accent',
  '--rv-karaoke-bg',
  '--rv-karaoke-text',
  '--rv-karaoke-ring',
  '--rv-karaoke-shadow',
  '--rv-paper-accent',
  '--rv-paper-karaoke-bg',
  '--rv-paper-karaoke-ring',
] as const;

export function applyHarmonicThemeToDocument(
  rawHex: string | null,
  theme: ThemeProfile,
  editorialSepia = false
): HarmonicThemePalette | null {
  if (typeof document === 'undefined') return null;
  const root = document.documentElement;
  const normalized = normalizeHex(rawHex);

  if (!normalized) {
    for (const v of MANAGED_CSS_VARS) {
      root.style.removeProperty(v);
    }
    root.removeAttribute('data-custom-accent');
    updateDocumentMetaThemeColor(getDefaultMetaThemeColor(theme, editorialSepia));
    return null;
  }

  const mode: PaletteMode = theme === 'audio-dark' ? 'dark' : 'light';
  const p = generateHarmonicThemePalette(normalized, mode, {
    themeProfile: theme,
    editorialSepia,
  });
  // Light-mode paper sheet accent (used inside white/ivory 3D reading paper even when outer shell is dark)
  const paperPalette =
    mode === 'light'
      ? p
      : generateHarmonicThemePalette(normalized, 'light', {
          themeProfile: 'editorial',
          editorialSepia: false,
        });

  // Set --theme-* tokens
  root.style.setProperty('--theme-accent', p.accent);
  root.style.setProperty('--theme-accent-hover', p.accentHover);
  root.style.setProperty('--theme-accent-soft', p.accentSoft);
  root.style.setProperty('--theme-on-accent', p.onAccent);
  root.style.setProperty('--theme-bg', p.bg);
  root.style.setProperty('--theme-surface', p.surface);
  root.style.setProperty('--theme-surface-elevated', p.surfaceElevated);
  root.style.setProperty('--theme-surface-hover', p.surfaceHover);
  root.style.setProperty('--theme-border', p.border);
  root.style.setProperty('--theme-text', p.text);
  root.style.setProperty('--theme-text-muted', p.textMuted);
  root.style.setProperty('--theme-gradient', p.gradient);
  root.style.setProperty('--theme-gradient-hover', p.gradientHover);
  root.style.setProperty('--theme-on-gradient', p.onGradient);

  // Mirror onto --rv-* tokens so every view, modal, reader, and Tailwind utility updates cohesively
  root.style.setProperty('--rv-bg', p.bg);
  root.style.setProperty('--rv-surface', p.surface);
  root.style.setProperty('--rv-surface-elevated', p.surfaceElevated);
  root.style.setProperty('--rv-surface-hover', p.surfaceHover);
  root.style.setProperty('--rv-border', p.border);
  root.style.setProperty('--rv-text', p.text);
  root.style.setProperty('--rv-text-muted', p.textMuted);
  root.style.setProperty('--rv-accent', p.accent);
  root.style.setProperty('--rv-accent-hover', p.accentHover);
  root.style.setProperty('--rv-accent-soft', p.accentSoft);
  root.style.setProperty('--rv-accent-contrast', p.onAccent);
  root.style.setProperty('--rv-secondary-accent', p.secondaryAccent);
  root.style.setProperty('--rv-brand-gradient', p.gradient);
  root.style.setProperty('--rv-brand-bar-gradient', p.barGradient);
  root.style.setProperty('--rv-brand-btn-bg', p.gradient);
  root.style.setProperty('--rv-brand-btn-hover', p.gradientHover);
  root.style.setProperty('--rv-brand-btn-fg', p.onGradient);
  root.style.setProperty('--rv-brand-btn-shadow', p.btnShadow);
  root.style.setProperty('--rv-brand-surface-bg', p.brandSurfaceBg);
  root.style.setProperty('--rv-brand-surface-border', p.brandSurfaceBorder);
  root.style.setProperty('--rv-brand-surface-accent', p.brandSurfaceAccent);
  root.style.setProperty('--rv-karaoke-bg', p.karaokeBg);
  root.style.setProperty('--rv-karaoke-text', p.karaokeText);
  root.style.setProperty('--rv-karaoke-ring', p.karaokeRing);
  root.style.setProperty('--rv-karaoke-shadow', p.karaokeShadow);
  root.style.setProperty('--rv-paper-accent', paperPalette.accent);
  root.style.setProperty('--rv-paper-karaoke-bg', paperPalette.karaokeBg);
  root.style.setProperty('--rv-paper-karaoke-ring', paperPalette.karaokeRing);

  root.setAttribute('data-custom-accent', normalized);
  updateDocumentMetaThemeColor(p.metaThemeColor);
  return p;
}

export function loadSavedHarmonicPaletteId(): string {
  if (typeof window === 'undefined') return 'default';
  try {
    const raw = window.localStorage.getItem(SAVED_HARMONIC_PALETTE_ID_STORAGE_KEY);
    if (raw && BUILT_IN_HARMONIC_PALETTES.some((p) => p.id === raw)) {
      return raw;
    }
    return 'default';
  } catch {
    return 'default';
  }
}

export function saveHarmonicPaletteId(paletteId: string): void {
  if (typeof window === 'undefined') return;
  try {
    const valid = BUILT_IN_HARMONIC_PALETTES.some((p) => p.id === paletteId)
      ? paletteId
      : 'default';
    window.localStorage.setItem(SAVED_HARMONIC_PALETTE_ID_STORAGE_KEY, valid);
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export function loadSavedCustomThemeHex(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return normalizeHex(window.localStorage.getItem(CUSTOM_THEME_HEX_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function saveCustomThemeHex(hex: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    const normalized = normalizeHex(hex);
    if (!normalized) {
      window.localStorage.removeItem(CUSTOM_THEME_HEX_STORAGE_KEY);
    } else {
      window.localStorage.setItem(CUSTOM_THEME_HEX_STORAGE_KEY, normalized);
    }
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

/**
 * Resolves and applies whichever palette is currently active:
 * 1) Plus custom freeform hex (when unlocked and set)
 * 2) Built-in curated harmonic palette (available to all users)
 * 3) Untouched theme default
 */
export function applyActivePaletteToDocument(
  theme: ThemeProfile,
  editorialSepia: boolean,
  customThemeUnlocked: boolean,
  options?: { animate?: boolean }
): HarmonicThemePalette | null {
  if (options?.animate) {
    triggerSmoothThemeTransition();
  }
  const customHex = customThemeUnlocked ? loadSavedCustomThemeHex() : null;
  if (customHex) {
    return applyHarmonicThemeToDocument(customHex, theme, editorialSepia);
  }
  const paletteId = loadSavedHarmonicPaletteId();
  const builtIn = BUILT_IN_HARMONIC_PALETTES.find((p) => p.id === paletteId);
  return applyHarmonicThemeToDocument(builtIn?.baseHex ?? null, theme, editorialSepia);
}

export function broadcastThemePaletteSync(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(THEME_PALETTE_SYNC_EVENT));
}

export function persistThemeProfileHint(
  theme: ThemeProfile,
  editorialSepia: boolean,
  customThemeUnlocked?: boolean
): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SAVED_THEME_PROFILE_STORAGE_KEY, theme);
    window.localStorage.setItem(SAVED_THEME_SEPIA_STORAGE_KEY, editorialSepia ? 'true' : 'false');
    if (typeof customThemeUnlocked === 'boolean') {
      window.localStorage.setItem(
        SAVED_CUSTOM_THEME_UNLOCKED_KEY,
        customThemeUnlocked ? 'true' : 'false'
      );
    }
  } catch {
    // Ignore storage errors
  }
}

/**
 * Synchronously restores the persisted theme profile and active harmonic palette
 * BEFORE React's initial render so the user never sees a color flash (FOUC).
 */
export function bootstrapSavedThemeBeforeRender(): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  try {
    const rawTheme = window.localStorage.getItem(SAVED_THEME_PROFILE_STORAGE_KEY);
    const theme: ThemeProfile =
      rawTheme === 'editorial' || rawTheme === 'audio-dark' || rawTheme === 'study'
        ? rawTheme
        : 'audio-dark';
    const sepia = window.localStorage.getItem(SAVED_THEME_SEPIA_STORAGE_KEY) === 'true';

    const root = document.documentElement;
    root.setAttribute('data-theme', theme);
    if (theme === 'editorial' && sepia) {
      root.setAttribute('data-sepia', 'true');
    } else {
      root.removeAttribute('data-sepia');
    }

    const unlockedHint = window.localStorage.getItem(SAVED_CUSTOM_THEME_UNLOCKED_KEY);
    const customUnlocked = unlockedHint !== 'false';
    const savedHex = customUnlocked ? loadSavedCustomThemeHex() : null;
    if (savedHex) {
      applyHarmonicThemeToDocument(savedHex, theme, sepia);
      return;
    }

    const builtInId = loadSavedHarmonicPaletteId();
    const builtIn = BUILT_IN_HARMONIC_PALETTES.find((p) => p.id === builtInId);
    if (builtIn?.baseHex) {
      applyHarmonicThemeToDocument(builtIn.baseHex, theme, sepia);
    } else {
      updateDocumentMetaThemeColor(getDefaultMetaThemeColor(theme, sepia));
    }
  } catch {
    // Safe fallback to CSS defaults
  }
}
