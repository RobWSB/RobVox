import test from 'node:test';
import assert from 'node:assert/strict';
import { PLAN_CONFIG, isPlusActive } from '../config/planConfig';
import {
  isUpdateBannerVisible,
  parseAppEdition,
  reduceManualUpdateState,
  requiresBasicEditionModuleAuthorization,
  shouldShowFullEditionInvite,
} from './appEdition';

test('PLAN_CONFIG enforces official RobVox Plus lock defaults', () => {
  assert.equal(PLAN_CONFIG.userPlan, 'free');
  assert.equal(PLAN_CONFIG.plusSubscriptionEnabled, false);
  assert.equal(PLAN_CONFIG.allowPlusVoicePreview, false);
  assert.equal(PLAN_CONFIG.browserImportLimit, 1);
  assert.equal(PLAN_CONFIG.installedImportLimit, 5);
  assert.equal(typeof PLAN_CONFIG.appVersion, 'string');
  assert.ok(PLAN_CONFIG.appVersion.length >= 3);
  assert.equal(isPlusActive('free'), false);
  assert.equal(isPlusActive('pro'), false);
});

test('parseAppEdition safely defaults unknown values to basic', () => {
  assert.equal(parseAppEdition('basic'), 'basic');
  assert.equal(parseAppEdition('full'), 'full');
  assert.equal(parseAppEdition(undefined), 'basic');
  assert.equal(parseAppEdition('enterprise'), 'basic');
});

test('shouldShowFullEditionInvite appears only when installed on basic edition and not dismissed', () => {
  assert.equal(
    shouldShowFullEditionInvite({
      isInstalled: false,
      appEdition: 'basic',
      inviteDismissed: false,
    }),
    false
  );

  assert.equal(
    shouldShowFullEditionInvite({
      isInstalled: true,
      appEdition: 'basic',
      inviteDismissed: false,
    }),
    true
  );

  assert.equal(
    shouldShowFullEditionInvite({
      isInstalled: true,
      appEdition: 'basic',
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

test('requiresBasicEditionModuleAuthorization gates heavy modules in basic edition only', () => {
  assert.equal(requiresBasicEditionModuleAuthorization('basic', 'camera'), true);
  assert.equal(requiresBasicEditionModuleAuthorization('basic', 'piper-voice'), true);
  assert.equal(requiresBasicEditionModuleAuthorization('basic', 'offline-translation'), true);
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
