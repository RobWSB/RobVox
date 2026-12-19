/**
 * RobVox — Serviço de Autenticação (E-mail + Senha) e Licenças Perpétuas Offline-First
 * Desenvolvedor: RWSB Ecossistema de Soluções Inteligentes
 *
 * Regras do banco (RLS ativo em `public.licenses`):
 * - Usuário autenticado possui apenas permissão SELECT onde `auth.uid() = user_id`.
 * - A linha inicial ('free') é criada automaticamente por trigger em `auth.users`.
 * - Upgrades para 'basic' / 'plus' e reversões ocorrem exclusivamente no backend via `service_role`.
 */

import { supabase } from './supabaseClient.js';

export const LICENSE_CACHE_KEY = 'robvox_license_cache_v1';
const LEGACY_LICENSE_CACHE_KEY = 'robvox_license_cache';

const VALID_TIERS = new Set(['free', 'basic', 'plus']);
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const DEFAULT_INACTIVE_LICENSE = Object.freeze({
  tier: 'free',
  status: 'inactive',
  email: null,
  upgraded_at: null,
  source: 'default',
});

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
  if (!normalized || !EMAIL_REGEX.test(normalized)) {
    return {
      valid: false,
      email: normalized,
      error: 'Informe um endereço de e-mail válido.',
    };
  }
  return { valid: true, email: normalized, error: null };
}

/**
 * Valida e-mail e senha (mínimo 6 caracteres) no cliente antes de chamar o Supabase Auth.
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

  return { valid: true, email: emailCheck.email, error: null };
}

/**
 * Normaliza o registro retornado da tabela `public.licenses`.
 * Contas com status 'suspended' ou 'refunded' voltam efetivamente para 'free'.
 */
export function normalizeLicenseRecord(row) {
  if (!row || typeof row !== 'object') {
    return {
      tier: 'free',
      status: 'inactive',
      email: null,
      upgraded_at: null,
    };
  }

  const rawTier = typeof row.tier === 'string' ? row.tier.trim().toLowerCase() : 'free';
  const rawStatus = typeof row.status === 'string' ? row.status.trim().toLowerCase() : 'inactive';
  const validTier = VALID_TIERS.has(rawTier) ? rawTier : 'free';
  const effectiveTier = rawStatus === 'active' ? validTier : 'free';

  return {
    tier: effectiveTier,
    status: rawStatus || 'inactive',
    email: typeof row.email === 'string' && row.email.trim() ? row.email.trim().toLowerCase() : null,
    upgraded_at: row.upgraded_at ?? null,
  };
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
  if (raw.includes('rate limit') || raw.includes('too many requests')) {
    return 'Muitas tentativas seguidas. Aguarde alguns instantes e tente novamente.';
  }
  if (raw.includes('network') || raw.includes('failed to fetch')) {
    return 'Não foi possível conectar ao servidor. Verifique sua internet e tente novamente.';
  }

  return 'Não foi possível concluir a autenticação. Tente novamente em instantes.';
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
    console.warn('Não foi possível salvar a licença no localStorage:', err);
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

/**
 * Consulta o plano (tier) no Supabase com fallback para cache offline.
 * Mantém o usuário no plano basic/plus mesmo quando abre o RobVox sem internet.
 */
export async function obterLicencaAtual(client = supabase, options = {}) {
  const storage = options?.storage;
  const cache = lerLicencaDoCache(storage);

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

    const user = session?.user ?? null;

    // Se realmente não há usuário logado, limpa cache antigo e volta para free
    if (!user?.id) {
      limparCacheLicenca(storage);
      return { ...DEFAULT_INACTIVE_LICENSE };
    }

    const normalizedUserEmail = normalizeEmail(user.email);

    // 2. Online e autenticado: busca o tier atualizado no Supabase
    const { data, error } = await client
      .from('licenses')
      .select('tier, status, email, upgraded_at')
      .eq('user_id', user.id)
      .single();

    if (error || !data) {
      // Se houve falha de conexão/consulta mas temos cache do mesmo e-mail, preserva o plano
      if (cache && cache.email && cache.email === normalizedUserEmail) {
        return { ...cache, source: 'cache_fallback' };
      }

      const fallbackFree = {
        tier: 'free',
        status: 'active',
        email: normalizedUserEmail || null,
        upgraded_at: null,
      };
      salvarLicencaNoCache(fallbackFree, storage);
      return { ...fallbackFree, source: 'supabase_default' };
    }

    // 3. Atualiza o cache com a resposta oficial do banco
    const licencaAtualizada = normalizeLicenseRecord({
      tier: data.tier,
      status: data.status,
      email: data.email ?? normalizedUserEmail,
      upgraded_at: data.upgraded_at ?? null,
    });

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
    const licenca = await obterLicencaAtual(client, options);
    return {
      precisaConfirmarEmail: false,
      user,
      session,
      licenca,
    };
  }

  return {
    precisaConfirmarEmail: true,
    user,
    session: null,
    licenca: null,
  };
}

/**
 * Autentica um usuário existente com e-mail + senha no Supabase Auth
 * e retorna `{ user, session, licenca }`.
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

  const licenca = await obterLicencaAtual(client, options);

  return {
    user: data?.user ?? null,
    session: data?.session ?? null,
    licenca,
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
