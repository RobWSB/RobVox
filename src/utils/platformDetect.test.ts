import test from 'node:test';
import assert from 'node:assert/strict';
import { detectPlatformEnvironment } from './platformDetect';

test('oculta completamente prompts de instalação/APK no canal Play Store', () => {
  const env = detectPlatformEnvironment({
    env: {
      VITE_DISTRIBUTION_CHANNEL: 'playstore',
      VITE_APK_DOWNLOAD_URL: 'https://robvox.vercel.app/downloads/robvox.apk',
    },
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36',
  });

  assert.equal(env.channel, 'playstore');
  assert.equal(env.shouldHideInstallPrompts, true);
  assert.equal(env.installPromptMode, 'hidden');
  assert.equal(env.apkDownloadUrl, null);
});

test('oculta completamente prompts quando rodando em TWA, Capacitor ou PWA standalone', () => {
  const twa = detectPlatformEnvironment({
    env: { VITE_DISTRIBUTION_CHANNEL: 'web' },
    referrer: 'android-app://com.robvox.app',
    userAgent: 'Mozilla/5.0 (Linux; Android 14)',
  });
  assert.equal(twa.isTwa, true);
  assert.equal(twa.installPromptMode, 'hidden');

  const capacitor = detectPlatformEnvironment({
    env: { VITE_DISTRIBUTION_CHANNEL: 'web' },
    hasCapacitorNative: true,
    userAgent: 'Mozilla/5.0 (Linux; Android 14)',
  });
  assert.equal(capacitor.isCapacitorNative, true);
  assert.equal(capacitor.installPromptMode, 'hidden');

  const standalone = detectPlatformEnvironment({
    env: { VITE_DISTRIBUTION_CHANNEL: 'web' },
    matchMediaStandalone: true,
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
  });
  assert.equal(standalone.isStandalonePwa, true);
  assert.equal(standalone.installPromptMode, 'hidden');
});

test('Web Desktop e Web iOS exibem apenas opção padrão de instalação PWA', () => {
  const desktop = detectPlatformEnvironment({
    env: {
      VITE_DISTRIBUTION_CHANNEL: 'web',
      VITE_PLAY_STORE_URL: 'https://play.google.com/store/apps/details?id=com.robvox.app',
    },
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126.0',
  });
  assert.equal(desktop.os, 'desktop');
  assert.equal(desktop.installPromptMode, 'pwa_only');

  const ios = detectPlatformEnvironment({
    env: { VITE_DISTRIBUTION_CHANNEL: 'web' },
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15',
  });
  assert.equal(ios.os, 'ios');
  assert.equal(ios.installPromptMode, 'pwa_only');
});

test('Web Android prioriza Google Play Store ou APK opcional mantendo PWA como opção secundária', () => {
  const androidWithStore = detectPlatformEnvironment({
    env: {
      VITE_DISTRIBUTION_CHANNEL: 'web',
      VITE_PLAY_STORE_URL: 'https://play.google.com/store/apps/details?id=com.robvox.app',
      VITE_APK_DOWNLOAD_URL: 'https://robvox.vercel.app/robvox.apk',
    },
    userAgent: 'Mozilla/5.0 (Linux; Android 14; SM-S918B) Chrome/126.0 Mobile',
  });

  assert.equal(androidWithStore.os, 'android');
  assert.equal(androidWithStore.installPromptMode, 'android_store_first');
  assert.equal(
    androidWithStore.playStoreUrl,
    'https://play.google.com/store/apps/details?id=com.robvox.app'
  );
  assert.equal(androidWithStore.apkDownloadUrl, 'https://robvox.vercel.app/robvox.apk');
});
