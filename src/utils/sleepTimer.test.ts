import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SLEEP_TIMER_MODE,
  SLEEP_TIMER_MODES,
  getSleepTimerInitialSeconds,
  parseSleepTimerMode,
  resolveSleepTimerAfterSentence,
} from './sleepTimer';

test('Sleep timer defaults strictly to off and sanitizes invalid values', () => {
  assert.equal(DEFAULT_SLEEP_TIMER_MODE, 'off');
  assert.equal(parseSleepTimerMode(undefined), 'off');
  assert.equal(parseSleepTimerMode(null), 'off');
  assert.equal(parseSleepTimerMode('invalid'), 'off');
  assert.equal(parseSleepTimerMode(30), 'off');
  assert.equal(parseSleepTimerMode('15'), '15');
  assert.equal(parseSleepTimerMode('end-of-page'), 'end-of-page');
  assert.deepEqual(SLEEP_TIMER_MODES, ['off', '15', '30', '45', '60', 'end-of-page']);
});

test('getSleepTimerInitialSeconds returns seconds only for timed presets', () => {
  assert.equal(getSleepTimerInitialSeconds('off'), null);
  assert.equal(getSleepTimerInitialSeconds('end-of-page'), null);
  assert.equal(getSleepTimerInitialSeconds('15'), 900);
  assert.equal(getSleepTimerInitialSeconds('30'), 1800);
  assert.equal(getSleepTimerInitialSeconds('45'), 2700);
  assert.equal(getSleepTimerInitialSeconds('60'), 3600);
});

test('resolveSleepTimerAfterSentence pauses smoothly after active sentence and resets to off', () => {
  // Continuous playback when off
  const continuous = resolveSleepTimerAfterSentence({
    mode: 'off',
    countdownPendingStop: false,
    isLastSentenceOfPage: true,
  });
  assert.equal(continuous.shouldPause, false);
  assert.equal(continuous.nextMode, 'off');

  // Countdown expired mid-sentence -> pause after sentence finishes and auto-reset to off
  const expiredMidPage = resolveSleepTimerAfterSentence({
    mode: '15',
    countdownPendingStop: true,
    isLastSentenceOfPage: false,
  });
  assert.equal(expiredMidPage.shouldPause, true);
  assert.equal(expiredMidPage.reason, 'countdown-finished');
  assert.equal(expiredMidPage.nextMode, 'off');

  // End-of-page mode continues mid-page, pauses and resets at last sentence of page
  const midPage = resolveSleepTimerAfterSentence({
    mode: 'end-of-page',
    countdownPendingStop: false,
    isLastSentenceOfPage: false,
  });
  assert.equal(midPage.shouldPause, false);
  assert.equal(midPage.nextMode, 'end-of-page');

  const endPage = resolveSleepTimerAfterSentence({
    mode: 'end-of-page',
    countdownPendingStop: false,
    isLastSentenceOfPage: true,
  });
  assert.equal(endPage.shouldPause, true);
  assert.equal(endPage.reason, 'end-of-page');
  assert.equal(endPage.nextMode, 'off');
});
