import test from 'node:test';
import assert from 'node:assert/strict';
import { PLAN_CONFIG, isPlusActive } from '../config/planConfig';
import {
  APP_VERSION,
  APP_VERSION_NUMBER,
  IS_ANDROID_APP,
  PRIVACY_POLICY_URL,
  isAndroidNativeApp,
} from '../config.js';
import {
  isUpdateBannerVisible,
  parseAppEdition,
  reduceManualUpdateState,
  requiresBasicEditionModuleAuthorization,
  shouldShowFullEditionInvite,
} from './appEdition';

test('PLAN_CONFIG enforces official 3-plan commercial lock defaults', () => {
  assert.equal(PLAN_CONFIG.userPlan, 'free');
  assert.equal(PLAN_CONFIG.subscriptionsEnabled, false);
  assert.equal(PLAN_CONFIG.plusSubscriptionEnabled, false);
  assert.equal(PLAN_CONFIG.allowPlusVoicePreview, false);
  assert.equal(PLAN_CONFIG.browserImportLimit, 1);
  assert.equal(PLAN_CONFIG.installedImportLimit, 3);
  assert.equal(PLAN_CONFIG.basicSimultaneousSlots, 10);
  assert.equal(PLAN_CONFIG.basicMonthlySwapsPerSlot, 2);
  assert.equal(APP_VERSION, 'v6.0');
  assert.equal(APP_VERSION_NUMBER, '6.0');
  assert.equal(PRIVACY_POLICY_URL, 'https://robvox.vercel.app/privacidade');
  assert.equal(IS_ANDROID_APP, false);
  assert.equal(isAndroidNativeApp(), false);
  assert.equal(PLAN_CONFIG.appVersion, '6.0');
  assert.equal(isPlusActive('free'), false);
  assert.equal(isPlusActive('basic'), false);
  assert.equal(isPlusActive('plus'), false);
  assert.equal(isPlusActive('pro'), false);
});

test('parseAppEdition safely maps light/full and transparently migrates legacy basic to light', () => {
  assert.equal(parseAppEdition('light'), 'light');
  assert.equal(parseAppEdition('basic'), 'light');
  assert.equal(parseAppEdition('full'), 'full');
  assert.equal(parseAppEdition(undefined), 'light');
  assert.equal(parseAppEdition('enterprise'), 'light');
});

test('shouldShowFullEditionInvite appears only when installed on light edition and not dismissed', () => {
  assert.equal(
    shouldShowFullEditionInvite({
      isInstalled: false,
      appEdition: 'light',
      inviteDismissed: false,
    }),
    false
  );

  assert.equal(
    shouldShowFullEditionInvite({
      isInstalled: true,
      appEdition: 'light',
      inviteDismissed: false,
    }),
    true
  );

  assert.equal(
    shouldShowFullEditionInvite({
      isInstalled: true,
      appEdition: 'light',
      inviteDismissed: true,
    }),
    false
  );

  assert.equal(
    shouldShowFullEditionInvite({
      isInstalled: true,
      appEdition: 'full',
      inviteDismissed: false,
    }),
    false
  );
});

test('requiresBasicEditionModuleAuthorization gates heavy modules in light edition only', () => {
  assert.equal(requiresBasicEditionModuleAuthorization('light', 'camera'), true);
  assert.equal(requiresBasicEditionModuleAuthorization('light', 'piper-voice'), true);
  assert.equal(requiresBasicEditionModuleAuthorization('light', 'offline-translation'), true);
  assert.equal(requiresBasicEditionModuleAuthorization('full', 'camera'), false);
  assert.equal(requiresBasicEditionModuleAuthorization('full', 'piper-voice'), false);
  assert.equal(requiresBasicEditionModuleAuthorization('full', 'offline-translation'), false);
});

test('manual PWA update state machine never auto-applies and respects keep-current-version dismissal', () => {
  let state = { updateAvailable: false, dismissed: false, applying: false };
  assert.equal(isUpdateBannerVisible(state), false);

  state = reduceManualUpdateState(state, { type: 'UPDATE_DETECTED' });
  assert.equal(state.updateAvailable, true);
  assert.equal(state.applying, false);
  assert.equal(isUpdateBannerVisible(state), true);

  state = reduceManualUpdateState(state, { type: 'USER_DISMISS' });
  assert.equal(state.updateAvailable, true);
  assert.equal(state.dismissed, true);
  assert.equal(state.applying, false);
  assert.equal(isUpdateBannerVisible(state), false);

  // Manual check can re-surface an already waiting update
  state = reduceManualUpdateState(state, { type: 'MANUAL_CHECK_FOUND' });
  assert.equal(isUpdateBannerVisible(state), true);

  // Only explicit user confirmation sets applying = true
  state = reduceManualUpdateState(state, { type: 'USER_CONFIRM_APPLY' });
  assert.equal(state.applying, true);
});
