import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computePdfFitWidth,
  computeShelfGridColumns,
  computeViewportMetrics,
  createDebouncedAction,
  resolveDeviceFormFactor,
  resolveViewportOrientation,
  ROTATION_DEBOUNCE_MS,
} from './responsiveLayout';

test('ROTATION_DEBOUNCE_MS is 150ms', () => {
  assert.equal(ROTATION_DEBOUNCE_MS, 150);
});

test('portrait smartphones always receive 2 shelf columns', () => {
  assert.equal(computeShelfGridColumns(360, 800), 2);
  assert.equal(computeShelfGridColumns(390, 844), 2);
  assert.equal(computeShelfGridColumns(412, 915), 2);
  assert.equal(computeShelfGridColumns(480, 960), 2);
});

test('landscape smartphones receive 3 to 4 shelf columns', () => {
  assert.equal(computeShelfGridColumns(667, 375), 3);
  assert.equal(computeShelfGridColumns(740, 360), 3);
  assert.equal(computeShelfGridColumns(844, 390), 4);
  assert.equal(computeShelfGridColumns(915, 412), 4);
});

test('portrait tablets receive 3 to 4 shelf columns', () => {
  assert.equal(computeShelfGridColumns(700, 1024), 3);
  assert.equal(computeShelfGridColumns(768, 1024), 4);
  assert.equal(computeShelfGridColumns(820, 1180), 4);
});

test('landscape tablets and wide screens receive 5 to 6 shelf columns', () => {
  assert.equal(computeShelfGridColumns(1024, 768), 5);
  assert.equal(computeShelfGridColumns(1180, 820), 5);
  assert.equal(computeShelfGridColumns(1280, 800), 6);
  assert.equal(computeShelfGridColumns(1440, 900), 6);
});

test('orientation and form-factor detection handles 360° phone and tablet rotations', () => {
  assert.equal(resolveViewportOrientation(390, 844), 'portrait');
  assert.equal(resolveViewportOrientation(844, 390), 'landscape');

  assert.equal(resolveDeviceFormFactor(390, 844), 'phone-portrait');
  assert.equal(resolveDeviceFormFactor(844, 390), 'phone-landscape');
  assert.equal(resolveDeviceFormFactor(768, 1024), 'tablet-portrait');
  assert.equal(resolveDeviceFormFactor(1180, 820), 'tablet-landscape');

  const rotatedPhone = computeViewportMetrics(844, 390);
  assert.equal(rotatedPhone.orientation, 'landscape');
  assert.equal(rotatedPhone.formFactor, 'phone-landscape');
  assert.equal(rotatedPhone.shelfColumns, 4);
});

test('computePdfFitWidth adapts smoothly to portrait and landscape widths with minimum guard', () => {
  assert.equal(computePdfFitWidth(390), 366);
  assert.equal(computePdfFitWidth(844), 820);
  assert.equal(computePdfFitWidth(200), 260);
});

test('createDebouncedAction coalesces rapid resize/orientation events into one 150ms execution', () => {
  let runs = 0;
  let scheduledDelay = -1;
  let clearedCount = 0;
  let activeFn: (() => void) | null = null;
  let nextId = 1;

  const debounced = createDebouncedAction(
    () => {
      runs += 1;
    },
    ROTATION_DEBOUNCE_MS,
    (fn, ms) => {
      scheduledDelay = ms;
      activeFn = fn;
      return nextId++ as unknown as ReturnType<typeof setTimeout>;
    },
    () => {
      clearedCount += 1;
      activeFn = null;
    }
  );

  debounced.trigger();
  debounced.trigger();
  debounced.trigger();

  assert.equal(scheduledDelay, 150);
  assert.equal(clearedCount, 2);
  assert.equal(runs, 0);

  // Execute the final scheduled callback
  assert.ok(activeFn !== null);
  (activeFn as () => void)();
  assert.equal(runs, 1);

  // Cancel prevents execution
  debounced.trigger();
  debounced.cancel();
  assert.equal(activeFn, null);
});
