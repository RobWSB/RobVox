import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  FALLBACK_SUPABASE_URL,
  SUPABASE_AUTH_STORAGE_KEY,
  extractSupabaseProjectRef,
  purgeStaleSupabaseAuthSession,
  resolveSupabaseConfig,
} from './supabaseClient.js';

function makeFakeJwt(payload: Record<string, unknown>): string {
  const encode = (obj: Record<string, unknown>) =>
    Buffer.from(JSON.stringify(obj)).toString('base64url');
  return `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode(payload)}.sig`;
}

function createStorageMock(initial: Record<string, string>) {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    get length() {
      return map.size;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    getItem(key: string) {
      return map.get(key) ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
  };
}

describe('RobVox supabaseClient config & cross-project session hygiene', () => {
  it('uses VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY with safe RobVox fallback URL and no hardcoded key', () => {
    assert.equal(FALLBACK_SUPABASE_URL, 'https://grlfkztrmeziycwzxvlk.supabase.co');

    const empty = resolveSupabaseConfig({});
    assert.equal(empty.url, 'https://grlfkztrmeziycwzxvlk.supabase.co');
    assert.equal(empty.anonKey, '');
    assert.equal(empty.isConfigured, false);
    assert.equal(empty.usedUrlFallback, true);

    const configured = resolveSupabaseConfig({
      VITE_SUPABASE_URL: 'https://grlfkztrmeziycwzxvlk.supabase.co/',
      VITE_SUPABASE_ANON_KEY: '  sb_publishable_test_key  ',
    });
    assert.equal(configured.url, 'https://grlfkztrmeziycwzxvlk.supabase.co');
    assert.equal(configured.anonKey, 'sb_publishable_test_key');
    assert.equal(configured.isConfigured, true);
    assert.equal(configured.usedUrlFallback, false);

    assert.equal(
      extractSupabaseProjectRef('https://grlfkztrmeziycwzxvlk.supabase.co'),
      'grlfkztrmeziycwzxvlk'
    );
  });

  it('purges stale auth sessions from another Supabase project while preserving valid target-project sessions', () => {
    const oldJwt = makeFakeJwt({ iss: 'https://oldprojref.supabase.co/auth/v1', sub: 'u1' });
    const oldStorage = createStorageMock({
      [SUPABASE_AUTH_STORAGE_KEY]: JSON.stringify({ access_token: oldJwt }),
      'sb-oldprojref-auth-token': JSON.stringify({ access_token: oldJwt }),
    });

    const didPurgeOld = purgeStaleSupabaseAuthSession(
      'https://grlfkztrmeziycwzxvlk.supabase.co',
      oldStorage
    );
    assert.equal(didPurgeOld, true);
    assert.equal(oldStorage.getItem(SUPABASE_AUTH_STORAGE_KEY), null);
    assert.equal(oldStorage.getItem('sb-oldprojref-auth-token'), null);

    const currentJwt = makeFakeJwt({
      iss: 'https://grlfkztrmeziycwzxvlk.supabase.co/auth/v1',
      sub: 'u2',
    });
    const currentStorage = createStorageMock({
      [SUPABASE_AUTH_STORAGE_KEY]: JSON.stringify({ access_token: currentJwt }),
      'sb-grlfkztrmeziycwzxvlk-auth-token': JSON.stringify({ access_token: currentJwt }),
    });

    const didPurgeCurrent = purgeStaleSupabaseAuthSession(
      'https://grlfkztrmeziycwzxvlk.supabase.co',
      currentStorage
    );
    assert.equal(didPurgeCurrent, false);
    assert.ok(currentStorage.getItem(SUPABASE_AUTH_STORAGE_KEY));
    assert.ok(currentStorage.getItem('sb-grlfkztrmeziycwzxvlk-auth-token'));
  });
});
