import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  cadastrarComSenha,
  entrarComSenha,
  mapAuthErrorMessage,
  normalizeEmail,
  normalizeLicenseRecord,
  obterLicencaAtual,
  sair,
  solicitarRedefinicaoSenha,
  validateAuthCredentials,
} from './authService.js';

function createMockSupabase(overrides: {
  getUser?: () => Promise<{ data: { user: { id: string; email?: string } | null }; error: unknown }>;
  licenseRow?: Record<string, unknown> | null;
  licenseError?: unknown;
  signUp?: (args: { email: string; password: string }) => Promise<{ data: unknown; error: unknown }>;
  signInWithPassword?: (args: { email: string; password: string }) => Promise<{ data: unknown; error: unknown }>;
  resetPasswordForEmail?: (email: string, opts?: unknown) => Promise<{ data: unknown; error: unknown }>;
  signOut?: () => Promise<{ error: unknown }>;
}) {
  const calls: Array<{ method: string; args: unknown }> = [];

  const client = {
    auth: {
      getUser: async () => {
        calls.push({ method: 'getUser', args: null });
        if (overrides.getUser) return overrides.getUser();
        return { data: { user: null }, error: null };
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
          maybeSingle: async () => {
            calls.push({ method: 'from.select.eq.maybeSingle', args: { table, columns, column, value } });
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

describe('RobVox authService (Email + Password & public.licenses)', () => {
  it('normalizes emails and validates credentials with 6-character minimum password', () => {
    assert.equal(normalizeEmail('  User.Name@Example.COM  '), 'user.name@example.com');
    assert.equal(validateAuthCredentials('invalid-email', '123456').valid, false);
    assert.equal(validateAuthCredentials('user@example.com', '12345').valid, false);
    const ok = validateAuthCredentials('  USER@Example.com ', 'secret123');
    assert.equal(ok.valid, true);
    assert.equal(ok.email, 'user@example.com');
  });

  it('returns free/inactive when user is not logged in or has no license row', async () => {
    const unauth = createMockSupabase({});
    assert.deepEqual(await obterLicencaAtual(unauth.client), {
      tier: 'free',
      status: 'inactive',
      email: null,
      upgraded_at: null,
    });

    const missingRow = createMockSupabase({
      getUser: async () => ({
        data: { user: { id: 'user-1', email: 'a@b.com' } },
        error: null,
      }),
      licenseRow: null,
    });
    assert.deepEqual(await obterLicencaAtual(missingRow.client), {
      tier: 'free',
      status: 'inactive',
      email: null,
      upgraded_at: null,
    });
  });

  it('queries public.licenses for active basic/plus tiers and reverts refunded/suspended rows to free', async () => {
    const activePlus = createMockSupabase({
      getUser: async () => ({
        data: { user: { id: 'uid-plus', email: 'plus@robvox.app' } },
        error: null,
      }),
      licenseRow: {
        tier: 'plus',
        status: 'active',
        email: 'plus@robvox.app',
        upgraded_at: '2026-12-19T10:00:00Z',
      },
    });
    const res = await obterLicencaAtual(activePlus.client);
    assert.deepEqual(res, {
      tier: 'plus',
      status: 'active',
      email: 'plus@robvox.app',
      upgraded_at: '2026-12-19T10:00:00Z',
    });

    const queryCall = activePlus.calls.find((c) => c.method === 'from.select.eq.maybeSingle');
    assert.deepEqual(queryCall?.args, {
      table: 'licenses',
      columns: 'tier, status, email, upgraded_at',
      column: 'user_id',
      value: 'uid-plus',
    });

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
    const withSession = createMockSupabase({
      getUser: async () => ({
        data: { user: { id: 'uid-new', email: 'new@robvox.app' } },
        error: null,
      }),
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

    const immediate = await cadastrarComSenha('  NEW@RobVox.app ', 'senha123', withSession.client);
    assert.equal(immediate.precisaConfirmarEmail, false);
    assert.equal(immediate.licenca?.tier, 'free');
    assert.equal(immediate.licenca?.status, 'active');
    assert.deepEqual(withSession.calls[0], {
      method: 'signUp',
      args: { email: 'new@robvox.app', password: 'senha123' },
    });

    const needsConfirm = createMockSupabase({
      signUp: async () => ({
        data: { user: { id: 'uid-confirm', email: 'c@robvox.app' }, session: null },
        error: null,
      }),
    });
    const pending = await cadastrarComSenha('c@robvox.app', 'senha123', needsConfirm.client);
    assert.equal(pending.precisaConfirmarEmail, true);
    assert.equal(pending.licenca, null);
  });

  it('entrarComSenha authenticates, loads license, and maps errors cleanly', async () => {
    const mock = createMockSupabase({
      getUser: async () => ({
        data: { user: { id: 'uid-basic', email: 'basic@robvox.app' } },
        error: null,
      }),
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

    const signed = await entrarComSenha(' BASIC@RobVox.app ', 'minhasenha', mock.client);
    assert.equal(signed.licenca.tier, 'basic');
    assert.equal(signed.user?.id, 'uid-basic');
    assert.ok(signed.session);

    const invalid = createMockSupabase({
      signInWithPassword: async () => ({
        data: { user: null, session: null },
        error: { message: 'Invalid login credentials' },
      }),
    });
    await assert.rejects(
      () => entrarComSenha('a@b.com', 'wrongpass', invalid.client),
      /E-mail ou senha incorretos/
    );
    assert.ok(mapAuthErrorMessage({ message: 'User already registered' }).includes('Entrar'));
  });

  it('solicitarRedefinicaoSenha and sair delegate safely to Supabase Auth', async () => {
    const mock = createMockSupabase({});
    const resetRes = await solicitarRedefinicaoSenha('  Reset@RobVox.app ', mock.client);
    assert.equal(resetRes.ok, true);
    assert.ok(resetRes.message.includes('redefinição de senha'));
    assert.equal(mock.calls[0].method, 'resetPasswordForEmail');

    const signOutRes = await sair(mock.client);
    assert.equal(signOutRes.ok, true);
    assert.equal(mock.calls[1].method, 'signOut');
  });
});
