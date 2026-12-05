/**
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 *
 * Cross-Device Cloud Sync Service (Phone, Tablet & Desktop linked to the same online license):
 * - Syncs `current_page`, `progress_percent`, `is_favorite`, `updated_at` in `user_library` with 2s debounce.
 * - Auto-uploads imported PDFs <= 25 MB to `robvox-pdfs/{license_key}/{book_id}.pdf`.
 * - Auto-downloads missing cloud PDFs <= 25 MB into the local encrypted vault on another linked device.
 * - Keeps PDFs > 25 MB strictly local (never uploaded).
 */

import { getSupabaseClient } from './supabaseClient';
import { inspectPdfForImport } from './pdfEngine';
import { saveBookWithBlob, updateBook } from './storage';
import { computeSha256Hex, extractSafeTitle, sanitizeFileName } from '../utils/security';
import {
  buildCloudPdfStoragePath,
  isBookEligibleForCloudSync,
  mergeRemoteBookProgress,
  type RemoteUserLibraryRow,
} from '../utils/licenseLogic';
import type { BookRecord } from '../types/robvox';

const PDF_STORAGE_BUCKET = 'robvox-pdfs';
const USER_LIBRARY_TABLE = 'user_library';

/**
 * Uploads an imported PDF (strictly <= 25 MB) to `robvox-pdfs/{license_key}/{book_id}.pdf`
 * and upserts its metadata row in `user_library`.
 */
export async function uploadBookToCloudIfEligible(
  licenseKey: string,
  book: BookRecord,
  blob: Blob
): Promise<{ uploaded: boolean; skippedLarge?: boolean }> {
  if (!licenseKey || !isBookEligibleForCloudSync(book.fileSizeBytes || blob.size)) {
    return { uploaded: false, skippedLarge: true };
  }

  try {
    const supabase = getSupabaseClient();
    const storagePath = buildCloudPdfStoragePath(licenseKey, book.id);

    const { error: uploadErr } = await supabase.storage
      .from(PDF_STORAGE_BUCKET)
      .upload(storagePath, blob, {
        contentType: 'application/pdf',
        upsert: true,
      });

    if (uploadErr) {
      return { uploaded: false };
    }

    await upsertBookMetadataToCloud(licenseKey, book, storagePath);
    return { uploaded: true };
  } catch {
    return { uploaded: false };
  }
}

/**
 * Upserts reading progress, favorite flag, and metadata into Supabase `user_library`.
 */
export async function upsertBookMetadataToCloud(
  licenseKey: string,
  book: BookRecord,
  storagePathOverride?: string
): Promise<boolean> {
  if (!licenseKey) return false;
  // Do not sync local-only >25MB books into cloud library
  if (!isBookEligibleForCloudSync(book.fileSizeBytes)) return false;

  try {
    const supabase = getSupabaseClient();
    const storagePath = storagePathOverride ?? buildCloudPdfStoragePath(licenseKey, book.id);

    const row: RemoteUserLibraryRow = {
      license_key: licenseKey,
      book_id: book.id,
      title: book.title,
      original_file_name: book.originalFileName,
      file_size_bytes: book.fileSizeBytes,
      total_pages: book.totalPages,
      current_page: book.currentPage,
      progress_percent: book.progressPercent,
      is_favorite: book.isFavorite,
      storage_path: storagePath,
      updated_at: new Date(book.lastReadAt ?? Date.now()).toISOString(),
    };

    const { error } = await supabase
      .from(USER_LIBRARY_TABLE)
      .upsert(row, { onConflict: 'license_key,book_id' });

    return !error;
  } catch {
    return false;
  }
}

/**
 * Removes a book's cloud metadata and PDF object when deleted by the user.
 */
export async function deleteBookFromCloud(licenseKey: string, bookId: string): Promise<void> {
  if (!licenseKey || !bookId) return;
  try {
    const supabase = getSupabaseClient();
    const storagePath = buildCloudPdfStoragePath(licenseKey, bookId);
    await Promise.all([
      supabase
        .from(USER_LIBRARY_TABLE)
        .delete()
        .eq('license_key', licenseKey)
        .eq('book_id', bookId),
      supabase.storage.from(PDF_STORAGE_BUCKET).remove([storagePath]),
    ]);
  } catch {
    // Non-blocking cleanup
  }
}

/**
 * Pulls the cloud `user_library` for the active online license:
 * 1) Updates local books whose remote `updated_at` is newer (`current_page`, `progress_percent`, `is_favorite`).
 * 2) Downloads missing cloud PDFs (<= 25 MB) from `robvox-pdfs/{license_key}/{book_id}.pdf` into the local encrypted vault.
 */
export async function pullCloudLibraryForLicense(
  licenseKey: string,
  localBooks: BookRecord[]
): Promise<{ updatedBooks: BookRecord[]; downloadedCount: number; mergedCount: number }> {
  if (!licenseKey) {
    return { updatedBooks: localBooks, downloadedCount: 0, mergedCount: 0 };
  }

  try {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from(USER_LIBRARY_TABLE)
      .select('*')
      .eq('license_key', licenseKey);

    if (error || !Array.isArray(data) || data.length === 0) {
      return { updatedBooks: localBooks, downloadedCount: 0, mergedCount: 0 };
    }

    const remoteRows = data as RemoteUserLibraryRow[];
    const byId = new Map<string, BookRecord>(localBooks.map((b) => [b.id, b]));
    let downloadedCount = 0;
    let mergedCount = 0;

    for (const remote of remoteRows) {
      if (!remote.book_id) continue;
      const existing = byId.get(remote.book_id);

      if (existing) {
        const mergeRes = mergeRemoteBookProgress(existing, remote);
        if (mergeRes.changed) {
          await updateBook(mergeRes.merged);
          byId.set(existing.id, mergeRes.merged);
          mergedCount += 1;
        }
        continue;
      }

      // Skip if remote size exceeds 25 MB ceiling
      if (
        typeof remote.file_size_bytes === 'number' &&
        !isBookEligibleForCloudSync(remote.file_size_bytes)
      ) {
        continue;
      }

      // Download missing PDF from `robvox-pdfs/{license_key}/{book_id}.pdf`
      try {
        const storagePath =
          remote.storage_path || buildCloudPdfStoragePath(licenseKey, remote.book_id);
        const { data: blobData, error: dlErr } = await supabase.storage
          .from(PDF_STORAGE_BUCKET)
          .download(storagePath);

        if (dlErr || !blobData) continue;
        if (!isBookEligibleForCloudSync(blobData.size)) continue;

        const buffer = await blobData.arrayBuffer();
        const [pdfInfo, pdfHash] = await Promise.all([
          inspectPdfForImport(buffer),
          computeSha256Hex(buffer),
        ]);

        const safeFileName = sanitizeFileName(remote.original_file_name || `${remote.book_id}.pdf`);
        const remoteUpdatedMs = Date.parse(remote.updated_at || '') || Date.now();
        const safeTotalPages = pdfInfo.totalPages || remote.total_pages || 1;
        const safePage = Math.max(1, Math.min(safeTotalPages, remote.current_page || 1));

        const downloadedBook: BookRecord = {
          id: remote.book_id,
          pdfHash,
          title: remote.title?.trim() || extractSafeTitle(safeFileName),
          originalFileName: safeFileName,
          fileSizeBytes: blobData.size,
          totalPages: safeTotalPages,
          currentPage: safePage,
          currentSentenceIndex: 0,
          progressPercent: Math.max(0, Math.min(100, Math.round(remote.progress_percent ?? 0))),
          coverDataUrl: pdfInfo.coverDataUrl,
          folder: '',
          tags: [],
          isFavorite: Boolean(remote.is_favorite),
          hasTextLayer: pdfInfo.hasTextLayer,
          addedAt: remoteUpdatedMs,
          lastReadAt: remoteUpdatedMs,
        };

        await saveBookWithBlob(downloadedBook, blobData);
        byId.set(downloadedBook.id, downloadedBook);
        downloadedCount += 1;
      } catch {
        // Skip individual corrupt/unavailable cloud object gracefully
      }
    }

    return {
      updatedBooks: Array.from(byId.values()),
      downloadedCount,
      mergedCount,
    };
  } catch {
    return { updatedBooks: localBooks, downloadedCount: 0, mergedCount: 0 };
  }
}

/**
 * Debounced (2s default) per-book progress & favorite synchronizer for active online licenses.
 */
export class DebouncedCloudProgressSync {
  private timers = new Map<string, number>();
  private delayMs: number;

  constructor(delayMs = 2000) {
    this.delayMs = delayMs;
  }

  schedule(licenseKey: string | null | undefined, book: BookRecord): void {
    if (!licenseKey || !isBookEligibleForCloudSync(book.fileSizeBytes)) return;

    const existing = this.timers.get(book.id);
    if (existing !== undefined) {
      window.clearTimeout(existing);
    }

    const timerId = window.setTimeout(() => {
      this.timers.delete(book.id);
      void upsertBookMetadataToCloud(licenseKey, book);
    }, this.delayMs);

    this.timers.set(book.id, timerId);
  }

  cancelAll(): void {
    for (const timerId of this.timers.values()) {
      window.clearTimeout(timerId);
    }
    this.timers.clear();
  }
}
