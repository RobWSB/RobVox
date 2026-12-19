import { sanitizePlainLabel } from './security';

export interface CaptureFolderRecord {
  id: string;
  name: string;
  createdAt: number;
}

export interface StudyCaptureRecord {
  id: string;
  title: string;
  folderId: string | null;
  mimeType: string;
  sizeBytes: number;
  createdAt: number;
  blob: Blob;
}

export const ALLOWED_CAPTURE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

export function isValidStudyCaptureMime(mimeType: string): boolean {
  return ALLOWED_CAPTURE_MIME_TYPES.has(mimeType.toLowerCase().trim());
}

export function buildSafeCaptureTitle(raw: string | null | undefined, now: Date = new Date()): string {
  const cleaned = sanitizePlainLabel(raw ?? '', 80).trim();
  if (cleaned) return cleaned;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `Captura ${pad(now.getDate())}/${pad(now.getMonth() + 1)} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

/**
 * Generates a strictly image-only export filename for study captures (never `.pdf`).
 */
export function buildSafeCaptureDownloadFilename(title: string, mimeType: string): string {
  const base = sanitizePlainLabel(title, 60)
    .replace(/\.pdf$/i, '')
    .replace(/[^a-zA-Z0-9À-ÿ _-]/g, '')
    .trim()
    .replace(/\s+/g, '_') || 'captura_estudo';

  const ext =
    mimeType.toLowerCase().includes('png')
      ? 'png'
      : mimeType.toLowerCase().includes('webp')
        ? 'webp'
        : 'jpg';

  return `${base}.${ext}`;
}

export function filterCapturesByFolder<T extends { folderId: string | null }>(
  items: readonly T[],
  activeFolderId: string | null
): T[] {
  if (!activeFolderId) return [...items];
  return items.filter((item) => item.folderId === activeFolderId);
}
