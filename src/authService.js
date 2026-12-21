/**
 * RobVox — Serviço de Autenticação (E-mail + Senha), Licenças Perpétuas Offline-First
 * e Ativação Multi-Dispositivo Plus (até 3 aparelhos por Código de Série)
 * Desenvolvedor: RWSB Ecossistema de Soluções Inteligentes
 *
 * Regras do banco (RLS ativo em `public.licenses`):
 * - Usuário autenticado possui acesso à sua linha onde `auth.uid() = user_id`.
 * - A linha inicial ('free') é criada automaticamente por trigger em `auth.users`.
 * - Upgrades para 'basic' / 'plus' e reversões ocorrem no backend via `service_role`.
 * - Licenças 'plus' suportam Código de Série único (`serial_code` / `license_id`)
 *   para ativação em até 3 dispositivos (`active_devices` com `robvox_device_id`).
 */

import { supabase } from './supabaseClient.js';

export const LICENSE_CACHE_KEY = 'robvox_license_cache_v1';
const LEGACY_LICENSE_CACHE_KEY = 'robvox_license_cache';
export const DEVICE_ID_STORAGE_KEY = 'robvox_device_id';
export const MAX_PLUS_DEVICES = 3;

const VALID_TIERS = new Set(['free', 'basic', 'plus']);
const TIER_RANK = { free: 0, basic: 1, plus: 2 };
const ACTIVE_STATUSES = new Set(['active', 'ativo', 'approved', 'paid']);
const INACTIVE_STATUSES = new Set([
  'inactive',
  'inativo',
  'suspended',
  'refunded',
  'revoked',
  'canceled',
  'cancelled',
  'expired',
  'blocked',
]);
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const CONTROL_CHAR_REGEX = /[\u0000-\u001F\u007F]/;
const MAX_EMAIL_LENGTH = 254;
const MAX_PASSWORD_LENGTH = 128;
const SERIAL_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

function isDevEnvironment() {
  try {
    return Boolean(typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.DEV);
  } catch {
    return false;
  }
}

export const DEFAULT_INACTIVE_LICENSE = Object.freeze({
  tier: 'free',
  status: 'inactive',
  email: null,
  upgraded_at: null,
  expires_at: null,
  license_id: null,
  serial_code: null,
  active_devices: Object.freeze([]),
  max_devices: 1,
  activated_via_serial: false,
  source: 'default',
});

/**
 * Escapa curingas LIKE (`\`, `%`, `_`) para consultas PostgREST `.ilike()` seguras por e-mail exato (case-insensitive).
 */
export function escapePostgrestIlike(value) {
  return String(value ?? '').replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

/**
 * Verifica se a data de expiração da licença já passou. `null`/`undefined` indica licença perpétua (não expirada).
 */
export function isLicenseExpired(expiresAt, nowMs = Date.now()) {
  if (expiresAt === null || expiresAt === undefined || expiresAt === '') {
    return false;
  }
  const parsedMs = typeof expiresAt === 'number' ? expiresAt : Date.parse(String(expiresAt));
  if (!Number.isFinite(parsedMs)) {
    return false;
  }
  return parsedMs <= nowMs;
}

/**
 * Normaliza o e-mail removendo espaços e convertendo para minúsculas.
 */
export function normalizeEmail(email) {
  return String(email ?? '').trim().toLowerCase();
}

/**
 * Valida e-mail para operações de login, cadastro ou recuperação de senha.
 */
export function validateEmail(email) {
  const normalized = normalizeEmail(email);
  if (
    !normalized ||
    normalized.length > MAX_EMAIL_LENGTH ||
    CONTROL_CHAR_REGEX.test(normalized) ||
    !EMAIL_REGEX.test(normalized)
  ) {
    return {
      valid: false,
      email: normalized,
      error: 'Informe um endereço de e-mail válido.',
    };
  }
  return { valid: true, email: normalized, error: null };
}

/**
 * Valida e-mail e senha (6 a 128 caracteres, sem caracteres de controle) no cliente antes de chamar o Supabase Auth.
 */
export function validateAuthCredentials(email, password) {
  const emailCheck = validateEmail(email);
  if (!emailCheck.valid) {
    return {
      valid: false,
      email: emailCheck.email,
      error: emailCheck.error,
    };
  }

  const rawPassword = typeof password === 'string' ? password : '';
  if (rawPassword.length < 6) {
    return {
      valid: false,
      email: emailCheck.email,
      error: 'A senha deve ter pelo menos 6 caracteres.',
    };
  }

  if (rawPassword.length > MAX_PASSWORD_LENGTH) {
    return {
      valid: false,
      email: emailCheck.email,
      error: 'A senha deve ter no máximo 128 caracteres.',
    };
  }

  if (CONTROL_CHAR_REGEX.test(rawPassword) || rawPassword.trim().length === 0) {
    return {
      valid: false,
      email: emailCheck.email,
      error: 'A senha contém caracteres inválidos ou apenas espaços.',
    };
  }

  return { valid: true, email: emailCheck.email, error: null };
}

function getSafeStorage(storageOverride) {
  if (storageOverride) return storageOverride;
  try {
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch {
    // ignora acesso indisponível
  }
  return null;
}

/**
 * Gera e persiste no `localStorage` um identificador único para o aparelho atual
 * sob a chave `robvox_device_id`.
 */
export function obterOuGerarDeviceId(storageOverride) {
  const storage = getSafeStorage(storageOverride);
  if (storage) {
    try {
      const existing = storage.getItem(DEVICE_ID_STORAGE_KEY);
      if (existing && existing.trim().length >= 6) {
        return existing.trim();
      }
    } catch {
      // ignora erro de leitura
    }
  }

  let generated = '';
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      generated = `rvx-dev-${crypto.randomUUID()}`;
    }
  } catch {
    // fallback abaixo
  }

  if (!generated) {
    const randA = Math.random().toString(36).slice(2, 10);
    const randB = Math.random().toString(36).slice(2, 10);
    generated = `rvx-dev-${Date.now().toString(36)}-${randA}${randB}`;
  }

  if (storage) {
    try {
      storage.setItem(DEVICE_ID_STORAGE_KEY, generated);
    } catch {
      // ignora erro de escrita no storage
    }
  }

  return generated;
}

/**
 * Detecta um nome amigável para o aparelho atual (ex.: "Android", "Tablet", "Navegador Windows").
 */
export function detectarNomeAmigavelDispositivo(userAgentOverride) {
  const ua =
    typeof userAgentOverride === 'string'
      ? userAgentOverride
      : typeof navigator !== 'undefined' && typeof navigator.userAgent === 'string'
        ? navigator.userAgent
        : '';
  const lower = ua.toLowerCase();

  if (/ipad|tablet|playbook|silk/.test(lower)) {
    return 'Tablet';
  }
  if (/android/.test(lower)) {
    return /mobile/.test(lower) ? 'Android' : 'Tablet';
  }
  if (/iphone|ipod/.test(lower)) {
    return 'iPhone';
  }
  if (/cros/.test(lower)) {
    return 'Chromebook';
  }
  if (/windows|win32|win64/.test(lower)) {
    return 'Navegador Windows';
  }
  if (/macintosh|mac os x/.test(lower)) {
    return 'Navegador macOS';
  }
  if (/linux|x11/.test(lower)) {
    return 'Navegador Linux';
  }
  return 'Navegador Web';
}

/**
 * Formata o selo de vagas ocupadas para Basic (1 dispositivo) ou Plus (até 3 dispositivos).
 */
export function formatarContadorDispositivos(tier, usedSlots, maxSlots) {
  const resolvedMax =
    typeof maxSlots === 'number' && maxSlots > 0
      ? maxSlots
      : tier === 'plus'
        ? MAX_PLUS_DEVICES
        : 1;
  const resolvedUsed =
    typeof usedSlots === 'number' && usedSlots >= 0
      ? Math.min(resolvedMax, usedSlots)
      : 0;
  return resolvedMax === 1
    ? `${resolvedUsed}/1 dispositivo ativo`
    : `${resolvedUsed}/${resolvedMax} dispositivos ativos`;
}

const MAX_DEVICE_NAME_LENGTH = 60;

/**
 * Sanitiza nomes de dispositivo removendo caracteres de controle e limitando o tamanho.
 */
export function sanitizeDeviceName(rawName, fallback = 'Dispositivo') {
  const cleaned = String(rawName ?? '')
    .replace(/[\u0000-\u001F\u007F-\u009F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_DEVICE_NAME_LENGTH);
  return cleaned || fallback;
}

/**
 * Normaliza um Código de Série / ID de Ativação removendo espaços e convertendo para maiúsculas.
 */
export function normalizarCodigoSerie(rawCode) {
  return String(rawCode ?? '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, '');
}

/**
 * Valida o formato básico de um Código de Série Plus (`RVX-PLS-XXXX-XXXX` ou UUID/ID de licença),
 * rejeitando caracteres de controle e limites inválidos.
 */
export function validarFormatoCodigoSerie(rawCode) {
  const rawStr = String(rawCode ?? '');
  if (CONTROL_CHAR_REGEX.test(rawStr)) {
    return {
      valid: false,
      code: '',
      error: 'O Código de Série contém caracteres inválidos.',
    };
  }
  const code = normalizarCodigoSerie(rawStr);
  if (!code || code.length < 6 || code.length > 64) {
    return {
      valid: false,
      code,
      error: 'Informe um Código de Série Plus válido (ex.: RVX-PLS-XXXX-XXXX).',
    };
  }
  if (!/^[A-Z0-9-]+$/.test(code)) {
    return {
      valid: false,
      code,
      error: 'O Código de Série deve conter apenas letras, números e hífens.',
    };
  }
  return { valid: true, code, error: null };
}

/**
 * Deriva deterministicamente um Código de Série legível (`RVX-PLS-XXXX-XXXX`)
 * a partir de uma semente única (license_id / user_id / e-mail) quando o banco
 * ainda não possui a coluna `serial_code` preenchida.
 */
export function derivarCodigoSeriePlus(seed) {
  const cleanSeed = String(seed ?? '').trim().toLowerCase();
  if (!cleanSeed) return null;

  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  const input = `ROBVOX-PLUS-SERIAL::${cleanSeed}`;
  for (let i = 0; i < input.length; i += 1) {
    const code = input.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= (code + i * 29) & 0xff;
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }

  const chars = [];
  const alphaLen = SERIAL_ALPHABET.length;
  for (let i = 0; i < 8; i += 1) {
    const mixed =
      i < 4
        ? (h1 >>> (i * 7)) ^ (h2 >>> (i * 3))
        : (h2 >>> ((i - 4) * 7)) ^ (h1 >>> (i * 2));
    chars.push(SERIAL_ALPHABET[(mixed >>> 0) % alphaLen]);
  }
  return `RVX-PLS-${chars.slice(0, 4).join('')}-${chars.slice(4, 8).join('')}`;
}

/**
 * Normaliza a lista de dispositivos ativos vinculados a uma licença Plus.
 */
export function normalizarListaDispositivos(rawDevices, legacyRow) {
  const seen = new Set();
  const list = [];

  const pushId = (value) => {
    if (typeof value !== 'string') return;
    const trimmed = value.trim();
    if (!trimmed || seen.has(trimmed)) return;
    seen.add(trimmed);
    list.push(trimmed);
  };

  if (Array.isArray(rawDevices)) {
    for (const item of rawDevices) {
      pushId(item);
    }
  } else if (typeof rawDevices === 'string' && rawDevices.trim().startsWith('[')) {
    try {
      const parsed = JSON.parse(rawDevices);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          pushId(item);
        }
      }
    } catch {
      // ignora JSON malformado
    }
  }

  if (legacyRow && typeof legacyRow === 'object') {
    pushId(legacyRow.phone_device_id);
    pushId(legacyRow.tablet_device_id);
    pushId(legacyRow.desktop_device_id);
  }

  return list;
}

/**
 * Calcula o resumo de vagas ocupadas no plano Plus (ex.: "1/3 dispositivos ativos").
 */
export function obterResumoDispositivosPlus(licenca, currentDeviceId) {
  const maxDevices = MAX_PLUS_DEVICES;
  const rawDevices = Array.isArray(licenca?.active_devices) ? licenca.active_devices : [];
  const activeDevices = [...rawDevices];
  const isPlus = licenca?.tier === 'plus' && licenca?.status === 'active';

  if (isPlus && activeDevices.length === 0 && currentDeviceId) {
    activeDevices.push(currentDeviceId);
  }

  const activeCount = Math.min(maxDevices, activeDevices.length);
  const remainingSlots = Math.max(0, maxDevices - activeCount);
  const isCurrentDeviceActive = Boolean(currentDeviceId && activeDevices.includes(currentDeviceId));

  return {
    activeCount,
    maxDevices,
    remainingSlots,
    isCurrentDeviceActive,
    activeDevices,
    label: `${activeCount}/${maxDevices} dispositivos ativos`,
  };
}

/**
 * Normaliza o registro retornado da tabela `public.licenses`.
 * Contas com status inativo/reembolsado/suspenso ou com `expires_at` vencido voltam efetivamente para 'free'.
 */
export function normalizeLicenseRecord(row, nowMs = Date.now()) {
  if (!row || typeof row !== 'object') {
    return {
      tier: 'free',
      status: 'inactive',
      email: null,
      upgraded_at: null,
      expires_at: null,
      license_id: null,
      serial_code: null,
      active_devices: [],
      max_devices: 1,
      activated_via_serial: false,
    };
  }

  const candidateTier = typeof row.tier === 'string' ? row.tier.trim().toLowerCase() : '';
  const candidatePlan = typeof row.plan === 'string' ? row.plan.trim().toLowerCase() : '';
  const normalizedTier = VALID_TIERS.has(candidateTier) ? candidateTier : 'free';
  const normalizedPlan = VALID_TIERS.has(candidatePlan) ? candidatePlan : 'free';
  const validTier =
    TIER_RANK[normalizedPlan] > TIER_RANK[normalizedTier] ? normalizedPlan : normalizedTier;

  const rawStatus =
    typeof row.status === 'string' && row.status.trim()
      ? row.status.trim().toLowerCase()
      : validTier !== 'free'
        ? 'active'
        : 'inactive';

  const expiresAt =
    typeof row.expires_at === 'string' && row.expires_at.trim()
      ? row.expires_at.trim()
      : null;
  const expired = isLicenseExpired(expiresAt, nowMs);

  const isStatusActive =
    !expired &&
    !INACTIVE_STATUSES.has(rawStatus) &&
    ACTIVE_STATUSES.has(rawStatus);

  const effectiveTier = isStatusActive ? validTier : 'free';
  const effectiveStatus = expired
    ? 'expired'
    : isStatusActive
      ? 'active'
      : rawStatus || 'inactive';

  const normalizedEmail =
    typeof row.email === 'string' && row.email.trim() ? row.email.trim().toLowerCase() : null;
  const licenseId =
    typeof row.license_id === 'string' && row.license_id.trim()
      ? row.license_id.trim()
      : typeof row.id === 'string' && row.id.trim()
        ? row.id.trim()
        : null;

  const explicitSerial =
    typeof row.serial_code === 'string' && row.serial_code.trim()
      ? normalizarCodigoSerie(row.serial_code)
      : typeof row.license_key === 'string' && row.license_key.trim()
        ? normalizarCodigoSerie(row.license_key)
        : null;

  const serialCode =
    effectiveTier === 'plus'
      ? explicitSerial || derivarCodigoSeriePlus(licenseId || row.user_id || normalizedEmail)
      : explicitSerial;

  const activeDevices = normalizarListaDispositivos(row.active_devices, row);

  return {
    tier: effectiveTier,
    status: effectiveStatus,
    email: normalizedEmail,
    upgraded_at: row.upgraded_at ?? null,
    expires_at: expiresAt,
    license_id: licenseId,
    serial_code: serialCode,
    active_devices: activeDevices,
    max_devices: effectiveTier === 'plus' ? MAX_PLUS_DEVICES : 1,
    activated_via_serial: Boolean(row.activated_via_serial),
  };
}

/**
 * Seleciona a melhor linha de licença pertencente ao usuário (por `user_id` ou `email` case-insensitive),
 * priorizando o maior plano ativo não expirado (`plus` > `basic` > `free`).
 * Garante reconhecimento mesmo quando existe uma linha 'free' automática com `user_id`
 * e outra linha 'plus'/'basic' liberada manualmente apenas por `email` (`user_id = NULL`).
 */
export function selectBestLicenseRow(rows, userId, normalizedUserEmail, nowMs = Date.now()) {
  if (!Array.isArray(rows) || rows.length === 0) {
    return null;
  }

  const targetEmail = normalizeEmail(normalizedUserEmail);
  const eligible = rows.filter((row) => {
    if (!row || typeof row !== 'object') return false;
    const matchesUserId = Boolean(userId && row.user_id && String(row.user_id) === String(userId));
    const rowEmail = normalizeEmail(row.email);
    const matchesEmail = Boolean(targetEmail && rowEmail && rowEmail === targetEmail);
    // Se a linha veio de uma consulta filtrada por user_id sem retornar a coluna user_id no mock,
    // aceita quando não há conflito de e-mail com outro usuário.
    const matchesImplicitRow =
      !row.user_id && (!rowEmail || !targetEmail || rowEmail === targetEmail);
    return matchesUserId || matchesEmail || matchesImplicitRow;
  });

  if (eligible.length === 0) {
    return null;
  }

  const scored = eligible.map((row) => {
    const normalized = normalizeLicenseRecord(row, nowMs);
    const isActive = normalized.status === 'active';
    const tierScore = isActive ? TIER_RANK[normalized.tier] ?? 0 : -1;
    const userIdScore = userId && row.user_id && String(row.user_id) === String(userId) ? 1 : 0;
    const upgradedMs = row.upgraded_at ? Date.parse(String(row.upgraded_at)) : 0;
    const safeUpgradedMs = Number.isFinite(upgradedMs) ? upgradedMs : 0;
    return { row, tierScore, isActive: isActive ? 1 : 0, userIdScore, safeUpgradedMs };
  });

  scored.sort((a, b) => {
    if (b.tierScore !== a.tierScore) return b.tierScore - a.tierScore;
    if (b.isActive !== a.isActive) return b.isActive - a.isActive;
    if (b.userIdScore !== a.userIdScore) return b.userIdScore - a.userIdScore;
    return b.safeUpgradedMs - a.safeUpgradedMs;
  });

  return scored[0].row;
}

/**
 * Converte erros técnicos do Supabase Auth em mensagens claras em português.
 */
export function mapAuthErrorMessage(error) {
  const raw = String(error?.message ?? error ?? '').toLowerCase();

  if (raw.includes('invalid login credentials')) {
    return 'E-mail ou senha incorretos. Verifique seus dados e tente novamente.';
  }
  if (raw.includes('email not confirmed')) {
    return 'Seu e-mail ainda não foi confirmado. Verifique sua caixa de entrada e spam.';
  }
  if (raw.includes('user already registered') || raw.includes('already been registered')) {
    return 'Já existe uma conta cadastrada com este e-mail. Use a aba "Entrar".';
  }
  if (raw.includes('password should be at least')) {
    return 'A senha deve ter pelo menos 6 caracteres.';
  }
  if (raw.includes('rate limit') || raw.includes('too many requests') || raw.includes('for security purposes')) {
    return 'Muitas tentativas seguidas. Aguarde alguns instantes e tente novamente.';
  }
  if (raw.includes('network') || raw.includes('failed to fetch')) {
    return 'Não foi possível conectar ao servidor. Verifique sua internet e tente novamente.';
  }

  return 'Não foi possível concluir a autenticação. Tente novamente em instantes.';
}

function sanitizePublicErrorMessage(rawMessage, fallback = 'Erro interno. Tente novamente.') {
  const cleaned = String(rawMessage ?? '')
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [redacted]')
    .replace(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{6,}/g, '[redacted-jwt]')
    .replace(/\b(?:sb_secret_|APP_USR-|TEST-|sk_live_|sk_test_)[A-Za-z0-9._-]+/gi, '[redacted-key]')
    .replace(/(?:apikey|api_key|access_token|refresh_token|password|secret)\s*[:=]\s*[^\s&;,]+/gi, '[redacted]')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);
  return cleaned || fallback;
}

export function salvarLicencaNoCache(licenca, storageOverride) {
  const storage = getSafeStorage(storageOverride);
  if (!storage) return;
  try {
    storage.setItem(
      LICENSE_CACHE_KEY,
      JSON.stringify({
        ...licenca,
        cached_at: new Date().toISOString(),
      })
    );
  } catch (err) {
    if (isDevEnvironment() && typeof console !== 'undefined') {
      console.warn(
        'Não foi possível salvar a licença no localStorage:',
        err && typeof err === 'object' && 'name' in err ? err.name : 'StorageError'
      );
    }
  }
}

export function lerLicencaDoCache(storageOverride) {
  const storage = getSafeStorage(storageOverride);
  if (!storage) return null;
  try {
    const raw = storage.getItem(LICENSE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.tier) return null;
    const normalized = normalizeLicenseRecord(parsed);
    return {
      ...normalized,
      cached_at: typeof parsed.cached_at === 'string' ? parsed.cached_at : undefined,
    };
  } catch {
    return null;
  }
}

export function limparCacheLicenca(storageOverride) {
  const storage = getSafeStorage(storageOverride);
  if (!storage) return;
  try {
    storage.removeItem(LICENSE_CACHE_KEY);
    storage.removeItem(LEGACY_LICENSE_CACHE_KEY);
  } catch {
    // ignora erro de acesso ao storage
  }
}

function isDeviceOffline(onlineOverride) {
  if (typeof onlineOverride === 'boolean') return !onlineOverride;
  if (typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean') {
    return !navigator.onLine;
  }
  return false;
}

function isMissingColumnError(error) {
  const msg = String(error?.message ?? error?.details ?? '').toLowerCase();
  return msg.includes('column') || msg.includes('schema') || error?.code === '42703';
}

const LICENSE_SELECT_VARIANTS = [
  'id, user_id, tier, plan, status, email, upgraded_at, expires_at, serial_code, active_devices',
  'id, user_id, tier, status, email, upgraded_at, serial_code, active_devices',
  'tier, status, email, upgraded_at',
  '*',
];

async function executarQueryLinhasLicenca(query) {
  if (!query) return { data: [], error: null };
  let res;
  if (typeof query.limit === 'function') {
    res = await query.limit(20);
  } else if (typeof query.then === 'function') {
    res = await query;
  } else if (typeof query.maybeSingle === 'function') {
    res = await query.maybeSingle();
  } else if (typeof query.single === 'function') {
    res = await query.single();
  } else {
    return { data: [], error: null };
  }

  if (res?.error) {
    // PGRST116 ("0 rows") em .single() significa ausência de registro, não erro de rede
    if (res.error.code === 'PGRST116') {
      return { data: [], error: null };
    }
    return { data: [], error: res.error };
  }

  const rows = Array.isArray(res?.data) ? res.data : res?.data ? [res.data] : [];
  return { data: rows, error: null };
}

async function consultarLicencasComFallbackColunas(client, applyFilter) {
  let lastError = null;
  for (const columns of LICENSE_SELECT_VARIANTS) {
    const selectBuilder = client.from('licenses').select(columns);
    const filteredQuery = applyFilter(selectBuilder);
    if (!filteredQuery) {
      return { data: [], error: null };
    }
    const res = await executarQueryLinhasLicenca(filteredQuery);
    if (!res.error) {
      return res;
    }
    lastError = res.error;
    if (!isMissingColumnError(res.error)) {
      return { data: [], error: res.error };
    }
  }
  return { data: [], error: lastError };
}

async function buscarLicencaUsuarioNoBanco(client, userId, normalizedUserEmail = '') {
  const collectedRows = [];
  let anySucceeded = false;
  let firstError = null;

  // 1. Consulta por user_id (linha vinculada diretamente à conta Auth)
  if (userId) {
    const byUserId = await consultarLicencasComFallbackColunas(client, (q) =>
      typeof q.eq === 'function' ? q.eq('user_id', userId) : null
    );
    if (!byUserId.error) {
      anySucceeded = true;
      collectedRows.push(...byUserId.data);
    } else if (!firstError) {
      firstError = byUserId.error;
    }
  }

  const bestFromUserId = selectBestLicenseRow(collectedRows, userId, normalizedUserEmail);
  const alreadyHasActivePlus =
    bestFromUserId &&
    normalizeLicenseRecord(bestFromUserId).tier === 'plus' &&
    normalizeLicenseRecord(bestFromUserId).status === 'active';

  // 2. Consulta por e-mail case-insensitive (`.ilike`), cobrindo licenças liberadas manualmente
  // apenas por e-mail (`user_id IS NULL`) ou com linha duplicada 'free' no `user_id`
  const cleanEmail = normalizeEmail(normalizedUserEmail);
  if (cleanEmail && !alreadyHasActivePlus) {
    const escapedEmail = escapePostgrestIlike(cleanEmail);
    const byEmail = await consultarLicencasComFallbackColunas(client, (q) => {
      if (typeof q.ilike === 'function') {
        return q.ilike('email', escapedEmail);
      }
      if (typeof q.eq === 'function') {
        return q.eq('email', cleanEmail);
      }
      return null;
    });
    if (!byEmail.error) {
      anySucceeded = true;
      collectedRows.push(...byEmail.data);
    } else if (!firstError) {
      firstError = byEmail.error;
    }
  }

  if (!anySucceeded && firstError) {
    return { data: null, error: firstError };
  }

  const bestRow = selectBestLicenseRow(collectedRows, userId, cleanEmail);
  return { data: bestRow, error: null };
}

async function buscarLicencaPorCodigoSerie(client, serialCode) {
  const columns = [
    { col: 'serial_code', select: 'id, user_id, tier, plan, status, email, upgraded_at, expires_at, serial_code, active_devices' },
    { col: 'serial_code', select: 'id, user_id, tier, status, email, upgraded_at, serial_code, active_devices' },
    { col: 'license_key', select: 'id, user_id, tier, plan, status, email, upgraded_at, license_key, active_devices, phone_device_id, tablet_device_id, desktop_device_id' },
    { col: 'id', select: 'id, user_id, tier, status, email, upgraded_at, serial_code, active_devices' },
  ];

  let lastError = null;
  for (const attempt of columns) {
    const query = client.from('licenses').select(attempt.select).eq(attempt.col, serialCode);
    const res =
      typeof query.maybeSingle === 'function' ? await query.maybeSingle() : await query.single();

    if (!res.error && res.data) {
      return { data: res.data, error: null, matchColumn: attempt.col };
    }

    if (res.error) {
      lastError = res.error;
      if (isMissingColumnError(res.error) || res.error.code === '22P02' || res.error.code === 'PGRST116') {
        continue;
      }
      return { data: null, error: res.error, matchColumn: attempt.col };
    }
  }

  return { data: null, error: lastError, matchColumn: 'serial_code' };
}

/**
 * Consulta o plano (tier) no Supabase com fallback para cache offline.
 * Mantém o usuário no plano basic/plus mesmo quando abre o RobVox sem internet
 * (inclusive em dispositivos secundários ativados via Código de Série Plus).
 */
export async function obterLicencaAtual(client = supabase, options = {}) {
  const storage = options?.storage;
  const cache = lerLicencaDoCache(storage);
  const currentDeviceId = obterOuGerarDeviceId(storage);

  // 1. Se o aparelho estiver offline, usa imediatamente o cache salvo
  if (isDeviceOffline(options?.isOnline) && cache) {
    return { ...cache, source: 'cache_offline' };
  }

  try {
    // getSession() lê do armazenamento local do navegador sem depender de rede imediata
    const {
      data: { session },
      error: sessionError,
    } = await client.auth.getSession();

    if (sessionError) {
      if (cache) return { ...cache, source: 'cache_fallback' };
      return { ...DEFAULT_INACTIVE_LICENSE };
    }

    let user = session?.user ?? null;

    // Quando forçado ou se o objeto da sessão estiver sem e-mail, tenta validar o usuário autenticado no servidor
    if ((!user?.email || options?.forceRefresh) && user?.id && typeof client.auth?.getUser === 'function') {
      try {
        const userRes = await client.auth.getUser();
        if (!userRes?.error && userRes?.data?.user) {
          user = userRes.data.user;
        }
      } catch {
        // Mantém o usuário da sessão local em caso de instabilidade de rede
      }
    }

    // Sem sessão de e-mail: verifica se este aparelho foi ativado via Código de Série Plus
    if (!user?.id) {
      if (cache?.activated_via_serial && cache?.serial_code && cache?.tier === 'plus') {
        try {
          const serialLookup = await buscarLicencaPorCodigoSerie(client, cache.serial_code);
          if (serialLookup.error) {
            return { ...cache, source: 'cache_fallback' };
          }
          if (!serialLookup.data) {
            limparCacheLicenca(storage);
            return { ...DEFAULT_INACTIVE_LICENSE };
          }
          const remoteNormalized = normalizeLicenseRecord({
            ...serialLookup.data,
            activated_via_serial: true,
          });
          const stillAuthorized =
            remoteNormalized.tier === 'plus' &&
            remoteNormalized.status === 'active' &&
            (remoteNormalized.active_devices.length === 0 ||
              remoteNormalized.active_devices.includes(currentDeviceId));

          if (!stillAuthorized) {
            limparCacheLicenca(storage);
            return { ...DEFAULT_INACTIVE_LICENSE };
          }

          salvarLicencaNoCache(remoteNormalized, storage);
          return { ...remoteNormalized, source: 'supabase_online' };
        } catch {
          return { ...cache, source: 'cache_fallback' };
        }
      }

      limparCacheLicenca(storage);
      return { ...DEFAULT_INACTIVE_LICENSE };
    }

    const normalizedUserEmail = normalizeEmail(user.email);

    // 2. Online e autenticado: busca o tier atualizado no Supabase (por user_id e por e-mail case-insensitive)
    const { data, error } = await buscarLicencaUsuarioNoBanco(client, user.id, normalizedUserEmail);

    if (error) {
      // Se houve falha real de rede/consulta mas temos cache do mesmo e-mail, preserva o plano
      if (cache && cache.email && cache.email === normalizedUserEmail) {
        return { ...cache, source: 'cache_fallback' };
      }

      const fallbackFree = {
        tier: 'free',
        status: 'active',
        email: normalizedUserEmail || null,
        upgraded_at: null,
        expires_at: null,
        license_id: null,
        serial_code: null,
        active_devices: [],
        max_devices: 1,
        activated_via_serial: false,
      };
      salvarLicencaNoCache(fallbackFree, storage);
      return { ...fallbackFree, source: 'supabase_default' };
    }

    if (!data) {
      // Consulta online bem-sucedida, mas sem registro na tabela `licenses` para este usuário/e-mail
      const defaultFree = {
        tier: 'free',
        status: 'active',
        email: normalizedUserEmail || null,
        upgraded_at: null,
        expires_at: null,
        license_id: null,
        serial_code: null,
        active_devices: [],
        max_devices: 1,
        activated_via_serial: false,
      };
      salvarLicencaNoCache(defaultFree, storage);
      return { ...defaultFree, source: 'supabase_default' };
    }

    // 3. Atualiza o cache com a resposta oficial do banco
    const licencaAtualizada = normalizeLicenseRecord({
      ...data,
      user_id: data.user_id ?? user.id,
      tier: data.tier,
      plan: data.plan,
      status: data.status,
      email: data.email ?? normalizedUserEmail,
      upgraded_at: data.upgraded_at ?? null,
      expires_at: data.expires_at ?? null,
    });

    // Para usuários Plus autenticados, garante que o aparelho atual conte nas vagas (1/3..3/3)
    if (
      licencaAtualizada.tier === 'plus' &&
      licencaAtualizada.status === 'active' &&
      currentDeviceId &&
      !licencaAtualizada.active_devices.includes(currentDeviceId) &&
      licencaAtualizada.active_devices.length < MAX_PLUS_DEVICES
    ) {
      const nextDevices = [...licencaAtualizada.active_devices, currentDeviceId];
      licencaAtualizada.active_devices = nextDevices;

      // Sincroniza em segundo plano (best-effort; ignora se a coluna ou política RLS ainda não aceitar)
      try {
        const table = client.from('licenses');
        if (typeof table?.update === 'function') {
          if (licencaAtualizada.license_id) {
            await table.update({ active_devices: nextDevices }).eq('id', licencaAtualizada.license_id);
          } else {
            await table.update({ active_devices: nextDevices }).eq('user_id', user.id);
          }
        }
      } catch {
        // Mantém a contagem local sem quebrar o carregamento da licença
      }
    }

    salvarLicencaNoCache(licencaAtualizada, storage);
    return { ...licencaAtualizada, source: 'supabase_online' };
  } catch {
    // Erro inesperado de rede/timeout: preserva o plano salvo no cache
    if (cache) {
      return { ...cache, source: 'cache_fallback' };
    }
    return { ...DEFAULT_INACTIVE_LICENSE };
  }
}

/**
 * Ativa o plano Plus neste dispositivo usando um Código de Série / ID de Ativação,
 * ocupando uma das 3 vagas disponíveis (`robvox_device_id`) e salvando no cache offline.
 */
export async function ativarCodigoSeriePlus(rawSerialCode, client = supabase, options = {}) {
  const storage = options?.storage;
  const formatCheck = validarFormatoCodigoSerie(rawSerialCode);
  if (!formatCheck.valid) {
    return {
      ok: false,
      reason: 'invalid_format',
      error: formatCheck.error,
    };
  }

  if (isDeviceOffline(options?.isOnline)) {
    return {
      ok: false,
      reason: 'offline',
      error: 'Conecte-se à internet para validar e ativar o Código de Série Plus neste dispositivo.',
    };
  }

  const deviceId = obterOuGerarDeviceId(storage);

  try {
    const lookup = await buscarLicencaPorCodigoSerie(client, formatCheck.code);
    if (lookup.error && !lookup.data) {
      return {
        ok: false,
        reason: 'network_error',
        error: 'Não foi possível validar o Código de Série agora. Verifique sua conexão e tente novamente.',
      };
    }

    if (!lookup.data) {
      return {
        ok: false,
        reason: 'not_found',
        error: 'Código de Série Plus não encontrado. Confira o código copiado na tela de Perfil do aparelho principal.',
      };
    }

    const row = lookup.data;
    const normalized = normalizeLicenseRecord({
      ...row,
      serial_code: row.serial_code ?? row.license_key ?? formatCheck.code,
      activated_via_serial: true,
    });

    if (normalized.status !== 'active') {
      return {
        ok: false,
        reason: 'inactive',
        error: 'Esta licença Plus não está ativa no momento.',
      };
    }

    if (normalized.tier !== 'plus') {
      return {
        ok: false,
        reason: 'not_plus',
        error: 'A ativação multi-dispositivo (até 3 aparelhos) é exclusiva do plano Plus.',
      };
    }

    const existingDevices = [...normalized.active_devices];

    // Se este dispositivo já ocupa uma vaga, apenas sincroniza e libera o Plus
    if (existingDevices.includes(deviceId)) {
      const resumo = obterResumoDispositivosPlus(normalized, deviceId);
      salvarLicencaNoCache(normalized, storage);
      return {
        ok: true,
        alreadyActive: true,
        licenca: { ...normalized, source: 'supabase_online' },
        resumo,
      };
    }

    // Respeita o limite rígido de 3 dispositivos ativos
    if (existingDevices.length >= MAX_PLUS_DEVICES) {
      const resumo = obterResumoDispositivosPlus(normalized, deviceId);
      return {
        ok: false,
        reason: 'limit_reached',
        error: `Limite de dispositivos atingido (${resumo.label}). Esta licença Plus permite no máximo ${MAX_PLUS_DEVICES} dispositivos ativos.`,
        resumo,
      };
    }

    const nextDevices = [...existingDevices, deviceId];
    const matchValue = row[lookup.matchColumn] ?? formatCheck.code;

    const updateQuery = client
      .from('licenses')
      .update({ active_devices: nextDevices })
      .eq(lookup.matchColumn, matchValue);

    const updateRes =
      typeof updateQuery.select === 'function'
        ? await (typeof updateQuery.select('*').maybeSingle === 'function'
            ? updateQuery.select('*').maybeSingle()
            : updateQuery.select('*').single())
        : await updateQuery;

    if (updateRes?.error) {
      return {
        ok: false,
        reason: 'update_failed',
        error: 'Não foi possível registrar este aparelho na licença Plus. Tente novamente em instantes.',
      };
    }

    const finalLicense = normalizeLicenseRecord({
      ...(updateRes?.data ?? row),
      serial_code: (updateRes?.data?.serial_code ?? normalized.serial_code) || formatCheck.code,
      active_devices: updateRes?.data?.active_devices ?? nextDevices,
      activated_via_serial: true,
    });

    if (!finalLicense.active_devices.includes(deviceId)) {
      finalLicense.active_devices = nextDevices;
    }

    const resumo = obterResumoDispositivosPlus(finalLicense, deviceId);
    salvarLicencaNoCache(finalLicense, storage);

    return {
      ok: true,
      alreadyActive: false,
      licenca: { ...finalLicense, source: 'supabase_online' },
      resumo,
    };
  } catch {
    return {
      ok: false,
      reason: 'network_error',
      error: 'Erro de conexão ao ativar o Código de Série Plus. Tente novamente.',
    };
  }
}

/**
 * Cria uma nova conta com e-mail + senha no Supabase Auth.
 * Retorna `precisaConfirmarEmail: false` quando a sessão já vem ativa,
 * ou `precisaConfirmarEmail: true` quando a confirmação por e-mail está ativada no Supabase.
 */
export async function cadastrarComSenha(email, password, client = supabase, options = {}) {
  const check = validateAuthCredentials(email, password);
  if (!check.valid) {
    throw new Error(check.error);
  }

  const { data, error } = await client.auth.signUp({
    email: check.email,
    password,
  });

  if (error) {
    throw new Error(mapAuthErrorMessage(error));
  }

  const user = data?.user ?? null;
  const session = data?.session ?? null;

  if (session) {
    const licenca = await obterLicencaAtual(client, { ...options, forceRefresh: true });
    const deviceStatus =
      typeof client.rpc === 'function'
        ? await registrarDispositivoAtual(client, options)
        : {
            allowed: true,
            reason: 'ok',
            tier: licenca.tier,
            used_slots: null,
            max_slots: licenca.tier === 'plus' ? MAX_PLUS_DEVICES : 1,
            device_id: obterOuGerarDeviceId(options?.storage),
            device_name: detectarNomeAmigavelDispositivo(options?.userAgent),
            offlineFallback: true,
          };
    return {
      precisaConfirmarEmail: false,
      user,
      session,
      licenca,
      deviceStatus,
    };
  }

  return {
    precisaConfirmarEmail: true,
    user,
    session: null,
    licenca: null,
    deviceStatus: null,
  };
}

/**
 * Reenvia o e-mail de confirmação de cadastro via Supabase Auth (`auth.resend`).
 */
export async function reenviarEmailConfirmacao(email, client = supabase) {
  const check = validateEmail(email);
  if (!check.valid) {
    throw new Error(check.error);
  }

  const { error } = await client.auth.resend({
    type: 'signup',
    email: check.email,
  });

  if (error) {
    throw new Error(mapAuthErrorMessage(error));
  }

  return {
    ok: true,
    message:
      'E-mail de confirmação reenviado! Verifique sua Caixa de entrada, pasta de Spam ou aba Promoções.',
  };
}

/**
 * Registra ou valida o dispositivo atual no Supabase via RPC `register_current_device`.
 * Retorna `{ allowed, reason, tier, used_slots, max_slots, device_id, device_name }`.
 */
export async function registrarDispositivoAtual(client = supabase, options = {}) {
  const deviceId = obterOuGerarDeviceId(options?.storage);
  const detectedName = detectarNomeAmigavelDispositivo(options?.userAgent);
  const deviceName =
    typeof options?.deviceName === 'string' && options.deviceName.trim()
      ? sanitizeDeviceName(options.deviceName, detectedName)
      : sanitizeDeviceName(detectedName, 'Navegador Web');

  if (isDeviceOffline(options?.isOnline) || typeof client?.rpc !== 'function') {
    return {
      allowed: true,
      reason: 'offline_fallback',
      tier: null,
      used_slots: null,
      max_slots: null,
      device_id: deviceId,
      device_name: deviceName,
      offlineFallback: true,
    };
  }

  try {
    const { data, error } = await client.rpc('register_current_device', {
      p_device_id: deviceId,
      p_device_name: deviceName,
    });

    if (error) {
      return {
        allowed: true,
        reason: 'rpc_fallback',
        tier: null,
        used_slots: null,
        max_slots: null,
        device_id: deviceId,
        device_name: deviceName,
        offlineFallback: true,
        error: sanitizePublicErrorMessage(error.message, 'Falha ao sincronizar dispositivo.'),
      };
    }

    const row = Array.isArray(data) ? data[0] : data;
    const allowed = row?.allowed !== false;
    const rawTier = typeof row?.tier === 'string' ? row.tier.trim().toLowerCase() : null;
    const usedSlots = typeof row?.used_slots === 'number' ? row.used_slots : null;
    const maxSlots = typeof row?.max_slots === 'number' ? row.max_slots : null;

    return {
      allowed,
      reason:
        typeof row?.reason === 'string' && row.reason.trim()
          ? row.reason.trim()
          : allowed
            ? 'ok'
            : 'device_limit_reached',
      tier: rawTier && VALID_TIERS.has(rawTier) ? rawTier : null,
      used_slots: usedSlots,
      max_slots: maxSlots,
      device_id: deviceId,
      device_name: deviceName,
      offlineFallback: false,
    };
  } catch {
    return {
      allowed: true,
      reason: 'offline_fallback',
      tier: null,
      used_slots: null,
      max_slots: null,
      device_id: deviceId,
      device_name: deviceName,
      offlineFallback: true,
    };
  }
}

/**
 * Lista os dispositivos cadastrados do usuário autenticado na tabela `public.license_devices`.
 */
export async function listarMeusDispositivos(client = supabase, options = {}) {
  const currentDeviceId = obterOuGerarDeviceId(options?.storage);

  if (isDeviceOffline(options?.isOnline)) {
    return [];
  }

  try {
    const table = client.from('license_devices');
    let res = await table
      .select('id, device_id, device_name, last_seen_at')
      .order('last_seen_at', { ascending: false });

    if (res.error && isMissingColumnError(res.error)) {
      res = await client
        .from('license_devices')
        .select('id, device_id, device_name')
        .order('id', { ascending: false });
    }

    if (res.error || !Array.isArray(res.data)) {
      return [];
    }

    return res.data
      .filter((row) => row && typeof row.id === 'string' && row.id.trim().length > 0)
      .map((row) => ({
        id: row.id,
        device_id: typeof row.device_id === 'string' ? row.device_id : '',
        device_name: sanitizeDeviceName(row.device_name, 'Dispositivo'),
        last_seen_at: typeof row.last_seen_at === 'string' ? row.last_seen_at : null,
        is_current: row.device_id === currentDeviceId,
      }));
  } catch {
    return [];
  }
}

/**
 * Remove um dispositivo antigo da conta do usuário via RPC `remove_user_device`.
 */
export async function removerDispositivoUsuario(deviceRowId, client = supabase) {
  const cleanId = String(deviceRowId ?? '').trim();
  if (!cleanId) {
    throw new Error('Selecione um dispositivo válido para remover.');
  }

  const { data, error } = await client.rpc('remove_user_device', {
    p_device_row_id: cleanId,
  });

  if (error) {
    throw new Error(
      `Não foi possível remover o dispositivo: ${sanitizePublicErrorMessage(error.message)}`
    );
  }

  return { ok: true, data };
}

/**
 * Autentica um usuário existente com e-mail + senha no Supabase Auth,
 * valida/registra o dispositivo atual via `register_current_device`
 * e retorna `{ user, session, licenca, deviceStatus }`.
 */
export async function entrarComSenha(email, password, client = supabase, options = {}) {
  const check = validateAuthCredentials(email, password);
  if (!check.valid) {
    throw new Error(check.error);
  }

  const { data, error } = await client.auth.signInWithPassword({
    email: check.email,
    password,
  });

  if (error) {
    throw new Error(mapAuthErrorMessage(error));
  }

  const licenca = await obterLicencaAtual(client, { ...options, forceRefresh: true });
  const deviceStatus =
    typeof client.rpc === 'function'
      ? await registrarDispositivoAtual(client, options)
      : {
          allowed: true,
          reason: 'ok',
          tier: licenca.tier,
          used_slots: null,
          max_slots: licenca.tier === 'plus' ? MAX_PLUS_DEVICES : 1,
          device_id: obterOuGerarDeviceId(options?.storage),
          device_name: detectarNomeAmigavelDispositivo(options?.userAgent),
          offlineFallback: true,
        };

  return {
    user: data?.user ?? null,
    session: data?.session ?? null,
    licenca,
    deviceStatus,
  };
}

/**
 * Envia o e-mail de redefinição de senha via Supabase Auth (`resetPasswordForEmail`).
 */
export async function solicitarRedefinicaoSenha(email, client = supabase) {
  const check = validateEmail(email);
  if (!check.valid) {
    throw new Error(check.error);
  }

  const redirectTo =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : undefined;

  const { error } = await client.auth.resetPasswordForEmail(
    check.email,
    redirectTo ? { redirectTo } : undefined
  );

  if (error) {
    throw new Error(mapAuthErrorMessage(error));
  }

  return {
    ok: true,
    message:
      'Se este e-mail estiver cadastrado, enviamos um link de redefinição de senha. Verifique sua caixa de entrada e spam.',
  };
}

/**
 * Encerra a sessão local e remove o cache da licença.
 */
export async function sair(client = supabase, options = {}) {
  limparCacheLicenca(options?.storage);
  const { error } = await client.auth.signOut();
  if (error) {
    throw new Error(mapAuthErrorMessage(error));
  }
  return { ok: true };
}

/**
 * Exclui permanentemente a conta do usuário autenticado via RPC `delete_user_account`
 * no Supabase, limpa os caches locais do RobVox e encerra a sessão.
 */
export async function excluirMinhaConta(client = supabase, options = {}) {
  const { error } = await client.rpc('delete_user_account');
  if (error) {
    throw new Error(
      `Não foi possível excluir a conta: ${sanitizePublicErrorMessage(error.message)}`
    );
  }

  // Limpa sessão e caches locais do RobVox
  limparCacheLicenca(options?.storage);
  const storage = getSafeStorage(options?.storage);
  if (storage) {
    try {
      storage.removeItem(DEVICE_ID_STORAGE_KEY);
    } catch {
      // ignora erro de storage
    }
  }

  await client.auth.signOut();
}
