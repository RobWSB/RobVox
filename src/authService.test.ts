import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  DEVICE_ID_STORAGE_KEY,
  LICENSE_CACHE_KEY,
  MAX_PLUS_DEVICES,
  ativarCodigoSeriePlus,
  cadastrarComSenha,
  derivarCodigoSeriePlus,
  detectarNomeAmigavelDispositivo,
  entrarComSenha,
  escapePostgrestIlike,
  excluirMinhaConta,
  formatarContadorDispositivos,
  isLicenseExpired,
  lerLicencaDoCache,
  limparCacheLicenca,
  listarMeusDispositivos,
  mapAuthErrorMessage,
  normalizarCodigoSerie,
  normalizeEmail,
  normalizeLicenseRecord,
  obterLicencaAtual,
  obterOuGerarDeviceId,
  obterResumoDispositivosPlus,
  reenviarEmailConfirmacao,
  registrarDispositivoAtual,
  removerDispositivoUsuario,
  sair,
  salvarLicencaNoCache,
  sanitizeDeviceName,
  selectBestLicenseRow,
  solicitarRedefinicaoSenha,
  validarFormatoCodigoSerie,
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
  deviceRows?: Array<Record<string, unknown>>;
  devicesError?: unknown;
  updateRow?: Record<string, unknown> | null;
  updateError?: unknown;
  throwOnQuery?: boolean;
  signUp?: (args: { email: string; password: string }) => Promise<{ data: unknown; error: unknown }>;
  resend?: (args: { type: string; email: string }) => Promise<{ data: unknown; error: unknown }>;
  signInWithPassword?: (args: { email: string; password: string }) => Promise<{ data: unknown; error: unknown }>;
  resetPasswordForEmail?: (email: string, opts?: unknown) => Promise<{ data: unknown; error: unknown }>;
  signOut?: () => Promise<{ error: unknown }>;
  rpc?: (fn: string, params?: unknown) => Promise<{ data: unknown; error: unknown }>;
}) {
  const calls: Array<{ method: string; args: unknown }> = [];
  let mutableRow = overrides.licenseRow ? { ...overrides.licenseRow } : null;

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
      resend: async (args: { type: string; email: string }) => {
        calls.push({ method: 'resend', args });
        if (overrides.resend) return overrides.resend(args);
        return { data: {}, error: null };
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
    rpc: async (fn: string, params?: unknown) => {
      calls.push({ method: 'rpc', args: { fn, params } });
      if (overrides.rpc) return overrides.rpc(fn, params);
      return { data: null, error: null };
    },
    from: (table: string) => ({
      select: (columns: string) => ({
        order: async (orderCol: string, orderOpts?: unknown) => {
          calls.push({ method: 'from.select.order', args: { table, columns, orderCol, orderOpts } });
          if (table === 'license_devices') {
            return {
              data: overrides.deviceRows ?? [],
              error: overrides.devicesError ?? null,
            };
          }
          return { data: [], error: null };
        },
        eq: (column: string, value: string) => {
          const execute = async (methodName: string) => {
            calls.push({ method: methodName, args: { table, columns, column, value } });
            if (overrides.throwOnQuery) {
              throw new Error('Failed to fetch');
            }
            return {
              data: mutableRow,
              error: overrides.licenseError ?? null,
            };
          };
          return {
            single: () => execute('from.select.eq.single'),
            maybeSingle: () => execute('from.select.eq.maybeSingle'),
          };
        },
      }),
      update: (payload: Record<string, unknown>) => ({
        eq: (column: string, value: string) => {
          const applyUpdate = () => {
            calls.push({ method: 'from.update.eq', args: { table, payload, column, value } });
            if (mutableRow && !overrides.updateError) {
              mutableRow = { ...mutableRow, ...payload };
            }
            return {
              data: overrides.updateRow ?? mutableRow,
              error: overrides.updateError ?? null,
            };
          };
          return {
            then: (resolve: (val: unknown) => void, reject?: (err: unknown) => void) =>
              Promise.resolve(applyUpdate()).then(resolve, reject),
            select: () => ({
              single: async () => applyUpdate(),
              maybeSingle: async () => applyUpdate(),
            }),
          };
        },
      }),
    }),
  } as unknown as SupabaseClient;

  return { client, calls };
}

describe('RobVox authService (Email + Password, offline-first cache & Plus 3-device serial)', () => {
  it('normalizes emails and validates credentials with strict length and character bounds', () => {
    assert.equal(normalizeEmail('  User.Name@Example.COM  '), 'user.name@example.com');
    assert.equal(validateAuthCredentials('invalid-email', '123456').valid, false);
    assert.equal(validateAuthCredentials(`${'a'.repeat(250)}@example.com`, '123456').valid, false);
    assert.equal(validateAuthCredentials('user\n@example.com', '123456').valid, false);
    assert.equal(validateAuthCredentials('user@example.com', '12345').valid, false);
    assert.equal(validateAuthCredentials('user@example.com', '      ').valid, false);
    assert.equal(validateAuthCredentials('user@example.com', 'x'.repeat(129)).valid, false);
    assert.equal(validateAuthCredentials('user@example.com', 'abc\u0000123').valid, false);
    const ok = validateAuthCredentials('  USER@Example.com ', 'secret123');
    assert.equal(ok.valid, true);
    assert.equal(ok.email, 'user@example.com');
  });

  it('generates and persists a unique robvox_device_id in localStorage', () => {
    const storage = createMemoryStorage();
    const first = obterOuGerarDeviceId(storage);
    assert.ok(first.startsWith('rvx-dev-'));
    assert.equal(storage.getItem(DEVICE_ID_STORAGE_KEY), first);

    const second = obterOuGerarDeviceId(storage);
    assert.equal(second, first);
  });

  it('returns cached basic/plus license immediately when offline without touching network', async () => {
    const storage = createMemoryStorage();
    salvarLicencaNoCache(
      {
        tier: 'plus',
        status: 'active',
        email: 'plus@robvox.app',
        upgraded_at: '2026-12-19T00:00:00Z',
        serial_code: 'RVX-PLS-ABCD-1234',
        active_devices: ['rvx-dev-1'],
      },
      storage
    );
    const mock = createMockSupabase({});

    const offlineRes = await obterLicencaAtual(mock.client, { storage, isOnline: false });
    assert.equal(offlineRes.tier, 'plus');
    assert.equal(offlineRes.status, 'active');
    assert.equal(offlineRes.serial_code, 'RVX-PLS-ABCD-1234');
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
        id: 'lic-plus-1',
        tier: 'plus',
        status: 'active',
        email: 'plus@robvox.app',
        upgraded_at: '2026-12-19T10:00:00Z',
        serial_code: 'RVX-PLS-9988-7766',
        active_devices: [],
      },
    });
    const res = await obterLicencaAtual(activePlus.client, { storage, isOnline: true });
    assert.equal(res.tier, 'plus');
    assert.equal(res.status, 'active');
    assert.equal(res.serial_code, 'RVX-PLS-9988-7766');
    assert.equal(res.active_devices?.length, 1);
    assert.equal(res.source, 'supabase_online');
    assert.ok(storage.getItem(LICENSE_CACHE_KEY));

    const summary = obterResumoDispositivosPlus(res, obterOuGerarDeviceId(storage));
    assert.equal(summary.activeCount, 1);
    assert.equal(summary.maxDevices, MAX_PLUS_DEVICES);
    assert.equal(summary.label, '1/3 dispositivos ativos');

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

  it('activates Plus serial code on secondary device up to 3 devices and blocks 4th device', async () => {
    assert.equal(normalizarCodigoSerie(' rvx-pls-ab12-cd34 '), 'RVX-PLS-AB12-CD34');
    assert.equal(validarFormatoCodigoSerie('ab').valid, false);
    assert.equal(validarFormatoCodigoSerie('RVX-PLS-\n1234').valid, false);
    assert.equal(validarFormatoCodigoSerie('RVX-PLS-\u00001234').valid, false);
    assert.equal(sanitizeDeviceName('Meu\u0000\nTablet\tPro'), 'MeuTabletPro');
    assert.equal(sanitizeDeviceName('A'.repeat(100)).length, 60);
    assert.equal(sanitizeDeviceName('\u0000\u0007   '), 'Dispositivo');
    assert.ok(derivarCodigoSeriePlus('uid-plus')?.startsWith('RVX-PLS-'));

    const tabletStorage = createMemoryStorage();
    const mock = createMockSupabase({
      session: null,
      licenseRow: {
        id: 'lic-plus-multi',
        tier: 'plus',
        status: 'active',
        email: 'owner@robvox.app',
        serial_code: 'RVX-PLS-TEAM-2026',
        active_devices: ['rvx-dev-phone-1'],
      },
    });

    // 2nd device occupies slot 2/3
    const activateRes = await ativarCodigoSeriePlus('rvx-pls-team-2026', mock.client, {
      storage: tabletStorage,
      isOnline: true,
    });
    assert.equal(activateRes.ok, true);
    assert.equal(activateRes.alreadyActive, false);
    assert.equal(activateRes.licenca?.tier, 'plus');
    assert.equal(activateRes.licenca?.activated_via_serial, true);
    assert.equal(activateRes.resumo?.activeCount, 2);
    assert.equal(activateRes.resumo?.label, '2/3 dispositivos ativos');

    // Re-activating on the same tablet is idempotent (still 2/3)
    const idempotentRes = await ativarCodigoSeriePlus('RVX-PLS-TEAM-2026', mock.client, {
      storage: tabletStorage,
      isOnline: true,
    });
    assert.equal(idempotentRes.ok, true);
    assert.equal(idempotentRes.alreadyActive, true);
    assert.equal(idempotentRes.resumo?.activeCount, 2);

    // Secondary device keeps Plus offline via robvox_license_cache_v1 without an email session
    const offlineCheck = await obterLicencaAtual(mock.client, {
      storage: tabletStorage,
      isOnline: false,
    });
    assert.equal(offlineCheck.tier, 'plus');
    assert.equal(offlineCheck.source, 'cache_offline');

    // Secondary device also stays Plus when revalidated online without an email session
    const onlineReval = await obterLicencaAtual(mock.client, {
      storage: tabletStorage,
      isOnline: true,
    });
    assert.equal(onlineReval.tier, 'plus');
    assert.equal(onlineReval.source, 'supabase_online');

    // 4th device is blocked once 3/3 slots are full
    const fourthDeviceStorage = createMemoryStorage();
    const fullMock = createMockSupabase({
      licenseRow: {
        id: 'lic-plus-full',
        tier: 'plus',
        status: 'active',
        email: 'owner@robvox.app',
        serial_code: 'RVX-PLS-FULL-2026',
        active_devices: ['rvx-dev-1', 'rvx-dev-2', 'rvx-dev-3'],
      },
    });
    const blockedRes = await ativarCodigoSeriePlus('RVX-PLS-FULL-2026', fullMock.client, {
      storage: fourthDeviceStorage,
      isOnline: true,
    });
    assert.equal(blockedRes.ok, false);
    assert.equal(blockedRes.reason, 'limit_reached');
    assert.ok(blockedRes.error?.includes('3/3'));
  });

  it('cadastrarComSenha handles immediate session vs email confirmation required and reenviarEmailConfirmacao calls resend', async () => {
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

    const resendRes = await reenviarEmailConfirmacao(' C@RobVox.app ', needsConfirm.client);
    assert.equal(resendRes.ok, true);
    const resendCall = needsConfirm.calls.find((c) => c.method === 'resend');
    assert.deepEqual(resendCall?.args, { type: 'signup', email: 'c@robvox.app' });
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

  it('excluirMinhaConta invokes RPC delete_user_account, clears local caches/device id, and signs out', async () => {
    const storage = createMemoryStorage();
    salvarLicencaNoCache(
      { tier: 'plus', status: 'active', email: 'del@robvox.app', serial_code: 'RVX-PLS-DEL1-2026' },
      storage
    );
    const deviceId = obterOuGerarDeviceId(storage);
    assert.equal(storage.getItem(DEVICE_ID_STORAGE_KEY), deviceId);

    const okMock = createMockSupabase({
      rpc: async () => ({ data: null, error: null }),
    });

    await excluirMinhaConta(okMock.client, { storage });
    assert.ok(okMock.calls.some((c) => c.method === 'rpc' && (c.args as { fn: string }).fn === 'delete_user_account'));
    assert.ok(okMock.calls.some((c) => c.method === 'signOut'));
    assert.equal(lerLicencaDoCache(storage), null);
    assert.equal(storage.getItem(DEVICE_ID_STORAGE_KEY), null);

    // If RPC returns an error, throws clear message and preserves local storage without signing out
    salvarLicencaNoCache({ tier: 'basic', status: 'active', email: 'keep@robvox.app' }, storage);
    const errMock = createMockSupabase({
      rpc: async () => ({ data: null, error: { message: 'Permissão negada' } }),
    });
    await assert.rejects(
      () => excluirMinhaConta(errMock.client, { storage }),
      /Não foi possível excluir a conta: Permissão negada/
    );
    assert.equal(lerLicencaDoCache(storage)?.tier, 'basic');
    assert.equal(errMock.calls.some((c) => c.method === 'signOut'), false);
  });

  it('detects friendly device names and formats Basic/Plus slot counters', () => {
    assert.equal(
      detectarNomeAmigavelDispositivo('Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile Safari/537.36'),
      'Android'
    );
    assert.equal(
      detectarNomeAmigavelDispositivo('Mozilla/5.0 (Linux; Android 14; SM-X910) AppleWebKit/537.36'),
      'Tablet'
    );
    assert.equal(
      detectarNomeAmigavelDispositivo('Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)'),
      'Tablet'
    );
    assert.equal(
      detectarNomeAmigavelDispositivo('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0'),
      'Navegador Windows'
    );
    assert.equal(
      detectarNomeAmigavelDispositivo('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)'),
      'Navegador macOS'
    );
    assert.equal(
      detectarNomeAmigavelDispositivo('Mozilla/5.0 (X11; Linux x86_64) Firefox/130.0'),
      'Navegador Linux'
    );

    assert.equal(formatarContadorDispositivos('basic', 1, 1), '1/1 dispositivo ativo');
    assert.equal(formatarContadorDispositivos('plus', 2, 3), '2/3 dispositivos ativos');
    assert.equal(formatarContadorDispositivos('plus', 0, 3), '0/3 dispositivos ativos');
  });

  it('registers current device via register_current_device RPC, handles device_limit_reached, lists and removes devices', async () => {
    const storage = createMemoryStorage();
    const currentId = obterOuGerarDeviceId(storage);

    // 1. Plus allowed (1-row array return format from PostgREST)
    const plusMock = createMockSupabase({
      rpc: async (fn) => {
        if (fn === 'register_current_device') {
          return {
            data: [{ allowed: true, reason: 'ok', tier: 'plus', used_slots: 2, max_slots: 3 }],
            error: null,
          };
        }
        return { data: null, error: null };
      },
      deviceRows: [
        {
          id: 'row-1',
          device_id: currentId,
          device_name: 'Navegador Windows',
          last_seen_at: '2026-12-19T05:00:00Z',
        },
        {
          id: 'row-2',
          device_id: 'rvx-dev-old-phone',
          device_name: 'Android',
          last_seen_at: '2026-12-10T12:00:00Z',
        },
      ],
    });

    const regRes = await registrarDispositivoAtual(plusMock.client, {
      storage,
      isOnline: true,
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
    });
    assert.equal(regRes.allowed, true);
    assert.equal(regRes.tier, 'plus');
    assert.equal(regRes.used_slots, 2);
    assert.equal(regRes.max_slots, 3);
    assert.equal(regRes.device_name, 'Navegador Windows');

    const rpcRegCall = plusMock.calls.find(
      (c) => c.method === 'rpc' && (c.args as { fn: string }).fn === 'register_current_device'
    );
    assert.deepEqual((rpcRegCall?.args as { params: unknown }).params, {
      p_device_id: currentId,
      p_device_name: 'Navegador Windows',
    });

    const listed = await listarMeusDispositivos(plusMock.client, { storage, isOnline: true });
    assert.equal(listed.length, 2);
    assert.equal(listed[0].is_current, true);
    assert.equal(listed[1].is_current, false);
    assert.equal(listed[1].device_name, 'Android');

    // 2. Removing an old device calls remove_user_device with p_device_row_id
    const removeRes = await removerDispositivoUsuario('row-2', plusMock.client);
    assert.equal(removeRes.ok, true);
    const removeCall = plusMock.calls.find(
      (c) => c.method === 'rpc' && (c.args as { fn: string }).fn === 'remove_user_device'
    );
    assert.deepEqual((removeCall?.args as { params: unknown }).params, {
      p_device_row_id: 'row-2',
    });

    // 3. Login returning device_limit_reached surfaces deviceStatus for recovery modal
    const limitMock = createMockSupabase({
      session: { user: { id: 'uid-basic-2', email: 'basic2@robvox.app' } },
      licenseRow: {
        tier: 'basic',
        status: 'active',
        email: 'basic2@robvox.app',
      },
      signInWithPassword: async () => ({
        data: {
          user: { id: 'uid-basic-2', email: 'basic2@robvox.app' },
          session: { access_token: 'tok-basic-2' },
        },
        error: null,
      }),
      rpc: async (fn) => {
        if (fn === 'register_current_device') {
          return {
            data: {
              allowed: false,
              reason: 'device_limit_reached',
              tier: 'basic',
              used_slots: 1,
              max_slots: 1,
            },
            error: null,
          };
        }
        return { data: null, error: null };
      },
    });

    const loginLimitRes = await entrarComSenha('basic2@robvox.app', 'senha123', limitMock.client, {
      storage,
      isOnline: true,
    });
    assert.equal(loginLimitRes.deviceStatus.allowed, false);
    assert.equal(loginLimitRes.deviceStatus.reason, 'device_limit_reached');
    assert.equal(loginLimitRes.deviceStatus.used_slots, 1);
    assert.equal(loginLimitRes.deviceStatus.max_slots, 1);
  });

  it('recognizes manual email-only Plus license (user_id NULL, mixed-case email, plan alias, duplicate free row) and replaces stale free cache', async () => {
    assert.equal(escapePostgrestIlike('user_100%@example.com'), 'user\\_100\\%@example.com');
    assert.equal(isLicenseExpired(null, 1_700_000_000_000), false);
    assert.equal(isLicenseExpired('2099-01-01T00:00:00Z', 1_700_000_000_000), false);
    assert.equal(isLicenseExpired('2020-01-01T00:00:00Z', 1_700_000_000_000), true);

    // `plan: 'plus'` wins even when default `tier: 'free'` column exists
    const planAlias = normalizeLicenseRecord({
      tier: 'free',
      plan: 'plus',
      status: 'active',
      email: 'Manual.User@Gmail.COM',
    });
    assert.equal(planAlias.tier, 'plus');
    assert.equal(planAlias.status, 'active');
    assert.equal(planAlias.email, 'manual.user@gmail.com');

    // Expired license downgrades to free
    const expired = normalizeLicenseRecord(
      {
        tier: 'plus',
        status: 'active',
        email: 'exp@robvox.app',
        expires_at: '2025-01-01T00:00:00Z',
      },
      Date.parse('2026-12-21T00:00:00Z')
    );
    assert.equal(expired.tier, 'free');
    assert.equal(expired.status, 'expired');

    // selectBestLicenseRow picks manual email-only Plus row over trigger-created Free user_id row
    const best = selectBestLicenseRow(
      [
        {
          id: 'row-free',
          user_id: 'uid-manual',
          email: 'manual.user@gmail.com',
          tier: 'free',
          status: 'active',
        },
        {
          id: 'row-plus-manual',
          user_id: null,
          email: '  MANUAL.USER@GMAIL.COM ',
          plan: 'plus',
          status: 'active',
          expires_at: null,
        },
      ],
      'uid-manual',
      'manual.user@gmail.com'
    );
    assert.equal(best?.id, 'row-plus-manual');

    // End-to-end table query mock supporting both `.eq()` and `.ilike()` with `.limit()`
    const storage = createMemoryStorage();
    salvarLicencaNoCache(
      { tier: 'free', status: 'active', email: 'manual.user@gmail.com' },
      storage
    );

    const tableRows = [
      {
        id: 'row-trigger-free',
        user_id: 'uid-manual',
        email: 'manual.user@gmail.com',
        tier: 'free',
        status: 'active',
      },
      {
        id: 'row-manual-plus',
        user_id: null,
        email: 'Manual.User@Gmail.COM',
        plan: 'plus',
        status: 'active',
        expires_at: null,
        active_devices: [],
      },
    ];
    const queryLog: Array<{ op: string; col: string; val: string }> = [];

    const manualClient = {
      auth: {
        getSession: async () => ({
          data: {
            session: {
              user: { id: 'uid-manual', email: 'manual.user@gmail.com' },
            },
          },
          error: null,
        }),
      },
      from: (_table: string) => ({
        select: (_cols: string) => ({
          eq: (col: string, val: string) => ({
            limit: async () => {
              queryLog.push({ op: 'eq', col, val });
              const matches = tableRows.filter(
                (r) => String((r as Record<string, unknown>)[col] ?? '') === val
              );
              return { data: matches, error: null };
            },
          }),
          ilike: (col: string, val: string) => ({
            limit: async () => {
              queryLog.push({ op: 'ilike', col, val });
              const cleanVal = val.replace(/\\([%_\\])/g, '$1').toLowerCase();
              const matches = tableRows.filter(
                (r) =>
                  String((r as Record<string, unknown>)[col] ?? '')
                    .trim()
                    .toLowerCase() === cleanVal
              );
              return { data: matches, error: null };
            },
          }),
        }),
        update: (_payload: Record<string, unknown>) => ({
          eq: async () => ({ data: null, error: null }),
        }),
      }),
    } as unknown as SupabaseClient;

    const refreshed = await obterLicencaAtual(manualClient, {
      storage,
      isOnline: true,
      forceRefresh: true,
    });
    assert.equal(refreshed.tier, 'plus');
    assert.equal(refreshed.status, 'active');
    assert.equal(refreshed.source, 'supabase_online');
    assert.equal(refreshed.license_id, 'row-manual-plus');
    assert.equal(lerLicencaDoCache(storage)?.tier, 'plus');
    assert.ok(queryLog.some((q) => q.op === 'eq' && q.col === 'user_id' && q.val === 'uid-manual'));
    assert.ok(
      queryLog.some((q) => q.op === 'ilike' && q.col === 'email' && q.val === 'manual.user@gmail.com')
    );
  });
});
