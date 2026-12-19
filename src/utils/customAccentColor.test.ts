import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ACCENT_COLOR_PRESETS,
  computeAdaptiveAccentPalette,
  contrastRatio,
  hexToHsl,
  hslToHex,
  normalizeAccentHex,
} from './customAccentColor';

describe('Custom App Accent Color (Plus tier) contrast & hue utilities', () => {
  it('validates and normalizes hex colors strictly', () => {
    assert.equal(normalizeAccentHex('#db2777'), '#DB2777');
    assert.equal(normalizeAccentHex(' #7c3aed '), '#7C3AED');
    assert.equal(normalizeAccentHex('invalid'), null);
    assert.equal(normalizeAccentHex('#FFF'), null);
    assert.equal(normalizeAccentHex(null), null);
  });

  it('round-trips hue slider values cleanly between HSL and hex', () => {
    const pink = hslToHex(330, 80, 55);
    assert.ok(normalizeAccentHex(pink));
    const hsl = hexToHsl(pink);
    assert.ok(Math.abs(hsl.h - 330) <= 2);
  });

  it('guarantees >= 4.5:1 WCAG AA contrast across all presets in both light and dark modes', () => {
    for (const preset of ACCENT_COLOR_PRESETS) {
      const darkPalette = computeAdaptiveAccentPalette(preset.hex, true);
      const lightPalette = computeAdaptiveAccentPalette(preset.hex, false);

      assert.ok(
        contrastRatio(darkPalette.accent, '#1A1F2C') >= 4.5,
        `Dark accent contrast too low for ${preset.label} (${darkPalette.accent})`
      );
      assert.ok(
        contrastRatio(lightPalette.accent, '#FAF8F5') >= 4.5,
        `Light accent contrast too low for ${preset.label} (${lightPalette.accent})`
      );
      assert.ok(
        contrastRatio(darkPalette.accent, darkPalette.accentContrast) >= 4.5,
        `Dark button contrast too low for ${preset.label}`
      );
      assert.ok(
        contrastRatio(lightPalette.accent, lightPalette.accentContrast) >= 4.5,
        `Light button contrast too low for ${preset.label}`
      );
    }
  });

  it('guarantees readable contrast across full 0..360 hue sweep', () => {
    for (let hue = 0; hue < 360; hue += 30) {
      const hex = hslToHex(hue, 85, 50);
      const dark = computeAdaptiveAccentPalette(hex, true);
      const light = computeAdaptiveAccentPalette(hex, false);
      assert.ok(contrastRatio(dark.accent, '#1A1F2C') >= 4.5);
      assert.ok(contrastRatio(light.accent, '#FAF8F5') >= 4.5);
    }
  });
});
