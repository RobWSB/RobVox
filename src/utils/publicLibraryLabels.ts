/**
 * RobVox — Safe Descriptive Collection Labels for the Public-Domain Library
 *
 * Maps internal technical source identifiers to neutral, user-facing collection names
 * so the main UI never displays external institutional names or third-party trademarks.
 */

import type {
  PublicBookSource,
  PublicLibraryFilter,
} from '../services/publicLibraryStorage';

export const PUBLIC_SOURCE_DISPLAY_LABELS: Record<PublicBookSource, string> = {
  MEC: 'Clássicos Brasileiros',
  Gutenberg: 'Acervo Internacional',
  Wikisource: 'Acervo Colaborativo',
  'Open Library': 'Catálogo Aberto',
};

export const PUBLIC_FILTER_OPTIONS: ReadonlyArray<{
  id: PublicLibraryFilter;
  label: string;
}> = [
  { id: 'Todas', label: 'Todas' },
  { id: 'MEC', label: 'Clássicos Brasileiros' },
  { id: 'Gutenberg', label: 'Acervo Internacional' },
  { id: 'Wikisource', label: 'Acervo Colaborativo' },
  { id: 'Open Library', label: 'Catálogo Aberto' },
];

export function getPublicSourceDisplayLabel(source: PublicBookSource): string {
  return PUBLIC_SOURCE_DISPLAY_LABELS[source] ?? 'Acervo Aberto';
}

export function getPublicFilterDisplayLabel(filter: PublicLibraryFilter): string {
  if (filter === 'Todas') return 'Todas';
  return getPublicSourceDisplayLabel(filter);
}
