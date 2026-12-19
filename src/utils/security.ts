export const PDF_MAGIC_BYTES = [0x25, 0x50, 0x44, 0x46, 0x2d] as const; // %PDF-

export const ALLOWED_PDF_MIME_TYPES = new Set(['application/pdf', 'application/x-pdf']);
export const ALLOWED_IMAGE_EXTENSIONS = /\.(?:jpe?g|png|webp)$/i;
export const ALLOWED_BACKUP_MIME_TYPES = new Set([
  'application/json',
  'text/json',
  'text/plain',
]);
export const MAX_CAPTURE_IMAGE_BYTES = 15 * 1024 * 1024; // 15 MB ceiling for camera/gallery captures

export const MIN_MAX_SIZE_MB = 5;
export const MAX_MAX_SIZE_MB = 250;

/**
 * Validates that an uploaded PDF filename carries the `.pdf` extension.
 */
export function validatePdfExtension(
  rawFileName: string | undefined | null
): { valid: boolean; reason?: string } {
  const name = String(rawFileName ?? '').trim();
  if (!name || !/\.pdf$/i.test(name)) {
    return {
      valid: false,
      reason: 'Extensão não suportada — selecione um arquivo .pdf.',
    };
  }
  return { valid: true };
}

/**
 * Validates that an uploaded Study Capture image filename carries `.jpg`, `.jpeg`, `.png`, or `.webp`.
 */
export function validateImageExtension(
  rawFileName: string | undefined | null
): { valid: boolean; reason?: string } {
  const name = String(rawFileName ?? '').trim();
  if (!name || !ALLOWED_IMAGE_EXTENSIONS.test(name)) {
    return {
      valid: false,
      reason: 'Extensão não suportada — use apenas imagens .jpg, .jpeg, .png ou .webp.',
    };
  }
  return { valid: true };
}

/**
 * Validates extension, MIME type, and size bounds of a RobVox JSON backup file before reading text.
 */
export function validateBackupJsonMeta(params: {
  fileName: string | undefined | null;
  mimeType: string | undefined | null;
  sizeBytes: number;
  maxBytes: number;
}): { valid: boolean; reason?: string } {
  const name = String(params.fileName ?? '').trim();
  if (!name || !/\.json$/i.test(name)) {
    return {
      valid: false,
      reason: 'Extensão inválida — selecione um arquivo de backup .json.',
    };
  }
  const mime = String(params.mimeType ?? '').trim().toLowerCase();
  if (mime && !ALLOWED_BACKUP_MIME_TYPES.has(mime)) {
    return {
      valid: false,
      reason: 'Tipo de arquivo inválido — selecione uma cópia de segurança JSON.',
    };
  }
  if (!Number.isFinite(params.sizeBytes) || params.sizeBytes <= 0) {
    return {
      valid: false,
      reason: 'O arquivo de backup está vazio ou corrompido.',
    };
  }
  if (params.sizeBytes > params.maxBytes) {
    const maxMb = Math.round(params.maxBytes / (1024 * 1024));
    return {
      valid: false,
      reason: `O arquivo escolhido é grande demais para uma cópia de segurança (máx. ${maxMb} MB).`,
    };
  }
  return { valid: true };
}

/**
 * Validates the declared MIME type of a PDF upload before reading binary bytes.
 * Permits empty string (common on Android/mobile pickers) only because binary %PDF- magic bytes
 * are strictly enforced immediately afterwards. Rejects any explicit non-PDF MIME type.
 */
export function validatePdfMimeType(
  rawMime: string | undefined | null
): { valid: boolean; reason?: string } {
  const mime = String(rawMime ?? '').trim().toLowerCase();
  if (!mime || ALLOWED_PDF_MIME_TYPES.has(mime)) {
    return { valid: true };
  }
  return {
    valid: false,
    reason: 'Tipo de arquivo inválido — selecione um documento PDF.',
  };
}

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
 * Validates Study Capture image size against the maximum ceiling (default 15 MB).
 */
export function validateImageFileSize(
  sizeBytes: number,
  maxBytes = MAX_CAPTURE_IMAGE_BYTES
): { valid: boolean; reason?: string } {
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
    return { valid: false, reason: 'A imagem selecionada está vazia ou corrompida.' };
  }
  if (sizeBytes > maxBytes) {
    const actualMb = (sizeBytes / (1024 * 1024)).toFixed(1);
    const maxMb = Math.round(maxBytes / (1024 * 1024));
    return {
      valid: false,
      reason: `Imagem muito grande (${actualMb} MB). O limite máximo é ${maxMb} MB.`,
    };
  }
  return { valid: true };
}

/**
 * Strictly verifies binary image signatures (JPEG, PNG, or WebP).
 * Rejects SVG, HTML, PDF, or renamed files even when file.type is spoofed.
 */
export function validateImageMagicBytes(bytes: Uint8Array): {
  valid: boolean;
  detectedMime?: 'image/jpeg' | 'image/png' | 'image/webp';
  reason?: string;
} {
  if (!bytes || bytes.length < 12) {
    return {
      valid: false,
      reason: 'Arquivo de imagem inválido ou corrompido.',
    };
  }

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { valid: true, detectedMime: 'image/jpeg' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { valid: true, detectedMime: 'image/png' };
  }

  // WebP: "RIFF" (0..3) + "WEBP" (8..11)
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { valid: true, detectedMime: 'image/webp' };
  }

  return {
    valid: false,
    reason: 'Formato binário não suportado. Use apenas imagens JPG, PNG ou WebP válidas.',
  };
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

const SAFE_RASTER_DATA_URI_REGEX =
  /^data:image\/(?:jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=\s]+$/i;

/**
 * Strictly validates a dynamic image `src` URI before binding it to `<img src={...}>`.
 * Allows only:
 * - `blob:` object URLs
 * - Raster base64 data URIs (`image/jpeg`, `image/png`, `image/webp`) — NEVER `image/svg+xml` or `text/html`
 * - Local relative asset paths (`./...` or `/...`, blocking `//` protocol-relative URLs)
 * - Capacitor native file URIs (`capacitor://localhost/...` or `http://localhost/_capacitor_file_/...`)
 * - Safe `https://` URLs without embedded credentials
 */
export function sanitizeSafeImageSrc(rawSrc: string | null | undefined): string | null {
  const trimmed = String(rawSrc ?? '').trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('blob:')) {
    return trimmed;
  }

  if (/^data:/i.test(trimmed)) {
    return SAFE_RASTER_DATA_URI_REGEX.test(trimmed) ? trimmed : null;
  }

  if (
    (trimmed.startsWith('./') || trimmed.startsWith('/')) &&
    !trimmed.startsWith('//') &&
    !/[\u0000-\u001F\u007F]/.test(trimmed)
  ) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.username || parsed.password) return null;
    if (parsed.protocol === 'https:') {
      return parsed.href;
    }
    if (parsed.protocol === 'capacitor:' && parsed.hostname === 'localhost') {
      return parsed.href;
    }
    if (
      parsed.protocol === 'http:' &&
      parsed.hostname === 'localhost' &&
      parsed.pathname.startsWith('/_capacitor_file_/')
    ) {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Strictly validates navigation targets (external Play Store URLs or official RobVox deep links).
 * Permits only `https:` (without credentials), `intent:`, or `robvox:` schemes — blocks `javascript:` and `data:`.
 */
export function sanitizeAppNavigationUrl(rawUrl: string | null | undefined): string | null {
  const trimmed = String(rawUrl ?? '').trim();
  if (!trimmed || /[\u0000-\u001F\u007F]/.test(trimmed)) return null;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') {
      if (parsed.username || parsed.password) return null;
      return parsed.href;
    }
    if (parsed.protocol === 'intent:' || parsed.protocol === 'robvox:') {
      return trimmed;
    }
    return null;
  } catch {
    return null;
  }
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

