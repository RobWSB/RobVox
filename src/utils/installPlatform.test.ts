import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectInstallPlatform,
  isInstalledOrNativeEnvironment,
  isSafariDesktopBrowser,
} from './installPlatform';

test('isInstalledOrNativeEnvironment returns true for Capacitor APK and standalone PWA', () => {
  assert.equal(isInstalledOrNativeEnvironment({ isCapacitorNative: true }), true);
  assert.equal(isInstalledOrNativeEnvironment({ displayModeStandalone: true }), true);
  assert.equal(isInstalledOrNativeEnvironment({ navigatorStandalone: true }), true);
  assert.equal(
    isInstalledOrNativeEnvironment({
      isCapacitorNative: false,
      displayModeStandalone: false,
      navigatorStandalone: false,
    }),
    false
  );
});

test('detectInstallPlatform distinguishes Android, iOS, iPadOS (MacIntel+touch), and Desktop', () => {
  assert.equal(
    detectInstallPlatform({
      userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/126.0',
      platform: 'Linux armv81',
      maxTouchPoints: 5,
    }),
    'android'
  );
  assert.equal(
    detectInstallPlatform({
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15',
      platform: 'iPhone',
      maxTouchPoints: 5,
    }),
    'ios'
  );
  assert.equal(
    detectInstallPlatform({
      userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15',
      platform: 'MacIntel',
      maxTouchPoints: 5,
    }),
    'ios'
  );
  assert.equal(
    detectInstallPlatform({
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126.0',
      platform: 'Win32',
      maxTouchPoints: 0,
    }),
    'desktop'
  );
});

test('isSafariDesktopBrowser identifies macOS Safari without matching Chrome/Edge', () => {
  assert.equal(
    isSafariDesktopBrowser(
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15'
    ),
    true
  );
  assert.equal(
    isSafariDesktopBrowser(
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36'
    ),
    false
  );
});
