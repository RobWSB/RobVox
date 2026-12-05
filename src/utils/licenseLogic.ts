/**
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 *
 * Pure testable logic for:
 * - Automatic device platform classification (phone | tablet | desktop)
 * - Deterministic RVX-XXXX-XXXX Serial formatting from AndroidDevice ID or local ID
 * - Online 3-device permanent lock license evaluation (RVX-BAS-... / RVX-PLS-...)
 * - Offline Beta mathematical codes (RVX-B15-XXXX, RVX-B30-XXXX, RVX-VIP-XXXX, RVX-DEV-XXXX with sumASCII % 37 === 19)
 * - Cross-device cloud sync eligibility (<= 25 MB) & progress merge
 */

import { SERIAL_ALPHABET, isValidSerialNumber, normalizeSerialNumber } from '../services/deviceIdentity';
import type { BookRecord } from '../types/robvox';

export type DevicePlatformSlot = 'phone' | 'tablet' | 'desktop';
export type OnlineLicensePlan = 'basic' | 'plus';
export type OfflineBetaKind = '15d' | '30d' | 'vip' | 'dev';

export const MAX_CLOUD_PDF_BYTES = 25 * 1024 * 1024; // 25 MB exact cloud sync ceiling
export const OFFLINE_BETA_MODULO = 37;
export const OFFLINE_BETA_TARGET_REMAINDER = 19;
export const VIP_EXPIRES_AT_MS = Date.UTC(2099, 11, 31, 23, 59, 59);
export const ADMIN_GENERATOR_PIN = '2026';

export const SLOT_BINDING_CONFIRMATION_MESSAGE =
  'Esta licença vincula permanentemente 1 Celular, 1 Tablet e 1 Computador. Uma vez registrado, o aparelho não poderá ser substituído. Deseja vincular este dispositivo agora?';

const OFFLINE_CODE_ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const MS_PER_DAY = 86_400_000;

export interface LicenseRecordRow {
  id?: string;
  license_key: string;
  plan: OnlineLicensePlan;
  status?: string | null;
  phone_device_id: string | null;
  tablet_device_id: string | null;
  desktop_device_id: string | null;
  phone_device_name?: string | null;
  tablet_device_name?: string | null;
  desktop_device_name?: string | null;
  created_at?: string | null;
}

export interface ActiveOnlineLicenseState {
  licenseKey: string;
  plan: OnlineLicensePlan;
  boundPlatform: DevicePlatformSlot;
  deviceId: string;
  activatedAt: number;
  lastSyncedAt: number;
  slots: {
    phone_device_id: string | null;
    tablet_device_id: string | null;
    desktop_device_id: string | null;
    phone_device_name?: string | null;
    tablet_device_name?: string | null;
    desktop_device_name?: string | null;
  };
}

export interface LicenseSlotViewItem {
  platform: DevicePlatformSlot;
  label: string;
  deviceId: string | null;
  deviceName: string | null;
  status: 'active-here' | 'linked-other' | 'available';
  statusLabel: string;
}

export interface RemoteUserLibraryRow {
  license_key: string;
  book_id: string;
  title?: string | null;
  original_file_name?: string | null;
  file_size_bytes?: number | null;
  total_pages?: number | null;
  current_page: number;
  progress_percent: number;
  is_favorite: boolean;
  storage_path?: string | null;
  updated_at: string;
}

/**
 * Automatically classifies the current device into one of the 3 permanent license slots:
 * - 'phone': Android with smallest screen side < 600px
 * - 'tablet': Android with smallest screen side >= 600px
 * - 'desktop': Computer browser (Windows, macOS, Linux, or non-Android desktop)
 */
export function classifyDevicePlatform(input: {
  userAgent: string;
  screenWidth: number;
  screenHeight: number;
  hasAndroidBridge?: boolean;
}): DevicePlatformSlot {
  const ua = input.userAgent || '';
  const isAndroid = Boolean(input.hasAndroidBridge) || /Android/i.test(ua);
  if (isAndroid) {
    const smallestSide = Math.min(
      Math.max(0, input.screenWidth || 0),
      Math.max(0, input.screenHeight || 0)
    );
    return smallestSide > 0 && smallestSide < 600 ? 'phone' : 'tablet';
  }
  return 'desktop';
}

export function getPlatformSlotLabel(platform: DevicePlatformSlot): string {
  switch (platform) {
    case 'phone':
      return 'Celular';
    case 'tablet':
      return 'Tablet';
    case 'desktop':
      return 'Computador';
  }
}

export function getPlatformSlotColumn(
  platform: DevicePlatformSlot
): 'phone_device_id' | 'tablet_device_id' | 'desktop_device_id' {
  switch (platform) {
    case 'phone':
      return 'phone_device_id';
    case 'tablet':
      return 'tablet_device_id';
    case 'desktop':
      return 'desktop_device_id';
  }
}

export function getPlatformNameColumn(
  platform: DevicePlatformSlot
): 'phone_device_name' | 'tablet_device_name' | 'desktop_device_name' {
  switch (platform) {
    case 'phone':
      return 'phone_device_name';
    case 'tablet':
      return 'tablet_device_name';
    case 'desktop':
      return 'desktop_device_name';
  }
}

/**
 * Formats any raw device identifier (e.g. Android ANDROID_ID or UUID) deterministically
 * into a crisp, readable RobVox Serial (`RVX-XXXX-XXXX`).
 */
export function formatDeviceSerialFromRawId(rawId: string): string {
  const trimmed = (rawId || '').trim().toUpperCase();
  if (isValidSerialNumber(trimmed)) {
    return trimmed;
  }

  // Deterministic 2x32-bit FNV-1a mixing to produce 8 unambiguous characters from SERIAL_ALPHABET
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  const seed = trimmed || 'ROBVOX-DEFAULT-DEVICE';
  for (let i = 0; i < seed.length; i += 1) {
    const code = seed.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= (code + i * 31) & 0xff;
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }

  const chars: string[] = [];
  const alphaLen = SERIAL_ALPHABET.length;
  for (let i = 0; i < 8; i += 1) {
    const mixed = i < 4 ? (h1 >>> (i * 7)) ^ (h2 >>> (i * 3)) : (h2 >>> ((i - 4) * 7)) ^ (h1 >>> (i * 2));
    chars.push(SERIAL_ALPHABET[(mixed >>> 0) % alphaLen]);
  }
  return `RVX-${chars.slice(0, 4).join('')}-${chars.slice(4, 8).join('')}`;
}

export function normalizeActivationCode(raw: string): string {
  return (raw || '').trim().toUpperCase().replace(/\s+/g, '');
}

export type ActivationCodeKind =
  | 'online-basic'
  | 'online-plus'
  | 'offline-beta-15'
  | 'offline-beta-30'
  | 'offline-beta-vip'
  | 'offline-beta-dev'
  | 'legacy-hmac-beta'
  | 'unknown';

export function detectActivationCodeKind(rawCode: string): ActivationCodeKind {
  const code = normalizeActivationCode(rawCode);
  if (/^RVX-BAS-[A-Z0-9]{4}(?:-[A-Z0-9]{4})?$/.test(code)) return 'online-basic';
  if (/^RVX-PLS-[A-Z0-9]{4}(?:-[A-Z0-9]{4})?$/.test(code)) return 'online-plus';
  if (/^RVX-B15-[A-Z0-9]{4}$/.test(code)) return 'offline-beta-15';
  if (/^RVX-B30-[A-Z0-9]{4}$/.test(code)) return 'offline-beta-30';
  if (/^RVX-VIP-[A-Z0-9]{4}$/.test(code)) return 'offline-beta-vip';
  if (/^RVX-DEV-[A-Z0-9]{4}$/.test(code)) return 'offline-beta-dev';
  if (/^RVXB-/.test(code)) return 'legacy-hmac-beta';
  return 'unknown';
}

export function computeAsciiSum(input: string): number {
  let sum = 0;
  for (let i = 0; i < input.length; i += 1) {
    sum += input.charCodeAt(i);
  }
  return sum;
}

function findChecksumCharForPrefix(prefixWithThreeChars: string): string | null {
  const baseSum = computeAsciiSum(prefixWithThreeChars);
  for (let i = 0; i < OFFLINE_CODE_ALPHABET.length; i += 1) {
    const ch = OFFLINE_CODE_ALPHABET[i];
    if ((baseSum + ch.charCodeAt(0)) % OFFLINE_BETA_MODULO === OFFLINE_BETA_TARGET_REMAINDER) {
      return ch;
    }
  }
  return null;
}

/**
 * Deterministically computes the device-bound `RVX-DEV-XXXX` code for a given device Serial
 * so it is mathematically tied to that exact device AND satisfies `sumASCII % 37 === 19`.
 */
export function generateDeviceLockedBetaCode(deviceSerial: string): string {
  const normalizedSerial = normalizeSerialNumber(deviceSerial) || formatDeviceSerialFromRawId(deviceSerial);
  let hash = 0x811c9dc5;
  const input = `ROBVOX-DEV-LOCK::${normalizedSerial}`;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }

  const len = OFFLINE_CODE_ALPHABET.length;
  const c0 = OFFLINE_CODE_ALPHABET[hash % len];
  const c1 = OFFLINE_CODE_ALPHABET[(hash >>> 6) % len];
  let idx2 = (hash >>> 12) % len;

  for (let attempt = 0; attempt < len; attempt += 1) {
    const c2 = OFFLINE_CODE_ALPHABET[(idx2 + attempt) % len];
    const prefix = `RVX-DEV-${c0}${c1}${c2}`;
    const c3 = findChecksumCharForPrefix(prefix);
    if (c3) {
      return `${prefix}${c3}`;
    }
  }
  return `RVX-DEV-A1B9`;
}

function pickRandomBytes(count: number, provider?: (len: number) => Uint8Array): Uint8Array {
  if (provider) return provider(count);
  const bytes = new Uint8Array(count);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < count; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return bytes;
}

/**
 * Generates an offline mathematical Beta code:
 * - '15d' -> RVX-B15-XXXX (sumASCII % 37 === 19)
 * - '30d' -> RVX-B30-XXXX (sumASCII % 37 === 19)
 * - 'vip' -> RVX-VIP-XXXX (sumASCII % 37 === 19)
 * - 'dev' -> RVX-DEV-XXXX (bound to targetSerial AND sumASCII % 37 === 19)
 */
export function generateOfflineBetaCode(
  kind: OfflineBetaKind,
  targetSerial?: string,
  randomBytesProvider?: (len: number) => Uint8Array
): string {
  if (kind === 'dev') {
    return generateDeviceLockedBetaCode(targetSerial || 'RVX-0000-0000');
  }

  const tag = kind === '15d' ? 'B15' : kind === '30d' ? 'B30' : 'VIP';
  const bytes = pickRandomBytes(4, randomBytesProvider);
  const len = OFFLINE_CODE_ALPHABET.length;
  const c0 = OFFLINE_CODE_ALPHABET[bytes[0] % len];
  const c1 = OFFLINE_CODE_ALPHABET[bytes[1] % len];
  const baseIdx2 = bytes[2] % len;

  for (let attempt = 0; attempt < len; attempt += 1) {
    const c2 = OFFLINE_CODE_ALPHABET[(baseIdx2 + attempt) % len];
    const prefix = `RVX-${tag}-${c0}${c1}${c2}`;
    const c3 = findChecksumCharForPrefix(prefix);
    if (c3) {
      return `${prefix}${c3}`;
    }
  }

  return `RVX-${tag}-0000`;
}

export interface OfflineBetaValidationResult {
  valid: boolean;
  reason?: 'invalid-format' | 'invalid-checksum' | 'wrong-device';
  kind?: OfflineBetaKind;
  durationDays?: number | null; // null = permanent VIP / DEV
  expiresAt?: number;
  label?: string;
}

/**
 * Validates offline mathematical Beta codes (`RVX-B15-XXXX`, `RVX-B30-XXXX`, `RVX-VIP-XXXX`, `RVX-DEV-XXXX`)
 * completely offline with zero network dependency.
 */
export function validateOfflineBetaCode(
  rawCode: string,
  localDeviceSerial: string,
  nowMs = Date.now()
): OfflineBetaValidationResult {
  const code = normalizeActivationCode(rawCode);
  const kind = detectActivationCodeKind(code);

  if (
    kind !== 'offline-beta-15' &&
    kind !== 'offline-beta-30' &&
    kind !== 'offline-beta-vip' &&
    kind !== 'offline-beta-dev'
  ) {
    return { valid: false, reason: 'invalid-format' };
  }

  if (computeAsciiSum(code) % OFFLINE_BETA_MODULO !== OFFLINE_BETA_TARGET_REMAINDER) {
    return { valid: false, reason: 'invalid-checksum' };
  }

  if (kind === 'offline-beta-dev') {
    const expectedDevCode = generateDeviceLockedBetaCode(localDeviceSerial);
    if (code !== expectedDevCode) {
      return { valid: false, reason: 'wrong-device' };
    }
    return {
      valid: true,
      kind: 'dev',
      durationDays: null,
      expiresAt: VIP_EXPIRES_AT_MS,
      label: 'Beta Dispositivo (Plus)',
    };
  }

  if (kind === 'offline-beta-15') {
    return {
      valid: true,
      kind: '15d',
      durationDays: 15,
      expiresAt: nowMs + 15 * MS_PER_DAY,
      label: 'Beta 15 dias (Plus)',
    };
  }

  if (kind === 'offline-beta-30') {
    return {
      valid: true,
      kind: '30d',
      durationDays: 30,
      expiresAt: nowMs + 30 * MS_PER_DAY,
      label: 'Beta 30 dias (Plus)',
    };
  }

  return {
    valid: true,
    kind: 'vip',
    durationDays: null,
    expiresAt: VIP_EXPIRES_AT_MS,
    label: 'Beta VIP Permanente (Plus)',
  };
}

/**
 * Generates an online Supabase license key (`RVX-BAS-XXXX-XXXX` or `RVX-PLS-XXXX-XXXX`).
 */
export function generateOnlineLicenseKey(
  plan: OnlineLicensePlan,
  randomBytesProvider?: (len: number) => Uint8Array
): string {
  const prefix = plan === 'plus' ? 'RVX-PLS' : 'RVX-BAS';
  const bytes = pickRandomBytes(8, randomBytesProvider);
  const chars: string[] = [];
  for (let i = 0; i < 8; i += 1) {
    chars.push(SERIAL_ALPHABET[bytes[i] % SERIAL_ALPHABET.length]);
  }
  return `${prefix}-${chars.slice(0, 4).join('')}-${chars.slice(4, 8).join('')}`;
}

export type LicenseSlotEvaluation =
  | { status: 'inactive'; message: string }
  | { status: 'already-bound-here'; platform: DevicePlatformSlot }
  | { status: 'available-needs-confirm'; platform: DevicePlatformSlot; confirmationMessage: string }
  | { status: 'occupied-by-other'; platform: DevicePlatformSlot; message: string };

/**
 * Evaluates whether the current device can activate a Supabase 3-device permanent lock license.
 */
export function evaluateLicenseSlot(
  row: LicenseRecordRow,
  platform: DevicePlatformSlot,
  currentDeviceId: string
): LicenseSlotEvaluation {
  const normalizedStatus = (row.status ?? 'active').toLowerCase().trim();
  if (normalizedStatus === 'revoked' || normalizedStatus === 'inactive' || normalizedStatus === 'blocked') {
    return {
      status: 'inactive',
      message: 'Esta licença foi desativada ou revogada.',
    };
  }

  const col = getPlatformSlotColumn(platform);
  const existingDeviceId = row[col];
  const slotLabel = getPlatformSlotLabel(platform);

  if (existingDeviceId && existingDeviceId === currentDeviceId) {
    return { status: 'already-bound-here', platform };
  }

  if (existingDeviceId && existingDeviceId !== currentDeviceId) {
    return {
      status: 'occupied-by-other',
      platform,
      message: `A vaga permanente de ${slotLabel} desta licença já está vinculada a outro aparelho e não pode ser substituída.`,
    };
  }

  return {
    status: 'available-needs-confirm',
    platform,
    confirmationMessage: SLOT_BINDING_CONFIRMATION_MESSAGE,
  };
}

/**
 * Builds the 3-slot visual status list ("Dispositivos Vinculados à Licença") for Profile UI.
 */
export function buildLicenseSlotsViewModel(
  slots: ActiveOnlineLicenseState['slots'] | null | undefined,
  currentPlatform: DevicePlatformSlot,
  currentDeviceId: string
): LicenseSlotViewItem[] {
  const platforms: DevicePlatformSlot[] = ['phone', 'tablet', 'desktop'];
  return platforms.map((plat) => {
    const col = getPlatformSlotColumn(plat);
    const nameCol = getPlatformNameColumn(plat);
    const deviceId = slots?.[col] ?? null;
    const deviceName = slots?.[nameCol] ?? null;
    const isActiveHere = Boolean(deviceId && deviceId === currentDeviceId && plat === currentPlatform);
    const isLinkedOther = Boolean(deviceId && !isActiveHere);

    return {
      platform: plat,
      label: getPlatformSlotLabel(plat),
      deviceId,
      deviceName,
      status: isActiveHere ? 'active-here' : isLinkedOther ? 'linked-other' : 'available',
      statusLabel: isActiveHere
        ? 'Ativo neste aparelho'
        : isLinkedOther
          ? 'Vinculado'
          : 'Disponível',
    };
  });
}

/**
 * Cloud sync size gate: strictly <= 25 MB uploads to `robvox-pdfs`; > 25 MB stays local-only.
 */
export function isBookEligibleForCloudSync(fileSizeBytes: number): boolean {
  return Number.isFinite(fileSizeBytes) && fileSizeBytes > 0 && fileSizeBytes <= MAX_CLOUD_PDF_BYTES;
}

export function isBookLocalOnlyDueToSize(fileSizeBytes: number): boolean {
  return Number.isFinite(fileSizeBytes) && fileSizeBytes > MAX_CLOUD_PDF_BYTES;
}

/**
 * Sanitizes storage path segments strictly to `[A-Za-z0-9_-]` to prevent traversal or malformed keys.
 */
export function sanitizeStoragePathSegment(value: string): string {
  return (value || '').replace(/[^A-Za-z0-9_-]/g, '');
}

export function buildCloudPdfStoragePath(licenseKey: string, bookId: string): string {
  const safeLicense = sanitizeStoragePathSegment(licenseKey);
  const safeBookId = sanitizeStoragePathSegment(bookId);
  if (!safeLicense || !safeBookId) {
    throw new Error('Identificador inválido para caminho de sincronização.');
  }
  return `${safeLicense}/${safeBookId}.pdf`;
}

/**
 * Merges remote Supabase `user_library` progress into a local `BookRecord` when the remote timestamp is newer.
 */
export function mergeRemoteBookProgress(
  local: BookRecord,
  remote: RemoteUserLibraryRow
): { changed: boolean; merged: BookRecord } {
  const remoteUpdatedMs = Date.parse(remote.updated_at || '');
  const localUpdatedMs = Math.max(local.lastReadAt ?? 0, local.addedAt ?? 0);

  if (!Number.isFinite(remoteUpdatedMs) || remoteUpdatedMs <= localUpdatedMs) {
    return { changed: false, merged: local };
  }

  const safePage = Math.max(1, Math.min(local.totalPages || remote.total_pages || 1, remote.current_page || 1));
  const safePercent = Math.max(0, Math.min(100, Math.round(remote.progress_percent ?? local.progressPercent)));
  const safeFavorite = Boolean(remote.is_favorite);

  const changed =
    safePage !== local.currentPage ||
    safePercent !== local.progressPercent ||
    safeFavorite !== local.isFavorite;

  if (!changed) {
    return { changed: false, merged: local };
  }

  return {
    changed: true,
    merged: {
      ...local,
      currentPage: safePage,
      progressPercent: safePercent,
      isFavorite: safeFavorite,
      lastReadAt: remoteUpdatedMs,
    },
  };
}
