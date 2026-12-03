import type { BookRecord, LibraryFilter } from '../types/robvox';

export function normalizeSearchText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function filterAndSortBooks(
  books: BookRecord[],
  filter: LibraryFilter,
  searchQuery: string,
  activeFolder: string | null,
  activeTag: string | null
): BookRecord[] {
  const normQuery = normalizeSearchText(searchQuery);

  const filtered = books.filter((book) => {
    if (filter === 'recent' && book.lastReadAt === null) {
      return false;
    }
    if (filter === 'reading' && !(book.progressPercent > 0 && book.progressPercent < 100)) {
      return false;
    }
    if (filter === 'completed' && book.progressPercent < 100) {
      return false;
    }
    if (filter === 'favorites' && !book.isFavorite) {
      return false;
    }

    if (activeFolder && book.folder !== activeFolder) {
      return false;
    }

    if (activeTag && !book.tags.includes(activeTag)) {
      return false;
    }

    if (normQuery) {
      const haystack = normalizeSearchText(
        `${book.title} ${book.originalFileName} ${book.folder} ${book.tags.join(' ')}`
      );
      if (!haystack.includes(normQuery)) {
        return false;
      }
    }

    return true;
  });

  return filtered.sort((a, b) => {
    if (filter === 'recent') {
      return (b.lastReadAt ?? 0) - (a.lastReadAt ?? 0);
    }
    const aTime = a.lastReadAt ?? a.addedAt;
    const bTime = b.lastReadAt ?? b.addedAt;
    return bTime - aTime;
  });
}

export function extractLibraryTaxonomies(books: BookRecord[]): {
  folders: string[];
  tags: string[];
} {
  const folderSet = new Set<string>();
  const tagSet = new Set<string>();

  for (const book of books) {
    if (book.folder.trim()) {
      folderSet.add(book.folder.trim());
    }
    for (const tag of book.tags) {
      if (tag.trim()) {
        tagSet.add(tag.trim());
      }
    }
  }

  return {
    folders: Array.from(folderSet).sort((a, b) => a.localeCompare(b, 'pt-BR')),
    tags: Array.from(tagSet).sort((a, b) => a.localeCompare(b, 'pt-BR')),
  };
}

export function calculateProgressPercent(currentPage: number, totalPages: number): number {
  if (totalPages <= 0) return 0;
  const clamped = Math.min(totalPages, Math.max(1, Math.round(currentPage)));
  if (totalPages === 1) return 100;
  return Math.round((clamped / totalPages) * 100);
}

export function formatBytesPt(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = bytes;
  let idx = 0;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx += 1;
  }
  const formatted = idx === 0 ? `${Math.round(value)}` : value.toFixed(1).replace('.', ',');
  return `${formatted} ${units[idx]}`;
}

export function formatLastReadPt(timestamp: number | null, now = Date.now()): string {
  if (!timestamp) return 'Ainda não aberto';
  const diffMs = Math.max(0, now - timestamp);
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return 'Agora há pouco';
  if (diffMin < 60) return `Há ${diffMin} min`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours < 24) return `Há ${diffHours} h`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays === 1) return 'Ontem';
  if (diffDays < 7) return `Há ${diffDays} dias`;
  return new Date(timestamp).toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: 'short',
  });
}
