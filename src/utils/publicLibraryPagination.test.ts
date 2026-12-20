import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildBookDedupeKey,
  createEmptyPaginationCursor,
  dedupeCatalogBooks,
  hasMoreLibraryPages,
} from './publicLibraryPagination.ts';
import type { CatalogBookItem } from '../services/publicLibraryStorage.ts';

function makeBook(partial: Partial<CatalogBookItem> & Pick<CatalogBookItem, 'id' | 'title' | 'author' | 'source'>): CatalogBookItem {
  return {
    category: 'Romance',
    year: 1899,
    format: 'txt',
    coverUrl: null,
    summary: 'Resumo de teste.',
    ...partial,
  };
}

test('hasMoreLibraryPages reflects active pagination cursors across sources', () => {
  assert.equal(hasMoreLibraryPages(createEmptyPaginationCursor()), false);
  assert.equal(
    hasMoreLibraryPages({
      gutenbergNextUrl: 'https://gutendex.com/books/?page=2',
      wikisourceOffset: null,
      openLibraryPage: null,
      mecDone: true,
    }),
    true
  );
  assert.equal(
    hasMoreLibraryPages({
      gutenbergNextUrl: null,
      wikisourceOffset: 20,
      openLibraryPage: null,
      mecDone: true,
    }),
    true
  );
  assert.equal(
    hasMoreLibraryPages({
      gutenbergNextUrl: null,
      wikisourceOffset: null,
      openLibraryPage: 2,
      mecDone: true,
    }),
    true
  );
});

test('dedupeCatalogBooks eliminates cross-source duplicates by normalized title and author surname', () => {
  const mecDom = makeBook({
    id: 'mec-dom-casmurro',
    title: 'Dom Casmurro',
    author: 'Machado de Assis',
    source: 'MEC',
  });
  const gutenbergDom = makeBook({
    id: 'gutenberg-55752',
    title: 'Dom Casmurro',
    author: 'Joaquim Maria Machado de Assis',
    source: 'Gutenberg',
  });
  const wikisourceDom = makeBook({
    id: 'wikisource-5030',
    title: 'Dom Casmurro',
    author: 'Edição colaborativa aberta',
    source: 'Wikisource',
  });
  const iracema = makeBook({
    id: 'mec-iracema',
    title: 'Iracema',
    author: 'José de Alencar',
    source: 'MEC',
  });

  const merged = dedupeCatalogBooks([mecDom], [gutenbergDom, wikisourceDom, iracema]);
  assert.equal(merged.length, 2);
  assert.deepEqual(
    merged.map((b) => b.id),
    ['mec-dom-casmurro', 'mec-iracema']
  );
});

test('dedupeCatalogBooks preserves pagination append order and skips exact ID collisions', () => {
  const page1 = [
    makeBook({ id: 'ws-1', title: 'Contos Fluminenses', author: 'Machado de Assis', source: 'Wikisource' }),
    makeBook({ id: 'ws-2', title: 'Várias Histórias', author: 'Machado de Assis', source: 'Wikisource' }),
  ];
  const page2 = [
    makeBook({ id: 'ws-2', title: 'Várias Histórias', author: 'Machado de Assis', source: 'Wikisource' }),
    makeBook({ id: 'ws-3', title: 'Papéis Avulsos', author: 'Machado de Assis', source: 'Wikisource' }),
  ];

  const merged = dedupeCatalogBooks(page1, page2);
  assert.equal(merged.length, 3);
  assert.deepEqual(
    merged.map((b) => b.id),
    ['ws-1', 'ws-2', 'ws-3']
  );
});

test('buildBookDedupeKey normalizes accents and edition suffixes cleanly', () => {
  assert.equal(
    buildBookDedupeKey({ title: 'Memórias Póstumas de Brás Cubas', author: 'Machado de Assis' }),
    buildBookDedupeKey({ title: 'Memorias Postumas de Bras Cubas (Romance)', author: 'J. M. Machado de Assis' })
  );
});
