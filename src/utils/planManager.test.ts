import test from 'node:test';
import assert from 'node:assert/strict';
import {
  checkAndConsumeCameraCapture,
  checkAndConsumeFreeNarrationPage,
  checkAndConsumeOfflineNarrationPage,
  checkAndConsumeTranslatedPage,
  createInitialMonthlyUsage,
  evaluateBasicSlotAvailability,
  evaluateFeatureAccess,
  getEffectivePlan,
  getFreeBrowserTrialDeleteWarning,
  hasReachedFreeNarrationLimitForNextPage,
  reconcileBasicSlotsWithBooks,
  recordBookDeletedFromBasicSlot,
  recordBookImportedIntoBasicSlot,
  recordFreeBrowserTrialImport,
  resetMonthlyCountersForTesting,
  rolloverMonthlyUsageIfNeeded,
  shouldWarnBeforeDeletingBookInBasic,
} from '../services/planManager';

test('getEffectivePlan uses simulatedPlan only when ownerModeActive is true', () => {
  assert.equal(
    getEffectivePlan({ realPlan: 'free', ownerModeActive: false, ownerSimulatedPlan: 'plus' }),
    'free'
  );
  assert.equal(
    getEffectivePlan({ realPlan: 'free', ownerModeActive: true, ownerSimulatedPlan: 'basic' }),
    'basic'
  );
  assert.equal(
    getEffectivePlan({ realPlan: 'free', ownerModeActive: true, ownerSimulatedPlan: 'plus' }),
    'plus'
  );
});

test('evaluateFeatureAccess enforces 3-plan permissions across Free, Basic, and Plus', () => {
  assert.equal(evaluateFeatureAccess('free', 'theme-customization').allowed, false);
  assert.equal(evaluateFeatureAccess('free', 'highlights-notes').allowed, false);
  assert.equal(evaluateFeatureAccess('free', 'piper-voice').allowed, false);
  assert.equal(evaluateFeatureAccess('free', 'kokoro-voice').allowed, false);
  assert.equal(evaluateFeatureAccess('free', 'camera-reading').allowed, false);
  assert.equal(evaluateFeatureAccess('free', 'translation').allowed, false);
  assert.equal(evaluateFeatureAccess('free', 'offline-narration').allowed, false);

  assert.equal(evaluateFeatureAccess('basic', 'theme-customization').allowed, true);
  assert.equal(evaluateFeatureAccess('basic', 'highlights-notes').allowed, true);
  assert.equal(evaluateFeatureAccess('basic', 'piper-voice').allowed, true);
  assert.equal(evaluateFeatureAccess('basic', 'camera-reading').allowed, true);
  assert.equal(evaluateFeatureAccess('basic', 'translation').allowed, true);
  assert.equal(evaluateFeatureAccess('basic', 'offline-narration').allowed, true);
  assert.equal(evaluateFeatureAccess('basic', 'kokoro-voice').allowed, false);
  assert.equal(evaluateFeatureAccess('basic', 'kokoro-voice').requiredPlan, 'plus');

  assert.equal(evaluateFeatureAccess('plus', 'kokoro-voice').allowed, true);
});

test('Free plan tasting sample allows 2 distinct narrated pages per PDF and blocks 3rd page', () => {
  let state = createInitialMonthlyUsage('2026-12');

  const p1 = checkAndConsumeFreeNarrationPage('free', state, 'book-a', 1);
  assert.equal(p1.allowed, true);
  assert.equal(p1.used, 1);
  state = p1.updatedState;

  // Re-listening to page 1 does not consume extra quota
  const p1Again = checkAndConsumeFreeNarrationPage('free', state, 'book-a', 1);
  assert.equal(p1Again.allowed, true);
  assert.equal(p1Again.alreadyCounted, true);
  assert.equal(p1Again.used, 1);

  const p2 = checkAndConsumeFreeNarrationPage('free', state, 'book-a', 2);
  assert.equal(p2.allowed, true);
  assert.equal(p2.used, 2);
  state = p2.updatedState;

  assert.equal(hasReachedFreeNarrationLimitForNextPage('free', state, 'book-a', 3), true);
  assert.equal(hasReachedFreeNarrationLimitForNextPage('free', state, 'book-a', 2), false);

  const p3 = checkAndConsumeFreeNarrationPage('free', state, 'book-a', 3);
  assert.equal(p3.allowed, false);
  assert.equal(p3.used, 2);

  // Separate PDF gets its own 2-page tasting sample
  const otherBook = checkAndConsumeFreeNarrationPage('free', state, 'book-b', 1);
  assert.equal(otherBook.allowed, true);
});

test('Basic plan enforces 10 simultaneous slots, 2 monthly swaps per slot, protective delete warning, and YYYY-MM reset', () => {
  const initialBooks = Array.from({ length: 10 }, (_, idx) => `b${idx + 1}`);
  let state = createInitialMonthlyUsage('2026-12', initialBooks);

  let avail = evaluateBasicSlotAvailability(state, 10);
  assert.equal(avail.occupiedSlots, 10);
  assert.equal(avail.availableSlotsToImport, 0);
  assert.equal(avail.totalSwapsRemainingThisMonth, 20);

  // Deleting b1 frees slot 1 (0 swaps used yet -> no warning)
  assert.equal(shouldWarnBeforeDeletingBookInBasic('basic', state, 'b1'), false);
  state = recordBookDeletedFromBasicSlot(state, 'b1');

  // Swap #1 into slot 1
  const swap1 = recordBookImportedIntoBasicSlot(state, 'b11');
  assert.equal(swap1.assignedSlotId, 1);
  state = swap1.updated;
  assert.equal(shouldWarnBeforeDeletingBookInBasic('basic', state, 'b11'), false);

  // Delete b11 -> Swap #2 into slot 1
  state = recordBookDeletedFromBasicSlot(state, 'b11');
  const swap2 = recordBookImportedIntoBasicSlot(state, 'b12');
  assert.equal(swap2.assignedSlotId, 1);
  state = swap2.updated;

  // Now slot 1 has used both monthly swaps -> deleting b12 MUST show protective warning!
  assert.equal(shouldWarnBeforeDeletingBookInBasic('basic', state, 'b12'), true);
  assert.equal(shouldWarnBeforeDeletingBookInBasic('plus', state, 'b12'), false);

  // If user still deletes b12, slot 1 becomes empty & locked until next month
  state = recordBookDeletedFromBasicSlot(state, 'b12');
  avail = evaluateBasicSlotAvailability(state, 9);
  assert.equal(avail.availableSlotsToImport, 0);
  assert.equal(avail.lockedEmptySlots, 1);

  const blockedSwap3 = recordBookImportedIntoBasicSlot(state, 'b13');
  assert.equal(blockedSwap3.assignedSlotId, null);

  // Monthly rollover resets swap counters while preserving remaining 9 books
  state = rolloverMonthlyUsageIfNeeded(state, '2027-01');
  assert.equal(state.cycleKey, '2027-01');
  avail = evaluateBasicSlotAvailability(state, 9);
  assert.equal(avail.availableSlotsToImport, 1);
  assert.equal(avail.lockedEmptySlots, 0);
  assert.equal(avail.totalSwapsRemainingThisMonth, 20);
});

test('Basic monthly quotas enforce 20 offline pages, 10 camera captures, and 20 translated pages without double-charging same page', () => {
  let state = createInitialMonthlyUsage('2026-12');

  // 20 offline pages
  for (let i = 1; i <= 20; i += 1) {
    const res = checkAndConsumeOfflineNarrationPage('basic', state, `book1:${i}`);
    assert.equal(res.allowed, true);
    state = res.updatedState;
  }
  // Same page does not double-charge
  assert.equal(checkAndConsumeOfflineNarrationPage('basic', state, 'book1:1').allowed, true);
  // 21st distinct page is blocked
  assert.equal(checkAndConsumeOfflineNarrationPage('basic', state, 'book1:21').allowed, false);
  // Free is always blocked; Plus is always allowed
  assert.equal(checkAndConsumeOfflineNarrationPage('free', state, 'book1:99').allowed, false);
  assert.equal(checkAndConsumeOfflineNarrationPage('plus', state, 'book1:99').allowed, true);

  // 10 camera captures
  for (let i = 1; i <= 10; i += 1) {
    const res = checkAndConsumeCameraCapture('basic', state);
    assert.equal(res.allowed, true);
    state = res.updatedState;
  }
  assert.equal(checkAndConsumeCameraCapture('basic', state).allowed, false);
  assert.equal(checkAndConsumeCameraCapture('plus', state).allowed, true);

  // 20 translated pages (cached key never double-charged)
  for (let i = 1; i <= 20; i += 1) {
    const res = checkAndConsumeTranslatedPage('basic', state, `hashA:${i}:pt-BR`);
    assert.equal(res.allowed, true);
    state = res.updatedState;
  }
  assert.equal(checkAndConsumeTranslatedPage('basic', state, 'hashA:5:pt-BR').allowed, true);
  assert.equal(checkAndConsumeTranslatedPage('basic', state, 'hashA:21:pt-BR').allowed, false);

  // Reset for owner testing preserves books and clears counters
  const reset = resetMonthlyCountersForTesting(state, ['b1', 'b2']);
  assert.equal(reset.offlineNarratedPageKeysThisMonth.length, 0);
  assert.equal(reset.cameraUsesThisMonth, 0);
  assert.equal(reset.translatedPageKeysThisMonth.length, 0);
  assert.equal(reset.slots.filter((s) => s.bookId !== null).length, 2);
});

test('Downgrade protection keeps >10 books intact and blocks only new imports', () => {
  const twelveBooks = Array.from({ length: 12 }, (_, idx) => `book-${idx + 1}`);
  const state = reconcileBasicSlotsWithBooks(createInitialMonthlyUsage('2026-12'), twelveBooks);
  const avail = evaluateBasicSlotAvailability(state, twelveBooks.length);

  assert.equal(avail.overDowngradeLimit, true);
  assert.equal(avail.availableSlotsToImport, 0);
  assert.equal(avail.occupiedSlots, 12);
});

test('Free browser trial tracks encrypted imports, deletion warnings, and resets cleanly in Owner mode', () => {
  let state = createInitialMonthlyUsage('2026-12', ['starter-1']);
  // Starter sample PDFs are NOT tracked as browser trial imports
  assert.equal(
    getFreeBrowserTrialDeleteWarning({
      plan: 'free',
      isInstalled: false,
      state,
      bookId: 'starter-1',
    }),
    'none'
  );

  // 1st user PDF imported in browser
  state = recordFreeBrowserTrialImport(state, ['user-pdf-1']);
  assert.equal(state.browserTrialImportsUsed, 1);
  assert.deepEqual(state.browserTrialActiveBookIds, ['user-pdf-1']);
  assert.equal(
    getFreeBrowserTrialDeleteWarning({
      plan: 'free',
      isInstalled: false,
      state,
      bookId: 'user-pdf-1',
    }),
    'one-swap-remaining'
  );
  // Installed app or paid plan never shows browser trial delete warning
  assert.equal(
    getFreeBrowserTrialDeleteWarning({
      plan: 'free',
      isInstalled: true,
      state,
      bookId: 'user-pdf-1',
    }),
    'none'
  );
  assert.equal(
    getFreeBrowserTrialDeleteWarning({
      plan: 'basic',
      isInstalled: false,
      state,
      bookId: 'user-pdf-1',
    }),
    'none'
  );

  // Deleting 1st PDF frees active slot while keeping cumulative count at 1
  state = recordBookDeletedFromBasicSlot(state, 'user-pdf-1');
  assert.equal(state.browserTrialImportsUsed, 1);
  assert.deepEqual(state.browserTrialActiveBookIds, []);

  // 2nd (final) user PDF imported in browser
  state = recordFreeBrowserTrialImport(state, ['user-pdf-2']);
  assert.equal(state.browserTrialImportsUsed, 2);
  assert.deepEqual(state.browserTrialActiveBookIds, ['user-pdf-2']);
  assert.equal(
    getFreeBrowserTrialDeleteWarning({
      plan: 'free',
      isInstalled: false,
      state,
      bookId: 'user-pdf-2',
    }),
    'final-file'
  );

  // Owner reset clears browser trial counter and active IDs cleanly
  const reset = resetMonthlyCountersForTesting(state, ['starter-1']);
  assert.equal(reset.browserTrialImportsUsed, 0);
  assert.deepEqual(reset.browserTrialActiveBookIds, []);
});
