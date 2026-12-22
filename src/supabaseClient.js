/**
 * RobVox — Aplicativo de Leitura e Narração
 * Desenvolvedor: RWSB Ecossistema de Soluções Inteligentes
 * Copyright (c) 2026 RWSB Ecossistema de Soluções Inteligentes. Todos os direitos reservados.
 *
 * Cliente Supabase v2 unificado para autenticação por E-mail + Senha,
 * licenças perpétuas (`public.licenses`) e sincronização de biblioteca (`public.user_library`).
 */

import { createClient } from '@supabase/supabase-js';

export const FALLBACK_SUPABASE_URL = 'https://grlfkztrmeziycwzxvlk.supabase.co';
export const SUPABASE_AUTH_STORAGE_KEY = 'robvox-supabase-auth';

export function normalizeSupabaseUrl(rawUrl) {
  const trimmed = String(rawUrl ?? '').trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  const dashboardMatch = trimmed.match(
    /^https?:\/\/(?:app\.)?supabase\.com\/dashboard\/project\/([a-z0-9]+)/i
  );
  if (dashboardMatch && dashboardMatch[1]) {
    return `https://${dashboardMatch[1]}.supabase.co`;
  }
  return trimmed;
}

export function extractSupabaseProjectRef(supabaseUrl) {
  try {
    const parsed = new URL(supabaseUrl);
    const match = parsed.hostname.match(/^([a-z0-9-]+)\.supabase\.(?:co|in)$/i);
    return match ? match[1].toLowerCase() : parsed.hostname.toLowerCase();
  } catch {
    return '';
  }
}

export function resolveSupabaseConfig(envSource) {
  const env = envSource && typeof envSource === 'object' ? envSource : {};
  const envUrl = normalizeSupabaseUrl(
    typeof env.VITE_SUPABASE_URL === 'string' ? env.VITE_SUPABASE_URL : ''
  );
  const envAnonKey =
    typeof env.VITE_SUPABASE_ANON_KEY === 'string' ? env.VITE_SUPABASE_ANON_KEY.trim() : '';

  return {
    url: envUrl || FALLBACK_SUPABASE_URL,
    anonKey: envAnonKey,
    isConfigured: Boolean(envUrl && envAnonKey),
    usedUrlFallback: !envUrl,
  };
}

function decodeJwtPayload(token) {
  if (typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length < 2) return null;
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    const decoded =
      typeof atob === 'function'
        ? atob(padded)
        : typeof Buffer !== 'undefined'
          ? Buffer.from(padded, 'base64').toString('utf8')
          : '';
    return decoded ? JSON.parse(decoded) : null;
  } catch {
    return null;
  }
}

/**
 * Remove sessões antigas do Supabase Auth salvas no localStorage caso o token pertença
 * a outro projeto Supabase (evita envio de JWT de um projeto antigo causando 401).
 */
export function purgeStaleSupabaseAuthSession(targetSupabaseUrl, storageOverride) {
  const storage =
    storageOverride ??
    (typeof window !== 'undefined' && window.localStorage ? window.localStorage : null);
  if (!storage) return false;

  let targetHost = '';
  try {
    targetHost = new URL(targetSupabaseUrl).hostname.toLowerCase();
  } catch {
    return false;
  }
  const targetRef = extractSupabaseProjectRef(targetSupabaseUrl);
  let purged = false;

  try {
    const rawSession = storage.getItem(SUPABASE_AUTH_STORAGE_KEY);
    if (rawSession) {
      let shouldRemove = false;
      try {
        const parsed = JSON.parse(rawSession);
        const accessToken =
          parsed?.access_token ?? parsed?.currentSession?.access_token ?? null;
        const payload = decodeJwtPayload(accessToken);
        const issuer = typeof payload?.iss === 'string' ? payload.iss : '';
        if (issuer) {
          try {
            const issuerHost = new URL(issuer).hostname.toLowerCase();
            if (issuerHost && issuerHost !== targetHost) {
              shouldRemove = true;
            }
          } catch {
            // Ignora formato inesperado de issuer
          }
        }
      } catch {
        // Ignora JSON inválido
      }

      if (shouldRemove) {
        storage.removeItem(SUPABASE_AUTH_STORAGE_KEY);
        purged = true;
      }
    }

    // Limpa eventuais chaves padrão `sb-<ref>-auth-token` de projetos antigos
    if (typeof storage.length === 'number' && typeof storage.key === 'function') {
      const staleKeys = [];
      for (let i = 0; i < storage.length; i += 1) {
        const key = storage.key(i);
        if (!key) continue;
        const match = key.match(/^sb-([a-z0-9-]+)-auth-token/i);
        if (match && targetRef && match[1].toLowerCase() !== targetRef) {
          staleKeys.push(key);
        }
      }
      for (const key of staleKeys) {
        storage.removeItem(key);
        purged = true;
      }
    }
  } catch {
    // Ignora restrições de armazenamento privado
  }

  return purged;
}

const rawEnv = typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env : {};
const resolvedConfig = resolveSupabaseConfig(rawEnv);

export const isSupabaseEnvConfigured = resolvedConfig.isConfigured;
export const SUPABASE_URL = resolvedConfig.url;
export const SUPABASE_ANON_KEY = resolvedConfig.anonKey;

if (!SUPABASE_ANON_KEY && typeof console !== 'undefined') {
  console.warn(
    '[RobVox] VITE_SUPABASE_ANON_KEY não está definida em import.meta.env. Configure VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY nas variáveis de ambiente e gere um novo build.'
  );
}

purgeStaleSupabaseAuthSession(SUPABASE_URL);

export const supabase = createClient(
  SUPABASE_URL,
  SUPABASE_ANON_KEY || 'missing-vite-supabase-anon-key',
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storageKey: SUPABASE_AUTH_STORAGE_KEY,
    },
  }
);

export function getSupabaseClient() {
  return supabase;
}
