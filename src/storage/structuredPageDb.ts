/**
 * RobVox v2.0 — Layer 2: Lightweight IndexedDB Store for Structured Pages & Contextual Translations
 *
 * Persists parsed JSON structures per page (column blocks, clean speech text, section index,
 * figure/table caption coordinates) indexed strictly by `fileHash + parserVersion + layoutMode + pageNumber`.
 * Also stores contextual paragraph translations keyed by `fileHash + langPair + cleanBlockHash`.
 */

import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import {
  PARSER_VERSION,
  type DetectedSection,
  type StructuredPageData,
} from '../parser/types';
import type { LanguageCode } from '../types/robvox';

export interface ParagraphTranslationCacheEntry {
  cacheKey: string;
  fileHash: string;
  sourceLang: LanguageCode;
  targetLang: LanguageCode;
  blockHash: string;
  translatedText: string;
  updatedAt: number;
}

interface StoredStructuredPageRecord extends StructuredPageData {
  cacheKey: string;
}

interface RobVoxV2DbSchema extends DBSchema {
  parsedPages: {
    key: string;
    value: StoredStructuredPageRecord;
    indexes: {
      'by-fileHash': string;
      'by-updatedAt': number;
    };
  };
  paragraphTranslations: {
    key: string;
    value: ParagraphTranslationCacheEntry;
    indexes: {
      'by-fileHash': string;
      'by-updatedAt': number;
    };
  };
}

const DB_NAME = 'robvox_v2_structured_db';
const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase<RobVoxV2DbSchema>> | null = null;

function getDb(): Promise<IDBPDatabase<RobVoxV2DbSchema>> {
  if (!dbPromise) {
    dbPromise = openDB<RobVoxV2DbSchema>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('parsedPages')) {
          const store = db.createObjectStore('parsedPages', { keyPath: 'cacheKey' });
          store.createIndex('by-fileHash', 'fileHash');
          store.createIndex('by-updatedAt', 'updatedAt');
        }
        if (!db.objectStoreNames.contains('paragraphTranslations')) {
          const tStore = db.createObjectStore('paragraphTranslations', { keyPath: 'cacheKey' });
          tStore.createIndex('by-fileHash', 'fileHash');
          tStore.createIndex('by-updatedAt', 'updatedAt');
        }
      },
    });
  }
  return dbPromise;
}

export function buildStructuredPageKey(params: {
  fileHash: string;
  pageNumber: number;
  forceSingleColumn: boolean;
  cleanReadingEnabled: boolean;
  parserVersion?: string;
}): string {
  const version = params.parserVersion ?? PARSER_VERSION;
  const layoutTag = params.forceSingleColumn ? '1col' : 'auto';
  const cleanTag = params.cleanReadingEnabled ? 'clean' : 'raw';
  return `${params.fileHash}::v${version}::${layoutTag}::${cleanTag}::p${params.pageNumber}`;
}

export async function getStructuredPageFromDb(params: {
  fileHash: string;
  pageNumber: number;
  forceSingleColumn: boolean;
  cleanReadingEnabled: boolean;
}): Promise<StructuredPageData | null> {
  if (typeof indexedDB === 'undefined') return null;
  try {
    const db = await getDb();
    const key = buildStructuredPageKey(params);
    const record = await db.get('parsedPages', key);
    if (!record || record.parserVersion !== PARSER_VERSION) {
      return null;
    }
    return record;
  } catch {
    return null;
  }
}

export async function saveStructuredPageToDb(
  page: StructuredPageData,
  cleanReadingEnabled: boolean
): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    const db = await getDb();
    const cacheKey = buildStructuredPageKey({
      fileHash: page.fileHash,
      pageNumber: page.pageNumber,
      forceSingleColumn: page.forceSingleColumn,
      cleanReadingEnabled,
      parserVersion: page.parserVersion,
    });
    const record: StoredStructuredPageRecord = {
      ...page,
      cacheKey,
      updatedAt: Date.now(),
    };
    await db.put('parsedPages', record);
  } catch {
    // Graceful no-op when IndexedDB is restricted
  }
}

/**
 * Returns all discovered structural sections for a given book across already-parsed pages in IndexedDB.
 */
export async function getIndexedSectionsForBook(fileHash: string): Promise<DetectedSection[]> {
  if (typeof indexedDB === 'undefined' || !fileHash) return [];
  try {
    const db = await getDb();
    const rows = await db.getAllFromIndex('parsedPages', 'by-fileHash', fileHash);
    const seen = new Set<string>();
    const sections: DetectedSection[] = [];
    for (const row of rows) {
      if (row.parserVersion !== PARSER_VERSION) continue;
      for (const sec of row.sections) {
        const dedupKey = `${sec.pageNumber}:${sec.title.toLowerCase()}`;
        if (!seen.has(dedupKey)) {
          seen.add(dedupKey);
          sections.push(sec);
        }
      }
    }
    return sections.sort((a, b) => a.pageNumber - b.pageNumber || a.blockIndex - b.blockIndex);
  } catch {
    return [];
  }
}

export async function clearStructuredPagesForBook(fileHash: string): Promise<void> {
  if (typeof indexedDB === 'undefined' || !fileHash) return;
  try {
    const db = await getDb();
    const tx = db.transaction(['parsedPages', 'paragraphTranslations'], 'readwrite');
    const pageKeys = await tx.objectStore('parsedPages').index('by-fileHash').getAllKeys(fileHash);
    for (const k of pageKeys) {
      await tx.objectStore('parsedPages').delete(k);
    }
    const transKeys = await tx
      .objectStore('paragraphTranslations')
      .index('by-fileHash')
      .getAllKeys(fileHash);
    for (const k of transKeys) {
      await tx.objectStore('paragraphTranslations').delete(k);
    }
    await tx.done;
  } catch {
    // Ignore IDB errors
  }
}

export function buildParagraphTranslationKey(params: {
  fileHash: string;
  sourceLang: LanguageCode;
  targetLang: LanguageCode;
  blockHash: string;
}): string {
  return `${params.fileHash}::${params.sourceLang}->${params.targetLang}::${params.blockHash}`;
}

export async function getContextualParagraphTranslation(params: {
  fileHash: string;
  sourceLang: LanguageCode;
  targetLang: LanguageCode;
  blockHash: string;
}): Promise<string | null> {
  if (typeof indexedDB === 'undefined') return null;
  try {
    const db = await getDb();
    const row = await db.get('paragraphTranslations', buildParagraphTranslationKey(params));
    return row?.translatedText ?? null;
  } catch {
    return null;
  }
}

export async function saveContextualParagraphTranslation(
  entry: Omit<ParagraphTranslationCacheEntry, 'cacheKey' | 'updatedAt'>
): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    const db = await getDb();
    await db.put('paragraphTranslations', {
      ...entry,
      cacheKey: buildParagraphTranslationKey(entry),
      updatedAt: Date.now(),
    });
  } catch {
    // Ignore IDB errors
  }
}
