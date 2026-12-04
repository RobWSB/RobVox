import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAndroidOfficialAppIntentUrl,
  detectIsDesktopDevice,
  DISTRIBUTION_CONFIG,
  getDetectedEnvironmentLabel,
  resolveDistributionChannel,
  shouldAllowExternalWebCheckout,
  shouldRedirectWebInstallToPlayStore,
} from '../config/distributionConfig';

test('resolveDistributionChannel handles Web, Play Store, Capacitor, referrer, and Owner simulation', () => {
  assert.equal(resolveDistributionChannel({ hasCapacitorNative: false, referrer: '' }), 'web');
  assert.equal(resolveDistributionChannel({ hasCapacitorNative: true, referrer: '' }), 'play_store');
  assert.equal(
    resolveDistributionChannel({
      hasCapacitorNative: false,
      referrer: `android-app://${DISTRIBUTION_CONFIG.androidPackageId}`,
    }),
    'play_store'
  );
  // Owner simulation overrides runtime detection cleanly
  assert.equal(
    resolveDistributionChannel({
      ownerSimulatedChannel: 'play_store',
      hasCapacitorNative: false,
      referrer: '',
    }),
    'play_store'
  );
  assert.equal(
    resolveDistributionChannel({
      ownerSimulatedChannel: 'web',
      hasCapacitorNative: true,
      referrer: `android-app://${DISTRIBUTION_CONFIG.androidPackageId}`,
    }),
    'web'
  );
});

test('Play Store compliance strictly blocks external web checkout links inside play_store channel', () => {
  assert.equal(shouldAllowExternalWebCheckout('web'), true);
  assert.equal(shouldAllowExternalWebCheckout('play_store'), false);
});

test('shouldRedirectWebInstallToPlayStore only activates on mobile Web when published and never on desktop', () => {
  assert.equal(shouldRedirectWebInstallToPlayStore('web', DISTRIBUTION_CONFIG), false);

  const publishedConfig = {
    ...DISTRIBUTION_CONFIG,
    playStoreAppPublished: true,
    playStoreUrl: 'https://play.google.com/store/apps/details?id=com.robvox.app',
  };
  assert.equal(shouldRedirectWebInstallToPlayStore('web', publishedConfig, false), true);
  assert.equal(shouldRedirectWebInstallToPlayStore('web', publishedConfig, true), false);
  assert.equal(shouldRedirectWebInstallToPlayStore('play_store', publishedConfig, false), false);

  // Reject non-Play Store URLs
  const invalidUrlConfig = {
    ...DISTRIBUTION_CONFIG,
    playStoreAppPublished: true,
    playStoreUrl: 'https://evil.example.com/app',
  };
  assert.equal(shouldRedirectWebInstallToPlayStore('web', invalidUrlConfig, false), false);
});

test('detectIsDesktopDevice reliably distinguishes desktop OSes from mobile phones and tablets', () => {
  // Desktop browsers
  assert.equal(
    detectIsDesktopDevice({
      userAgent:
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36',
      platform: 'Win32',
      maxTouchPoints: 0,
    }),
    true
  );
  assert.equal(
    detectIsDesktopDevice({
      userAgent:
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 Version/17.5 Safari/605.1.15',
      platform: 'MacIntel',
      maxTouchPoints: 0,
    }),
    true
  );
  assert.equal(
    detectIsDesktopDevice({
      userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36',
      platform: 'Linux x86_64',
      maxTouchPoints: 0,
    }),
    true
  );
  assert.equal(
    detectIsDesktopDevice({
      userAgent: 'Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 Chrome/130.0.0.0 Safari/537.36',
      platform: 'Linux x86_64',
      maxTouchPoints: 2,
    }),
    true
  );

  // Mobile phones & tablets (must return false)
  assert.equal(
    detectIsDesktopDevice({
      userAgent:
        'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/130.0.0.0 Mobile Safari/537.36',
      platform: 'Linux armv8l',
      maxTouchPoints: 5,
    }),
    false
  );
  assert.equal(
    detectIsDesktopDevice({
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1',
      platform: 'iPhone',
      maxTouchPoints: 5,
    }),
    false
  );
  // iPadOS desktop-class UA (MacIntel + maxTouchPoints > 1)
  assert.equal(
    detectIsDesktopDevice({
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15',
      platform: 'MacIntel',
      maxTouchPoints: 5,
    }),
    false
  );

  assert.equal(
    getDetectedEnvironmentLabel(
      true,
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130.0.0.0'
    ),
    'Computador/Notebook Web'
  );
  assert.equal(
    getDetectedEnvironmentLabel(
      false,
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile'
    ),
    'Mobile Android/Web'
  );
});

test('buildAndroidOfficialAppIntentUrl creates valid Android intent URI for com.robvox.app', () => {
  const intentUrl = buildAndroidOfficialAppIntentUrl();
  assert.equal(intentUrl, 'intent://open#Intent;scheme=robvox;package=com.robvox.app;end');
});
