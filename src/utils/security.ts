export const PDF_MAGIC_BYTES = [0x25, 0x50, 0x44, 0x46, 0x2d] as const; // %PDF-

export const MIN_MAX_SIZE_MB = 5;
export const MAX_MAX_SIZE_MB = 250;

/**
 * Strictly validates that the binary header starts with "%PDF-" magic bytes.
 * Rejects polyglot or renamed non-PDF files.
 */
export function validatePdfMagicBytes(bytes: Uint8Array): boolean {
  if (!bytes || bytes.length < PDF_MAGIC_BYTES.length) {
    return false;
  }
  for (let i = 0; i < PDF_MAGIC_BYTES.length; i += 1) {
    if (bytes[i] !== PDF_MAGIC_BYTES[i]) {
      return false;
    }
  }
  return true;
}

/**
 * Validates file size against the configurable maximum limit in MB.
 */
export function validatePdfFileSize(
  sizeBytes: number,
  maxSizeMb: number
): { valid: boolean; reason?: string } {
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
    return { valid: false, reason: 'O arquivo está vazio ou corrompido.' };
  }
  const safeLimitMb = clampMaxSizeMb(maxSizeMb);
  const maxBytes = safeLimitMb * 1024 * 1024;
  if (sizeBytes > maxBytes) {
    const actualMb = (sizeBytes / (1024 * 1024)).toFixed(1);
    return {
      valid: false,
      reason: `Arquivo muito grande (${actualMb} MB). O limite configurado é ${safeLimitMb} MB.`,
    };
  }
  return { valid: true };
}

export function clampMaxSizeMb(value: number): number {
  if (!Number.isFinite(value)) return 50;
  return Math.min(MAX_MAX_SIZE_MB, Math.max(MIN_MAX_SIZE_MB, Math.round(value)));
}

/**
 * Sanitizes an untrusted filename to remove path traversal sequences,
 * control characters, HTML delimiters, and excessive whitespace.
 */
export function sanitizeFileName(rawName: string): string {
  const withoutPaths = String(rawName ?? '')
    .replace(/\0/g, '')
    .replace(/^.*[\\/]/, '')
    .replace(/\.\.+/g, '.');

  const cleaned = withoutPaths
    .replace(/[\u0000-\u001F\u007F-\u009F]/g, '')
    .replace(/[<>:"/\\|?*]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned || cleaned === '.' || cleaned === '.pdf') {
    return 'documento.pdf';
  }

  const trimmed = cleaned.slice(0, 160);
  return trimmed.toLowerCase().endsWith('.pdf') ? trimmed : `${trimmed}.pdf`;
}

/**
 * Produces a clean human-readable document title from a raw filename.
 */
export function extractSafeTitle(rawName: string): string {
  const safeFile = sanitizeFileName(rawName);
  const withoutExt = safeFile.replace(/\.pdf$/i, '');
  const readable = withoutExt.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  return readable.slice(0, 120) || 'Documento sem título';
}

/**
 * Sanitizes user-edited titles, folder names, or tags as plain text.
 */
export function sanitizePlainLabel(raw: string, maxLength = 60): string {
  return String(raw ?? '')
    .replace(/[\u0000-\u001F\u007F-\u009F]/g, '')
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

export function parseTagsInput(raw: string): string[] {
  const parts = String(raw ?? '')
    .split(',')
    .map((item) => sanitizePlainLabel(item, 28))
    .filter((item) => item.length > 0);
  return Array.from(new Set(parts)).slice(0, 8);
}

export type ExternalUrlValidation =
  | { valid: true; href: string; hostname: string }
  | { valid: false; reason: string };

/**
 * Strictly allows only HTTPS external URLs without embedded credentials.
 * Blocks http:, javascript:, data:, file:, mailto:, and malformed URLs.
 */
export function validateExternalHttpsUrl(rawUrl: string): ExternalUrlValidation {
  const trimmed = String(rawUrl ?? '').trim();
  if (!trimmed) {
    return { valid: false, reason: 'O link está vazio.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, reason: 'Endereço de link inválido ou malformado.' };
  }

  if (parsed.protocol !== 'https:') {
    return {
      valid: false,
      reason: `Protocolo bloqueado por segurança (${parsed.protocol}). Apenas links https:// são permitidos.`,
    };
  }

  if (parsed.username || parsed.password) {
    return {
      valid: false,
      reason: 'Links com credenciais embutidas na URL são bloqueados por segurança.',
    };
  }

  if (!parsed.hostname || parsed.hostname.length > 253) {
    return { valid: false, reason: 'Domínio de destino inválido.' };
  }

  return {
    valid: true,
    href: parsed.href,
    hostname: parsed.hostname,
  };
}

/**
 * Validates a user-configured Level 3 translation API endpoint:
 * strictly requires https:// and blocks loopback, link-local, and private network addresses.
 */
export function validateTranslationEndpointUrl(rawUrl: string): ExternalUrlValidation {
  const baseCheck = validateExternalHttpsUrl(rawUrl);
  if (!baseCheck.valid) return baseCheck;

  const host = baseCheck.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  const isBlockedPrivate =
    host === 'localhost' ||
    host.endsWith('.local') ||
    host === '::1' ||
    host === '0.0.0.0' ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host);

  if (isBlockedPrivate) {
    return {
      valid: false,
      reason: 'Endereços locais ou redes privadas são bloqueados por segurança.',
    };
  }

  return baseCheck;
}

/**
 * Computes a deterministic SHA-256 hex digest of an ArrayBuffer locally in the browser
 * (used to key cached PDF translations in IndexedDB).
 */
export async function computeSha256Hex(buffer: ArrayBuffer): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle?.digest) {
    const digest = await crypto.subtle.digest('SHA-256', buffer);
    const bytes = new Uint8Array(digest);
    let hex = '';
    for (let i = 0; i < bytes.length; i += 1) {
      hex += bytes[i].toString(16).padStart(2, '0');
    }
    return hex;
  }

  // Deterministic lightweight fallback for non-secure test contexts
  const bytes = new Uint8Array(buffer);
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < bytes.length; i += 1) {
    h1 ^= bytes[i];
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= bytes[i] + (i & 0xff);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

