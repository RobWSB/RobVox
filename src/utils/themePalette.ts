import type { ThemeProfile } from '../types/robvox';

export const CUSTOM_THEME_HEX_STORAGE_KEY = 'robvox_custom_accent_hex_v1';
export const SAVED_THEME_PROFILE_STORAGE_KEY = 'robvox_theme_profile_v1';
export const SAVED_THEME_SEPIA_STORAGE_KEY = 'robvox_theme_sepia_v1';
export const SAVED_CUSTOM_THEME_UNLOCKED_KEY = 'robvox_custom_theme_unlocked_v1';

export type PaletteMode = 'light' | 'dark';

export interface ThemeColorPreset {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly hex: string;
}

/**
 * Curated, refined color presets designed for long-form scientific and book reading.
 * Each base color feeds the harmonic palette generator so backgrounds, surfaces,
 * borders, highlights, and gradients adapt cohesively without neon saturation.
 */
export const THEME_COLOR_PRESETS: readonly ThemeColorPreset[] = Object.freeze([
  {
    id: 'rose',
    label: 'Rosé Elegante',
    description: 'Rosa poeira sofisticado e suave',
    hex: '#C86D88',
  },
  {
    id: 'petrol',
    label: 'Azul Petróleo',
    description: 'Clássico profundo e equilibrado',
    hex: '#0F766E',
  },
  {
    id: 'sage',
    label: 'Verde Sálvia',
    description: 'Orgânico e sereno para leitura longa',
    hex: '#4E8A6E',
  },
  {
    id: 'lavender',
    label: 'Lavanda Suave',
    description: 'Lilás editorial delicado e limpo',
    hex: '#846BBF',
  },
  {
    id: 'amber',
    label: 'Âmbar Quente',
    description: 'Aconchegante com toque de papel quente',
    hex: '#C4792B',
  },
  {
    id: 'sky',
    label: 'Azul Névoa',
    description: 'Azul claro refinado de baixa fadiga',
    hex: '#4A89C4',
  },
]);

export interface HarmonicThemePalette {
  readonly mode: PaletteMode;
  readonly baseHex: string;
  readonly hue: number;
  readonly accent: string;
  readonly accentHover: string;
  readonly accentSoft: string;
  readonly accentSoftSolid: string;
  readonly onAccent: '#FFFFFF' | '#111622';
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
  readonly onGradient: '#FFFFFF' | '#111622';
  readonly barGradient: string;
  readonly btnShadow: string;
  readonly karaokeBg: string;
  readonly karaokeRing: string;
  readonly karaokeShadow: string;
  readonly brandSurfaceBg: string;
  readonly brandSurfaceBorder: string;
  readonly brandSurfaceAccent: string;
  readonly metaThemeColor: string;
}

const HEX_COLOR_RE = /^#([0-9a-fA-F]{6})$/;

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

export function pickReadableOnColor(backgroundHex: string): '#FFFFFF' | '#111622' {
  const whiteContrast = contrastRatio(backgroundHex, '#FFFFFF');
  const darkContrast = contrastRatio(backgroundHex, '#111622');
  return darkContrast > whiteContrast ? '#111622' : '#FFFFFF';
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

  for (let step = 0; step < 36; step += 1) {
    const worst = Math.min(...againstHexes.map((bg) => contrastRatio(hex, bg)));
    if (worst >= minRatio) {
      return { hex, l };
    }
    const nextL =
      direction === 'lighter'
        ? Math.min(bounds.max, l + 2)
        : Math.max(bounds.min, l - 2);
    if (nextL === l) break;
    l = nextL;
    hex = hslToHex(hue, saturation, l);
  }

  return { hex, l };
}

/**
 * Generates a full, cohesive, WCAG AA accessible harmonic theme palette from any base hex color
 * for either light or dark mode.
 */
export function generateHarmonicThemePalette(
  rawHex: string,
  mode: PaletteMode
): HarmonicThemePalette {
  const baseHex = normalizeHex(rawHex) ?? '#0F766E';
  const { h, s: rawS, l: rawL } = hexToHsl(baseHex);
  const isDark = mode === 'dark';
  const delicate = isDelicateHueFamily(h);

  // Neutral / grayscale base colors still work gracefully with a subtle slate tint
  const isNearNeutral = rawS < 8;
  const effectiveHue = isNearNeutral ? 215 : h;

  // 1. Canvas & Surfaces — restrained saturation so long scientific reading stays calm & crisp
  const bgSat = isNearNeutral
    ? 4
    : isDark
      ? clamp(Math.round(rawS * (delicate ? 0.18 : 0.24)), 8, delicate ? 14 : 18)
      : clamp(Math.round(rawS * (delicate ? 0.08 : 0.12)), 4, delicate ? 8 : 11);

  const surfaceSat = isNearNeutral
    ? 5
    : isDark
      ? clamp(bgSat + 3, 10, delicate ? 17 : 21)
      : clamp(bgSat + 3, 5, delicate ? 12 : 15);

  const elevatedSat = isNearNeutral
    ? 4
    : isDark
      ? clamp(bgSat + 4, 10, delicate ? 18 : 22)
      : clamp(Math.round(bgSat * 0.6), 2, 7);

  const bg = isDark ? hslToHex(effectiveHue, bgSat, 8.5) : hslToHex(effectiveHue, bgSat, 97.6);
  const surface = isDark
    ? hslToHex(effectiveHue, surfaceSat, 12.5)
    : hslToHex(effectiveHue, surfaceSat, 94.2);
  const surfaceElevated = isDark
    ? hslToHex(effectiveHue, elevatedSat, 16)
    : hslToHex(effectiveHue, elevatedSat, 99.2);
  const surfaceHover = isDark
    ? hslToHex(effectiveHue, clamp(surfaceSat + 2, 10, 24), 20)
    : hslToHex(effectiveHue, clamp(surfaceSat + 2, 7, 19), 90.2);

  // 2. Harmonized Typography (high contrast AAA primary, AA+ muted)
  const textSat = isNearNeutral ? 4 : clamp(Math.round(bgSat * 0.6), 4, 10);
  const text = isDark ? hslToHex(effectiveHue, textSat, 95) : hslToHex(effectiveHue, textSat, 13);
  const textMuted = isDark
    ? hslToHex(effectiveHue, clamp(textSat + 2, 5, 14), 72)
    : hslToHex(effectiveHue, clamp(textSat + 2, 5, 14), 38);

  // 3. Subtle Hue-Derived Borders (low opacity rgba + solid fallback)
  const borderBaseHex = isDark
    ? hslToHex(effectiveHue, clamp(surfaceSat + 8, 12, 28), 62)
    : hslToHex(effectiveHue, clamp(surfaceSat + 6, 8, 22), 34);
  const borderRgb = hexToRgb(borderBaseHex);
  const border = `rgba(${borderRgb.r}, ${borderRgb.g}, ${borderRgb.b}, ${isDark ? 0.22 : 0.16})`;
  const borderSolid = isDark
    ? hslToHex(effectiveHue, clamp(surfaceSat + 4, 10, 24), 24)
    : hslToHex(effectiveHue, clamp(surfaceSat + 4, 8, 20), 86);

  // 4. Primary Accent — preserves hue & gentle elegance while guaranteeing WCAG AA >= 4.5:1
  const accentSat = isNearNeutral
    ? 14
    : isDark
      ? clamp(Math.round(rawS * 0.88), 38, delicate ? 72 : 76)
      : clamp(Math.round(rawS * 0.9), 38, delicate ? 68 : 74);

  const initialAccentL = isDark
    ? clamp(Math.max(rawL, 64), 60, 74)
    : clamp(Math.min(rawL, 42), 30, 46);

  const accentTuned = tuneLightnessForContrast(
    effectiveHue,
    accentSat,
    initialAccentL,
    [bg, surface, surfaceElevated],
    4.6,
    isDark ? 'lighter' : 'darker',
    isDark ? { min: 56, max: 84 } : { min: 22, max: 48 }
  );

  // Also ensure the chosen accent has >= 4.5:1 against either #FFFFFF or #111622 for buttons
  let accent = accentTuned.hex;
  let accentL = accentTuned.l;
  let onAccent = pickReadableOnColor(accent);
  if (contrastRatio(accent, onAccent) < 4.55) {
    const refined = tuneLightnessForContrast(
      effectiveHue,
      accentSat,
      accentL,
      isDark ? [bg, surface, '#111622'] : [bg, surface, '#FFFFFF'],
      4.55,
      isDark ? 'lighter' : 'darker',
      isDark ? { min: 58, max: 86 } : { min: 20, max: 46 }
    );
    accent = refined.hex;
    accentL = refined.l;
    onAccent = pickReadableOnColor(accent);
  }

  // Hover state: subtly richer/darker in light mode, crisper/brighter in dark mode
  const hoverL = isDark ? clamp(accentL + 7, 62, 88) : clamp(accentL - 7, 17, 42);
  const accentHover = hslToHex(effectiveHue, clamp(accentSat + 4, 14, 80), hoverL);

  // Soft tint (12%–18% opacity) for TTS karaoke highlight, chips, and icon pills
  const accentRgb = hexToRgb(accent);
  const accentSoftAlpha = isDark ? 0.16 : 0.14;
  const accentSoft = `rgba(${accentRgb.r}, ${accentRgb.g}, ${accentRgb.b}, ${accentSoftAlpha})`;
  const accentSoftSolid = isDark
    ? hslToHex(effectiveHue, clamp(surfaceSat + 10, 14, 34), 19)
    : hslToHex(effectiveHue, clamp(surfaceSat + 12, 12, 34), 92);

  // 5. Analogous Gradient (subtle, editorial, never garish rainbow)
  const analogousHue = (effectiveHue + (delicate ? 14 : 18)) % 360;
  const gradStartL = isDark ? clamp(accentL - 4, 56, 78) : clamp(accentL, 26, 44);
  const gradEndL = isDark ? clamp(accentL + 5, 62, 84) : clamp(accentL - 5, 22, 40);

  let gradientStopStart = hslToHex(effectiveHue, accentSat, gradStartL);
  let gradientStopEnd = hslToHex(analogousHue, clamp(accentSat - 4, 14, 74), gradEndL);

  const whiteWorst = Math.min(
    contrastRatio(gradientStopStart, '#FFFFFF'),
    contrastRatio(gradientStopEnd, '#FFFFFF')
  );
  const darkWorst = Math.min(
    contrastRatio(gradientStopStart, '#111622'),
    contrastRatio(gradientStopEnd, '#111622')
  );
  let onGradient: '#FFFFFF' | '#111622' = darkWorst > whiteWorst ? '#111622' : '#FFFFFF';

  // Ensure both gradient stops meet WCAG AA >= 4.5:1 against onGradient
  const minGradContrast = Math.min(
    contrastRatio(gradientStopStart, onGradient),
    contrastRatio(gradientStopEnd, onGradient)
  );
  if (minGradContrast < 4.55) {
    const dir = onGradient === '#111622' ? 'lighter' : 'darker';
    const bnd = dir === 'lighter' ? { min: 58, max: 86 } : { min: 18, max: 44 };
    gradientStopStart = tuneLightnessForContrast(
      effectiveHue,
      accentSat,
      gradStartL,
      [onGradient],
      4.55,
      dir,
      bnd
    ).hex;
    gradientStopEnd = tuneLightnessForContrast(
      analogousHue,
      clamp(accentSat - 4, 14, 74),
      gradEndL,
      [onGradient],
      4.55,
      dir,
      bnd
    ).hex;
    const w2 = Math.min(
      contrastRatio(gradientStopStart, '#FFFFFF'),
      contrastRatio(gradientStopEnd, '#FFFFFF')
    );
    const d2 = Math.min(
      contrastRatio(gradientStopStart, '#111622'),
      contrastRatio(gradientStopEnd, '#111622')
    );
    onGradient = d2 > w2 ? '#111622' : '#FFFFFF';
  }

  const gradHoverStart = hslToHex(
    effectiveHue,
    clamp(accentSat + 3, 14, 80),
    isDark ? clamp(gradStartL + 5, 62, 88) : clamp(gradStartL - 6, 18, 40)
  );
  const gradHoverEnd = hslToHex(
    analogousHue,
    clamp(accentSat, 14, 78),
    isDark ? clamp(gradEndL + 5, 64, 90) : clamp(gradEndL - 6, 16, 38)
  );

  const gradient = `linear-gradient(135deg, ${gradientStopStart} 0%, ${gradientStopEnd} 100%)`;
  const gradientHover = `linear-gradient(135deg, ${gradHoverStart} 0%, ${gradHoverEnd} 100%)`;
  const barGradient = `linear-gradient(90deg, ${gradientStopStart} 0%, ${gradientStopEnd} 100%)`;
  const btnShadow = `0 8px 22px rgba(${accentRgb.r}, ${accentRgb.g}, ${accentRgb.b}, ${
    isDark ? 0.26 : 0.22
  }), inset 0 1px 0 rgba(255, 255, 255, ${isDark ? 0.26 : 0.28})`;

  // 6. TTS Karaoke Highlight (soft 14%–17% tint so reading stays effortless)
  const karaokeBg = `rgba(${accentRgb.r}, ${accentRgb.g}, ${accentRgb.b}, ${isDark ? 0.17 : 0.14})`;
  const karaokeRing = `rgba(${accentRgb.r}, ${accentRgb.g}, ${accentRgb.b}, ${isDark ? 0.42 : 0.34})`;
  const karaokeShadow = isDark
    ? `0 0 14px rgba(${accentRgb.r}, ${accentRgb.g}, ${accentRgb.b}, 0.18)`
    : 'none';

  // 7. Showcase / Brand dark card surface (always dark harmonized so white copy inside stays >= 10:1)
  const showcaseBg1 = hslToHex(effectiveHue, clamp(bgSat + 6, 10, 22), 14);
  const showcaseBg2 = hslToHex(effectiveHue, clamp(bgSat + 2, 8, 18), 8.5);
  const brandSurfaceBg = `radial-gradient(circle at 22% 14%, ${showcaseBg1} 0%, ${showcaseBg2} 72%)`;
  const brandSurfaceAccent = tuneLightnessForContrast(
    effectiveHue,
    clamp(accentSat, 36, 76),
    72,
    [showcaseBg1, showcaseBg2],
    5.0,
    'lighter',
    { min: 64, max: 86 }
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
    karaokeRing,
    karaokeShadow,
    brandSurfaceBg,
    brandSurfaceBorder,
    brandSurfaceAccent,
    metaThemeColor: bg,
  };
}

export function getDefaultMetaThemeColor(
  theme: ThemeProfile,
  editorialSepia = false
): string {
  if (theme === 'audio-dark') return '#0E1117';
  if (theme === 'study') return '#FFFFFF';
  return editorialSepia ? '#F4ECD8' : '#FAF8F5';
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
  const p = generateHarmonicThemePalette(normalized, mode);
  // Light-mode paper sheet accent (used inside white/ivory 3D reading paper even when outer shell is dark)
  const paperPalette = mode === 'light' ? p : generateHarmonicThemePalette(normalized, 'light');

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
  root.style.setProperty('--rv-karaoke-ring', p.karaokeRing);
  root.style.setProperty('--rv-karaoke-shadow', p.karaokeShadow);
  root.style.setProperty('--rv-paper-accent', paperPalette.accent);
  root.style.setProperty('--rv-paper-karaoke-bg', paperPalette.karaokeBg);
  root.style.setProperty('--rv-paper-karaoke-ring', paperPalette.karaokeRing);

  root.setAttribute('data-custom-accent', normalized);
  updateDocumentMetaThemeColor(p.metaThemeColor);
  return p;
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
 * Synchronously restores the persisted theme profile and custom harmonic palette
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
    const savedHex = loadSavedCustomThemeHex();
    // Apply immediately if unlocked hint isn't explicitly false and a saved hex exists
    if (savedHex && unlockedHint !== 'false') {
      applyHarmonicThemeToDocument(savedHex, theme, sepia);
    } else {
      updateDocumentMetaThemeColor(getDefaultMetaThemeColor(theme, sepia));
    }
  } catch {
    // Safe fallback to CSS defaults
  }
}
