import type { ThemeProfile } from '../types/robvox';

export const CUSTOM_ACCENT_STORAGE_KEY = 'robvox_custom_accent_hex_v1';

export interface AccentPreset {
  readonly id: string;
  readonly label: string;
  readonly hex: string;
}

export const ACCENT_COLOR_PRESETS: readonly AccentPreset[] = Object.freeze([
  { id: 'teal', label: 'RobVox', hex: '#0EA5A4' },
  { id: 'blue', label: 'Azul', hex: '#2563EB' },
  { id: 'purple', label: 'Roxo', hex: '#7C3AED' },
  { id: 'pink', label: 'Rosa', hex: '#DB2777' },
  { id: 'green', label: 'Verde', hex: '#16A34A' },
  { id: 'orange', label: 'Laranja', hex: '#EA580C' },
  { id: 'amber', label: 'Âmbar', hex: '#D97706' },
  { id: 'red', label: 'Vermelho', hex: '#DC2626' },
]);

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

const HEX_COLOR_RE = /^#([0-9a-fA-F]{6})$/;

export function normalizeAccentHex(raw: string | null | undefined): string | null {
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
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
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
    h: Math.round(h) % 360,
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

/**
 * Generates an accessible, contrast-safe CSS custom property palette from any hex color
 * for both dark (`audio-dark`) and light (`editorial`, `study`) themes.
 */
export function computeAdaptiveAccentPalette(
  rawHex: string,
  isDarkTheme: boolean
): AdaptiveAccentTokens {
  const normalized = normalizeAccentHex(rawHex) ?? '#0EA5A4';
  const { h, s } = hexToHsl(normalized);
  const safeSat = Math.max(48, Math.min(88, s));

  // Tune accent lightness so it always hits WCAG AA (>= 4.5:1) against the active canvas
  const canvasHex = isDarkTheme ? '#1A1F2C' : '#FAF8F5';
  let targetL = isDarkTheme ? 66 : 36;
  let accent = hslToHex(h, safeSat, targetL);

  for (let step = 0; step < 12; step += 1) {
    if (contrastRatio(accent, canvasHex) >= 4.6) break;
    targetL = isDarkTheme ? Math.min(84, targetL + 3) : Math.max(22, targetL - 3);
    accent = hslToHex(h, safeSat, targetL);
  }

  const hoverL = isDarkTheme ? Math.min(88, targetL + 9) : Math.max(18, targetL - 7);
  const accentHover = hslToHex(h, safeSat, hoverL);
  const secondaryHue = (h + 18) % 360;
  const secondaryAccent = hslToHex(secondaryHue, safeSat, isDarkTheme ? Math.min(78, targetL + 4) : Math.max(26, targetL - 2));

  const accentSoft = isDarkTheme
    ? hslToHex(h, Math.min(52, safeSat), 18)
    : hslToHex(h, Math.min(68, safeSat), 92);

  // Pick dark or white button text for highest contrast (>= 4.5:1)
  const whiteContrast = contrastRatio(accent, '#FFFFFF');
  const darkContrast = contrastRatio(accent, '#08121E');
  const accentContrast = darkContrast > whiteContrast ? '#08121E' : '#FFFFFF';

  // Primary CTA button gradient uses a slightly richer stop so white/dark text stays super legible
  const btnStop1 = isDarkTheme ? hslToHex(h, safeSat, Math.max(54, targetL - 6)) : hslToHex(h, safeSat, Math.min(40, targetL));
  const btnStop2 = hslToHex(secondaryHue, safeSat, isDarkTheme ? Math.min(72, targetL + 2) : Math.max(28, targetL - 3));
  const btnHover1 = hslToHex(h, safeSat, isDarkTheme ? Math.min(76, targetL + 4) : Math.max(22, targetL - 6));
  const btnHover2 = hslToHex(secondaryHue, safeSat, isDarkTheme ? Math.min(80, targetL + 8) : Math.max(20, targetL - 8));
  const btnWhiteContrast = Math.min(contrastRatio(btnStop1, '#FFFFFF'), contrastRatio(btnStop2, '#FFFFFF'));
  const btnDarkContrast = Math.min(contrastRatio(btnStop1, '#08121E'), contrastRatio(btnStop2, '#08121E'));
  const brandBtnFg = btnDarkContrast > btnWhiteContrast ? '#08121E' : '#FFFFFF';

  const { r, g, b } = hexToRgb(accent);

  return {
    accent,
    accentHover,
    accentSoft,
    accentContrast,
    secondaryAccent,
    brandBtnBg: `linear-gradient(135deg, ${btnStop1} 0%, ${btnStop2} 100%)`,
    brandBtnHover: `linear-gradient(135deg, ${btnHover1} 0%, ${btnHover2} 100%)`,
    brandBtnFg,
    brandBarGradient: `linear-gradient(90deg, ${btnStop1} 0%, ${accent} 100%)`,
    karaokeBg: `rgba(${r}, ${g}, ${b}, ${isDarkTheme ? 0.22 : 0.16})`,
    karaokeRing: `rgba(${r}, ${g}, ${b}, ${isDarkTheme ? 0.48 : 0.36})`,
  };
}

export function loadSavedCustomAccentHex(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return normalizeAccentHex(window.localStorage.getItem(CUSTOM_ACCENT_STORAGE_KEY));
  } catch {
    return null;
  }
}

export function saveCustomAccentHex(hex: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    const normalized = normalizeAccentHex(hex);
    if (!normalized) {
      window.localStorage.removeItem(CUSTOM_ACCENT_STORAGE_KEY);
    } else {
      window.localStorage.setItem(CUSTOM_ACCENT_STORAGE_KEY, normalized);
    }
  } catch {
    // Ignore storage errors
  }
}

const MANAGED_CSS_VARS = [
  '--rv-accent',
  '--rv-accent-hover',
  '--rv-accent-soft',
  '--rv-accent-contrast',
  '--rv-secondary-accent',
  '--rv-brand-btn-bg',
  '--rv-brand-btn-hover',
  '--rv-brand-btn-fg',
  '--rv-brand-bar-gradient',
  '--rv-karaoke-bg',
  '--rv-karaoke-ring',
] as const;

export function applyCustomAccentToDocument(
  hex: string | null,
  theme: ThemeProfile
): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const normalized = normalizeAccentHex(hex);
  if (!normalized) {
    for (const v of MANAGED_CSS_VARS) {
      root.style.removeProperty(v);
    }
    root.removeAttribute('data-custom-accent');
    return;
  }

  const isDarkTheme = theme === 'audio-dark';
  const tokens = computeAdaptiveAccentPalette(normalized, isDarkTheme);
  root.style.setProperty('--rv-accent', tokens.accent);
  root.style.setProperty('--rv-accent-hover', tokens.accentHover);
  root.style.setProperty('--rv-accent-soft', tokens.accentSoft);
  root.style.setProperty('--rv-accent-contrast', tokens.accentContrast);
  root.style.setProperty('--rv-secondary-accent', tokens.secondaryAccent);
  root.style.setProperty('--rv-brand-btn-bg', tokens.brandBtnBg);
  root.style.setProperty('--rv-brand-btn-hover', tokens.brandBtnHover);
  root.style.setProperty('--rv-brand-btn-fg', tokens.brandBtnFg);
  root.style.setProperty('--rv-brand-bar-gradient', tokens.brandBarGradient);
  root.style.setProperty('--rv-karaoke-bg', tokens.karaokeBg);
  root.style.setProperty('--rv-karaoke-ring', tokens.karaokeRing);
  root.setAttribute('data-custom-accent', normalized);
}
