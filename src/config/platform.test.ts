import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  getPlatformChannel,
  isPlayStoreChannel,
  isWebChannel,
  parsePlatformChannelEnv,
} from './platform';

describe('platform channel detection (web vs play_store)', () => {
  it('defaults to web when no env var or native runtime is present', () => {
    const channel = getPlatformChannel({
      envChannel: undefined,
      hasCapacitorNative: false,
      referrer: '',
    });
    assert.equal(channel, 'web');
    assert.equal(isWebChannel(channel), true);
    assert.equal(isPlayStoreChannel(channel), false);
  });

  it('parses VITE_APP_CHANNEL values safely and rejects unknown strings', () => {
    assert.equal(parsePlatformChannelEnv('web'), 'web');
    assert.equal(parsePlatformChannelEnv('WEB'), 'web');
    assert.equal(parsePlatformChannelEnv('play_store'), 'play_store');
    assert.equal(parsePlatformChannelEnv('PLAY_STORE'), 'play_store');
    assert.equal(parsePlatformChannelEnv('unknown'), null);
    assert.equal(parsePlatformChannelEnv(''), null);
  });

  it('respects explicit VITE_APP_CHANNEL env override and Capacitor native detection', () => {
    assert.equal(
      getPlatformChannel({ envChannel: 'play_store', hasCapacitorNative: false }),
      'play_store'
    );
    assert.equal(
      getPlatformChannel({ envChannel: 'web', hasCapacitorNative: true }),
      'web'
    );
    assert.equal(
      getPlatformChannel({ envChannel: undefined, hasCapacitorNative: true }),
      'play_store'
    );
    assert.equal(
      getPlatformChannel({
        envChannel: undefined,
        hasCapacitorNative: false,
        referrer: 'android-app://com.robvox.app',
      }),
      'play_store'
    );
  });

  it('prioritizes explicit overrideChannel above env and runtime detection', () => {
    assert.equal(
      getPlatformChannel({
        overrideChannel: 'play_store',
        envChannel: 'web',
        hasCapacitorNative: false,
      }),
      'play_store'
    );
    assert.equal(
      getPlatformChannel({
        overrideChannel: 'web',
        envChannel: 'play_store',
        hasCapacitorNative: true,
      }),
      'web'
    );
  });
});
