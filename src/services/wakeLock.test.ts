import assert from 'node:assert/strict';
import { afterEach, describe, it } from 'node:test';
import {
  handleWakeLockVisibilityChange,
  hasActiveWakeLockSources,
  isWakeLockSupported,
  resetWakeLockSourcesForTest,
  setNativeImmersiveMode,
  setWakeLockSource,
} from './wakeLock';

type MockSentinel = {
  released: boolean;
  releaseCalls: number;
  release: () => Promise<void>;
  addEventListener: (type: string, cb: () => void) => void;
};

function createMockSentinel(): MockSentinel {
  const listeners = new Set<() => void>();
  const sentinel: MockSentinel = {
    released: false,
    releaseCalls: 0,
    async release() {
      sentinel.releaseCalls += 1;
      sentinel.released = true;
      for (const cb of listeners) cb();
    },
    addEventListener(type: string, cb: () => void) {
      if (type === 'release') listeners.add(cb);
    },
  };
  return sentinel;
}

const originalWindow = globalThis.window;
const originalDocument = globalThis.document;
const originalNavigator = globalThis.navigator;

function restoreGlobals() {
  Object.defineProperty(globalThis, 'window', {
    value: originalWindow,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, 'document', {
    value: originalDocument,
    configurable: true,
    writable: true,
  });
  Object.defineProperty(globalThis, 'navigator', {
    value: originalNavigator,
    configurable: true,
    writable: true,
  });
}

afterEach(async () => {
  await resetWakeLockSourcesForTest();
  restoreGlobals();
});

describe('wakeLock multi-source coordinator & native bridge', () => {
  it('fails silently and reports false when neither Web Wake Lock nor native bridge exists', async () => {
    Object.defineProperty(globalThis, 'window', { value: {}, configurable: true, writable: true });
    Object.defineProperty(globalThis, 'navigator', { value: {}, configurable: true, writable: true });
    Object.defineProperty(globalThis, 'document', {
      value: { visibilityState: 'visible' },
      configurable: true,
      writable: true,
    });

    assert.equal(isWakeLockSupported(), false);
    const acquired = await setWakeLockSource('pdf-reader', true);
    assert.equal(acquired, false);
    assert.equal(hasActiveWakeLockSources(), true);

    await setWakeLockSource('pdf-reader', false);
    assert.equal(hasActiveWakeLockSources(), false);
  });

  it('keeps Web Wake Lock alive while any source remains active and releases only when last source exits', async () => {
    const created: MockSentinel[] = [];
    const nativeCalls: boolean[] = [];

    Object.defineProperty(globalThis, 'window', {
      value: {
        RobVoxNativeDisplay: {
          setKeepScreenOn: (keepOn: boolean) => nativeCalls.push(keepOn),
        },
      },
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, 'document', {
      value: { visibilityState: 'visible' },
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, 'navigator', {
      value: {
        wakeLock: {
          request: async () => {
            const s = createMockSentinel();
            created.push(s);
            return s;
          },
        },
      },
      configurable: true,
      writable: true,
    });

    assert.equal(isWakeLockSupported(), true);

    // Activate PDF reader + TTS playback
    assert.equal(await setWakeLockSource('pdf-reader', true), true);
    assert.equal(await setWakeLockSource('tts-playback', true), true);
    assert.equal(created.length, 1);
    assert.deepEqual(nativeCalls, [true]);

    // Pausing TTS must NOT release Wake Lock while PDF reader is still open
    await setWakeLockSource('tts-playback', false);
    assert.equal(created[0].released, false);
    assert.equal(hasActiveWakeLockSources(), true);
    assert.deepEqual(nativeCalls, [true]);

    // Closing PDF reader releases both Web Wake Lock and Android native flag
    await setWakeLockSource('pdf-reader', false);
    assert.equal(created[0].released, true);
    assert.equal(hasActiveWakeLockSources(), false);
    assert.deepEqual(nativeCalls, [true, false]);
  });

  it('releases on hidden visibility and re-acquires when returning to visible', async () => {
    const created: MockSentinel[] = [];
    const doc = { visibilityState: 'visible' as 'visible' | 'hidden' };

    Object.defineProperty(globalThis, 'window', { value: {}, configurable: true, writable: true });
    Object.defineProperty(globalThis, 'document', { value: doc, configurable: true, writable: true });
    Object.defineProperty(globalThis, 'navigator', {
      value: {
        wakeLock: {
          request: async () => {
            const s = createMockSentinel();
            created.push(s);
            return s;
          },
        },
      },
      configurable: true,
      writable: true,
    });

    assert.equal(await setWakeLockSource('public-book-reader', true), true);
    assert.equal(created.length, 1);
    assert.equal(created[0].released, false);

    doc.visibilityState = 'hidden';
    await handleWakeLockVisibilityChange();
    assert.equal(created[0].released, true);

    doc.visibilityState = 'visible';
    assert.equal(await handleWakeLockVisibilityChange(), true);
    assert.equal(created.length, 2);
    assert.equal(created[1].released, false);
  });

  it('forwards immersive mode calls safely to Android native bridge when available', () => {
    const immersiveCalls: boolean[] = [];
    Object.defineProperty(globalThis, 'window', {
      value: {
        RobVoxNativeDisplay: {
          setImmersiveMode: (enabled: boolean) => immersiveCalls.push(enabled),
        },
      },
      configurable: true,
      writable: true,
    });

    assert.equal(setNativeImmersiveMode(true), true);
    assert.equal(setNativeImmersiveMode(false), true);
    assert.deepEqual(immersiveCalls, [true, false]);
  });
});
