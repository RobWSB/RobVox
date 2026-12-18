import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { hasFeature, TIER_FEATURES, type FeatureKey, type LicenseTier } from './features';
import { getUpgradeCtaLabel, getUpgradeSubtitle } from '../components/FeatureUpgradeModal';

const ALWAYS_FREE_FEATURES: FeatureKey[] = ['pdf_offline', 'tts_sanitized'];
const PLUS_ONLY_FEATURES: FeatureKey[] = [
  'reading_3d',
  'inline_figures',
  'custom_dictionary',
  'multi_bookmarks',
  'audio_export',
];
const ALL_TIERS: LicenseTier[] = ['free', 'basic', 'plus'];

describe('License tier feature gating (free / basic / plus)', () => {
  it('keeps pdf_offline and tts_sanitized unlocked across all tiers', () => {
    for (const tier of ALL_TIERS) {
      for (const feature of ALWAYS_FREE_FEATURES) {
        assert.equal(
          hasFeature(tier, feature),
          true,
          `Expected ${feature} to remain unlocked on tier "${tier}"`
        );
      }
    }
  });

  it('locks all five Plus-exclusive features on free and basic tiers', () => {
    for (const tier of ['free', 'basic'] as LicenseTier[]) {
      for (const feature of PLUS_ONLY_FEATURES) {
        assert.equal(
          hasFeature(tier, feature),
          false,
          `Expected ${feature} to be locked on tier "${tier}"`
        );
      }
    }
  });

  it('unlocks all five Plus-exclusive features on plus tier', () => {
    for (const feature of PLUS_ONLY_FEATURES) {
      assert.equal(
        hasFeature('plus', feature),
        true,
        `Expected ${feature} to be unlocked on tier "plus"`
      );
    }
  });

  it('exports complete TIER_FEATURES map with identical feature keys per tier', () => {
    const freeKeys = Object.keys(TIER_FEATURES.free).sort();
    const basicKeys = Object.keys(TIER_FEATURES.basic).sort();
    const plusKeys = Object.keys(TIER_FEATURES.plus).sort();
    assert.deepEqual(basicKeys, freeKeys);
    assert.deepEqual(plusKeys, freeKeys);
    assert.equal(freeKeys.length, ALWAYS_FREE_FEATURES.length + PLUS_ONLY_FEATURES.length);
  });

  it('differentiates upgrade modal copy between basic and free tiers', () => {
    assert.equal(
      getUpgradeCtaLabel('basic'),
      'Fazer upgrade para o Plus pagando a diferença'
    );
    assert.equal(getUpgradeCtaLabel('free'), 'Conhecer planos Básico e Plus');
    assert.match(getUpgradeSubtitle('basic'), /diferença/i);
    assert.match(getUpgradeSubtitle('free'), /Básico e Plus/i);
  });
});
