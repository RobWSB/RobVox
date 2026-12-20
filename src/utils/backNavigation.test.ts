import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createBackNavigationController,
  getBackLayerIdFromState,
  type HistoryLike,
} from './backNavigation';

function createMockHistory(initialUrl = 'https://robvox.app/'): {
  history: HistoryLike;
  entries: Array<{ state: unknown; url: string }>;
  getIndex: () => number;
  getHref: () => string;
  triggerBack: (onPop: () => void) => void;
} {
  const entries: Array<{ state: unknown; url: string }> = [{ state: null, url: initialUrl }];
  let index = 0;

  const history: HistoryLike = {
    get state() {
      return entries[index]?.state ?? null;
    },
    pushState(data, _unused, url) {
      entries.splice(index + 1);
      entries.push({ state: data, url: String(url ?? entries[index].url) });
      index = entries.length - 1;
    },
    replaceState(data, _unused, url) {
      entries[index] = { state: data, url: String(url ?? entries[index].url) };
    },
    back() {
      if (index > 0) {
        index -= 1;
      }
    },
  };

  return {
    history,
    entries,
    getIndex: () => index,
    getHref: () => entries[index]?.url ?? initialUrl,
    triggerBack: (onPop) => {
      if (index > 0) {
        index -= 1;
        onPop();
      }
    },
  };
}

test('browser back closes the topmost modal layer and preserves underlying layers', () => {
  const mock = createMockHistory();
  const pendingCleanups: Array<() => void> = [];
  const controller = createBackNavigationController(
    () => mock.history,
    mock.getHref,
    (fn) => pendingCleanups.push(fn)
  );

  let aboutClosed = false;
  let termsClosed = false;

  controller.registerLayer('about-1', () => {
    aboutClosed = true;
  });
  controller.registerLayer('terms-2', () => {
    termsClosed = true;
  });

  assert.equal(controller.getActiveLayerCount(), 2);
  assert.equal(getBackLayerIdFromState(mock.history.state), 'terms-2');

  // First Back closes only the topmost layer (terms-2)
  mock.triggerBack(() => controller.handlePopState());
  assert.equal(termsClosed, true);
  assert.equal(aboutClosed, false);
  assert.equal(controller.getActiveLayerCount(), 1);
  assert.equal(getBackLayerIdFromState(mock.history.state), 'about-1');

  // Second Back closes about-1 and returns cleanly to Home
  mock.triggerBack(() => controller.handlePopState());
  assert.equal(aboutClosed, true);
  assert.equal(controller.getActiveLayerCount(), 0);
  assert.equal(getBackLayerIdFromState(mock.history.state), null);
});

test('programmatic close cleans up history entry without closing other layers', () => {
  const mock = createMockHistory();
  const pendingCleanups: Array<() => void> = [];
  const controller = createBackNavigationController(
    () => mock.history,
    mock.getHref,
    (fn) => pendingCleanups.push(fn)
  );

  controller.registerLayer('settings-1', () => {});
  assert.equal(mock.getIndex(), 1);

  controller.unregisterLayer('settings-1');
  assert.equal(controller.getActiveLayerCount(), 0);
  assert.equal(controller.hasOrphanedLayerState(), true);

  // Flush scheduled cleanup -> pops synthetic history entry cleanly
  while (pendingCleanups.length > 0) {
    pendingCleanups.shift()?.();
  }
  assert.equal(mock.getIndex(), 0);
  assert.equal(getBackLayerIdFromState(mock.history.state), null);
});

test('modal-to-modal handoff replaces orphaned state instead of stacking duplicate back entries', () => {
  const mock = createMockHistory();
  const pendingCleanups: Array<() => void> = [];
  const controller = createBackNavigationController(
    () => mock.history,
    mock.getHref,
    (fn) => pendingCleanups.push(fn)
  );

  let settingsClosed = false;
  controller.registerLayer('profile-1', () => {});
  assert.equal(mock.getIndex(), 1);

  // Profile closes and immediately opens Settings in the same interaction
  controller.unregisterLayer('profile-1');
  controller.registerLayer('settings-2', () => {
    settingsClosed = true;
  });

  // Flush profile-1 cleanup: must NOT pop settings-2!
  while (pendingCleanups.length > 0) {
    pendingCleanups.shift()?.();
  }

  assert.equal(mock.getIndex(), 1);
  assert.equal(getBackLayerIdFromState(mock.history.state), 'settings-2');
  assert.equal(settingsClosed, false);

  // One browser Back closes Settings and returns directly to Home
  mock.triggerBack(() => controller.handlePopState());
  assert.equal(settingsClosed, true);
  assert.equal(mock.getIndex(), 0);
});
