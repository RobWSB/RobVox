import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampPageNumber,
  evaluateHorizontalSwipe,
  getPageStepAvailability,
  parseSeenFlag,
  resolveTutorialStep,
} from './onboardingState';

test('parseSeenFlag accepts only explicit seen values', () => {
  assert.equal(parseSeenFlag('1'), true);
  assert.equal(parseSeenFlag('true'), true);
  assert.equal(parseSeenFlag('0'), false);
  assert.equal(parseSeenFlag('false'), false);
  assert.equal(parseSeenFlag(''), false);
  assert.equal(parseSeenFlag(null), false);
  assert.equal(parseSeenFlag(undefined), false);
});

test('clampPageNumber clamps numeric and string inputs cleanly inside [1, totalPages]', () => {
  assert.equal(clampPageNumber(5, 24), 5);
  assert.equal(clampPageNumber('12', 24), 12);
  assert.equal(clampPageNumber(0, 24), 1);
  assert.equal(clampPageNumber(-7, 24), 1);
  assert.equal(clampPageNumber(99, 24), 24);
  assert.equal(clampPageNumber('abc', 24, 8), 8);
  assert.equal(clampPageNumber('', 24, 3), 3);
  assert.equal(clampPageNumber(4.9, 10), 4);
  assert.equal(clampPageNumber(3, 1), 1);
});

test('getPageStepAvailability disables prev on page 1 and next on last page', () => {
  assert.deepEqual(getPageStepAvailability(1, 10), { canPrev: false, canNext: true });
  assert.deepEqual(getPageStepAvailability(5, 10), { canPrev: true, canNext: true });
  assert.deepEqual(getPageStepAvailability(10, 10), { canPrev: true, canNext: false });
  assert.deepEqual(getPageStepAvailability(1, 1), { canPrev: false, canNext: false });
});

test('resolveTutorialStep keeps step index strictly within bounds', () => {
  assert.equal(resolveTutorialStep(0, -1, 5), 0);
  assert.equal(resolveTutorialStep(0, 1, 5), 1);
  assert.equal(resolveTutorialStep(3, 1, 5), 4);
  assert.equal(resolveTutorialStep(4, 1, 5), 4);
  assert.equal(resolveTutorialStep(4, -1, 5), 3);
});

test('evaluateHorizontalSwipe distinguishes intentional swipes from taps and vertical scrolls', () => {
  assert.equal(evaluateHorizontalSwipe(-70, 10), 1);
  assert.equal(evaluateHorizontalSwipe(65, -12), -1);
  assert.equal(evaluateHorizontalSwipe(-20, 5), 0);
  assert.equal(evaluateHorizontalSwipe(-55, 80), 0);
});
