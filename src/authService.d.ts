import type { Session, SupabaseClient, User } from '@supabase/supabase-js';
import type { LicenseTier } from './config/features';

export type LicenseStatus = 'active' | 'suspended' | 'refunded' | 'inactive' | string;

export interface LicenseSnapshot {
  tier: LicenseTier;
  status: LicenseStatus;
  email: string | null;
  upgraded_at?: string | null;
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

export declare function obterLicencaAtual(client?: SupabaseClient): Promise<LicenseSnapshot>;
export declare function cadastrarComSenha(
  email: string,
  password: string,
  client?: SupabaseClient
): Promise<SignUpWithPasswordResult>;
export declare function entrarComSenha(
  email: string,
  password: string,
  client?: SupabaseClient
): Promise<SignInWithPasswordResult>;
export declare function solicitarRedefinicaoSenha(
  email: string,
  client?: SupabaseClient
): Promise<PasswordResetResult>;
export declare function sair(client?: SupabaseClient): Promise<{ ok: boolean }>;
