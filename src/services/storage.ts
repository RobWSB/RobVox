import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import {
  DEFAULT_PREFERENCES,
  type BookBlobRecord,
  type BookRecord,
  type GlossaryEntry,
  type StorageSummary,
  type TranslationCacheRecord,
  type TranslationModelPackRecord,
  type UserPreferences,
  type VoicePackRecord,
} from '../types/robvox';

interface RobVoxDBSchema extends DBSchema {
  books: {
    key: string;
    value: BookRecord;
    indexes: { 'by-lastReadAt': number; 'by-addedAt': number };
  };
  pdfBlobs: {
    key: string;
    value: BookBlobRecord;
  };
  preferences: {
    key: string;
    value: UserPreferences & { key: string };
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
    value: GlossaryEntry;
    indexes: { 'by-bookId': string };
  };
}

const DB_NAME = 'robvox-local-db';
const DB_VERSION = 3;
const PREFS_KEY = 'user-preferences';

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
      },
    });
  }
  return dbPromise;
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
    const { key: _ignored, ...prefs } = record;
    return { ...DEFAULT_PREFERENCES, ...prefs };
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

export async function savePreferences(prefs: UserPreferences): Promise<void> {
  const db = await getDb();
  await db.put('preferences', { ...prefs, key: PREFS_KEY });
}

export async function getAllBooks(): Promise<BookRecord[]> {
  const db = await getDb();
  return db.getAll('books');
}

export async function getBookBlob(id: string): Promise<Blob | null> {
  const db = await getDb();
  const record = await db.get('pdfBlobs', id);
  return record?.blob ?? null;
}

export async function saveBookWithBlob(book: BookRecord, blob: Blob): Promise<void> {
  await requestPersistentStorage();
  const db = await getDb();
  const tx = db.transaction(['books', 'pdfBlobs'], 'readwrite');
  await Promise.all([
    tx.objectStore('books').put(book),
    tx.objectStore('pdfBlobs').put({ id: book.id, blob }),
    tx.done,
  ]);
}

export async function updateBook(book: BookRecord): Promise<void> {
  const db = await getDb();
  await db.put('books', book);
}

export async function deleteBook(id: string): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['books', 'pdfBlobs', 'glossary'], 'readwrite');
  const glossaryKeys = await tx.objectStore('glossary').index('by-bookId').getAllKeys(id);
  await Promise.all([
    tx.objectStore('books').delete(id),
    tx.objectStore('pdfBlobs').delete(id),
    ...glossaryKeys.map((key) => tx.objectStore('glossary').delete(key)),
    tx.done,
  ]);
}

// Etapa 2: Offline Voice Packs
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

// Etapa 3: Translation Cache (keyed by PDF hash + language pair + sentence hash)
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

// Etapa 3: Offline Translation Model Packs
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

// Etapa 3: Document Glossary & Notes
export async function getAllGlossaryEntries(): Promise<GlossaryEntry[]> {
  const db = await getDb();
  return db.getAll('glossary');
}

export async function getGlossaryByBook(bookId: string): Promise<GlossaryEntry[]> {
  const db = await getDb();
  const entries = await db.getAllFromIndex('glossary', 'by-bookId', bookId);
  return entries.sort((a, b) => b.createdAt - a.createdAt);
}

export async function saveGlossaryEntry(entry: GlossaryEntry): Promise<void> {
  const db = await getDb();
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
