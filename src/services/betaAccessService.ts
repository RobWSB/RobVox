/**
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 *
 * Device-Bound Beta Tester Access Service:
 * - Local Web Crypto HMAC-SHA256 generator & validator
 * - Generates human-readable Beta Keys (`RVXB-XXXX-XXXX-XXXX-XXXX`) mathematically bound to:
 *   1) Exact device serial number (`RVX-XXXX-XXXX`)
 *   2) Expiration date (epoch day encoded inside payload)
 *   3) Plus-level test tier flag
 * - Anti-sharing lock: keys issued for one serial fail cleanly on any other device.
 */

import { isValidSerialNumber, normalizeSerialNumber } from './deviceIdentity';

// Crockford-like base32 alphabet (32 chars, no 0/O/1/I/L ambiguity)
const KEY_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789C'.slice(0, 32);
// Exact 32 unambiguous characters (24 letters + 8 digits):
// A B C D E F G H J K M N P Q R S T U V W X Y Z (23) -> add '0' excluded; use exact 32-char Crockford Base32!
const BASE32_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

export const BETA_DURATION_OPTIONS = [7, 15, 30, 60, 90] as const;
export type BetaDurationDays = (typeof BETA_DURATION_OPTIONS)[number];

export const BETA_KEY_PREFIX = 'RVXB';

// Epoch reference: 2026-01-01T00:00:00Z (days fit in 15 bits = ~89 years)
const EPOCH_BASE_MS = Date.UTC(2026, 0, 1);
const MS_PER_DAY = 86_400_000;

// Deterministic local HMAC signing domain secret bound to RobVox authorship
// (Non-secret local verification key for offline Beta key binding; never exposes owner password)
const BETA_HMAC_DOMAIN_SEED =
  'RobVox::BetaAccess::v1::RobertWagnerSantosBarbosa::Dezembro2026::PlusTier';

export interface ActiveBetaAccessRecord {
  betaKey: string;
  serialNumber: string;
  tier: 'plus';
  activatedAt: number;
  expiresAt: number;
}

export interface GeneratedBetaKeyHistoryEntry {
  id: string;
  betaKey: string;
  targetSerial: string;
  testerLabel: string;
  durationDays: number;
  createdAt: number;
  expiresAt: number;
}

export type BetaKeyValidationStatus =
  | 'valid'
  | 'invalid-format'
  | 'wrong-device'
  | 'expired'
  | 'invalid-signature';

export interface BetaKeyValidationResult {
  valid: boolean;
  status: BetaKeyValidationStatus;
  expiresAt?: number;
  tier?: 'plus';
}

function encodeBase32(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (let i = 0; i < bytes.length; i += 1) {
    value = (value << 8) | bytes[i];
    bits += 8;
    while (bits >= 5) {
      out += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    out += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return out;
}

function decodeBase32(str: string, expectedBytes: number): Uint8Array | null {
  let bits = 0;
  let value = 0;
  const out: number[] = [];

  for (let i = 0; i < str.length; i += 1) {
    const idx = BASE32_ALPHABET.indexOf(str[i]);
    if (idx === -1) return null;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }

  if (out.length < expectedBytes) return null;
  return new Uint8Array(out.slice(0, expectedBytes));
}

async function importBetaHmacKey(): Promise<CryptoKey> {
  const keyBytes = new TextEncoder().encode(BETA_HMAC_DOMAIN_SEED);
  return crypto.subtle.importKey(
    'raw',
    keyBytes,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
}

async function computeBetaMac(
  serialNumber: string,
  expiryDay: number,
  tierByte: number,
  nonceByte: number
): Promise<Uint8Array> {
  const key = await importBetaHmacKey();
  const message = `${BETA_KEY_PREFIX}|${serialNumber}|${expiryDay}|${tierByte}|${nonceByte}`;
  const sigBuf = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message));
  // Take 6 bytes (48 bits) of HMAC-SHA256 tag -> total payload = 10 bytes = 16 Base32 chars (4 groups of 4)
  return new Uint8Array(sigBuf).slice(0, 6);
}

async function computeSerialFingerprint(serialNumber: string): Promise<number> {
  const hashBuf = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(`RVX-SERIAL-FP::${serialNumber}`)
  );
  // 1-byte fingerprint lets validator tell "wrong-device" vs "invalid-signature" accurately
  return new Uint8Array(hashBuf)[0];
}

/**
 * Formats a user-entered Beta key (`RVXB-XXXX-XXXX-XXXX-XXXX`).
 */
export function normalizeBetaKey(raw: string): string {
  const cleaned = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const withoutPrefix = cleaned.startsWith(BETA_KEY_PREFIX)
    ? cleaned.slice(BETA_KEY_PREFIX.length)
    : cleaned;
  const body = withoutPrefix.slice(0, 16);
  if (!body) return '';
  const groups: string[] = [];
  for (let i = 0; i < body.length; i += 4) {
    groups.push(body.slice(i, i + 4));
  }
  return `${BETA_KEY_PREFIX}-${groups.join('-')}`;
}

/**
 * Generates a device-bound HMAC-SHA256 Beta Key (`RVXB-XXXX-XXXX-XXXX-XXXX`)
 * valid exclusively for `serialNumber` until `nowMs + durationDays`.
 */
export async function generateBetaKey(params: {
  serialNumber: string;
  durationDays: number;
  nowMs?: number;
}): Promise<{ betaKey: string; expiresAt: number; targetSerial: string }> {
  const normalizedSerial = normalizeSerialNumber(params.serialNumber);
  if (!isValidSerialNumber(normalizedSerial)) {
    throw new Error('Número de série inválido. Use o formato RVX-XXXX-XXXX.');
  }

  const days = Math.max(1, Math.min(365, Math.round(params.durationDays)));
  const now = params.nowMs ?? Date.now();
  // End-of-day UTC for predictable expiry date display
  const rawExpiryMs = now + days * MS_PER_DAY;
  const expiryDay = Math.max(1, Math.min(65535, Math.ceil((rawExpiryMs - EPOCH_BASE_MS) / MS_PER_DAY)));
  const expiresAt = EPOCH_BASE_MS + expiryDay * MS_PER_DAY - 1000;

  const tierByte = 0x02; // Plus test tier
  const nonceArr = new Uint8Array(1);
  crypto.getRandomValues(nonceArr);
  const nonceByte = nonceArr[0];
  const serialFp = await computeSerialFingerprint(normalizedSerial);
  const mac6 = await computeBetaMac(normalizedSerial, expiryDay, tierByte, nonceByte);

  // 10-byte binary envelope = 80 bits = exact 16 Base32 characters
  // [0..1]: expiryDay (uint16 BE)
  // [2]:    (tierByte & 0x0f) << 4 | (nonceByte & 0x0f) -> wait, keep full nonceByte + serialFp!
  // Let's pack cleanly:
  // [0..1]: expiryDay (uint16 BE)
  // [2]:    nonceByte (upper 6 bits random, lower 2 bits = tier id 0b10 = Plus)
  // [3]:    serialFp (1 byte SHA-256 fingerprint of target serial)
  // [4..9]: mac6 (6 bytes = 48-bit HMAC-SHA256 bound to serial + expiryDay + tier + nonce)
  const packedMeta = (nonceByte & 0xfc) | (tierByte & 0x03);
  const macFinal = await computeBetaMac(normalizedSerial, expiryDay, tierByte, packedMeta);

  const payload = new Uint8Array(10);
  payload[0] = (expiryDay >>> 8) & 0xff;
  payload[1] = expiryDay & 0xff;
  payload[2] = packedMeta;
  payload[3] = serialFp;
  payload.set(macFinal, 4);

  // Unused helper reference guard
  void KEY_ALPHABET;
  void mac6;

  const b32 = encodeBase32(payload).slice(0, 16);
  const betaKey = `${BETA_KEY_PREFIX}-${b32.slice(0, 4)}-${b32.slice(4, 8)}-${b32.slice(8, 12)}-${b32.slice(12, 16)}`;

  return {
    betaKey,
    expiresAt,
    targetSerial: normalizedSerial,
  };
}

/**
 * Validates a Beta Key strictly against this device's Serial Number and current time.
 */
export async function validateBetaKey(params: {
  key: string;
  deviceSerialNumber: string;
  nowMs?: number;
}): Promise<BetaKeyValidationResult> {
  const normalizedKey = normalizeBetaKey(params.key);
  const match = normalizedKey.match(/^RVXB-([0-9A-Z]{4})-([0-9A-Z]{4})-([0-9A-Z]{4})-([0-9A-Z]{4})$/);
  if (!match) {
    return { valid: false, status: 'invalid-format' };
  }

  const b32 = `${match[1]}${match[2]}${match[3]}${match[4]}`;
  const payload = decodeBase32(b32, 10);
  if (!payload) {
    return { valid: false, status: 'invalid-format' };
  }

  const expiryDay = (payload[0] << 8) | payload[1];
  const packedMeta = payload[2];
  const tierByte = packedMeta & 0x03;
  const embeddedSerialFp = payload[3];
  const providedMac = payload.slice(4, 10);

  if (tierByte !== 0x02 || expiryDay === 0) {
    return { valid: false, status: 'invalid-signature' };
  }

  const normalizedDeviceSerial = normalizeSerialNumber(params.deviceSerialNumber);
  if (!isValidSerialNumber(normalizedDeviceSerial)) {
    return { valid: false, status: 'wrong-device' };
  }

  const expectedMac = await computeBetaMac(normalizedDeviceSerial, expiryDay, tierByte, packedMeta);
  let macDiff = 0;
  for (let i = 0; i < 6; i += 1) {
    macDiff |= expectedMac[i] ^ providedMac[i];
  }

  if (macDiff !== 0) {
    const deviceFp = await computeSerialFingerprint(normalizedDeviceSerial);
    if (deviceFp !== embeddedSerialFp) {
      return { valid: false, status: 'wrong-device' };
    }
    return { valid: false, status: 'invalid-signature' };
  }

  const expiresAt = EPOCH_BASE_MS + expiryDay * MS_PER_DAY - 1000;
  const now = params.nowMs ?? Date.now();
  if (now > expiresAt) {
    return { valid: false, status: 'expired', expiresAt };
  }

  return {
    valid: true,
    status: 'valid',
    expiresAt,
    tier: 'plus',
  };
}

export function isBetaAccessActive(
  record: ActiveBetaAccessRecord | null | undefined,
  deviceSerialNumber: string,
  nowMs = Date.now()
): boolean {
  if (!record) return false;
  if (record.serialNumber !== normalizeSerialNumber(deviceSerialNumber)) return false;
  return nowMs <= record.expiresAt;
}

export function formatShortDate(timestampMs: number, locale = 'pt-BR'): string {
  try {
    return new Intl.DateTimeFormat(locale, {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(new Date(timestampMs));
  } catch {
    const d = new Date(timestampMs);
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    return `${dd}/${mm}/${d.getFullYear()}`;
  }
}
