/**
 * RobVox — Aplicativo de Leitura e Narração
 * Desenvolvedor: RWSB Ecossistema de Soluções Inteligentes
 * Copyright (c) 2026 RWSB Ecossistema de Soluções Inteligentes. Todos os direitos reservados.
 *
 * Cliente Supabase v2 unificado para autenticação por E-mail + Senha
 * e consulta de licenças perpétuas na tabela `public.licenses`.
 */

import { createClient } from '@supabase/supabase-js';

// Fallback público do projeto RobVox caso as variáveis VITE_SUPABASE_* não estejam definidas localmente
const DEFAULT_SUPABASE_URL = 'https://pszxgwptpmsveddgugvq.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY = 'sb_publishable_lzc_mmwjDsKU4gNFDHc-ng_hLFpkuz7';

function normalizeSupabaseUrl(rawUrl) {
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

const env = typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env : {};
const envUrl = normalizeSupabaseUrl(
  typeof env.VITE_SUPABASE_URL === 'string' ? env.VITE_SUPABASE_URL : ''
);
const envAnonKey =
  typeof env.VITE_SUPABASE_ANON_KEY === 'string' ? env.VITE_SUPABASE_ANON_KEY.trim() : '';

export const isSupabaseEnvConfigured = Boolean(envUrl && envAnonKey);

if (!isSupabaseEnvConfigured && Boolean(env.DEV) && typeof console !== 'undefined') {
  console.warn(
    '[RobVox] Variáveis VITE_SUPABASE_URL e/ou VITE_SUPABASE_ANON_KEY não encontradas em import.meta.env. Usando configuração padrão de fallback.'
  );
}

export const SUPABASE_URL = envUrl || DEFAULT_SUPABASE_URL;
export const SUPABASE_ANON_KEY = envAnonKey || DEFAULT_SUPABASE_ANON_KEY;

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    storageKey: 'robvox-supabase-auth',
  },
});

export function getSupabaseClient() {
  return supabase;
}
