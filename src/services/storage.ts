/*
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 */

import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import {
  DEFAULT_PREFERENCES,
  type BookRecord,
  type GlossaryEntry,
  type StorageSummary,
  type TranslationCacheRecord,
  type TranslationModelPackRecord,
  type UserPreferences,
  type VoicePackRecord,
} from '../types/robvox';
import { buildOpaqueVaultBlobKey } from '../utils/mediaAccessPolicy';
import { parseAppEdition } from '../utils/appEdition';
import type { AppConsentRecord } from '../utils/consentPolicy';
import type { PdfAnnotationRecord } from '../utils/pdfHighlights';
import type { OwnerAuthRecord } from './ownerAuth';
import type { MonthlyPlanUsageState } from './planManager';
import type { DeviceIdentityRecord, UserRegistrationRecord } from './deviceIdentity';
import type {
  ActiveBetaAccessRecord,
  GeneratedBetaKeyHistoryEntry,
} from './betaAccessService';
import type { DistributionChannel } from '../config/distributionConfig';
import {
  deleteSealedBlobFromOpfs,
  isEncryptedVaultEnvelope,
  readSealedBlobFromOpfs,
  sealJsonRecordForVault,
  sealPdfBlobForVault,
  unsealJsonRecordFromVault,
  unsealPdfBlobFromVault,
  writeSealedBlobToOpfs,
  type EncryptedVaultEnvelope,
} from './secureVault';

interface SealedBookRow {
  id: string;
  lastReadAt: number | null;
  addedAt: number;
  sealed: EncryptedVaultEnvelope;
}

interface SealedBlobRow {
  id: string; // Opaque key `rvx_blob_<uuid>.dat` (never real title or `.pdf`)
  sealed?: EncryptedVaultEnvelope;
  blob?: Blob; // Legacy unencrypted fallback only for transparent migration
  storedInOpfs?: boolean;
}

interface SealedPreferencesRow {
  key: string;
  sealed: EncryptedVaultEnvelope;
}

interface SealedGlossaryRow {
  id: string;
  bookId: string;
  sealed: EncryptedVaultEnvelope;
}

interface SealedAnnotationRow {
  id: string;
  bookId: string;
  sealed: EncryptedVaultEnvelope;
}

interface RobVoxDBSchema extends DBSchema {
  books: {
    key: string;
    value: BookRecord | SealedBookRow;
    indexes: { 'by-lastReadAt': number; 'by-addedAt': number };
  };
  pdfBlobs: {
    key: string;
    value: SealedBlobRow;
  };
  preferences: {
    key: string;
    value:
      | (UserPreferences & { key: string })
      | (AppConsentRecord & { key: string })
      | SealedPreferencesRow;
  };
  voicePacks: {
    key: string;
    value: VoicePackRecord;
  };
  translations: {
    key: string;
    value: TranslationCacheRecord;
    indexes: { 'by-pdfHash': string };
  };
  translationPacks: {
    key: string;
    value: TranslationModelPackRecord;
  };
  glossary: {
    key: string;
    value: GlossaryEntry | SealedGlossaryRow;
    indexes: { 'by-bookId': string };
  };
  annotations: {
    key: string;
    value: PdfAnnotationRecord | SealedAnnotationRow;
    indexes: { 'by-bookId': string };
  };
}

const DB_NAME = 'robvox-local-db';
const DB_VERSION = 4;
const PREFS_KEY = 'user-preferences';
const CONSENT_KEY = 'app-consent';
const OWNER_AUTH_KEY = 'owner-auth';
const PLAN_USAGE_KEY = 'plan-usage';
const DEVICE_IDENTITY_KEY = 'device-identity';
const USER_REGISTRATION_KEY = 'user-registration';
const BETA_ACCESS_KEY = 'beta-access';
const OWNER_BETA_HISTORY_KEY = 'owner-beta-history';
const OWNER_SIM_FLAGS_KEY = 'owner-sim-flags';

export interface OwnerSimulationFlags {
  simulatedChannel: DistributionChannel | null;
  simulateOfficialAppInstalled: boolean;
}

let dbPromise: Promise<IDBPDatabase<RobVoxDBSchema>> | null = null;

function getDb(): Promise<IDBPDatabase<RobVoxDBSchema>> {
  if (!dbPromise) {
    dbPromise = openDB<RobVoxDBSchema>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('books')) {
          const booksStore = db.createObjectStore('books', { keyPath: 'id' });
          booksStore.createIndex('by-lastReadAt', 'lastReadAt');
          booksStore.createIndex('by-addedAt', 'addedAt');
        }
        if (!db.objectStoreNames.contains('pdfBlobs')) {
          db.createObjectStore('pdfBlobs', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('preferences')) {
          db.createObjectStore('preferences', { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains('voicePacks')) {
          db.createObjectStore('voicePacks', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('translations')) {
          const transStore = db.createObjectStore('translations', { keyPath: 'cacheKey' });
          transStore.createIndex('by-pdfHash', 'pdfHash');
        }
        if (!db.objectStoreNames.contains('translationPacks')) {
          db.createObjectStore('translationPacks', { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains('glossary')) {
          const glossaryStore = db.createObjectStore('glossary', { keyPath: 'id' });
          glossaryStore.createIndex('by-bookId', 'bookId');
        }
        if (!db.objectStoreNames.contains('annotations')) {
          const annotationsStore = db.createObjectStore('annotations', { keyPath: 'id' });
          annotationsStore.createIndex('by-bookId', 'bookId');
        }
      },
    });
  }
  return dbPromise;
}

function isSealedRow(row: unknown): row is { sealed: EncryptedVaultEnvelope } {
  return (
    typeof row === 'object' &&
    row !== null &&
    'sealed' in row &&
    isEncryptedVaultEnvelope((row as { sealed?: unknown }).sealed)
  );
}

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      return await navigator.storage.persist();
    }
  } catch {
    // Fallback cleanly if storage persistence is unavailable in this context
  }
  return false;
}

export async function getStorageSummary(): Promise<StorageSummary> {
  try {
    if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
      const [estimate, persisted] = await Promise.all([
        navigator.storage.estimate(),
        navigator.storage.persisted ? navigator.storage.persisted() : Promise.resolve(false),
      ]);
      const usageBytes = estimate.usage ?? 0;
      const quotaBytes = estimate.quota ?? 0;
      const percentUsed =
        quotaBytes > 0 ? Math.min(100, Math.round((usageBytes / quotaBytes) * 1000) / 10) : 0;

      return {
        usageBytes,
        quotaBytes,
        percentUsed,
        persisted,
        supported: true,
      };
    }
  } catch {
    // Ignore unsupported environments
  }

  return {
    usageBytes: 0,
    quotaBytes: 0,
    percentUsed: 0,
    persisted: false,
    supported: false,
  };
}

export async function getPreferences(): Promise<UserPreferences> {
  try {
    const db = await getDb();
    const record = await db.get('preferences', PREFS_KEY);
    if (!record) return { ...DEFAULT_PREFERENCES };

    if (isSealedRow(record)) {
      const unsealed = await unsealJsonRecordFromVault<UserPreferences>(record.sealed);
      if (!unsealed) return { ...DEFAULT_PREFERENCES };
      return {
        ...DEFAULT_PREFERENCES,
        ...unsealed,
        appEdition: parseAppEdition(unsealed.appEdition),
      };
    }

    // Transparent migration for legacy unencrypted preferences
    const { key: _ignored, ...legacyPrefs } = record as UserPreferences & { key: string };
    const merged: UserPreferences = {
      ...DEFAULT_PREFERENCES,
      ...legacyPrefs,
      appEdition: parseAppEdition(legacyPrefs.appEdition),
    };
    void savePreferences(merged).catch(() => undefined);
    return merged;
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

export async function savePreferences(prefs: UserPreferences): Promise<void> {
  const db = await getDb();
  const sealed = await sealJsonRecordForVault(prefs, 'rvx_prefs.dat');
  if (sealed) {
    await db.put('preferences', { key: PREFS_KEY, sealed });
    return;
  }
  await db.put('preferences', { ...prefs, key: PREFS_KEY });
}

export async function getConsentRecord(): Promise<AppConsentRecord | null> {
  try {
    const db = await getDb();
    const record = await db.get('preferences', CONSENT_KEY);
    if (!record) return null;
    if (isSealedRow(record)) {
      return await unsealJsonRecordFromVault<AppConsentRecord>(record.sealed);
    }
    if ('accepted' in record && 'policyVersion' in record) {
      const { key: _ignored, ...plain } = record as AppConsentRecord & { key: string };
      return plain;
    }
    return null;
  } catch {
    return null;
  }
}

export async function saveConsentRecord(record: AppConsentRecord): Promise<void> {
  const db = await getDb();
  const sealed = await sealJsonRecordForVault(record, 'rvx_consent.dat');
  if (sealed) {
    await db.put('preferences', { key: CONSENT_KEY, sealed });
    return;
  }
  await db.put('preferences', { ...record, key: CONSENT_KEY });
}

export async function getOwnerAuthRecord(): Promise<OwnerAuthRecord | null> {
  try {
    const db = await getDb();
    const record = await db.get('preferences', OWNER_AUTH_KEY);
    if (!record || !isSealedRow(record)) return null;
    return await unsealJsonRecordFromVault<OwnerAuthRecord>(record.sealed);
  } catch {
    return null;
  }
}

export async function saveOwnerAuthRecord(record: OwnerAuthRecord): Promise<void> {
  const db = await getDb();
  const sealed = await sealJsonRecordForVault(record, 'rvx_owner.dat');
  if (!sealed) {
    throw new Error('O cofre criptografado local é obrigatório para proteger a senha do proprietário.');
  }
  await db.put('preferences', { key: OWNER_AUTH_KEY, sealed });
}

export async function getMonthlyPlanUsage(): Promise<MonthlyPlanUsageState | null> {
  try {
    const db = await getDb();
    const record = await db.get('preferences', PLAN_USAGE_KEY);
    if (!record) return null;
    if (isSealedRow(record)) {
      return await unsealJsonRecordFromVault<MonthlyPlanUsageState>(record.sealed);
    }
    return null;
  } catch {
    return null;
  }
}

export async function saveMonthlyPlanUsage(state: MonthlyPlanUsageState): Promise<void> {
  const db = await getDb();
  const sealed = await sealJsonRecordForVault(state, 'rvx_plan_usage.dat');
  if (sealed) {
    await db.put('preferences', { key: PLAN_USAGE_KEY, sealed });
    return;
  }
  await db.put('preferences', { ...(state as unknown as UserPreferences), key: PLAN_USAGE_KEY });
}

export async function getDeviceIdentityRecord(): Promise<DeviceIdentityRecord | null> {
  try {
    const db = await getDb();
    const record = await db.get('preferences', DEVICE_IDENTITY_KEY);
    if (!record) return null;
    if (isSealedRow(record)) {
      return await unsealJsonRecordFromVault<DeviceIdentityRecord>(record.sealed);
    }
    return null;
  } catch {
    return null;
  }
}

export async function saveDeviceIdentityRecord(identity: DeviceIdentityRecord): Promise<void> {
  await requestPersistentStorage();
  const db = await getDb();
  const sealed = await sealJsonRecordForVault(identity, 'rvx_device_id.dat');
  if (sealed) {
    await db.put('preferences', { key: DEVICE_IDENTITY_KEY, sealed });
    return;
  }
  await db.put('preferences', {
    ...(identity as unknown as UserPreferences),
    key: DEVICE_IDENTITY_KEY,
  });
}

export async function getUserRegistrationRecord(): Promise<UserRegistrationRecord | null> {
  try {
    const db = await getDb();
    const record = await db.get('preferences', USER_REGISTRATION_KEY);
    if (!record) return null;
    if (isSealedRow(record)) {
      return await unsealJsonRecordFromVault<UserRegistrationRecord>(record.sealed);
    }
    return null;
  } catch {
    return null;
  }
}

export async function saveUserRegistrationRecord(reg: UserRegistrationRecord): Promise<void> {
  await requestPersistentStorage();
  const db = await getDb();
  const sealed = await sealJsonRecordForVault(reg, 'rvx_user_reg.dat');
  if (sealed) {
    await db.put('preferences', { key: USER_REGISTRATION_KEY, sealed });
    return;
  }
  await db.put('preferences', {
    ...(reg as unknown as UserPreferences),
    key: USER_REGISTRATION_KEY,
  });
}

export async function getActiveBetaAccessRecord(): Promise<ActiveBetaAccessRecord | null> {
  try {
    const db = await getDb();
    const record = await db.get('preferences', BETA_ACCESS_KEY);
    if (!record) return null;
    if (isSealedRow(record)) {
      return await unsealJsonRecordFromVault<ActiveBetaAccessRecord>(record.sealed);
    }
    return null;
  } catch {
    return null;
  }
}

export async function saveActiveBetaAccessRecord(
  record: ActiveBetaAccessRecord | null
): Promise<void> {
  const db = await getDb();
  if (!record) {
    await db.delete('preferences', BETA_ACCESS_KEY);
    return;
  }
  const sealed = await sealJsonRecordForVault(record, 'rvx_beta_access.dat');
  if (sealed) {
    await db.put('preferences', { key: BETA_ACCESS_KEY, sealed });
    return;
  }
  await db.put('preferences', {
    ...(record as unknown as UserPreferences),
    key: BETA_ACCESS_KEY,
  });
}

export async function getOwnerBetaHistory(): Promise<GeneratedBetaKeyHistoryEntry[]> {
  try {
    const db = await getDb();
    const record = await db.get('preferences', OWNER_BETA_HISTORY_KEY);
    if (!record || !isSealedRow(record)) return [];
    const parsed = await unsealJsonRecordFromVault<GeneratedBetaKeyHistoryEntry[]>(record.sealed);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function saveOwnerBetaHistory(
  entries: GeneratedBetaKeyHistoryEntry[]
): Promise<void> {
  const db = await getDb();
  const sealed = await sealJsonRecordForVault(entries.slice(0, 50), 'rvx_owner_beta_hist.dat');
  if (sealed) {
    await db.put('preferences', { key: OWNER_BETA_HISTORY_KEY, sealed });
    return;
  }
  await db.put('preferences', {
    ...(entries as unknown as UserPreferences),
    key: OWNER_BETA_HISTORY_KEY,
  });
}

export async function getOwnerSimulationFlags(): Promise<OwnerSimulationFlags> {
  try {
    const db = await getDb();
    const record = await db.get('preferences', OWNER_SIM_FLAGS_KEY);
    if (!record || !isSealedRow(record)) {
      return { simulatedChannel: null, simulateOfficialAppInstalled: false };
    }
    const parsed = await unsealJsonRecordFromVault<OwnerSimulationFlags>(record.sealed);
    return {
      simulatedChannel:
        parsed?.simulatedChannel === 'web' || parsed?.simulatedChannel === 'play_store'
          ? parsed.simulatedChannel
          : null,
      simulateOfficialAppInstalled: Boolean(parsed?.simulateOfficialAppInstalled),
    };
  } catch {
    return { simulatedChannel: null, simulateOfficialAppInstalled: false };
  }
}

export async function saveOwnerSimulationFlags(flags: OwnerSimulationFlags): Promise<void> {
  const db = await getDb();
  const sealed = await sealJsonRecordForVault(flags, 'rvx_owner_sim_flags.dat');
  if (sealed) {
    await db.put('preferences', { key: OWNER_SIM_FLAGS_KEY, sealed });
    return;
  }
  await db.put('preferences', {
    ...(flags as unknown as UserPreferences),
    key: OWNER_SIM_FLAGS_KEY,
  });
}

export async function getAllBooks(): Promise<BookRecord[]> {
  const db = await getDb();
  const rows = await db.getAll('books');
  const results: BookRecord[] = [];
  const legacyToMigrate: BookRecord[] = [];

  for (const row of rows) {
    if (isSealedRow(row)) {
      const unsealed = await unsealJsonRecordFromVault<BookRecord>(row.sealed);
      if (unsealed) {
        results.push(unsealed);
      }
    } else if (row && typeof row === 'object' && 'title' in row) {
      const legacyBook = row as BookRecord;
      results.push(legacyBook);
      legacyToMigrate.push(legacyBook);
    }
  }

  // Transparently encrypt any legacy plaintext book metadata in the background
  if (legacyToMigrate.length > 0) {
    void Promise.all(legacyToMigrate.map((b) => updateBook(b))).catch(() => undefined);
  }

  return results;
}

export async function getBookBlob(id: string): Promise<Blob | null> {
  const db = await getDb();
  const opaqueKey = buildOpaqueVaultBlobKey(id);

  // 1. Primary path: encrypted opaque record (`rvx_blob_<uuid>.dat`)
  const opaqueRow = await db.get('pdfBlobs', opaqueKey);
  if (opaqueRow) {
    if (opaqueRow.sealed) {
      return unsealPdfBlobFromVault(opaqueRow.sealed);
    }
    if (opaqueRow.storedInOpfs) {
      const opfsEnv = await readSealedBlobFromOpfs(opaqueKey);
      if (opfsEnv) {
        return unsealPdfBlobFromVault(opfsEnv);
      }
    }
    if (opaqueRow.blob) {
      return opaqueRow.blob;
    }
  }

  // 2. Fallback check in OPFS directly
  const opfsFallback = await readSealedBlobFromOpfs(opaqueKey);
  if (opfsFallback) {
    return unsealPdfBlobFromVault(opfsFallback);
  }

  // 3. Transparent migration path for legacy unencrypted blobs keyed by raw book.id
  const legacyRow = await db.get('pdfBlobs', id);
  if (legacyRow?.blob) {
    const legacyBlob = legacyRow.blob;
    void (async () => {
      try {
        const sealed = await sealPdfBlobForVault(id, legacyBlob);
        if (sealed.envelope) {
          const tx = db.transaction('pdfBlobs', 'readwrite');
          await tx.store.put({ id: sealed.opaqueKey, sealed: sealed.envelope });
          await tx.store.delete(id);
          await tx.done;
        }
      } catch {
        // Keep legacy row intact if background migration fails
      }
    })();
    return legacyBlob;
  }

  return null;
}

async function buildStoredBookRow(book: BookRecord): Promise<BookRecord | SealedBookRow> {
  const sealed = await sealJsonRecordForVault(book, `rvx_meta_${book.id}.dat`);
  if (sealed) {
    return {
      id: book.id,
      lastReadAt: book.lastReadAt,
      addedAt: book.addedAt,
      sealed,
    };
  }
  return book;
}

export async function saveBookWithBlob(book: BookRecord, blob: Blob): Promise<void> {
  await requestPersistentStorage();
  const db = await getDb();
  const [storedBookRow, sealedBlob] = await Promise.all([
    buildStoredBookRow(book),
    sealPdfBlobForVault(book.id, blob),
  ]);

  let blobRow: SealedBlobRow;
  if (sealedBlob.envelope) {
    // Store encrypted binary in OPFS when available and keep sealed envelope in private IndexedDB
    const savedInOpfs = await writeSealedBlobToOpfs(sealedBlob.opaqueKey, sealedBlob.envelope);
    blobRow = savedInOpfs
      ? { id: sealedBlob.opaqueKey, sealed: sealedBlob.envelope, storedInOpfs: true }
      : { id: sealedBlob.opaqueKey, sealed: sealedBlob.envelope };
  } else {
    blobRow = { id: sealedBlob.opaqueKey, blob: sealedBlob.fallbackBlob ?? blob };
  }

  const tx = db.transaction(['books', 'pdfBlobs'], 'readwrite');
  await Promise.all([
    tx.objectStore('books').put(storedBookRow),
    tx.objectStore('pdfBlobs').put(blobRow),
    tx.done,
  ]);
}

export async function updateBook(book: BookRecord): Promise<void> {
  const db = await getDb();
  const storedRow = await buildStoredBookRow(book);
  await db.put('books', storedRow);
}

export async function deleteBook(id: string): Promise<void> {
  const db = await getDb();
  const opaqueKey = buildOpaqueVaultBlobKey(id);
  const tx = db.transaction(['books', 'pdfBlobs', 'glossary', 'annotations'], 'readwrite');
  const [glossaryKeys, annotationKeys] = await Promise.all([
    tx.objectStore('glossary').index('by-bookId').getAllKeys(id),
    tx.objectStore('annotations').index('by-bookId').getAllKeys(id),
  ]);
  await Promise.all([
    tx.objectStore('books').delete(id),
    tx.objectStore('pdfBlobs').delete(opaqueKey),
    tx.objectStore('pdfBlobs').delete(id), // Remove legacy unencrypted key if present
    ...glossaryKeys.map((key) => tx.objectStore('glossary').delete(key)),
    ...annotationKeys.map((key) => tx.objectStore('annotations').delete(key)),
    tx.done,
  ]);
  await deleteSealedBlobFromOpfs(opaqueKey);
}

// Offline Voice Packs (metadata only; model files reside in origin-private OPFS/Cache)
export async function getAllVoicePacks(): Promise<VoicePackRecord[]> {
  const db = await getDb();
  return db.getAll('voicePacks');
}

export async function getVoicePackById(id: string): Promise<VoicePackRecord | undefined> {
  const db = await getDb();
  return db.get('voicePacks', id);
}

export async function saveVoicePack(pack: VoicePackRecord): Promise<void> {
  await requestPersistentStorage();
  const db = await getDb();
  await db.put('voicePacks', pack);
}

export async function deleteVoicePack(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('voicePacks', id);
}

export async function clearAllVoicePacks(): Promise<void> {
  const db = await getDb();
  await db.clear('voicePacks');
}

// Translation Cache (keyed by PDF hash + language pair + sentence hash)
export async function getCachedTranslation(
  cacheKey: string
): Promise<TranslationCacheRecord | undefined> {
  const db = await getDb();
  return db.get('translations', cacheKey);
}

export async function saveCachedTranslation(record: TranslationCacheRecord): Promise<void> {
  const db = await getDb();
  await db.put('translations', record);
}

export async function getTranslationsByPdfHash(
  pdfHash: string
): Promise<TranslationCacheRecord[]> {
  const db = await getDb();
  return db.getAllFromIndex('translations', 'by-pdfHash', pdfHash);
}

export async function getTranslationCacheCount(): Promise<number> {
  const db = await getDb();
  return db.count('translations');
}

export async function clearTranslationCache(): Promise<void> {
  const db = await getDb();
  await db.clear('translations');
}

// Offline Translation Model Packs
export async function getAllTranslationPacks(): Promise<TranslationModelPackRecord[]> {
  const db = await getDb();
  return db.getAll('translationPacks');
}

export async function saveTranslationPack(pack: TranslationModelPackRecord): Promise<void> {
  await requestPersistentStorage();
  const db = await getDb();
  await db.put('translationPacks', pack);
}

export async function deleteTranslationPack(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('translationPacks', id);
}

export async function clearAllTranslationPacks(): Promise<void> {
  const db = await getDb();
  await db.clear('translationPacks');
}

// Document Glossary & Notes (encrypted at rest with transparent legacy read)
async function unsealGlossaryRows(rows: Array<GlossaryEntry | SealedGlossaryRow>): Promise<GlossaryEntry[]> {
  const entries: GlossaryEntry[] = [];
  for (const row of rows) {
    if (isSealedRow(row)) {
      const entry = await unsealJsonRecordFromVault<GlossaryEntry>(row.sealed);
      if (entry) entries.push(entry);
    } else if (row && typeof row === 'object' && 'sourceText' in row) {
      entries.push(row as GlossaryEntry);
    }
  }
  return entries;
}

export async function getAllGlossaryEntries(): Promise<GlossaryEntry[]> {
  const db = await getDb();
  const rows = await db.getAll('glossary');
  return unsealGlossaryRows(rows);
}

export async function getGlossaryByBook(bookId: string): Promise<GlossaryEntry[]> {
  const db = await getDb();
  const rows = await db.getAllFromIndex('glossary', 'by-bookId', bookId);
  const entries = await unsealGlossaryRows(rows);
  return entries.sort((a, b) => b.createdAt - a.createdAt);
}

export async function saveGlossaryEntry(entry: GlossaryEntry): Promise<void> {
  const db = await getDb();
  const sealed = await sealJsonRecordForVault(entry, `rvx_note_${entry.id}.dat`);
  if (sealed) {
    await db.put('glossary', { id: entry.id, bookId: entry.bookId, sealed });
    return;
  }
  await db.put('glossary', entry);
}

export async function deleteGlossaryEntry(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('glossary', id);
}

export async function clearAllGlossaryEntries(): Promise<void> {
  const db = await getDb();
  await db.clear('glossary');
}

// PDF Highlights & Clickable Notes (encrypted inside vault, auto-cleaned when deleting a PDF)
async function unsealAnnotationRows(
  rows: Array<PdfAnnotationRecord | SealedAnnotationRow>
): Promise<PdfAnnotationRecord[]> {
  const items: PdfAnnotationRecord[] = [];
  for (const row of rows) {
    if (isSealedRow(row)) {
      const record = await unsealJsonRecordFromVault<PdfAnnotationRecord>(row.sealed);
      if (record) items.push(record);
    } else if (row && typeof row === 'object' && 'selectedText' in row) {
      items.push(row as PdfAnnotationRecord);
    }
  }
  return items;
}

export async function getAnnotationsByBook(bookId: string): Promise<PdfAnnotationRecord[]> {
  const db = await getDb();
  const rows = await db.getAllFromIndex('annotations', 'by-bookId', bookId);
  const items = await unsealAnnotationRows(rows);
  return items.sort((a, b) =>
    a.pageNumber !== b.pageNumber ? a.pageNumber - b.pageNumber : a.createdAt - b.createdAt
  );
}

export async function saveAnnotation(record: PdfAnnotationRecord): Promise<void> {
  const db = await getDb();
  const sealed = await sealJsonRecordForVault(record, `rvx_hl_${record.id}.dat`);
  if (sealed) {
    await db.put('annotations', { id: record.id, bookId: record.bookId, sealed });
    return;
  }
  await db.put('annotations', record);
}

export async function deleteAnnotation(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('annotations', id);
}

export async function deleteAnnotationsByBook(bookId: string): Promise<void> {
  const db = await getDb();
  const tx = db.transaction('annotations', 'readwrite');
  const keys = await tx.store.index('by-bookId').getAllKeys(bookId);
  await Promise.all([...keys.map((key) => tx.store.delete(key)), tx.done]);
}

