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
  expires_at?: string | null;
  license_id?: string | null;
  serial_code?: string | null;
  active_devices?: string[];
  max_devices?: number;
  activated_via_serial?: boolean;
  cached_at?: string;
  source?: LicenseSource;
}

export interface PlusDevicesSummary {
  activeCount: number;
  maxDevices: number;
  remainingSlots: number;
  isCurrentDeviceActive: boolean;
  activeDevices: string[];
  label: string;
}

export interface ActivatePlusSerialResult {
  ok: boolean;
  alreadyActive?: boolean;
  reason?:
    | 'invalid_format'
    | 'offline'
    | 'not_found'
    | 'inactive'
    | 'not_plus'
    | 'limit_reached'
    | 'update_failed'
    | 'network_error';
  error?: string;
  licenca?: LicenseSnapshot;
  resumo?: PlusDevicesSummary;
}

export interface LicenseDeviceRecord {
  id: string;
  device_id: string;
  device_name: string;
  last_seen_at: string | null;
  is_current: boolean;
}

export interface DeviceRegistrationStatus {
  allowed: boolean;
  reason: 'ok' | 'device_limit_reached' | 'offline_fallback' | 'rpc_fallback' | string;
  tier: LicenseTier | null;
  used_slots: number | null;
  max_slots: number | null;
  device_id: string;
  device_name: string;
  offlineFallback?: boolean;
  error?: string;
}

export interface LicenseLookupOptions {
  storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
  isOnline?: boolean;
  forceRefresh?: boolean;
  userAgent?: string;
  deviceName?: string;
}

export interface SignUpWithPasswordResult {
  precisaConfirmarEmail: boolean;
  user: User | null;
  session?: Session | null;
  licenca: LicenseSnapshot | null;
  deviceStatus?: DeviceRegistrationStatus | null;
}

export interface SignInWithPasswordResult {
  user: User | null;
  session: Session | null;
  licenca: LicenseSnapshot;
  deviceStatus: DeviceRegistrationStatus;
}

export interface PasswordResetResult {
  ok: boolean;
  message: string;
}

export declare const LICENSE_CACHE_KEY: string;
export declare const DEVICE_ID_STORAGE_KEY: string;
export declare const MAX_PLUS_DEVICES: number;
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
export declare function obterOuGerarDeviceId(
  storageOverride?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
): string;
export declare function detectarNomeAmigavelDispositivo(userAgentOverride?: string): string;
export declare function formatarContadorDispositivos(
  tier: LicenseTier | string | null | undefined,
  usedSlots: number | null | undefined,
  maxSlots?: number | null | undefined
): string;
export declare function sanitizeDeviceName(
  rawName: string | null | undefined,
  fallback?: string
): string;
export declare function normalizarCodigoSerie(rawCode: string | null | undefined): string;
export declare function validarFormatoCodigoSerie(rawCode: string | null | undefined): {
  valid: boolean;
  code: string;
  error: string | null;
};
export declare function derivarCodigoSeriePlus(seed: string | null | undefined): string | null;
export declare function normalizarListaDispositivos(
  rawDevices: unknown,
  legacyRow?: Record<string, unknown> | null
): string[];
export declare function obterResumoDispositivosPlus(
  licenca: Partial<LicenseSnapshot> | null | undefined,
  currentDeviceId?: string | null
): PlusDevicesSummary;
export declare function escapePostgrestIlike(value: string | null | undefined): string;
export declare function isLicenseExpired(
  expiresAt: string | number | null | undefined,
  nowMs?: number
): boolean;
export declare function selectBestLicenseRow<T extends Record<string, unknown>>(
  rows: T[] | null | undefined,
  userId: string | null | undefined,
  normalizedUserEmail: string | null | undefined,
  nowMs?: number
): T | null;
export declare function normalizeLicenseRecord(
  row: {
    id?: string | null;
    user_id?: string | null;
    license_id?: string | null;
    tier?: string | null;
    plan?: string | null;
    status?: string | null;
    email?: string | null;
    upgraded_at?: string | null;
    expires_at?: string | null;
    serial_code?: string | null;
    license_key?: string | null;
    active_devices?: unknown;
    activated_via_serial?: boolean;
    phone_device_id?: string | null;
    tablet_device_id?: string | null;
    desktop_device_id?: string | null;
  } | null | undefined,
  nowMs?: number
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
export declare function ativarCodigoSeriePlus(
  rawSerialCode: string,
  client?: SupabaseClient,
  options?: LicenseLookupOptions
): Promise<ActivatePlusSerialResult>;
export declare function cadastrarComSenha(
  email: string,
  password: string,
  client?: SupabaseClient,
  options?: LicenseLookupOptions
): Promise<SignUpWithPasswordResult>;
export declare function reenviarEmailConfirmacao(
  email: string,
  client?: SupabaseClient
): Promise<PasswordResetResult>;
export declare function entrarComSenha(
  email: string,
  password: string,
  client?: SupabaseClient,
  options?: LicenseLookupOptions
): Promise<SignInWithPasswordResult>;
export declare function registrarDispositivoAtual(
  client?: SupabaseClient,
  options?: LicenseLookupOptions
): Promise<DeviceRegistrationStatus>;
export declare function listarMeusDispositivos(
  client?: SupabaseClient,
  options?: LicenseLookupOptions
): Promise<LicenseDeviceRecord[]>;
export declare function removerDispositivoUsuario(
  deviceRowId: string,
  client?: SupabaseClient
): Promise<{ ok: boolean; data?: unknown }>;
export declare function solicitarRedefinicaoSenha(
  email: string,
  client?: SupabaseClient
): Promise<PasswordResetResult>;
export declare function sair(
  client?: SupabaseClient,
  options?: LicenseLookupOptions
): Promise<{ ok: boolean }>;
export declare function excluirMinhaConta(
  client?: SupabaseClient,
  options?: LicenseLookupOptions
): Promise<void>;
