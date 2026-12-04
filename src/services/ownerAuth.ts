/**
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 *
 * Local Owner Authentication (PBKDF2-HMAC-SHA256 + random salt + 5-attempt 30s lockout).
 * Stored exclusively inside RobVox's encrypted IndexedDB vault — NEVER in plaintext or localStorage.
 */

import type { CommercialPlanId } from '../config/planConfig';

export const OWNER_MIN_PASSWORD_LENGTH = 6;
export const OWNER_MAX_FAILED_ATTEMPTS = 5;
export const OWNER_LOCKOUT_DURATION_MS = 30_000;
export const OWNER_PBKDF2_ITERATIONS = 100_000;
export const OWNER_SECRET_TAP_COUNT = 5;
export const OWNER_SECRET_TAP_WINDOW_MS = 3_000;

export interface OwnerAuthRecord {
  version: 1;
  saltBase64: string;
  passwordHashBase64: string;
  iterations: number;
  ownerModeEnabled: boolean;
  simulatedPlan: CommercialPlanId;
  configuredAt: number;
  failedAttempts: number;
  lockedUntilMs: number | null;
}

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(base64, 'base64'));
  }
  const binary = atob(base64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function getSubtleCrypto(): SubtleCrypto {
  const cryptoObj = globalThis.crypto;
  if (!cryptoObj?.subtle) {
    throw new Error('Criptografia local indisponível neste navegador.');
  }
  return cryptoObj.subtle;
}

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a[i] ^ b[i];
  }
  return diff === 0;
}

async function derivePasswordHashBytes(
  password: string,
  salt: Uint8Array,
  iterations: number
): Promise<Uint8Array> {
  const subtle = getSubtleCrypto();
  const encoder = new TextEncoder();
  const keyMaterial = await subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );

  const saltBuf = salt.buffer.slice(salt.byteOffset, salt.byteOffset + salt.byteLength) as ArrayBuffer;
  const derived = await subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: saltBuf,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    256
  );
  return new Uint8Array(derived);
}

export function validateNewOwnerPassword(
  password: string,
  confirmPassword: string
): { valid: boolean; errorCode: 'too-short' | 'mismatch' | null } {
  if (password.length < OWNER_MIN_PASSWORD_LENGTH) {
    return { valid: false, errorCode: 'too-short' };
  }
  if (password !== confirmPassword) {
    return { valid: false, errorCode: 'mismatch' };
  }
  return { valid: true, errorCode: null };
}

export function evaluateOwnerLockout(
  record: Pick<OwnerAuthRecord, 'failedAttempts' | 'lockedUntilMs'>,
  nowMs: number = Date.now()
): { isLocked: boolean; remainingSeconds: number } {
  if (record.lockedUntilMs && record.lockedUntilMs > nowMs) {
    return {
      isLocked: true,
      remainingSeconds: Math.max(1, Math.ceil((record.lockedUntilMs - nowMs) / 1000)),
    };
  }
  return { isLocked: false, remainingSeconds: 0 };
}

export function applyOwnerFailedAttempt(
  record: OwnerAuthRecord,
  nowMs: number = Date.now()
): { updated: OwnerAuthRecord; lockedNow: boolean; remainingAttempts: number } {
  const currentLock = evaluateOwnerLockout(record, nowMs);
  if (currentLock.isLocked) {
    return { updated: record, lockedNow: true, remainingAttempts: 0 };
  }

  // If a prior lockout expired, reset failed count cleanly before counting this failure
  const baseFailures =
    record.lockedUntilMs && record.lockedUntilMs <= nowMs ? 0 : record.failedAttempts;
  const nextFailures = baseFailures + 1;

  if (nextFailures >= OWNER_MAX_FAILED_ATTEMPTS) {
    return {
      updated: {
        ...record,
        failedAttempts: nextFailures,
        lockedUntilMs: nowMs + OWNER_LOCKOUT_DURATION_MS,
      },
      lockedNow: true,
      remainingAttempts: 0,
    };
  }

  return {
    updated: {
      ...record,
      failedAttempts: nextFailures,
      lockedUntilMs: null,
    },
    lockedNow: false,
    remainingAttempts: OWNER_MAX_FAILED_ATTEMPTS - nextFailures,
  };
}

export function clearOwnerFailedAttempts(record: OwnerAuthRecord): OwnerAuthRecord {
  return {
    ...record,
    failedAttempts: 0,
    lockedUntilMs: null,
  };
}

/**
 * Pure detector for 5 consecutive taps/clicks within ~3 seconds on the author name.
 */
export function recordSecretTapTimestamp(
  recentTimestamps: ReadonlyArray<number>,
  nowMs: number = Date.now(),
  requiredTaps: number = OWNER_SECRET_TAP_COUNT,
  windowMs: number = OWNER_SECRET_TAP_WINDOW_MS
): { triggered: boolean; nextTimestamps: number[] } {
  const pruned = recentTimestamps.filter((ts) => nowMs - ts <= windowMs);
  const next = [...pruned, nowMs];
  if (next.length >= requiredTaps) {
    return { triggered: true, nextTimestamps: [] };
  }
  return { triggered: false, nextTimestamps: next };
}

export async function createOwnerAuthRecord(
  password: string,
  nowMs: number = Date.now()
): Promise<OwnerAuthRecord> {
  const salt = new Uint8Array(16);
  globalThis.crypto.getRandomValues(salt);
  const hashBytes = await derivePasswordHashBytes(password, salt, OWNER_PBKDF2_ITERATIONS);

  return {
    version: 1,
    saltBase64: bytesToBase64(salt),
    passwordHashBase64: bytesToBase64(hashBytes),
    iterations: OWNER_PBKDF2_ITERATIONS,
    ownerModeEnabled: true,
    simulatedPlan: 'plus',
    configuredAt: nowMs,
    failedAttempts: 0,
    lockedUntilMs: null,
  };
}

export async function verifyOwnerPassword(
  password: string,
  record: OwnerAuthRecord
): Promise<boolean> {
  try {
    const salt = base64ToBytes(record.saltBase64);
    const expectedHash = base64ToBytes(record.passwordHashBase64);
    const actualHash = await derivePasswordHashBytes(
      password,
      salt,
      record.iterations || OWNER_PBKDF2_ITERATIONS
    );
    return constantTimeEqual(actualHash, expectedHash);
  } catch {
    return false;
  }
}

export async function updateOwnerPassword(
  currentPassword: string,
  newPassword: string,
  record: OwnerAuthRecord,
  nowMs: number = Date.now()
): Promise<{ ok: boolean; updatedRecord?: OwnerAuthRecord }> {
  const valid = await verifyOwnerPassword(currentPassword, record);
  if (!valid) {
    return { ok: false };
  }

  const salt = new Uint8Array(16);
  globalThis.crypto.getRandomValues(salt);
  const hashBytes = await derivePasswordHashBytes(newPassword, salt, OWNER_PBKDF2_ITERATIONS);

  return {
    ok: true,
    updatedRecord: {
      ...record,
      saltBase64: bytesToBase64(salt),
      passwordHashBase64: bytesToBase64(hashBytes),
      iterations: OWNER_PBKDF2_ITERATIONS,
      configuredAt: nowMs,
      failedAttempts: 0,
      lockedUntilMs: null,
    },
  };
}
