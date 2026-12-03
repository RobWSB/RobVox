import test from 'node:test';
import assert from 'node:assert/strict';
import {
  filterAndSortBooks,
  extractLibraryTaxonomies,
  calculateProgressPercent,
  formatBytesPt,
} from './libraryFilters';
import type { BookRecord } from '../types/robvox';

const sampleBooks: BookRecord[] = [
  {
    id: '1',
    title: 'Introdução à Tipografia Digital',
    originalFileName: 'tipografia.pdf',
    fileSizeBytes: 204800,
    totalPages: 20,
    currentPage: 8,
    progressPercent: 40,
    coverDataUrl: null,
    folder: 'Design',
    tags: ['Editorial', 'Leitura'],
    isFavorite: true,
    hasTextLayer: true,
    addedAt: 1000,
    lastReadAt: 5000,
  },
  {
    id: '2',
    title: 'Guia de Estudos em Neurociência',
    originalFileName: 'neurociencia.pdf',
    fileSizeBytes: 512000,
    totalPages: 10,
    currentPage: 10,
    progressPercent: 100,
    coverDataUrl: null,
    folder: 'Estudos',
    tags: ['Ciência'],
    isFavorite: false,
    hasTextLayer: true,
    addedAt: 2000,
    lastReadAt: 3000,
  },
  {
    id: '3',
    title: 'Manual Técnico Offline',
    originalFileName: 'manual.pdf',
    fileSizeBytes: 102400,
    totalPages: 5,
    currentPage: 1,
    progressPercent: 0,
    coverDataUrl: null,
    folder: 'Estudos',
    tags: ['Privacidade'],
    isFavorite: false,
    hasTextLayer: false,
    addedAt: 4000,
    lastReadAt: null,
  },
];

test('filterAndSortBooks filters by reading status, favorites, folder, tag, and accent-insensitive query', () => {
  assert.equal(filterAndSortBooks(sampleBooks, 'reading', '', null, null).length, 1);
  assert.equal(filterAndSortBooks(sampleBooks, 'completed', '', null, null)[0].id, '2');
  assert.equal(filterAndSortBooks(sampleBooks, 'favorites', '', null, null)[0].id, '1');
  assert.equal(filterAndSortBooks(sampleBooks, 'recent', '', null, null).map((b) => b.id).join(','), '1,2');
  assert.equal(filterAndSortBooks(sampleBooks, 'all', 'neurociencia', null, null)[0].id, '2');
  assert.equal(filterAndSortBooks(sampleBooks, 'all', '', 'Estudos', 'Privacidade')[0].id, '3');
});

test('extractLibraryTaxonomies collects unique sorted folders and tags', () => {
  const tax = extractLibraryTaxonomies(sampleBooks);
  assert.deepEqual(tax.folders, ['Design', 'Estudos']);
  assert.deepEqual(tax.tags, ['Ciência', 'Editorial', 'Leitura', 'Privacidade']);
});

test('calculateProgressPercent and formatBytesPt return accurate values', () => {
  assert.equal(calculateProgressPercent(1, 1), 100);
  assert.equal(calculateProgressPercent(5, 20), 25);
  assert.equal(formatBytesPt(1536), '1,5 KB');
  assert.equal(formatBytesPt(2 * 1024 * 1024), '2,0 MB');
});
