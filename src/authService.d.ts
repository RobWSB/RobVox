import type { Session, SupabaseClient, User } from '@supabase/supabase-js';
import type { LicenseTier } from './config/features';

export type LicenseStatus = 'active' | 'suspended' | 'refunded' | 'inactive' | string;

export type LicenseSource =
  | 'cache_offline'
  | 'cache_fallback'
  | 'supabase_online'
  | 'supabase_default'
  | 'default';

export interface LicenseSnapshot {
  tier: LicenseTier;
  status: LicenseStatus;
  email: string | null;
  upgraded_at?: string | null;
  cached_at?: string;
  source?: LicenseSource;
}

export interface LicenseLookupOptions {
  storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
  isOnline?: boolean;
}

export interface SignUpWithPasswordResult {
  precisaConfirmarEmail: boolean;
  user: User | null;
  session?: Session | null;
  licenca: LicenseSnapshot | null;
}

export interface SignInWithPasswordResult {
  user: User | null;
  session: Session | null;
  licenca: LicenseSnapshot;
}

export interface PasswordResetResult {
  ok: boolean;
  message: string;
}

export declare const LICENSE_CACHE_KEY: string;
export declare const DEFAULT_INACTIVE_LICENSE: Readonly<LicenseSnapshot>;

export declare function normalizeEmail(email: string | null | undefined): string;
export declare function validateEmail(email: string | null | undefined): {
  valid: boolean;
  email: string;
  error: string | null;
};
export declare function validateAuthCredentials(
  email: string | null | undefined,
  password: string | null | undefined
): {
  valid: boolean;
  email: string;
  error: string | null;
};
export declare function normalizeLicenseRecord(
  row: {
    tier?: string | null;
    status?: string | null;
    email?: string | null;
    upgraded_at?: string | null;
  } | null | undefined
): LicenseSnapshot;
export declare function mapAuthErrorMessage(error: unknown): string;

export declare function salvarLicencaNoCache(
  licenca: LicenseSnapshot,
  storageOverride?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
): void;
export declare function lerLicencaDoCache(
  storageOverride?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
): LicenseSnapshot | null;
export declare function limparCacheLicenca(
  storageOverride?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
): void;

export declare function obterLicencaAtual(
  client?: SupabaseClient,
  options?: LicenseLookupOptions
): Promise<LicenseSnapshot>;
export declare function cadastrarComSenha(
  email: string,
  password: string,
  client?: SupabaseClient,
  options?: LicenseLookupOptions
): Promise<SignUpWithPasswordResult>;
export declare function entrarComSenha(
  email: string,
  password: string,
  client?: SupabaseClient,
  options?: LicenseLookupOptions
): Promise<SignInWithPasswordResult>;
export declare function solicitarRedefinicaoSenha(
  email: string,
  client?: SupabaseClient
): Promise<PasswordResetResult>;
export declare function sair(
  client?: SupabaseClient,
  options?: LicenseLookupOptions
): Promise<{ ok: boolean }>;
