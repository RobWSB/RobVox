import type { SupabaseClient } from '@supabase/supabase-js';

export interface ResolvedSupabaseConfig {
  url: string;
  anonKey: string;
  isConfigured: boolean;
  usedUrlFallback: boolean;
}

export declare const FALLBACK_SUPABASE_URL: string;
export declare const SUPABASE_AUTH_STORAGE_KEY: string;
export declare const isSupabaseEnvConfigured: boolean;
export declare const SUPABASE_URL: string;
export declare const SUPABASE_ANON_KEY: string;
export declare const supabase: SupabaseClient;
export declare function normalizeSupabaseUrl(rawUrl: string | null | undefined): string;
export declare function extractSupabaseProjectRef(supabaseUrl: string): string;
export declare function resolveSupabaseConfig(
  envSource?: Record<string, unknown>
): ResolvedSupabaseConfig;
export declare function purgeStaleSupabaseAuthSession(
  targetSupabaseUrl: string,
  storageOverride?: Pick<Storage, 'getItem' | 'removeItem'> & {
    length?: number;
    key?: (index: number) => string | null;
  }
): boolean;
export declare function getSupabaseClient(): SupabaseClient;
