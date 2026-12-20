import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  BUILT_IN_HARMONIC_PALETTES,
  THEME_COLOR_PRESETS,
  blendHex,
  contrastRatio,
  evaluateThemeContrast,
  generateHarmonicThemePalette,
  getBuiltInThemeTokens,
  getDefaultMetaThemeColor,
  getWcagGrade,
  hexToHsl,
  hslToHex,
  normalizeHex,
  pickReadableOnColor,
  resolveActiveThemeTokens,
} from './themePalette';
import type { ThemeProfile } from '../types/robvox';

function extractRgbaAlpha(rgba: string): number {
  const match = rgba.match(/rgba\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*([0-9.]+)\s*\)/i);
  assert.ok(match, `Expected valid rgba string, got: ${rgba}`);
  return Number.parseFloat(match[1]);
}

const ALL_THEME_CONFIGS: ReadonlyArray<{ theme: ThemeProfile; sepia: boolean; label: string }> = [
  { theme: 'audio-dark', sepia: false, label: 'Noturno' },
  { theme: 'editorial', sepia: false, label: 'Editorial' },
  { theme: 'editorial', sepia: true, label: 'Editorial Sépia' },
  { theme: 'study', sepia: false, label: 'Estúdio' },
];

describe('Harmonic Theme Palette Generator (WCAG AAA/AA & Theme Harmonies)', () => {
  it('validates and normalizes 6-digit hex inputs strictly', () => {
    assert.equal(normalizeHex('#c86d88'), '#C86D88');
    assert.equal(normalizeHex(' #4e8a6e '), '#4E8A6E');
    assert.equal(normalizeHex('#fff'), null);
    assert.equal(normalizeHex('rgb(1,2,3)'), null);
    assert.equal(normalizeHex(null), null);
  });

  it('guarantees WCAG AAA body/muted contrast and AA+/AAA accent contrast on all default base themes', () => {
    for (const cfg of ALL_THEME_CONFIGS) {
      const tokens = getBuiltInThemeTokens(cfg.theme, cfg.sepia);
      const report = evaluateThemeContrast(tokens);

      assert.equal(
        report.textGrade,
        'AAA',
        `${cfg.label}: primary text contrast too low (${report.textOnSurface.toFixed(2)}:1)`
      );
      assert.equal(
        report.mutedGrade,
        'AAA',
        `${cfg.label}: muted text contrast should reach AAA >= 7:1 (got ${Math.min(report.mutedOnBg, report.mutedOnSurface, report.mutedOnElevated).toFixed(2)}:1)`
      );
      assert.ok(
        report.accentOnBg >= 7.0 && report.accentOnSurface >= 6.4,
        `${cfg.label}: accent contrast below calibrated target (bg ${report.accentOnBg.toFixed(2)}, surface ${report.accentOnSurface.toFixed(2)})`
      );
      assert.equal(
        report.onAccentGrade,
        'AAA',
        `${cfg.label}: button text on accent should reach AAA (got ${report.onAccentContrast.toFixed(2)}:1)`
      );
    }
  });

  it('guarantees WCAG AAA body/muted and AA+ interactive contrast across every built-in harmonic palette and every theme', () => {
    for (const palette of BUILT_IN_HARMONIC_PALETTES) {
      for (const cfg of ALL_THEME_CONFIGS) {
        const tokens = resolveActiveThemeTokens(cfg.theme, cfg.sepia, palette.id, null);
        const report = evaluateThemeContrast(tokens);

        assert.equal(
          report.textGrade,
          'AAA',
          `[${cfg.label} · ${palette.label}] body text must be AAA (got ${report.textOnSurface.toFixed(2)}:1)`
        );
        assert.equal(
          report.mutedGrade,
          'AAA',
          `[${cfg.label} · ${palette.label}] muted text must be AAA (got ${report.mutedOnSurface.toFixed(2)}:1)`
        );
        assert.ok(
          report.accentGrade === 'AA' || report.accentGrade === 'AAA',
          `[${cfg.label} · ${palette.label}] accent must be at least AA (got ${report.accentOnSurface.toFixed(2)}:1)`
        );
        assert.ok(
          report.onAccentGrade === 'AA' || report.onAccentGrade === 'AAA',
          `[${cfg.label} · ${palette.label}] onAccent must be at least AA (got ${report.onAccentContrast.toFixed(2)}:1)`
        );
        assert.ok(
          report.overallGrade === 'AA' || report.overallGrade === 'AAA',
          `[${cfg.label} · ${palette.label}] overall grade must be AA or AAA`
        );
      }
    }
  });

  it('guarantees WCAG AAA typography and AA+ interactive contrast across all curated color presets', () => {
    for (const preset of THEME_COLOR_PRESETS) {
      for (const mode of ['light', 'dark'] as const) {
        const p = generateHarmonicThemePalette(preset.hex, mode);

        // Accent legibility against canvas, surface, and elevated surface
        assert.ok(
          contrastRatio(p.accent, p.bg) >= 4.5,
          `[${mode}] ${preset.label}: accent vs bg contrast ${contrastRatio(p.accent, p.bg).toFixed(2)} < 4.5`
        );
        assert.ok(
          contrastRatio(p.accent, p.surface) >= 4.5,
          `[${mode}] ${preset.label}: accent vs surface contrast ${contrastRatio(p.accent, p.surface).toFixed(2)} < 4.5`
        );
        assert.ok(
          contrastRatio(p.accent, p.surfaceElevated) >= 4.5,
          `[${mode}] ${preset.label}: accent vs elevated contrast ${contrastRatio(p.accent, p.surfaceElevated).toFixed(2)} < 4.5`
        );

        // Text on primary accent button
        assert.ok(
          contrastRatio(p.accent, p.onAccent) >= 4.5,
          `[${mode}] ${preset.label}: onAccent contrast ${contrastRatio(p.accent, p.onAccent).toFixed(2)} < 4.5`
        );

        // Text on gradient CTA against both stops
        assert.ok(
          contrastRatio(p.gradientStopStart, p.onGradient) >= 4.5,
          `[${mode}] ${preset.label}: onGradient start contrast < 4.5`
        );
        assert.ok(
          contrastRatio(p.gradientStopEnd, p.onGradient) >= 4.5,
          `[${mode}] ${preset.label}: onGradient end contrast < 4.5`
        );

        // Body & muted text contrast across all surfaces (WCAG AAA >= 7:1)
        assert.ok(contrastRatio(p.text, p.bg) >= 12, `[${mode}] ${preset.label}: body text vs bg < 12`);
        assert.ok(contrastRatio(p.text, p.surface) >= 11, `[${mode}] ${preset.label}: body text vs surface < 11`);
        assert.ok(contrastRatio(p.textMuted, p.bg) >= 7.0, `[${mode}] ${preset.label}: muted text vs bg < 7.0 AAA`);
        assert.ok(contrastRatio(p.textMuted, p.surface) >= 7.0, `[${mode}] ${preset.label}: muted text vs surface < 7.0 AAA`);

        // Karaoke reading highlight remains WCAG AAA readable against blended highlight
        const karaokeAlpha = extractRgbaAlpha(p.karaokeBg);
        const blendedKaraoke = blendHex(p.accent, p.bg, karaokeAlpha);
        assert.ok(
          contrastRatio(p.karaokeText, blendedKaraoke) >= 7.0,
          `[${mode}] ${preset.label}: karaoke text contrast < 7.0 AAA`
        );

        // Accent soft alpha stays in 12%–18% range for clean TTS highlights & chips
        const softAlpha = extractRgbaAlpha(p.accentSoft);
        assert.ok(
          softAlpha >= 0.12 && softAlpha <= 0.18,
          `[${mode}] ${preset.label}: accentSoft alpha ${softAlpha} outside 0.12..0.18`
        );
      }
    }
  });

  it('restrains background & surface saturation for delicate tones (pink, lilac, light blue) and keeps clean lightness bounds', () => {
    const delicateSamples = [
      '#FF69B4', // vivid pink
      '#F4B8CC', // pastel rose
      '#D5B8FF', // soft lilac
      '#A8D8F0', // pale sky blue
      '#A54866', // Rosé Mineral
    ];

    for (const hex of delicateSamples) {
      const light = generateHarmonicThemePalette(hex, 'light');
      const lightBg = hexToHsl(light.bg);
      const lightSurface = hexToHsl(light.surface);

      assert.ok(
        lightBg.l >= 96 && lightBg.l <= 99,
        `Light bg lightness ${lightBg.l}% out of clean 96-99% range for ${hex}`
      );
      assert.ok(
        lightBg.s <= 15,
        `Light bg saturation ${lightBg.s}% too high for delicate color ${hex}`
      );
      assert.ok(
        lightSurface.s <= 18,
        `Light surface saturation ${lightSurface.s}% too high for delicate color ${hex}`
      );

      const dark = generateHarmonicThemePalette(hex, 'dark');
      const darkBg = hexToHsl(dark.bg);
      const darkSurface = hexToHsl(dark.surface);

      assert.ok(
        darkBg.l >= 7 && darkBg.l <= 10,
        `Dark bg lightness ${darkBg.l}% out of clean 7-10% range for ${hex}`
      );
      assert.ok(
        darkBg.s <= 18,
        `Dark bg saturation ${darkBg.s}% too high for delicate color ${hex}`
      );
      assert.ok(
        darkSurface.s <= 22,
        `Dark surface saturation ${darkSurface.s}% too high for delicate color ${hex}`
      );
    }
  });

  it('maintains WCAG AAA typography & AA+ accent contrast across a full 0..360 hue sweep and extreme edge inputs', () => {
    const edgeColors = ['#000000', '#FFFFFF', '#FFFF00', '#00FFFF', '#FF00FF'];
    for (let h = 0; h < 360; h += 20) {
      edgeColors.push(hslToHex(h, 90, 50));
    }

    for (const hex of edgeColors) {
      for (const mode of ['light', 'dark'] as const) {
        const p = generateHarmonicThemePalette(hex, mode);
        assert.ok(
          contrastRatio(p.text, p.bg) >= 11,
          `[${mode}] ${hex}: body text contrast < 11`
        );
        assert.ok(
          contrastRatio(p.textMuted, p.surface) >= 7.0,
          `[${mode}] ${hex}: muted text vs surface contrast ${contrastRatio(p.textMuted, p.surface).toFixed(2)} < 7.0 AAA`
        );
        assert.ok(
          contrastRatio(p.accent, p.bg) >= 4.5,
          `[${mode}] ${hex}: accent vs bg contrast ${contrastRatio(p.accent, p.bg).toFixed(2)} < 4.5`
        );
        assert.ok(
          contrastRatio(p.accent, p.onAccent) >= 4.5,
          `[${mode}] ${hex}: accent vs onAccent contrast ${contrastRatio(p.accent, p.onAccent).toFixed(2)} < 4.5`
        );
        assert.ok(
          contrastRatio(p.gradientStopStart, p.onGradient) >= 4.5 &&
            contrastRatio(p.gradientStopEnd, p.onGradient) >= 4.5,
          `[${mode}] ${hex}: gradient vs onGradient contrast < 4.5`
        );
      }
    }
  });

  it('picks white text on dark accents and obsidian ink on bright accents', () => {
    assert.equal(pickReadableOnColor('#0B5D56'), '#FFFFFF');
    assert.equal(pickReadableOnColor('#7DD9FA'), '#0A101B');
    assert.equal(pickReadableOnColor('#FDE047'), '#0A101B');
    assert.equal(pickReadableOnColor('#4C1D95'), '#FFFFFF');
    assert.equal(getWcagGrade(7.5), 'AAA');
    assert.equal(getWcagGrade(4.8), 'AA');
    assert.equal(getWcagGrade(3.2), 'FAIL');
  });

  it('returns exact default meta theme-color values when custom palette is off', () => {
    assert.equal(getDefaultMetaThemeColor('audio-dark', false), '#0C1017');
    assert.equal(getDefaultMetaThemeColor('editorial', false), '#FAF7F1');
    assert.equal(getDefaultMetaThemeColor('editorial', true), '#F3EAD6');
    assert.equal(getDefaultMetaThemeColor('study', false), '#FFFFFF');
  });
});
