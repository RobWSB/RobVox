import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PLAN_LIMITS_CONFIG,
  evaluateImportAccess,
  evaluatePlusVoiceAccess,
  getInstalledFreeUsage,
  parseImportCounter,
  parsePlanStatus,
} from './planLimits';

test('parseImportCounter and parsePlanStatus handle invalid and valid inputs safely', () => {
  assert.equal(parseImportCounter(null), 0);
  assert.equal(parseImportCounter('-2'), 0);
  assert.equal(parseImportCounter('nan'), 0);
  assert.equal(parseImportCounter('3'), 3);

  assert.equal(parsePlanStatus(null), 'free');
  assert.equal(parsePlanStatus('enterprise'), 'free');
  assert.equal(parsePlanStatus('pro'), 'pro');
});

test('Stage 1 (Browser, Free): allows 1st file, caps multi-drop, and requires install on 2nd attempt', () => {
  assert.equal(PLAN_LIMITS_CONFIG.browserImportLimit, 1);

  assert.deepEqual(
    evaluateImportAccess({
      planStatus: 'free',
      isInstalled: false,
      browserImportsCount: 0,
      installedImportsCount: 0,
      incomingFileCount: 1,
    }),
    {
      allowed: true,
      maxFilesToProcess: 1,
      gateReason: 'none',
      gateAfterBatch: 'none',
      remainingSlots: 1,
    }
  );

  assert.deepEqual(
    evaluateImportAccess({
      planStatus: 'free',
      isInstalled: false,
      browserImportsCount: 0,
      installedImportsCount: 0,
      incomingFileCount: 3,
    }),
    {
      allowed: true,
      maxFilesToProcess: 1,
      gateReason: 'none',
      gateAfterBatch: 'install-required',
      remainingSlots: 1,
    }
  );

  assert.deepEqual(
    evaluateImportAccess({
      planStatus: 'free',
      isInstalled: false,
      browserImportsCount: 1,
      installedImportsCount: 0,
      incomingFileCount: 1,
    }),
    {
      allowed: false,
      maxFilesToProcess: 0,
      gateReason: 'install-required',
      gateAfterBatch: 'install-required',
      remainingSlots: 0,
    }
  );
});

test('Stage 2 & 3 (Installed, Free): grants 5 independent new files regardless of browser count, then blocks 6th+', () => {
  assert.equal(PLAN_LIMITS_CONFIG.installedImportLimit, 5);

  // Even after using 1 file in browser, installed app starts with 5 fresh slots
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

  // At 4 of 5 used, dropping 3 files processes only 1 and triggers plus limit after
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

  // At 5 of 5 used, 6th file is blocked with plus-limit-reached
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

test('Pro plan unlocks unlimited imports in both browser and installed mode', () => {
  assert.deepEqual(
    evaluateImportAccess({
      planStatus: 'pro',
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
});

test('getInstalledFreeUsage displays indicator only when installed on free plan', () => {
  const browserUsage = getInstalledFreeUsage({
    planStatus: 'free',
    isInstalled: false,
    installedImportsCount: 2,
  });
  assert.equal(browserUsage.visible, false);

  const proUsage = getInstalledFreeUsage({
    planStatus: 'pro',
    isInstalled: true,
    installedImportsCount: 5,
  });
  assert.equal(proUsage.visible, false);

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
  assert.equal(installedFreeUsage.label, 'Plano Gratuito • 2 de 5 arquivos usados');

  const fullUsage = getInstalledFreeUsage({
    planStatus: 'free',
    isInstalled: true,
    installedImportsCount: 7,
  });
  assert.equal(fullUsage.used, 5);
  assert.equal(fullUsage.percent, 100);
  assert.equal(fullUsage.isLimitReached, true);
  assert.equal(fullUsage.label, 'Plano Gratuito • 5 de 5 arquivos usados');
});

test('evaluatePlusVoiceAccess enforces official RobVox Plus lock by default and supports future Pro unlock', () => {
  assert.equal(PLAN_LIMITS_CONFIG.allowPlusVoicePreview, false);
  assert.equal(PLAN_LIMITS_CONFIG.plusSubscriptionEnabled, false);

  const defaultFree = evaluatePlusVoiceAccess({
    planStatus: 'free',
  });
  assert.equal(defaultFree.allowed, false);
  assert.equal(defaultFree.isPreview, false);
  assert.ok(defaultFree.lockedReason);

  const previewFree = evaluatePlusVoiceAccess({
    planStatus: 'free',
    allowPlusVoicePreview: true,
  });
  assert.equal(previewFree.allowed, true);
  assert.equal(previewFree.isPreview, true);
  assert.equal(previewFree.badgeLabel, 'RobVox Plus • Prévia liberada');

  const proActive = evaluatePlusVoiceAccess({
    planStatus: 'pro',
    allowPlusVoicePreview: false,
  });
  assert.equal(proActive.allowed, true);
  assert.equal(proActive.isPreview, false);
  assert.equal(proActive.badgeLabel, 'RobVox Plus • Incluso');
});

