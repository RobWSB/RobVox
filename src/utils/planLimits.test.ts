import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PLAN_LIMITS_CONFIG,
  evaluateImportAccess,
  evaluatePiperVoiceAccess,
  evaluatePlusVoiceAccess,
  getFreeBrowserTrialUsage,
  getInstalledFreeUsage,
  parseImportCounter,
  parsePlanStatus,
} from './planLimits';

test('parseImportCounter and parsePlanStatus handle invalid and valid 3-plan inputs safely', () => {
  assert.equal(parseImportCounter(null), 0);
  assert.equal(parseImportCounter('-2'), 0);
  assert.equal(parseImportCounter('nan'), 0);
  assert.equal(parseImportCounter('3'), 3);

  assert.equal(parsePlanStatus(null), 'free');
  assert.equal(parsePlanStatus('enterprise'), 'free');
  assert.equal(parsePlanStatus('basic'), 'basic');
  assert.equal(parsePlanStatus('plus'), 'plus');
  assert.equal(parsePlanStatus('pro'), 'plus');
});

test('Stage 1 (Browser, Free): enforces 1 active PDF at a time and max 2 PDFs total (1 swap)', () => {
  assert.equal(PLAN_LIMITS_CONFIG.browserImportLimit, 1);
  assert.equal(PLAN_LIMITS_CONFIG.browserTrialTotalLimit, 2);

  // 1st PDF allowed cleanly
  assert.deepEqual(
    evaluateImportAccess({
      planStatus: 'free',
      isInstalled: false,
      browserImportsCount: 0,
      installedImportsCount: 0,
      incomingFileCount: 1,
      activeBrowserTrialBooksCount: 0,
    }),
    {
      allowed: true,
      maxFilesToProcess: 1,
      gateReason: 'none',
      gateAfterBatch: 'none',
      remainingSlots: 1,
    }
  );

  // Multi-drop on 1st upload processes only 1 PDF and shows slot-occupied notice after batch
  assert.deepEqual(
    evaluateImportAccess({
      planStatus: 'free',
      isInstalled: false,
      browserImportsCount: 0,
      installedImportsCount: 0,
      incomingFileCount: 3,
      activeBrowserTrialBooksCount: 0,
    }),
    {
      allowed: true,
      maxFilesToProcess: 1,
      gateReason: 'none',
      gateAfterBatch: 'browser-trial-slot-occupied',
      remainingSlots: 1,
    }
  );

  // Trying 2nd PDF while 1st is still on Shelf -> friendly slot-occupied notice
  assert.deepEqual(
    evaluateImportAccess({
      planStatus: 'free',
      isInstalled: false,
      browserImportsCount: 1,
      installedImportsCount: 0,
      incomingFileCount: 1,
      activeBrowserTrialBooksCount: 1,
    }),
    {
      allowed: false,
      maxFilesToProcess: 0,
      gateReason: 'browser-trial-slot-occupied',
      gateAfterBatch: 'browser-trial-slot-occupied',
      remainingSlots: 0,
    }
  );

  // After deleting 1st PDF -> 2nd (swap) PDF is allowed
  assert.deepEqual(
    evaluateImportAccess({
      planStatus: 'free',
      isInstalled: false,
      browserImportsCount: 1,
      installedImportsCount: 0,
      incomingFileCount: 1,
      activeBrowserTrialBooksCount: 0,
    }),
    {
      allowed: true,
      maxFilesToProcess: 1,
      gateReason: 'none',
      gateAfterBatch: 'none',
      remainingSlots: 1,
    }
  );

  // After 2nd PDF used (whether active or deleted) -> trial exhausted -> opens Plans modal
  assert.deepEqual(
    evaluateImportAccess({
      planStatus: 'free',
      isInstalled: false,
      browserImportsCount: 2,
      installedImportsCount: 0,
      incomingFileCount: 1,
      activeBrowserTrialBooksCount: 0,
    }),
    {
      allowed: false,
      maxFilesToProcess: 0,
      gateReason: 'browser-trial-exhausted',
      gateAfterBatch: 'browser-trial-exhausted',
      remainingSlots: 0,
    }
  );

  // Browser trial usage summary states
  const initial = getFreeBrowserTrialUsage({
    planStatus: 'free',
    isInstalled: false,
    browserTrialImportsUsed: 0,
    activeBrowserTrialBooksCount: 0,
  });
  assert.equal(initial.visible, true);
  assert.equal(initial.isFirstImportPending, true);
  assert.equal(initial.swapsRemaining, 1);

  const lastActive = getFreeBrowserTrialUsage({
    planStatus: 'free',
    isInstalled: false,
    browserTrialImportsUsed: 2,
    activeBrowserTrialBooksCount: 1,
  });
  assert.equal(lastActive.isLastFileActive, true);
  assert.equal(lastActive.isExhausted, false);

  const exhausted = getFreeBrowserTrialUsage({
    planStatus: 'free',
    isInstalled: false,
    browserTrialImportsUsed: 2,
    activeBrowserTrialBooksCount: 0,
  });
  assert.equal(exhausted.isExhausted, true);
  assert.equal(exhausted.swapsRemaining, 0);
});

test('Stage 2 & 3 (Installed, Free): grants 5 independent new files regardless of browser count, then blocks 6th+', () => {
  assert.equal(PLAN_LIMITS_CONFIG.installedImportLimit, 5);

  assert.deepEqual(
    evaluateImportAccess({
      planStatus: 'free',
      isInstalled: true,
      browserImportsCount: 1,
      installedImportsCount: 0,
      incomingFileCount: 2,
    }),
    {
      allowed: true,
      maxFilesToProcess: 2,
      gateReason: 'none',
      gateAfterBatch: 'none',
      remainingSlots: 5,
    }
  );

  assert.deepEqual(
    evaluateImportAccess({
      planStatus: 'free',
      isInstalled: true,
      browserImportsCount: 1,
      installedImportsCount: 4,
      incomingFileCount: 3,
    }),
    {
      allowed: true,
      maxFilesToProcess: 1,
      gateReason: 'none',
      gateAfterBatch: 'plus-limit-reached',
      remainingSlots: 1,
    }
  );

  assert.deepEqual(
    evaluateImportAccess({
      planStatus: 'free',
      isInstalled: true,
      browserImportsCount: 1,
      installedImportsCount: 5,
      incomingFileCount: 1,
    }),
    {
      allowed: false,
      maxFilesToProcess: 0,
      gateReason: 'plus-limit-reached',
      gateAfterBatch: 'plus-limit-reached',
      remainingSlots: 0,
    }
  );
});

test('Basic plan allows up to 10 simultaneous shelf slots and blocks 11th without deleting existing books', () => {
  assert.equal(PLAN_LIMITS_CONFIG.basicSimultaneousSlots, 10);

  assert.deepEqual(
    evaluateImportAccess({
      planStatus: 'basic',
      isInstalled: true,
      browserImportsCount: 1,
      installedImportsCount: 5,
      currentShelfBookCount: 8,
      incomingFileCount: 4,
    }),
    {
      allowed: true,
      maxFilesToProcess: 2,
      gateReason: 'none',
      gateAfterBatch: 'basic-slots-limit-reached',
      remainingSlots: 2,
    }
  );

  assert.deepEqual(
    evaluateImportAccess({
      planStatus: 'basic',
      isInstalled: true,
      browserImportsCount: 1,
      installedImportsCount: 5,
      currentShelfBookCount: 10,
      incomingFileCount: 1,
    }),
    {
      allowed: false,
      maxFilesToProcess: 0,
      gateReason: 'basic-slots-limit-reached',
      gateAfterBatch: 'basic-slots-limit-reached',
      remainingSlots: 0,
    }
  );
});

test('Plus plan (and legacy pro alias) unlocks unlimited imports in both browser and installed mode', () => {
  assert.deepEqual(
    evaluateImportAccess({
      planStatus: 'plus',
      isInstalled: true,
      browserImportsCount: 1,
      installedImportsCount: 10,
      incomingFileCount: 8,
    }),
    {
      allowed: true,
      maxFilesToProcess: 8,
      gateReason: 'none',
      gateAfterBatch: 'none',
      remainingSlots: null,
    }
  );

  assert.deepEqual(
    evaluateImportAccess({
      planStatus: 'pro',
      isInstalled: false,
      browserImportsCount: 1,
      installedImportsCount: 0,
      incomingFileCount: 4,
    }),
    {
      allowed: true,
      maxFilesToProcess: 4,
      gateReason: 'none',
      gateAfterBatch: 'none',
      remainingSlots: null,
    }
  );
});

test('getInstalledFreeUsage displays indicator only when installed on free plan', () => {
  const browserUsage = getInstalledFreeUsage({
    planStatus: 'free',
    isInstalled: false,
    installedImportsCount: 2,
  });
  assert.equal(browserUsage.visible, false);

  const basicUsage = getInstalledFreeUsage({
    planStatus: 'basic',
    isInstalled: true,
    installedImportsCount: 5,
  });
  assert.equal(basicUsage.visible, false);

  const plusUsage = getInstalledFreeUsage({
    planStatus: 'plus',
    isInstalled: true,
    installedImportsCount: 5,
  });
  assert.equal(plusUsage.visible, false);

  const installedFreeUsage = getInstalledFreeUsage({
    planStatus: 'free',
    isInstalled: true,
    installedImportsCount: 2,
  });
  assert.equal(installedFreeUsage.visible, true);
  assert.equal(installedFreeUsage.used, 2);
  assert.equal(installedFreeUsage.limit, 5);
  assert.equal(installedFreeUsage.percent, 40);
  assert.equal(installedFreeUsage.isLimitReached, false);
  assert.equal(installedFreeUsage.label, 'Plano Free • 2 de 5 arquivos usados');

  const fullUsage = getInstalledFreeUsage({
    planStatus: 'free',
    isInstalled: true,
    installedImportsCount: 7,
  });
  assert.equal(fullUsage.used, 5);
  assert.equal(fullUsage.percent, 100);
  assert.equal(fullUsage.isLimitReached, true);
  assert.equal(fullUsage.label, 'Plano Free • 5 de 5 arquivos usados');
});

test('evaluatePiperVoiceAccess unlocks on Basic and Plus, locks on Free', () => {
  assert.equal(evaluatePiperVoiceAccess({ planStatus: 'free' }).allowed, false);
  assert.equal(evaluatePiperVoiceAccess({ planStatus: 'free' }).requiredPlan, 'basic');
  assert.equal(evaluatePiperVoiceAccess({ planStatus: 'basic' }).allowed, true);
  assert.equal(evaluatePiperVoiceAccess({ planStatus: 'plus' }).allowed, true);
});

test('evaluatePlusVoiceAccess enforces official RobVox Plus lock on Free & Basic and unlocks on Plus', () => {
  assert.equal(PLAN_LIMITS_CONFIG.allowPlusVoicePreview, false);
  assert.equal(PLAN_LIMITS_CONFIG.plusSubscriptionEnabled, false);

  const defaultFree = evaluatePlusVoiceAccess({ planStatus: 'free' });
  assert.equal(defaultFree.allowed, false);
  assert.equal(defaultFree.isPreview, false);
  assert.ok(defaultFree.lockedReason);

  const defaultBasic = evaluatePlusVoiceAccess({ planStatus: 'basic' });
  assert.equal(defaultBasic.allowed, false);
  assert.equal(defaultBasic.isPreview, false);

  const previewFree = evaluatePlusVoiceAccess({
    planStatus: 'free',
    allowPlusVoicePreview: true,
  });
  assert.equal(previewFree.allowed, true);
  assert.equal(previewFree.isPreview, true);
  assert.equal(previewFree.badgeLabel, 'RobVox Plus • Prévia liberada');

  const plusActive = evaluatePlusVoiceAccess({
    planStatus: 'plus',
    allowPlusVoicePreview: false,
  });
  assert.equal(plusActive.allowed, true);
  assert.equal(plusActive.isPreview, false);
  assert.equal(plusActive.badgeLabel, 'RobVox Plus • Incluso');
});

