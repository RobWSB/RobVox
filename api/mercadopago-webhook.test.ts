import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  createMercadoPagoWebhookHandler,
  gerarSerialPlus,
  parseExternalReference,
  resolverTierPorPagamento,
  validarAssinaturaMercadoPago,
} from './mercadopago-webhook.js';

interface SignParams {
  dataId: string;
  requestId: string;
  ts: string;
  secret: string;
}

interface MockLicenseRow {
  id?: string;
  user_id?: string | null;
  email?: string | null;
  tier?: string | null;
  status?: string | null;
  serial_code?: string | null;
  mp_payment_id?: string | null;
  [key: string]: unknown;
}

function signWebhook({ dataId, requestId, ts, secret }: SignParams): string {
  const manifest = `id:${String(dataId).toLowerCase()};request-id:${requestId};ts:${ts};`;
  const v1 = crypto.createHmac('sha256', secret).update(manifest).digest('hex');
  return `ts=${ts},v1=${v1}`;
}

function createMockRes() {
  const res = {
    statusCode: 200,
    body: null as Record<string, unknown> | null,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: Record<string, unknown>) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

function createMockSupabase(initialRow: MockLicenseRow | null = null) {
  const state = {
    row: initialRow ? { ...initialRow } : null,
    lastUpdate: null as Record<string, unknown> | null,
    lastUpsert: null as Record<string, unknown> | null,
    updateCount: 0,
    upsertCount: 0,
  };

  const client = {
    from(table: string) {
      assert.equal(table, 'licenses');
      return {
        select() {
          return {
            eq() {
              return {
                async maybeSingle() {
                  return { data: state.row, error: null };
                },
              };
            },
          };
        },
        update(payload: Record<string, unknown>) {
          return {
            async eq() {
              state.lastUpdate = payload;
              state.updateCount += 1;
              if (state.row) {
                state.row = { ...state.row, ...payload };
              }
              return { error: null };
            },
          };
        },
        async upsert(payload: Record<string, unknown>) {
          state.lastUpsert = payload;
          state.upsertCount += 1;
          state.row = { ...payload };
          return { error: null };
        },
      };
    },
  };

  return { client, state };
}

describe('Mercado Pago Webhook (api/mercadopago-webhook.js)', () => {
  const SECRET = 'whsec_test_robvox_secret_123';
  const NOW_MS = 1_765_000_000_000;
  const NOW_TS = String(Math.floor(NOW_MS / 1000));
  const VALID_UID = '11111111-2222-4333-8444-555555555555';

  it('validates HMAC-SHA256 x-signature and rejects invalid/replayed timestamps', () => {
    const sig = signWebhook({
      dataId: '987654321',
      requestId: 'req-abc-1',
      ts: NOW_TS,
      secret: SECRET,
    });

    assert.equal(
      validarAssinaturaMercadoPago(
        { headers: { 'x-signature': sig, 'x-request-id': 'req-abc-1' } },
        '987654321',
        { env: { MP_WEBHOOK_SECRET: SECRET }, nowMs: NOW_MS }
      ),
      true
    );

    // Tampered dataId fails
    assert.equal(
      validarAssinaturaMercadoPago(
        { headers: { 'x-signature': sig, 'x-request-id': 'req-abc-1' } },
        '987654322',
        { env: { MP_WEBHOOK_SECRET: SECRET }, nowMs: NOW_MS }
      ),
      false
    );

    // Stale timestamp (> 5 min) fails replay protection
    const oldTs = String(Math.floor(NOW_MS / 1000) - 600);
    const staleSig = signWebhook({
      dataId: '987654321',
      requestId: 'req-abc-1',
      ts: oldTs,
      secret: SECRET,
    });
    assert.equal(
      validarAssinaturaMercadoPago(
        { headers: { 'x-signature': staleSig, 'x-request-id': 'req-abc-1' } },
        '987654321',
        { env: { MP_WEBHOOK_SECRET: SECRET }, nowMs: NOW_MS }
      ),
      false
    );
  });

  it('parses RobVox external_reference (<uuid>:basic, <uuid>:plus, and bare <uuid>)', () => {
    assert.deepEqual(parseExternalReference(`${VALID_UID}:plus`), {
      userId: VALID_UID,
      targetTier: 'plus',
    });
    assert.deepEqual(parseExternalReference(`${VALID_UID}:basic`), {
      userId: VALID_UID,
      targetTier: 'basic',
    });
    assert.deepEqual(parseExternalReference(VALID_UID), {
      userId: VALID_UID,
      targetTier: null,
    });
    assert.deepEqual(parseExternalReference('not-a-uuid:plus'), {
      userId: null,
      targetTier: 'plus',
    });
  });

  it('generates canonical RVX-PLS-XXXX-XXXX serial codes', () => {
    const serial = gerarSerialPlus();
    assert.match(serial, /^RVX-PLS-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);
  });

  it('enforces BRL currency, exact tier pricing, Basic->Plus upgrade eligibility, and no downgrade', () => {
    assert.equal(
      resolverTierPorPagamento({ valorPago: 89.9, currencyId: 'ARS' }).ok,
      false
    );
    assert.equal(
      resolverTierPorPagamento({ valorPago: 40.0, currencyId: 'BRL', targetTier: 'plus' }).ok,
      false
    );
    assert.deepEqual(
      resolverTierPorPagamento({
        valorPago: 40.0,
        currencyId: 'BRL',
        existingLicense: { tier: 'basic', status: 'active' },
        targetTier: 'plus',
      }),
      { ok: true, tier: 'plus' }
    );
    assert.deepEqual(
      resolverTierPorPagamento({
        valorPago: 49.9,
        currencyId: 'BRL',
        existingLicense: { tier: 'plus', status: 'active' },
        targetTier: 'basic',
      }),
      { ok: true, tier: 'plus' }
    );
  });

  it('activates Plus via <user_id>:plus external_reference, preserves serial on retry, and revokes on refund', async () => {
    const { client, state } = createMockSupabase({
      id: 'lic-1',
      user_id: VALID_UID,
      email: 'user@robvox.app',
      tier: 'basic',
      status: 'active',
      serial_code: null,
      mp_payment_id: null,
    });

    const env = {
      MP_WEBHOOK_SECRET: SECRET,
      MP_ACCESS_TOKEN: 'APP_USR_SERVER_ONLY_TEST',
      PRICE_BASIC: '49.9',
      PRICE_PLUS: '89.9',
      PRICE_UPGRADE_PLUS: '40.0',
    };

    const handler = createMercadoPagoWebhookHandler({
      env,
      supabaseAdmin: client,
      nowMs: () => NOW_MS,
      fetchImpl: async () => ({
        ok: true,
        async json() {
          return {
            id: 777001,
            status: 'approved',
            currency_id: 'BRL',
            transaction_amount: 40.0,
            external_reference: `${VALID_UID}:plus`,
            payer: { email: 'user@robvox.app' },
          };
        },
      }),
    });

    const sig = signWebhook({
      dataId: '777001',
      requestId: 'req-1',
      ts: NOW_TS,
      secret: SECRET,
    });

    // 1. First webhook upgrades Basic -> Plus and creates canonical serial
    const res1 = createMockRes();
    await handler(
      {
        method: 'POST',
        headers: { 'x-signature': sig, 'x-request-id': 'req-1' },
        query: { 'data.id': '777001', type: 'payment' },
        body: {},
      },
      res1
    );
    assert.equal(res1.statusCode, 200);
    assert.equal(res1.body?.tier, 'plus');
    const createdSerial = String(state.row?.serial_code || '');
    assert.match(createdSerial, /^RVX-PLS-[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);

    // 2. Duplicate retry is idempotent and does NOT overwrite serial_code
    const res2 = createMockRes();
    await handler(
      {
        method: 'POST',
        headers: { 'x-signature': sig, 'x-request-id': 'req-1' },
        query: { 'data.id': '777001', type: 'payment' },
        body: {},
      },
      res2
    );
    assert.equal(res2.statusCode, 200);
    assert.equal(res2.body?.idempotent, true);
    assert.equal(state.row?.serial_code, createdSerial);
    assert.equal(state.updateCount, 1);

    // 3. Refund webhook marks license status as refunded
    const refundHandler = createMercadoPagoWebhookHandler({
      env,
      supabaseAdmin: client,
      nowMs: () => NOW_MS,
      fetchImpl: async () => ({
        ok: true,
        async json() {
          return {
            id: 777001,
            status: 'refunded',
            currency_id: 'BRL',
            transaction_amount: 40.0,
          };
        },
      }),
    });
    const res3 = createMockRes();
    await refundHandler(
      {
        method: 'POST',
        headers: { 'x-signature': sig, 'x-request-id': 'req-1' },
        query: { 'data.id': '777001', type: 'payment' },
        body: {},
      },
      res3
    );
    assert.equal(res3.statusCode, 200);
    assert.equal(res3.body?.revoked, true);
    assert.equal(state.row?.status, 'refunded');
  });
});
