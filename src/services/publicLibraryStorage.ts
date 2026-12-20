/**
 * RobVox — Private Offline Storage for Public-Domain Library Books (IndexedDB)
 *
 * Books downloaded from the "Biblioteca" tab are stored privately inside the app's
 * internal IndexedDB database so the user can read and listen offline with neural
 * voices without saving raw files to public device folders or offering raw exports.
 */

import { openDB, type DBSchema, type IDBPDatabase } from 'idb';

export type PublicBookSource = 'MEC' | 'Gutenberg' | 'Wikisource' | 'Open Library';

export type PublicLibraryFilter = 'Todas' | PublicBookSource;

export interface CatalogBookItem {
  id: string;
  title: string;
  author: string;
  category: string;
  year: number | null;
  source: PublicBookSource;
  format: 'txt' | 'html';
  coverUrl: string | null;
  summary: string;
  /** Optional direct download URLs (preferred text/plain first, then html) */
  textUrl?: string | null;
  htmlUrl?: string | null;
  /** Optional Wikisource PT page title for direct API extraction */
  wikisourceTitle?: string | null;
  /** Optional Open Library work key or Gutenberg numeric ID */
  externalId?: string | null;
  /** Original edition URL preserved for discrete CC BY-SA attribution in book details */
  sourceUrl?: string | null;
  /** Optional open-license note shown only inside the book details modal */
  licenseNote?: string | null;
}

export interface DownloadedPublicBook {
  id: string;
  title: string;
  author: string;
  category: string;
  year: number | null;
  source: PublicBookSource;
  resolvedFromSource?: PublicBookSource;
  coverUrl: string | null;
  summary: string;
  /** Original edition URL preserved privately in metadata (displayed in details as "Ver origem da edição") */
  sourceUrl?: string | null;
  /** Optional open-license note (e.g. CC BY-SA) */
  licenseNote?: string | null;
  cleanText: string;
  paragraphs: string[];
  pages: string[][];
  wordCount: number;
  downloadedAt: number;
  lastReadAt: number;
  currentPage: number;
  currentSentenceIndex: number;
  progressPercent: number;
}

interface PublicLibraryDB extends DBSchema {
  books: {
    key: string;
    value: DownloadedPublicBook;
    indexes: {
      'by-lastReadAt': number;
      'by-downloadedAt': number;
    };
  };
}

const DB_NAME = 'robvox-public-library-db';
const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase<PublicLibraryDB>> | null = null;

function getDb(): Promise<IDBPDatabase<PublicLibraryDB>> {
  if (!dbPromise) {
    dbPromise = openDB<PublicLibraryDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('books')) {
          const store = db.createObjectStore('books', { keyPath: 'id' });
          store.createIndex('by-lastReadAt', 'lastReadAt');
          store.createIndex('by-downloadedAt', 'downloadedAt');
        }
      },
    });
  }
  return dbPromise;
}

export async function getAllDownloadedPublicBooks(): Promise<DownloadedPublicBook[]> {
  try {
    const db = await getDb();
    const list = await db.getAll('books');
    return list.sort((a, b) => (b.lastReadAt || b.downloadedAt) - (a.lastReadAt || a.downloadedAt));
  } catch {
    return [];
  }
}

export async function getDownloadedPublicBook(
  id: string
): Promise<DownloadedPublicBook | undefined> {
  try {
    const db = await getDb();
    return await db.get('books', id);
  } catch {
    return undefined;
  }
}

export async function saveDownloadedPublicBook(
  book: DownloadedPublicBook
): Promise<void> {
  const db = await getDb();
  await db.put('books', book);
}

export async function updatePublicBookProgress(
  id: string,
  patch: {
    currentPage: number;
    currentSentenceIndex: number;
    progressPercent: number;
    lastReadAt?: number;
  }
): Promise<DownloadedPublicBook | null> {
  try {
    const db = await getDb();
    const existing = await db.get('books', id);
    if (!existing) return null;
    const updated: DownloadedPublicBook = {
      ...existing,
      currentPage: Math.max(1, Math.min(existing.pages.length || 1, patch.currentPage)),
      currentSentenceIndex: Math.max(0, patch.currentSentenceIndex),
      progressPercent: Math.max(0, Math.min(100, Math.round(patch.progressPercent))),
      lastReadAt: patch.lastReadAt ?? Date.now(),
    };
    await db.put('books', updated);
    return updated;
  } catch {
    return null;
  }
}

export async function deleteDownloadedPublicBook(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('books', id);
}
