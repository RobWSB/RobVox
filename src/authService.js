/**
 * RobVox — Serviço de Autenticação (E-mail + Senha) e Licenças Perpétuas
 * Desenvolvedor: RWSB Ecossistema de Soluções Inteligentes
 *
 * Regras do banco (RLS ativo em `public.licenses`):
 * - Usuário autenticado possui apenas permissão SELECT onde `auth.uid() = user_id`.
 * - A linha inicial ('free') é criada automaticamente por trigger em `auth.users`.
 * - Upgrades para 'basic' / 'plus' e reversões ocorrem exclusivamente no backend via `service_role`.
 */

import { supabase } from './supabaseClient.js';

export const LICENSE_CACHE_KEY = 'robvox_license_cache';

const VALID_TIERS = new Set(['free', 'basic', 'plus']);
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const DEFAULT_INACTIVE_LICENSE = Object.freeze({
  tier: 'free',
  status: 'inactive',
  email: null,
  upgraded_at: null,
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
    return { ...DEFAULT_INACTIVE_LICENSE };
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

function clearLocalLicenseCache() {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(LICENSE_CACHE_KEY);
    }
  } catch {
    // Ignora erro de armazenamento local indisponível
  }
}

function persistLocalLicenseCache(userId, tier) {
  try {
    if (typeof localStorage !== 'undefined' && userId) {
      localStorage.setItem(LICENSE_CACHE_KEY, JSON.stringify({ userId, tier }));
    }
  } catch {
    // Ignora erro de armazenamento local indisponível
  }
}

/**
 * Consulta o usuário autenticado no Supabase Auth e busca sua licença em `public.licenses`.
 * Se não houver sessão ativa ou registro encontrado, retorna `{ tier: 'free', status: 'inactive', email: null }`.
 */
export async function obterLicencaAtual(client = supabase) {
  try {
    const { data: userData, error: userError } = await client.auth.getUser();
    const user = userData?.user ?? null;

    if (userError || !user?.id) {
      return {
        tier: 'free',
        status: 'inactive',
        email: null,
        upgraded_at: null,
      };
    }

    const { data, error } = await client
      .from('licenses')
      .select('tier, status, email, upgraded_at')
      .eq('user_id', user.id)
      .maybeSingle();

    if (error || !data) {
      return {
        tier: 'free',
        status: 'inactive',
        email: null,
        upgraded_at: null,
      };
    }

    const licenca = normalizeLicenseRecord({
      ...data,
      email: data.email ?? user.email ?? null,
    });
    persistLocalLicenseCache(user.id, licenca.tier);
    return licenca;
  } catch {
    return {
      tier: 'free',
      status: 'inactive',
      email: null,
      upgraded_at: null,
    };
  }
}

/**
 * Cria uma nova conta com e-mail + senha no Supabase Auth.
 * Retorna `precisaConfirmarEmail: false` quando a sessão já vem ativa,
 * ou `precisaConfirmarEmail: true` quando a confirmação por e-mail está ativada no Supabase.
 */
export async function cadastrarComSenha(email, password, client = supabase) {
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
    const licenca = await obterLicencaAtual(client);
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
export async function entrarComSenha(email, password, client = supabase) {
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

  const licenca = await obterLicencaAtual(client);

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
 * Encerra a sessão atual no Supabase Auth e limpa o cache local de licença.
 */
export async function sair(client = supabase) {
  const { error } = await client.auth.signOut();
  clearLocalLicenseCache();
  if (error) {
    throw new Error(mapAuthErrorMessage(error));
  }
  return { ok: true };
}
