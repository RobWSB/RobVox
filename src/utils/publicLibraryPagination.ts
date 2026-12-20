/**
 * RobVox — Public Library Pagination & Cross-Source Deduplication Helpers
 *
 * Pure functions decoupled from React/network state so multi-source search
 * deduplication and pagination cursors can be unit-tested deterministically.
 */

import { normalizeSearchText } from './publicBookTextCleaner';
import type { CatalogBookItem } from '../services/publicLibraryStorage';

export interface PublicLibraryPaginationCursor {
  gutenbergNextUrl: string | null;
  wikisourceOffset: number | null;
  openLibraryPage: number | null;
  mecDone: boolean;
}

export function createEmptyPaginationCursor(): PublicLibraryPaginationCursor {
  return {
    gutenbergNextUrl: null,
    wikisourceOffset: null,
    openLibraryPage: null,
    mecDone: true,
  };
}

export function hasMoreLibraryPages(
  cursor: PublicLibraryPaginationCursor | null | undefined
): boolean {
  if (!cursor) return false;
  return Boolean(
    cursor.gutenbergNextUrl ||
      cursor.wikisourceOffset !== null ||
      cursor.openLibraryPage !== null
  );
}

const GENERIC_AUTHOR_LABELS = new Set([
  '',
  'autor desconhecido',
  'autor nao informado',
  'edicao colaborativa aberta',
]);

/**
 * Computes a normalized canonical key for obvious duplicate detection across sources
 * (e.g., "Dom Casmurro" by "Machado de Assis" returned by both Clássicos Brasileiros
 * and Acervo Internacional / Catálogo Aberto).
 */
export function buildBookDedupeKey(item: Pick<CatalogBookItem, 'title' | 'author'>): string {
  const normTitle = normalizeSearchText(item.title)
    .replace(/\b(?:romance|novela|edicao|completa|ilustrada|vol\s*\d+|volume\s*\d+)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  const normAuthor = normalizeSearchText(item.author);
  if (!normAuthor || GENERIC_AUTHOR_LABELS.has(normAuthor)) {
    return `title:${normTitle}`;
  }

  // Use author surname token so "Joaquim Maria Machado de Assis" and "Machado de Assis" match cleanly
  const authorParts = normAuthor.split(' ').filter((p) => p.length > 2);
  const surname = authorParts[authorParts.length - 1] ?? normAuthor;
  return `ta:${normTitle}|${surname}`;
}

/**
 * Merges incoming catalog books into an existing list while eliminating both
 * exact ID collisions and obvious cross-source title/author duplicates.
 * Preserves order (existing items first, followed by unique incoming items).
 */
export function dedupeCatalogBooks(
  existing: CatalogBookItem[],
  incoming: CatalogBookItem[]
): CatalogBookItem[] {
  const result: CatalogBookItem[] = [...existing];
  const seenIds = new Set<string>();
  const seenKeys = new Set<string>();
  const seenTitlesWithAuthor = new Set<string>();

  for (const item of existing) {
    seenIds.add(item.id);
    seenKeys.add(buildBookDedupeKey(item));
    const t = normalizeSearchText(item.title);
    if (t) seenTitlesWithAuthor.add(t);
  }

  for (const item of incoming) {
    if (seenIds.has(item.id)) continue;
    const key = buildBookDedupeKey(item);
    if (seenKeys.has(key)) continue;

    // Also suppress generic-author duplicate when an authored version of the exact same title is already present
    const normTitle = normalizeSearchText(item.title);
    if (key.startsWith('title:') && normTitle && seenTitlesWithAuthor.has(normTitle)) {
      continue;
    }

    seenIds.add(item.id);
    seenKeys.add(key);
    if (normTitle) seenTitlesWithAuthor.add(normTitle);
    result.push(item);
  }

  return result;
}
