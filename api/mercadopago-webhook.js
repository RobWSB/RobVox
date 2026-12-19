import crypto from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATA_ID_REGEX = /^[a-zA-Z0-9_-]{1,64}$/;
const HEX_SHA256_REGEX = /^[0-9a-f]{64}$/i;
const SERIAL_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_SIGNATURE_AGE_SECONDS = 300; // 5-minute replay protection window

let cachedSupabaseAdmin = null;
let cachedSupabaseKey = '';

function getSupabaseAdmin(env = process.env) {
  const url = env.SUPABASE_URL;
  const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceRoleKey) {
    return null;
  }
  const cacheKey = `${url}::${serviceRoleKey.length}`;
  if (cachedSupabaseAdmin && cachedSupabaseKey === cacheKey) {
    return cachedSupabaseAdmin;
  }
  cachedSupabaseAdmin = createClient(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
  cachedSupabaseKey = cacheKey;
  return cachedSupabaseAdmin;
}

/**
 * Valida a assinatura HMAC-SHA256 (`x-signature`) enviada pelo Mercado Pago,
 * com proteção contra ataques de repetição (`ts` dentro da janela de 5 minutos)
 * e comparação em tempo constante.
 */
export function validarAssinaturaMercadoPago(
  req,
  dataId,
  options = {}
) {
  const env = options.env || process.env;
  const nowMs = typeof options.nowMs === 'number' ? options.nowMs : Date.now();
  const maxAgeSeconds =
    typeof options.maxAgeSeconds === 'number'
      ? options.maxAgeSeconds
      : MAX_SIGNATURE_AGE_SECONDS;

  const headers = req?.headers || {};
  const xSignature = headers['x-signature'];
  const xRequestId = headers['x-request-id'];
  const secret = env.MP_WEBHOOK_SECRET;

  if (!xSignature || !xRequestId || !secret || !dataId) return false;
  if (!DATA_ID_REGEX.test(String(dataId))) return false;

  const partes = {};
  for (const segment of String(xSignature).split(',')) {
    const trimmed = segment.trim();
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    const value = trimmed.slice(eqIndex + 1).trim();
    if (key && value) {
      partes[key] = value;
    }
  }

  const ts = partes.ts;
  const hashRecebido = partes.v1;
  if (!ts || !hashRecebido || !HEX_SHA256_REGEX.test(hashRecebido)) {
    return false;
  }

  // Proteção contra replay: valida frescor do timestamp (aceita segundos ou milissegundos)
  const tsNumeric = Number(ts);
  if (!Number.isFinite(tsNumeric) || tsNumeric <= 0) return false;
  const tsMs = tsNumeric > 1e12 ? tsNumeric : tsNumeric * 1000;
  if (Math.abs(nowMs - tsMs) > maxAgeSeconds * 1000) {
    return false;
  }

  const normalizedDataId = String(dataId).toLowerCase();
  const manifest = `id:${normalizedDataId};request-id:${String(xRequestId)};ts:${ts};`;
  const hashCalculado = crypto
    .createHmac('sha256', secret)
    .update(manifest)
    .digest('hex');

  try {
    const receivedBuf = Buffer.from(hashRecebido, 'hex');
    const calculatedBuf = Buffer.from(hashCalculado, 'hex');
    if (receivedBuf.length !== calculatedBuf.length) {
      return false;
    }
    return crypto.timingSafeEqual(receivedBuf, calculatedBuf);
  } catch {
    return false;
  }
}

/**
 * Gera Código de Série Plus no padrão canônico do RobVox (`RVX-PLS-XXXX-XXXX`),
 * compatível com `src/authService.js` e `src/utils/licenseLogic.ts`.
 */
export function gerarSerialPlus() {
  const bytes = crypto.randomBytes(8);
  let chars = '';
  for (let i = 0; i < 8; i += 1) {
    chars += SERIAL_ALPHABET[bytes[i] % SERIAL_ALPHABET.length];
  }
  return `RVX-PLS-${chars.slice(0, 4)}-${chars.slice(4, 8)}`;
}

/**
 * Interpreta o `external_reference` enviado pelo checkout do RobVox:
 * - `<user_id>:basic` ou `<user_id>:plus`
 * - `<user_id>` (UUID puro)
 */
export function parseExternalReference(rawRef) {
  const cleaned = String(rawRef || '').trim();
  if (!cleaned) {
    return { userId: null, targetTier: null };
  }

  const [maybeUserId, maybeTier] = cleaned.split(':');
  const candidateId = String(maybeUserId || '').trim();
  const normalizedTier = String(maybeTier || '')
    .trim()
    .toLowerCase();

  const userId = UUID_REGEX.test(candidateId) ? candidateId : null;
  const targetTier =
    normalizedTier === 'basic' || normalizedTier === 'plus'
      ? normalizedTier
      : null;

  return { userId, targetTier };
}

/**
 * Define o plano autorizado exclusivamente a partir do valor real pago confirmado
 * pela API do Mercado Pago e do estado atual da licença no banco.
 *
 * @param {{
 *   valorPago: number | string;
 *   currencyId?: string | null;
 *   existingLicense?: { tier?: string | null; status?: string | null } | null;
 *   targetTier?: 'basic' | 'plus' | string | null;
 *   env?: Record<string, string | undefined>;
 * }} params
 */
export function resolverTierPorPagamento({
  valorPago,
  currencyId,
  existingLicense = null,
  targetTier = null,
  env = process.env,
}) {
  const currency = String(currencyId || '').trim().toUpperCase();
  if (currency !== 'BRL') {
    return { ok: false, error: 'Moeda do pagamento não suportada' };
  }

  const amount = Number(valorPago);
  if (!Number.isFinite(amount) || amount <= 0) {
    return { ok: false, error: 'Valor pago inválido' };
  }

  const precoBasic = Number(env.PRICE_BASIC || 49.9);
  const precoPlus = Number(env.PRICE_PLUS || 89.9);
  const precoUpgradePlus = Number(env.PRICE_UPGRADE_PLUS || 40.0);

  const existingTier = String(existingLicense?.tier || '')
    .trim()
    .toLowerCase();
  const existingActive =
    String(existingLicense?.status || '')
      .trim()
      .toLowerCase() === 'active';

  // Nunca rebaixa um usuário já ativo no plano Plus
  if (existingActive && existingTier === 'plus') {
    return { ok: true, tier: 'plus' };
  }

  if (amount >= precoPlus) {
    return { ok: true, tier: 'plus' };
  }

  // Upgrade promocional Basic -> Plus exige conta atualmente ativa no plano Basic
  if (
    existingActive &&
    existingTier === 'basic' &&
    targetTier === 'plus' &&
    amount >= precoUpgradePlus
  ) {
    return { ok: true, tier: 'plus' };
  }

  if (amount >= precoBasic) {
    return { ok: true, tier: 'basic' };
  }

  return { ok: false, error: 'Valor pago inferior ao mínimo permitido' };
}

function parseJsonBody(rawBody) {
  if (rawBody == null) return {};
  if (typeof rawBody === 'string') {
    return rawBody.trim() ? JSON.parse(rawBody) : {};
  }
  if (Buffer.isBuffer(rawBody)) {
    const str = rawBody.toString('utf8').trim();
    return str ? JSON.parse(str) : {};
  }
  if (typeof rawBody === 'object') {
    return rawBody;
  }
  return {};
}

export function createMercadoPagoWebhookHandler(deps = {}) {
  return async function handler(req, res) {
    if (req.method !== 'POST') {
      return res.status(405).json({ error: 'Método não permitido' });
    }

    const env = deps.env || process.env;
    const fetchImpl = deps.fetchImpl || fetch;
    const nowMs = typeof deps.nowMs === 'function' ? deps.nowMs() : Date.now();

    let body;
    try {
      body = parseJsonBody(req.body);
    } catch {
      return res.status(400).json({ error: 'Payload JSON inválido' });
    }

    const query = req.query || {};
    const rawDataId = query['data.id'] ?? body?.data?.id;
    const tipo = query.type ?? body?.type ?? body?.action;

    // Responde 200 para eventos que não são de pagamento
    if (!rawDataId || !String(tipo || '').toLowerCase().includes('payment')) {
      return res.status(200).json({ ignored: true });
    }

    const dataId = String(rawDataId).trim();
    if (!DATA_ID_REGEX.test(dataId)) {
      return res.status(400).json({ error: 'Identificador de pagamento inválido' });
    }

    // 1. Valida assinatura HMAC-SHA256 e frescor do timestamp
    if (!validarAssinaturaMercadoPago(req, dataId, { env, nowMs })) {
      return res.status(401).json({ error: 'Assinatura inválida' });
    }

    if (!env.MP_ACCESS_TOKEN) {
      return res.status(500).json({ error: 'Configuração do Mercado Pago ausente no servidor' });
    }

    const supabaseAdmin = deps.supabaseAdmin || getSupabaseAdmin(env);
    if (!supabaseAdmin) {
      return res.status(500).json({ error: 'Configuração do Supabase ausente no servidor' });
    }

    try {
      // 2. Consulta o pagamento real direto na API do Mercado Pago
      const mpResponse = await fetchImpl(
        `https://api.mercadopago.com/v1/payments/${encodeURIComponent(dataId)}`,
        {
          headers: {
            Authorization: `Bearer ${env.MP_ACCESS_TOKEN}`,
          },
          signal:
            typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
              ? AbortSignal.timeout(10_000)
              : undefined,
        }
      );

      if (!mpResponse.ok) {
        return res.status(502).json({ error: 'Falha ao consultar pagamento no Mercado Pago' });
      }

      const payment = await mpResponse.json();
      const paymentId = String(payment?.id || dataId).trim();
      const paymentStatus = String(payment?.status || '')
        .trim()
        .toLowerCase();

      // Trata reembolso ou chargeback revogando o status da licença correspondente
      if (paymentStatus === 'refunded' || paymentStatus === 'charged_back') {
        const nowIso = new Date(nowMs).toISOString();
        const { error: revokeError } = await supabaseAdmin
          .from('licenses')
          .update({
            status: 'refunded',
            updated_at: nowIso,
          })
          .eq('mp_payment_id', paymentId);

        if (revokeError) {
          return res.status(500).json({ error: 'Erro ao atualizar status de reembolso no banco' });
        }
        return res.status(200).json({ ok: true, status: paymentStatus, revoked: true });
      }

      if (paymentStatus !== 'approved') {
        return res.status(200).json({ status: paymentStatus || 'unknown', updated: false });
      }

      // 3. Identifica o usuário via `external_reference` (`<user_id>:basic|plus` ou `<user_id>`)
      const { userId, targetTier } = parseExternalReference(payment.external_reference);
      const payerEmail = String(payment.payer?.email || '')
        .trim()
        .toLowerCase();

      if (!userId && !payerEmail) {
        return res.status(400).json({ error: 'Usuário não identificado no pagamento' });
      }

      // 4. Consulta a licença existente para garantir idempotência, preservar serial_code e validar upgrade
      let lookupQuery = supabaseAdmin
        .from('licenses')
        .select('id, user_id, email, tier, status, serial_code, mp_payment_id');
      lookupQuery = userId
        ? lookupQuery.eq('user_id', userId)
        : lookupQuery.eq('email', payerEmail);

      const { data: existingLicense, error: lookupError } = await lookupQuery.maybeSingle();
      if (lookupError) {
        return res.status(500).json({ error: 'Erro ao consultar licença atual no banco' });
      }

      // Idempotência: evita reprocessamento e rotação acidental de serial em reenvios do Mercado Pago
      if (
        existingLicense &&
        existingLicense.mp_payment_id === paymentId &&
        String(existingLicense.status || '').toLowerCase() === 'active'
      ) {
        return res.status(200).json({
          ok: true,
          idempotent: true,
          tier: existingLicense.tier,
        });
      }

      // 5. Confere moeda e valor real pago no servidor para definir o tier
      const tierDecision = resolverTierPorPagamento({
        valorPago: payment.transaction_amount,
        currencyId: payment.currency_id,
        existingLicense,
        targetTier,
        env,
      });

      if (!tierDecision.ok) {
        return res.status(400).json({ error: tierDecision.error });
      }

      const tier = tierDecision.tier;
      const nowIso = new Date(nowMs).toISOString();
      const updatePayload = {
        tier,
        status: 'active',
        mp_payment_id: paymentId,
        upgraded_at: nowIso,
        updated_at: nowIso,
      };

      if (tier === 'plus') {
        updatePayload.serial_code = existingLicense?.serial_code || gerarSerialPlus();
      }

      let dbError = null;
      if (existingLicense) {
        const matchCol = existingLicense.user_id
          ? 'user_id'
          : existingLicense.id
            ? 'id'
            : 'email';
        const matchVal =
          matchCol === 'user_id'
            ? existingLicense.user_id
            : matchCol === 'id'
              ? existingLicense.id
              : existingLicense.email;

        const { error } = await supabaseAdmin
          .from('licenses')
          .update(updatePayload)
          .eq(matchCol, matchVal);
        dbError = error;
      } else if (userId) {
        const insertPayload = {
          user_id: userId,
          ...(payerEmail ? { email: payerEmail } : {}),
          ...updatePayload,
        };
        const { error } = await supabaseAdmin
          .from('licenses')
          .upsert(insertPayload, { onConflict: 'user_id' });
        dbError = error;
      } else {
        return res.status(404).json({ error: 'Licença não encontrada para o e-mail informado' });
      }

      if (dbError) {
        return res.status(500).json({ error: 'Erro ao atualizar licença no banco' });
      }

      return res.status(200).json({ ok: true, tier });
    } catch {
      return res.status(500).json({ error: 'Erro interno no processamento do webhook' });
    }
  };
}

const handler = createMercadoPagoWebhookHandler();
export default handler;
