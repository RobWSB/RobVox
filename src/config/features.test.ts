import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { hasFeature, TIER_FEATURES, type FeatureKey, type LicenseTier } from './features';
import {
  BASIC_TO_PLUS_UPGRADE,
  LAUNCH_BATCH_LABEL,
  PERPETUAL_LICENSE_MODEL_LABEL,
  PERPETUAL_PLANS,
  UNLIMITED_LOCAL_LIBRARY_LABEL,
  getAvailableUpgradeOffer,
  getUpgradeModalCtaLabel,
  getUpgradeModalSubtitle,
} from './planPricing';
import { SUPPORT_EMAIL } from '../utils/supportDiagnostics';

const ALWAYS_FREE_FEATURES: FeatureKey[] = ['pdf_offline', 'tts_sanitized'];
const BASIC_AND_PLUS_FEATURES: FeatureKey[] = ['custom_folders'];
const PLUS_ONLY_FEATURES: FeatureKey[] = [
  'reading_3d',
  'inline_figures',
  'custom_dictionary',
  'multi_bookmarks',
  'audio_export',
  'custom_accent_color',
  'captures_camera',
  'scientific_search',
  'public_library_tts',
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

  it('unlocks custom_folders on basic and plus, and locks it on free', () => {
    for (const feature of BASIC_AND_PLUS_FEATURES) {
      assert.equal(hasFeature('free', feature), false);
      assert.equal(hasFeature('basic', feature), true);
      assert.equal(hasFeature('plus', feature), true);
    }
  });

  it('locks all Plus-exclusive features on free and basic tiers', () => {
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

  it('unlocks all Plus-exclusive features on plus tier', () => {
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
    assert.equal(
      freeKeys.length,
      ALWAYS_FREE_FEATURES.length + BASIC_AND_PLUS_FEATURES.length + PLUS_ONLY_FEATURES.length
    );
  });

  it('uses exact unlimited local library wording on Basic and Plus (never on Free)', () => {
    assert.equal(
      UNLIMITED_LOCAL_LIBRARY_LABEL,
      'Acervo local ilimitado (no armazenamento do seu aparelho)'
    );
    assert.ok(PERPETUAL_PLANS.basic.includedFeatures.includes(UNLIMITED_LOCAL_LIBRARY_LABEL));
    assert.ok(
      PERPETUAL_PLANS.plus.includedFeatures.some((h) => h.includes(UNLIMITED_LOCAL_LIBRARY_LABEL))
    );
    assert.ok(
      !PERPETUAL_PLANS.free.includedFeatures.some((h) => h.includes(UNLIMITED_LOCAL_LIBRARY_LABEL))
    );
  });

  it('enforces Perpetual License launch batch pricing (100 Basic + 100 Plus) with official and promo values', () => {
    assert.equal(PERPETUAL_LICENSE_MODEL_LABEL, 'Licença Perpétua (pagamento único)');
    assert.equal(LAUNCH_BATCH_LABEL, 'Lote de lançamento • 100 licenças Basic e 100 Plus');
    assert.equal(PERPETUAL_PLANS.free.priceLabel, 'R$ 0');
    assert.equal(PERPETUAL_PLANS.free.officialPriceLabel, undefined);
    assert.equal(PERPETUAL_PLANS.free.maxDevices, 1);

    assert.equal(PERPETUAL_PLANS.basic.officialPriceLabel, 'R$ 69,90');
    assert.equal(PERPETUAL_PLANS.basic.priceLabel, 'R$ 49,90');
    assert.equal(PERPETUAL_PLANS.basic.billingLabel, 'pagamento único');
    assert.equal(PERPETUAL_PLANS.basic.launchBatchLabel, 'Primeiras 100 licenças');
    assert.equal(PERPETUAL_PLANS.basic.maxDevices, 1);

    assert.equal(PERPETUAL_PLANS.plus.officialPriceLabel, 'R$ 119,90');
    assert.equal(PERPETUAL_PLANS.plus.priceLabel, 'R$ 89,90');
    assert.equal(PERPETUAL_PLANS.plus.billingLabel, 'pagamento único');
    assert.equal(PERPETUAL_PLANS.plus.launchBatchLabel, 'Primeiras 100 licenças');
    assert.equal(PERPETUAL_PLANS.plus.maxDevices, 3);
  });

  it('exposes Basic->Plus upgrade (de R$ 50,00 por R$ 40,00) ONLY for Basic tier users', () => {
    assert.equal(getAvailableUpgradeOffer('free'), null);
    assert.equal(getAvailableUpgradeOffer('plus'), null);
    const basicOffer = getAvailableUpgradeOffer('basic');
    assert.ok(basicOffer);
    assert.equal(basicOffer.officialPriceLabel, 'R$ 50,00');
    assert.equal(basicOffer.priceLabel, 'R$ 40,00');
    assert.equal(basicOffer.billingLabel, 'pagamento único');
    assert.match(basicOffer.devicesTransitionLabel, /1 para 3 dispositivos/i);
    assert.equal(BASIC_TO_PLUS_UPGRADE.officialPriceLabel, 'R$ 50,00');
    assert.equal(BASIC_TO_PLUS_UPGRADE.priceLabel, 'R$ 40,00');
  });

  it('differentiates upgrade modal CTA & subtitle between Basic (R$ 40,00), Free Plus (R$ 89,90), and Free Basic/Plus folders (R$ 49,90)', () => {
    assert.match(getUpgradeModalCtaLabel('basic'), /R\$ 40,00/);
    assert.match(getUpgradeModalCtaLabel('basic'), /pagamento único/i);
    assert.match(getUpgradeModalCtaLabel('free'), /R\$ 89,90/);
    assert.match(getUpgradeModalCtaLabel('free', 'custom_folders'), /R\$ 49,90/);
    assert.match(getUpgradeModalSubtitle('basic'), /R\$ 50,00/);
    assert.match(getUpgradeModalSubtitle('basic'), /R\$ 40,00/);
    assert.match(getUpgradeModalSubtitle('basic'), /1 para 3 dispositivos/i);
    assert.match(getUpgradeModalSubtitle('free'), /Licença Perpétua \(pagamento único\)/);
    assert.match(getUpgradeModalSubtitle('free'), /R\$ 49,90/);
    assert.match(getUpgradeModalSubtitle('free'), /R\$ 89,90/);
  });

  it('preserves existing support email robvoxsuporte@gmail.com', () => {
    assert.equal(SUPPORT_EMAIL, 'robvoxsuporte@gmail.com');
  });
});
