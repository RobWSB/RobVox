import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  THEME_COLOR_PRESETS,
  contrastRatio,
  generateHarmonicThemePalette,
  getDefaultMetaThemeColor,
  hexToHsl,
  hslToHex,
  normalizeHex,
  pickReadableOnColor,
} from './themePalette';

function extractRgbaAlpha(rgba: string): number {
  const match = rgba.match(/rgba\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*([0-9.]+)\s*\)/i);
  assert.ok(match, `Expected valid rgba string, got: ${rgba}`);
  return Number.parseFloat(match[1]);
}

describe('Harmonic Theme Palette Generator (WCAG AA & Delicate Tone Restraint)', () => {
  it('validates and normalizes 6-digit hex inputs strictly', () => {
    assert.equal(normalizeHex('#c86d88'), '#C86D88');
    assert.equal(normalizeHex(' #4e8a6e '), '#4E8A6E');
    assert.equal(normalizeHex('#fff'), null);
    assert.equal(normalizeHex('rgb(1,2,3)'), null);
    assert.equal(normalizeHex(null), null);
  });

  it('guarantees WCAG AA (>= 4.5:1) contrast across all curated presets in both light and dark modes', () => {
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

        // Body & muted text contrast across all surfaces
        assert.ok(contrastRatio(p.text, p.bg) >= 10, `[${mode}] ${preset.label}: body text vs bg too low`);
        assert.ok(contrastRatio(p.text, p.surface) >= 9, `[${mode}] ${preset.label}: body text vs surface too low`);
        assert.ok(contrastRatio(p.textMuted, p.bg) >= 4.5, `[${mode}] ${preset.label}: muted text vs bg < 4.5`);
        assert.ok(contrastRatio(p.textMuted, p.surface) >= 4.5, `[${mode}] ${preset.label}: muted text vs surface < 4.5`);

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
      '#C86D88', // Rosé Elegante
    ];

    for (const hex of delicateSamples) {
      const light = generateHarmonicThemePalette(hex, 'light');
      const lightBg = hexToHsl(light.bg);
      const lightSurface = hexToHsl(light.surface);

      assert.ok(
        lightBg.l >= 96 && lightBg.l <= 99,
        `Light bg lightness ${lightBg.l}% out of clean 97-98% range for ${hex}`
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

  it('maintains WCAG AA contrast across a full 0..360 hue sweep and extreme edge inputs (pure black/white/yellow)', () => {
    const edgeColors = ['#000000', '#FFFFFF', '#FFFF00', '#00FFFF', '#FF00FF'];
    for (let h = 0; h < 360; h += 20) {
      edgeColors.push(hslToHex(h, 90, 50));
    }

    for (const hex of edgeColors) {
      for (const mode of ['light', 'dark'] as const) {
        const p = generateHarmonicThemePalette(hex, mode);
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

  it('picks white text on dark accents and graphite ink on bright accents', () => {
    assert.equal(pickReadableOnColor('#0F766E'), '#FFFFFF');
    assert.equal(pickReadableOnColor('#7DD3FC'), '#111622');
    assert.equal(pickReadableOnColor('#FDE047'), '#111622');
    assert.equal(pickReadableOnColor('#4C1D95'), '#FFFFFF');
  });

  it('returns exact default meta theme-color values when custom palette is off', () => {
    assert.equal(getDefaultMetaThemeColor('audio-dark', false), '#0E1117');
    assert.equal(getDefaultMetaThemeColor('editorial', false), '#FAF8F5');
    assert.equal(getDefaultMetaThemeColor('editorial', true), '#F4ECD8');
    assert.equal(getDefaultMetaThemeColor('study', false), '#FFFFFF');
  });
});
