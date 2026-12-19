import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  LICENSE_CACHE_KEY,
  cadastrarComSenha,
  entrarComSenha,
  lerLicencaDoCache,
  limparCacheLicenca,
  mapAuthErrorMessage,
  normalizeEmail,
  normalizeLicenseRecord,
  obterLicencaAtual,
  sair,
  salvarLicencaNoCache,
  solicitarRedefinicaoSenha,
  validateAuthCredentials,
} from './authService.js';

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
  };
}

function createMockSupabase(overrides: {
  session?: { user: { id: string; email?: string } } | null;
  sessionError?: unknown;
  licenseRow?: Record<string, unknown> | null;
  licenseError?: unknown;
  throwOnQuery?: boolean;
  signUp?: (args: { email: string; password: string }) => Promise<{ data: unknown; error: unknown }>;
  signInWithPassword?: (args: { email: string; password: string }) => Promise<{ data: unknown; error: unknown }>;
  resetPasswordForEmail?: (email: string, opts?: unknown) => Promise<{ data: unknown; error: unknown }>;
  signOut?: () => Promise<{ error: unknown }>;
}) {
  const calls: Array<{ method: string; args: unknown }> = [];

  const client = {
    auth: {
      getSession: async () => {
        calls.push({ method: 'getSession', args: null });
        return {
          data: { session: overrides.session ?? null },
          error: overrides.sessionError ?? null,
        };
      },
      signUp: async (args: { email: string; password: string }) => {
        calls.push({ method: 'signUp', args });
        if (overrides.signUp) return overrides.signUp(args);
        return { data: { user: null, session: null }, error: null };
      },
      signInWithPassword: async (args: { email: string; password: string }) => {
        calls.push({ method: 'signInWithPassword', args });
        if (overrides.signInWithPassword) return overrides.signInWithPassword(args);
        return { data: { user: null, session: null }, error: null };
      },
      resetPasswordForEmail: async (email: string, opts?: unknown) => {
        calls.push({ method: 'resetPasswordForEmail', args: { email, opts } });
        if (overrides.resetPasswordForEmail) return overrides.resetPasswordForEmail(email, opts);
        return { data: {}, error: null };
      },
      signOut: async () => {
        calls.push({ method: 'signOut', args: null });
        if (overrides.signOut) return overrides.signOut();
        return { error: null };
      },
    },
    from: (table: string) => ({
      select: (columns: string) => ({
        eq: (column: string, value: string) => ({
          single: async () => {
            calls.push({ method: 'from.select.eq.single', args: { table, columns, column, value } });
            if (overrides.throwOnQuery) {
              throw new Error('Failed to fetch');
            }
            return {
              data: overrides.licenseRow ?? null,
              error: overrides.licenseError ?? null,
            };
          },
        }),
      }),
    }),
  } as unknown as SupabaseClient;

  return { client, calls };
}

describe('RobVox authService (Email + Password & offline-first public.licenses)', () => {
  it('normalizes emails and validates credentials with 6-character minimum password', () => {
    assert.equal(normalizeEmail('  User.Name@Example.COM  '), 'user.name@example.com');
    assert.equal(validateAuthCredentials('invalid-email', '123456').valid, false);
    assert.equal(validateAuthCredentials('user@example.com', '12345').valid, false);
    const ok = validateAuthCredentials('  USER@Example.com ', 'secret123');
    assert.equal(ok.valid, true);
    assert.equal(ok.email, 'user@example.com');
  });

  it('returns cached basic/plus license immediately when offline without touching network', async () => {
    const storage = createMemoryStorage();
    salvarLicencaNoCache(
      { tier: 'plus', status: 'active', email: 'plus@robvox.app', upgraded_at: '2026-12-19T00:00:00Z' },
      storage
    );
    const mock = createMockSupabase({});

    const offlineRes = await obterLicencaAtual(mock.client, { storage, isOnline: false });
    assert.equal(offlineRes.tier, 'plus');
    assert.equal(offlineRes.status, 'active');
    assert.equal(offlineRes.source, 'cache_offline');
    assert.equal(mock.calls.length, 0);
  });

  it('clears stale cache and returns free/inactive when online with no active session', async () => {
    const storage = createMemoryStorage();
    salvarLicencaNoCache({ tier: 'plus', status: 'active', email: 'old@robvox.app' }, storage);
    const unauth = createMockSupabase({ session: null });

    const res = await obterLicencaAtual(unauth.client, { storage, isOnline: true });
    assert.equal(res.tier, 'free');
    assert.equal(res.status, 'inactive');
    assert.equal(res.email, null);
    assert.equal(res.source, 'default');
    assert.equal(lerLicencaDoCache(storage), null);
  });

  it('queries public.licenses when online, updates cache, and preserves cache on network/query error', async () => {
    const storage = createMemoryStorage();
    const activePlus = createMockSupabase({
      session: { user: { id: 'uid-plus', email: 'plus@robvox.app' } },
      licenseRow: {
        tier: 'plus',
        status: 'active',
        email: 'plus@robvox.app',
        upgraded_at: '2026-12-19T10:00:00Z',
      },
    });
    const res = await obterLicencaAtual(activePlus.client, { storage, isOnline: true });
    assert.equal(res.tier, 'plus');
    assert.equal(res.status, 'active');
    assert.equal(res.source, 'supabase_online');
    assert.ok(storage.getItem(LICENSE_CACHE_KEY));

    const queryCall = activePlus.calls.find((c) => c.method === 'from.select.eq.single');
    assert.deepEqual(queryCall?.args, {
      table: 'licenses',
      columns: 'tier, status, email, upgraded_at',
      column: 'user_id',
      value: 'uid-plus',
    });

    // If subsequent DB lookup errors for the same user, cached Plus tier is preserved
    const failingQuery = createMockSupabase({
      session: { user: { id: 'uid-plus', email: 'plus@robvox.app' } },
      licenseError: { message: 'timeout' },
    });
    const fallbackRes = await obterLicencaAtual(failingQuery.client, { storage, isOnline: true });
    assert.equal(fallbackRes.tier, 'plus');
    assert.equal(fallbackRes.source, 'cache_fallback');

    // Network exception also preserves cache
    const throwingQuery = createMockSupabase({
      session: { user: { id: 'uid-plus', email: 'plus@robvox.app' } },
      throwOnQuery: true,
    });
    const networkFallback = await obterLicencaAtual(throwingQuery.client, { storage, isOnline: true });
    assert.equal(networkFallback.tier, 'plus');
    assert.equal(networkFallback.source, 'cache_fallback');

    // Refunded or suspended records downgrade to free
    assert.equal(
      normalizeLicenseRecord({ tier: 'plus', status: 'refunded', email: 'r@b.com' }).tier,
      'free'
    );
    assert.equal(
      normalizeLicenseRecord({ tier: 'basic', status: 'suspended', email: 's@b.com' }).tier,
      'free'
    );
  });

  it('cadastrarComSenha handles immediate session vs email confirmation required', async () => {
    const storage = createMemoryStorage();
    const withSession = createMockSupabase({
      session: { user: { id: 'uid-new', email: 'new@robvox.app' } },
      licenseRow: {
        tier: 'free',
        status: 'active',
        email: 'new@robvox.app',
        upgraded_at: null,
      },
      signUp: async () => ({
        data: {
          user: { id: 'uid-new', email: 'new@robvox.app' },
          session: { access_token: 'tok' },
        },
        error: null,
      }),
    });

    const immediate = await cadastrarComSenha('  NEW@RobVox.app ', 'senha123', withSession.client, {
      storage,
      isOnline: true,
    });
    assert.equal(immediate.precisaConfirmarEmail, false);
    assert.equal(immediate.licenca?.tier, 'free');
    assert.equal(immediate.licenca?.status, 'active');

    const needsConfirm = createMockSupabase({
      signUp: async () => ({
        data: { user: { id: 'uid-confirm', email: 'c@robvox.app' }, session: null },
        error: null,
      }),
    });
    const pending = await cadastrarComSenha('c@robvox.app', 'senha123', needsConfirm.client, {
      storage,
      isOnline: true,
    });
    assert.equal(pending.precisaConfirmarEmail, true);
    assert.equal(pending.licenca, null);
  });

  it('entrarComSenha authenticates, caches license, and sair clears cache before signing out', async () => {
    const storage = createMemoryStorage();
    const mock = createMockSupabase({
      session: { user: { id: 'uid-basic', email: 'basic@robvox.app' } },
      licenseRow: {
        tier: 'basic',
        status: 'active',
        email: 'basic@robvox.app',
        upgraded_at: '2026-12-18T12:00:00Z',
      },
      signInWithPassword: async () => ({
        data: {
          user: { id: 'uid-basic', email: 'basic@robvox.app' },
          session: { access_token: 'session-tok' },
        },
        error: null,
      }),
    });

    const signed = await entrarComSenha(' BASIC@RobVox.app ', 'minhasenha', mock.client, {
      storage,
      isOnline: true,
    });
    assert.equal(signed.licenca.tier, 'basic');
    assert.equal(lerLicencaDoCache(storage)?.tier, 'basic');

    await sair(mock.client, { storage });
    assert.equal(lerLicencaDoCache(storage), null);
    assert.ok(mock.calls.some((c) => c.method === 'signOut'));

    limparCacheLicenca(storage);
    const resetRes = await solicitarRedefinicaoSenha('  Reset@RobVox.app ', mock.client);
    assert.equal(resetRes.ok, true);
    assert.ok(mapAuthErrorMessage({ message: 'User already registered' }).includes('Entrar'));
  });
});
