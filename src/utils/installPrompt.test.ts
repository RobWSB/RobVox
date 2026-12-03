import test from 'node:test';
import assert from 'node:assert/strict';
import {
  INSTALL_DISMISS_COOLDOWN_DAYS,
  computeDismissUntilTimestamp,
  detectInstallPlatform,
  evaluateBrowserImportAccess,
  isRunningStandalone,
  parseBrowserImportCount,
  parseDismissedUntil,
  resolveInstallClickAction,
  shouldShowInstallBanner,
} from './installPrompt';

test('isRunningStandalone detects Chromium standalone, iOS navigator.standalone, and Android app referrer', () => {
  assert.equal(isRunningStandalone({ matchMediaStandalone: true }), true);
  assert.equal(
    isRunningStandalone({ matchMediaStandalone: false, navigatorStandalone: true }),
    true
  );
  assert.equal(
    isRunningStandalone({
      matchMediaStandalone: false,
      navigatorStandalone: false,
      referrer: 'android-app://com.robvox.app',
    }),
    true
  );
  assert.equal(
    isRunningStandalone({
      matchMediaStandalone: false,
      navigatorStandalone: false,
      referrer: 'https://google.com',
    }),
    false
  );
});

test('detectInstallPlatform distinguishes iOS, iPadOS desktop UA, Android, and desktop', () => {
  assert.equal(
    detectInstallPlatform(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1',
      5
    ),
    'ios-safari'
  );
  assert.equal(
    detectInstallPlatform(
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15',
      5
    ),
    'ios-safari'
  );
  assert.equal(
    detectInstallPlatform(
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/125.0.0.0 Mobile Safari/537.36',
      5
    ),
    'android'
  );
  assert.equal(
    detectInstallPlatform(
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/125.0.0.0 Safari/537.36',
      0
    ),
    'desktop'
  );
});

test('shouldShowInstallBanner respects installed status and localStorage cooldown window', () => {
  const now = 1_700_000_000_000;
  const dismissUntil = computeDismissUntilTimestamp(now, INSTALL_DISMISS_COOLDOWN_DAYS);

  // First visit in browser -> visible
  assert.equal(
    shouldShowInstallBanner({ isInstalled: false, dismissedUntilMs: null, nowMs: now }),
    true
  );

  // Already installed -> never visible
  assert.equal(
    shouldShowInstallBanner({ isInstalled: true, dismissedUntilMs: null, nowMs: now }),
    false
  );

  // Dismissed 2 days ago -> stays hidden
  const twoDaysLater = now + 2 * 24 * 60 * 60 * 1000;
  assert.equal(
    shouldShowInstallBanner({
      isInstalled: false,
      dismissedUntilMs: dismissUntil,
      nowMs: twoDaysLater,
    }),
    false
  );

  // After cooldown expires -> eligible again
  const afterCooldown = dismissUntil + 1000;
  assert.equal(
    shouldShowInstallBanner({
      isInstalled: false,
      dismissedUntilMs: dismissUntil,
      nowMs: afterCooldown,
    }),
    true
  );

  // Invalid stored values parse safely to null
  assert.equal(parseDismissedUntil(null), null);
  assert.equal(parseDismissedUntil('not-a-number'), null);
  assert.equal(parseDismissedUntil(String(dismissUntil)), dismissUntil);
});

test('resolveInstallClickAction prioritizes native prompt, then iOS guide, then browser fallback', () => {
  assert.equal(
    resolveInstallClickAction({ hasDeferredPrompt: true, platform: 'android' }),
    'native-prompt'
  );
  assert.equal(
    resolveInstallClickAction({ hasDeferredPrompt: true, platform: 'desktop' }),
    'native-prompt'
  );
  assert.equal(
    resolveInstallClickAction({ hasDeferredPrompt: false, platform: 'ios-safari' }),
    'ios-guide'
  );
  assert.equal(
    resolveInstallClickAction({ hasDeferredPrompt: false, platform: 'android' }),
    'browser-guide'
  );
  assert.equal(
    resolveInstallClickAction({ hasDeferredPrompt: false, platform: 'desktop' }),
    'browser-guide'
  );
});

test('parseBrowserImportCount safely handles missing, negative, and corrupted values', () => {
  assert.equal(parseBrowserImportCount(null), 0);
  assert.equal(parseBrowserImportCount(''), 0);
  assert.equal(parseBrowserImportCount('-3'), 0);
  assert.equal(parseBrowserImportCount('abc'), 0);
  assert.equal(parseBrowserImportCount('1'), 1);
  assert.equal(parseBrowserImportCount('4'), 4);
});

test('evaluateBrowserImportAccess allows 1 browser import, blocks 2nd+, and unlocks unlimited when installed', () => {
  // First browser import allowed (single file)
  assert.deepEqual(
    evaluateBrowserImportAccess({
      isInstalled: false,
      browserImportCount: 0,
      incomingFileCount: 1,
    }),
    { allowed: true, maxFilesToProcess: 1, shouldShowGateAfter: false }
  );

  // First browser multi-file drop processes 1 file and flags gate for remaining files
  assert.deepEqual(
    evaluateBrowserImportAccess({
      isInstalled: false,
      browserImportCount: 0,
      incomingFileCount: 3,
    }),
    { allowed: true, maxFilesToProcess: 1, shouldShowGateAfter: true }
  );

  // Second browser import (even if first PDF was deleted, count remains 1) -> blocked
  assert.deepEqual(
    evaluateBrowserImportAccess({
      isInstalled: false,
      browserImportCount: 1,
      incomingFileCount: 1,
    }),
    { allowed: false, maxFilesToProcess: 0, shouldShowGateAfter: true }
  );

  // Installed standalone mode -> always unlimited regardless of previous browser count
  assert.deepEqual(
    evaluateBrowserImportAccess({
      isInstalled: true,
      browserImportCount: 5,
      incomingFileCount: 4,
    }),
    { allowed: true, maxFilesToProcess: 4, shouldShowGateAfter: false }
  );
});

