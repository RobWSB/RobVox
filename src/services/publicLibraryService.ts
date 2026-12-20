/**
 * RobVox — Unified Public-Domain Library Service
 *
 * Integrates 4 public-domain Portuguese sources:
 * 1. Portal Domínio Público (MEC) — local curated 20-classic catalog (`src/data/dominioPublicoMec.json`)
 * 2. Projeto Gutenberg via Gutendex API (`https://gutendex.com/books?languages=pt`)
 * 3. Wikisource em Português (`https://pt.wikisource.org/w/api.php?origin=*&format=json`)
 * 4. Open Library API (`https://openlibrary.org/search.json`)
 *
 * Automatically routes CORS-blocked hosts (e.g. gutenberg.org, dominiopublico.gov.br)
 * through `/api/library-proxy?url=...` and falls back to the proxy if a direct browser
 * fetch encounters a CORS or network error.
 */

import mecCatalogRaw from '../data/dominioPublicoMec.json';
import {
  cleanPublicBookText,
  normalizeSearchText,
  sanitizeHttpsCoverUrl,
  sanitizeHttpsExternalUrl,
} from '../utils/publicBookTextCleaner';
import type {
  CatalogBookItem,
  DownloadedPublicBook,
  PublicBookSource,
  PublicLibraryFilter,
} from './publicLibraryStorage';

const PROXY_REQUIRED_HOSTS = new Set([
  'gutenberg.org',
  'www.gutenberg.org',
  'www.dominiopublico.gov.br',
]);

const PROXY_ALLOWED_HOSTS = new Set([
  'gutendex.com',
  'www.gutenberg.org',
  'gutenberg.org',
  'pt.wikisource.org',
  'openlibrary.org',
  'www.dominiopublico.gov.br',
]);

const DEFAULT_FETCH_TIMEOUT_MS = 10000;
const GUTENDEX_SEARCH_TIMEOUT_MS = 6000;

/**
 * Verified Project Gutenberg Portuguese UTF-8 ebook IDs for curated MEC classics.
 * Used as a fast direct source via `/api/library-proxy` so downloads succeed in ~1s
 * even if the third-party Gutendex search index is temporarily slow.
 */
const VERIFIED_MEC_GUTENBERG_IDS: Record<string, number> = {
  'mec-dom-casmurro': 55752,
  'mec-memorias-postumas-de-bras-cubas': 54829,
  'mec-quincas-borba': 55682,
  'mec-o-alienista': 57001,
  'mec-esau-e-jaco': 56737,
  'mec-helena': 67162,
  'mec-iracema': 67740,
  'mec-o-guarani': 67724,
  'mec-os-lusiadas': 3333,
  'mec-a-escrava-isaura': 74475,
};

export const MEC_PUBLIC_CATALOG: CatalogBookItem[] = (
  mecCatalogRaw as Array<{
    id: string;
    title: string;
    author: string;
    category: string;
    year: number;
    source: string;
    format: string;
    coverUrl: string | null;
    summary: string;
  }>
).map((item) => ({
  id: item.id,
  title: item.title,
  author: item.author,
  category: item.category,
  year: Number.isFinite(item.year) ? item.year : null,
  source: 'MEC',
  format: 'txt',
  coverUrl: sanitizeHttpsCoverUrl(item.coverUrl),
  summary: item.summary,
}));

function buildProxyUrl(targetUrl: string): string {
  return `/api/library-proxy?url=${encodeURIComponent(targetUrl)}`;
}

function getHostnameSafe(rawUrl: string): string | null {
  try {
    return new URL(rawUrl).hostname.toLowerCase();
  } catch {
    return null;
  }
}

async function fetchWithTimeout(
  url: string,
  options?: { signal?: AbortSignal; timeoutMs?: number; accept?: string }
): Promise<Response> {
  const controller = new AbortController();
  const timeoutMs = options?.timeoutMs ?? DEFAULT_FETCH_TIMEOUT_MS;
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const forwardAbort = () => controller.abort();
  options?.signal?.addEventListener('abort', forwardAbort, { once: true });

  try {
    return await fetch(url, {
      method: 'GET',
      signal: controller.signal,
      headers: options?.accept ? { Accept: options.accept } : undefined,
    });
  } finally {
    clearTimeout(timer);
    options?.signal?.removeEventListener('abort', forwardAbort);
  }
}

/**
 * Fetches a public-domain resource cleanly:
 * - Hosts known to block browser CORS (`gutenberg.org`, `dominiopublico.gov.br`) go straight through `/api/library-proxy`.
 * - CORS-friendly APIs (`gutendex.com`, `pt.wikisource.org`, `openlibrary.org`) try direct fetch first and
 *   automatically fall back to `/api/library-proxy` if blocked by CORS or network policies.
 */
export async function fetchWithCorsProxyFallback(
  targetUrl: string,
  options?: { signal?: AbortSignal; timeoutMs?: number; accept?: string }
): Promise<Response> {
  const host = getHostnameSafe(targetUrl);
  if (!host) {
    throw new Error('Endereço inválido para consulta na biblioteca.');
  }

  if (PROXY_REQUIRED_HOSTS.has(host)) {
    const proxied = await fetchWithTimeout(buildProxyUrl(targetUrl), options);
    if (!proxied.ok) {
      throw new Error(`Falha ao acessar a fonte (${proxied.status}).`);
    }
    return proxied;
  }

  try {
    const direct = await fetchWithTimeout(targetUrl, options);
    if (direct.ok) return direct;
    if (PROXY_ALLOWED_HOSTS.has(host) && (direct.status === 0 || direct.status >= 500 || direct.status === 403)) {
      const proxied = await fetchWithTimeout(buildProxyUrl(targetUrl), options);
      if (proxied.ok) return proxied;
    }
    throw new Error(`A fonte retornou status ${direct.status}.`);
  } catch (err) {
    if (options?.signal?.aborted) {
      throw err;
    }
    if (PROXY_ALLOWED_HOSTS.has(host)) {
      const proxied = await fetchWithTimeout(buildProxyUrl(targetUrl), options);
      if (proxied.ok) return proxied;
    }
    throw err;
  }
}

// ---------------------------------------------------------------------------
// 1. Portal Domínio Público (MEC) — local 20-book catalog
// ---------------------------------------------------------------------------
export function searchMecCatalog(query: string): CatalogBookItem[] {
  const q = normalizeSearchText(query);
  if (!q) return MEC_PUBLIC_CATALOG;
  const tokens = q.split(' ').filter(Boolean);
  return MEC_PUBLIC_CATALOG.filter((item) => {
    const haystack = normalizeSearchText(
      `${item.title} ${item.author} ${item.category} ${item.summary} ${item.year ?? ''}`
    );
    return tokens.every((tok) => haystack.includes(tok));
  });
}

// ---------------------------------------------------------------------------
// 2. Projeto Gutenberg via Gutendex API (Portuguese)
// ---------------------------------------------------------------------------
interface GutendexBook {
  id: number;
  title?: string;
  authors?: Array<{ name?: string; birth_year?: number | null; death_year?: number | null }>;
  subjects?: string[];
  bookshelves?: string[];
  formats?: Record<string, string>;
}

interface GutendexResponse {
  results?: GutendexBook[];
}

function formatGutenbergAuthor(rawName?: string): string {
  if (!rawName) return 'Autor desconhecido';
  const cleaned = rawName.trim();
  if (cleaned.includes(',')) {
    const [last, first] = cleaned.split(',').map((s) => s.trim());
    if (first && last) return `${first} ${last}`;
  }
  return cleaned;
}

function pickGutenbergFormats(formats?: Record<string, string>): {
  textUrl: string | null;
  htmlUrl: string | null;
  coverUrl: string | null;
} {
  if (!formats) return { textUrl: null, htmlUrl: null, coverUrl: null };
  const entries = Object.entries(formats);

  const findUrl = (pred: (mime: string, url: string) => boolean): string | null => {
    for (const [mime, url] of entries) {
      if (!url || url.endsWith('.zip')) continue;
      if (pred(mime.toLowerCase(), url)) {
        return url.replace(/^http:\/\//i, 'https://');
      }
    }
    return null;
  };

  const textUrl =
    findUrl((m) => m.startsWith('text/plain') && m.includes('utf-8')) ??
    findUrl((m) => m.startsWith('text/plain'));

  const htmlUrl =
    findUrl((m) => m.startsWith('text/html') && m.includes('utf-8')) ??
    findUrl((m) => m.startsWith('text/html'));

  const rawCover = findUrl((m) => m.startsWith('image/jpeg') || m.startsWith('image/png'));
  const coverUrl = sanitizeHttpsCoverUrl(rawCover);

  return { textUrl, htmlUrl, coverUrl };
}

export async function searchGutendex(
  query: string,
  signal?: AbortSignal,
  timeoutMs = GUTENDEX_SEARCH_TIMEOUT_MS
): Promise<CatalogBookItem[]> {
  const params = new URLSearchParams({ languages: 'pt' });
  const trimmed = query.trim();
  if (trimmed) {
    params.set('search', trimmed);
  }

  const url = `https://gutendex.com/books/?${params.toString()}`;
  const res = await fetchWithCorsProxyFallback(url, {
    signal,
    timeoutMs,
    accept: 'application/json',
  });
  const data = (await res.json()) as GutendexResponse;
  const rows = Array.isArray(data?.results) ? data.results : [];

  return rows
    .slice(0, 16)
    .map((book): CatalogBookItem | null => {
      const title = (book.title ?? '').trim();
      if (!title) return null;
      const { textUrl, htmlUrl, coverUrl } = pickGutenbergFormats(book.formats);
      if (!textUrl && !htmlUrl) return null;

      const author = formatGutenbergAuthor(book.authors?.[0]?.name);
      const subject =
        book.bookshelves?.[0]?.replace(/^Browsing:\s*/i, '') ??
        book.subjects?.[0] ??
        'Domínio Público';

      return {
        id: `gutenberg-${book.id}`,
        title,
        author,
        category: subject.length > 36 ? `${subject.slice(0, 34)}…` : subject,
        year: book.authors?.[0]?.death_year ?? null,
        source: 'Gutenberg',
        format: textUrl ? 'txt' : 'html',
        coverUrl,
        summary: `Edição aberta em português disponível em domínio público${subject ? ` (${subject})` : ''}.`,
        textUrl,
        htmlUrl,
        externalId: String(book.id),
      };
    })
    .filter((item): item is CatalogBookItem => item !== null);
}

// ---------------------------------------------------------------------------
// 3. Wikisource em Português
// ---------------------------------------------------------------------------
interface WikisourceSearchItem {
  pageid: number;
  title: string;
  snippet?: string;
}

interface WikisourceSearchResponse {
  query?: {
    search?: WikisourceSearchItem[];
  };
}

function buildWikisourcePageUrl(pageTitle: string): string {
  const normalizedTitle = pageTitle.trim().replace(/\s+/g, '_');
  return `https://pt.wikisource.org/wiki/${encodeURIComponent(normalizedTitle)}`;
}

export async function searchWikisourcePt(
  query: string,
  signal?: AbortSignal
): Promise<CatalogBookItem[]> {
  const effectiveQuery = query.trim() || 'Machado de Assis conto romance';
  const params = new URLSearchParams({
    origin: '*',
    format: 'json',
    action: 'query',
    list: 'search',
    srnamespace: '0',
    srlimit: '12',
    srsearch: effectiveQuery,
  });

  const url = `https://pt.wikisource.org/w/api.php?${params.toString()}`;
  const res = await fetchWithCorsProxyFallback(url, {
    signal,
    accept: 'application/json',
  });
  const data = (await res.json()) as WikisourceSearchResponse;
  const rows = Array.isArray(data?.query?.search) ? data.query.search : [];

  return rows
    .filter((row) => row.title && !row.title.includes(':'))
    .slice(0, 12)
    .map((row): CatalogBookItem => {
      const cleanSnippet = (row.snippet ?? '')
        .replace(/<[^>]+>/g, '')
        .replace(/\s+/g, ' ')
        .trim();

      return {
        id: `wikisource-${row.pageid}`,
        title: row.title,
        author: 'Edição colaborativa aberta',
        category: 'Acervo Colaborativo',
        year: null,
        source: 'Wikisource',
        format: 'html',
        coverUrl: null,
        summary:
          cleanSnippet.length > 20
            ? `${cleanSnippet.slice(0, 140)}…`
            : 'Texto em domínio público disponível em acervo colaborativo aberto.',
        wikisourceTitle: row.title,
        externalId: String(row.pageid),
        sourceUrl: sanitizeHttpsExternalUrl(buildWikisourcePageUrl(row.title)),
        licenseNote: 'Texto disponibilizado sob licença aberta Creative Commons (CC BY-SA).',
      };
    });
}

// ---------------------------------------------------------------------------
// 4. Open Library API
// ---------------------------------------------------------------------------
interface OpenLibraryDoc {
  key?: string;
  title?: string;
  author_name?: string[];
  first_publish_year?: number;
  cover_i?: number;
  subject?: string[];
  ebook_access?: string;
  public_scan_b?: boolean;
  has_fulltext?: boolean;
}

interface OpenLibrarySearchResponse {
  docs?: OpenLibraryDoc[];
}

function isOpenLibraryPublicDomainOrOpenAccess(doc: OpenLibraryDoc): boolean {
  // Strictly accept only works flagged as public / open-access full text,
  // excluding restricted lending ("borrowable", "printdisabled", "no_ebook").
  if (doc.ebook_access === 'public') return true;
  if (doc.public_scan_b === true && doc.ebook_access !== 'borrowable' && doc.ebook_access !== 'printdisabled') {
    return true;
  }
  return false;
}

export async function searchOpenLibrary(
  query: string,
  signal?: AbortSignal
): Promise<CatalogBookItem[]> {
  const baseQuery = query.trim() || 'literatura brasileira classica';
  const params = new URLSearchParams({
    q: `${baseQuery} ebook_access:public`,
    language: 'por',
    limit: '18',
    fields:
      'key,title,author_name,first_publish_year,cover_i,subject,ebook_access,public_scan_b,has_fulltext',
  });

  const url = `https://openlibrary.org/search.json?${params.toString()}`;
  const res = await fetchWithCorsProxyFallback(url, {
    signal,
    accept: 'application/json',
  });
  const data = (await res.json()) as OpenLibrarySearchResponse;
  const docs = Array.isArray(data?.docs) ? data.docs : [];

  return docs
    .filter((doc) => Boolean(doc.title && doc.key) && isOpenLibraryPublicDomainOrOpenAccess(doc))
    .slice(0, 12)
    .map((doc): CatalogBookItem => {
      const coverUrl = doc.cover_i
        ? sanitizeHttpsCoverUrl(`https://covers.openlibrary.org/b/id/${doc.cover_i}-M.jpg`)
        : null;
      const author = doc.author_name?.[0] ?? 'Autor não informado';
      const subject = doc.subject?.[0] ?? 'Domínio Público';
      const cleanKey = (doc.key ?? '').replace(/[^a-zA-Z0-9_-]/g, '');

      return {
        id: `openlibrary-${cleanKey}`,
        title: doc.title ?? 'Obra sem título',
        author,
        category: subject.length > 34 ? `${subject.slice(0, 32)}…` : subject,
        year: typeof doc.first_publish_year === 'number' ? doc.first_publish_year : null,
        source: 'Open Library',
        format: 'txt',
        coverUrl,
        summary: `Obra catalogada em acesso aberto${doc.first_publish_year ? ` (${doc.first_publish_year})` : ''}, com texto obtido automaticamente quando disponível em domínio público.`,
        externalId: doc.key ?? null,
      };
    });
}

// ---------------------------------------------------------------------------
// Unified Multi-Source Search
// ---------------------------------------------------------------------------
export interface PublicLibrarySearchResult {
  items: CatalogBookItem[];
  sourceErrors: Partial<Record<PublicBookSource, string>>;
}

export async function searchPublicLibrary(
  query: string,
  filter: PublicLibraryFilter,
  signal?: AbortSignal
): Promise<PublicLibrarySearchResult> {
  const sourceErrors: Partial<Record<PublicBookSource, string>> = {};

  if (filter === 'MEC') {
    return { items: searchMecCatalog(query), sourceErrors };
  }

  const tasks: Array<Promise<{ source: PublicBookSource; items: CatalogBookItem[] }>> = [];

  if (filter === 'Todas') {
    tasks.push(Promise.resolve({ source: 'MEC', items: searchMecCatalog(query) }));
  }

  if (filter === 'Todas' || filter === 'Gutenberg') {
    tasks.push(
      searchGutendex(query, signal)
        .then((items) => ({ source: 'Gutenberg' as const, items }))
        .catch(() => {
          sourceErrors.Gutenberg = 'Não foi possível consultar o Acervo Internacional agora.';
          return { source: 'Gutenberg' as const, items: [] };
        })
    );
  }

  if (filter === 'Todas' || filter === 'Wikisource') {
    tasks.push(
      searchWikisourcePt(query, signal)
        .then((items) => ({ source: 'Wikisource' as const, items }))
        .catch(() => {
          sourceErrors.Wikisource = 'Não foi possível consultar o Acervo Colaborativo agora.';
          return { source: 'Wikisource' as const, items: [] };
        })
    );
  }

  if (filter === 'Todas' || filter === 'Open Library') {
    tasks.push(
      searchOpenLibrary(query, signal)
        .then((items) => ({ source: 'Open Library' as const, items }))
        .catch(() => {
          sourceErrors['Open Library'] = 'Não foi possível consultar o Catálogo Aberto agora.';
          return { source: 'Open Library' as const, items: [] };
        })
    );
  }

  const settled = await Promise.all(tasks);
  const combined: CatalogBookItem[] = [];
  const seenKeys = new Set<string>();

  for (const group of settled) {
    for (const item of group.items) {
      const dedupeKey = `${item.source}:${normalizeSearchText(item.title)}:${normalizeSearchText(item.author)}`;
      if (seenKeys.has(dedupeKey)) continue;
      seenKeys.add(dedupeKey);
      combined.push(item);
    }
  }

  return { items: combined, sourceErrors };
}

// ---------------------------------------------------------------------------
// Text Extraction & Download for Private Offline Storage
// ---------------------------------------------------------------------------
async function fetchWikisourcePageClean(
  pageTitle: string,
  signal?: AbortSignal
): Promise<{ raw: string; format: 'txt' | 'html' } | null> {
  // 1. Try Wikisource clean plain-text extract first
  const extractParams = new URLSearchParams({
    origin: '*',
    format: 'json',
    action: 'query',
    prop: 'extracts',
    explaintext: '1',
    redirects: '1',
    titles: pageTitle,
  });
  const extractUrl = `https://pt.wikisource.org/w/api.php?${extractParams.toString()}`;
  const extractRes = await fetchWithCorsProxyFallback(extractUrl, {
    signal,
    accept: 'application/json',
  });
  const extractJson = (await extractRes.json()) as {
    query?: { pages?: Record<string, { extract?: string; missing?: string }> };
  };
  const pagesMap = extractJson?.query?.pages ?? {};
  const firstPage = Object.values(pagesMap)[0];
  const plainExtract = firstPage?.extract?.trim() ?? '';

  if (plainExtract.length >= 400) {
    return { raw: plainExtract, format: 'txt' };
  }

  // 2. Fallback to action=parse HTML (handles Wikisource transcluded pages cleanly)
  const parseParams = new URLSearchParams({
    origin: '*',
    format: 'json',
    action: 'parse',
    page: pageTitle,
    prop: 'text|links',
    redirects: '1',
  });
  const parseUrl = `https://pt.wikisource.org/w/api.php?${parseParams.toString()}`;
  const parseRes = await fetchWithCorsProxyFallback(parseUrl, {
    signal,
    accept: 'application/json',
  });
  const parseJson = (await parseRes.json()) as {
    parse?: {
      title?: string;
      text?: { '*'?: string };
      links?: Array<{ ns?: number; '*'?: string; exists?: string }>;
    };
  };
  const resolvedTitle = parseJson?.parse?.title || pageTitle;
  const html = parseJson?.parse?.text?.['*']?.trim() ?? '';

  // 3. If the Wikisource root page is an index of subpage chapters (e.g. "O Cortiço/I"),
  //    gather the first batch of chapter subpages so the user gets full readable literary text.
  const subpageLinks = (parseJson?.parse?.links ?? [])
    .filter(
      (link) =>
        link.ns === 0 &&
        typeof link['*'] === 'string' &&
        link['*'].startsWith(`${resolvedTitle}/`)
    )
    .map((link) => link['*'] as string)
    .slice(0, 12);

  if (subpageLinks.length >= 2) {
    const batchTitles = subpageLinks.join('|');
    const subParams = new URLSearchParams({
      origin: '*',
      format: 'json',
      action: 'query',
      prop: 'extracts',
      explaintext: '1',
      redirects: '1',
      titles: batchTitles,
    });
    try {
      const subRes = await fetchWithCorsProxyFallback(
        `https://pt.wikisource.org/w/api.php?${subParams.toString()}`,
        { signal, accept: 'application/json' }
      );
      const subJson = (await subRes.json()) as {
        query?: { pages?: Record<string, { title?: string; extract?: string }> };
      };
      const pagesByTitle = new Map<string, string>();
      for (const p of Object.values(subJson?.query?.pages ?? {})) {
        if (p.title && p.extract && p.extract.trim().length > 80) {
          pagesByTitle.set(p.title, p.extract.trim());
        }
      }
      const orderedParts = subpageLinks
        .map((t) => {
          const body = pagesByTitle.get(t);
          if (!body) return null;
          const chapterLabel = t.slice(resolvedTitle.length + 1);
          return `${chapterLabel}\n\n${body}`;
        })
        .filter((part): part is string => Boolean(part));

      if (orderedParts.length > 0) {
        return {
          raw: `${resolvedTitle}\n\n${orderedParts.join('\n\n')}`,
          format: 'txt',
        };
      }
    } catch {
      // Fall through to root HTML if subpage fetch fails
    }
  }

  if (html.length >= 250) {
    return { raw: html, format: 'html' };
  }

  return plainExtract.length >= 120 ? { raw: plainExtract, format: 'txt' } : null;
}

async function fetchDirectGutenbergText(
  textUrl: string | null | undefined,
  htmlUrl: string | null | undefined,
  signal?: AbortSignal
): Promise<{ raw: string; format: 'txt' | 'html' } | null> {
  if (textUrl) {
    try {
      const res = await fetchWithCorsProxyFallback(textUrl, {
        signal,
        accept: 'text/plain; charset=utf-8, text/plain',
      });
      const text = await res.text();
      if (text.trim().length >= 300) {
        return { raw: text, format: 'txt' };
      }
    } catch {
      // Try HTML fallback below
    }
  }

  if (htmlUrl) {
    const res = await fetchWithCorsProxyFallback(htmlUrl, {
      signal,
      accept: 'text/html; charset=utf-8, text/html',
    });
    const html = await res.text();
    if (html.trim().length >= 300) {
      return { raw: html, format: 'html' };
    }
  }

  return null;
}

function scoreBookMatch(candidate: CatalogBookItem, targetTitle: string, targetAuthor: string): number {
  const normTargetTitle = normalizeSearchText(targetTitle);
  const normTargetAuthor = normalizeSearchText(targetAuthor);
  const normCandTitle = normalizeSearchText(candidate.title);
  const normCandAuthor = normalizeSearchText(candidate.author);

  let score = 0;
  if (normCandTitle === normTargetTitle) score += 100;
  else if (normCandTitle.includes(normTargetTitle) || normTargetTitle.includes(normCandTitle)) {
    score += 65;
  } else {
    const titleWords = normTargetTitle.split(' ').filter((w) => w.length > 2);
    const hits = titleWords.filter((w) => normCandTitle.includes(w)).length;
    if (titleWords.length > 0) {
      score += Math.round((hits / titleWords.length) * 50);
    }
  }

  if (normTargetAuthor) {
    const lastWord = normTargetAuthor.split(' ').pop() ?? '';
    if (lastWord.length > 2 && normCandAuthor.includes(lastWord)) {
      score += 35;
    }
  }

  return score;
}

async function resolveTextViaGutendexOrWikisource(
  item: CatalogBookItem,
  signal?: AbortSignal
): Promise<{
  raw: string;
  format: 'txt' | 'html';
  resolvedFromSource: PublicBookSource;
  coverUrl: string | null;
  sourceUrl: string | null;
  licenseNote: string | null;
}> {
  // 0. Fast path: verified Project Gutenberg mirror for curated classics (via /api/library-proxy)
  const verifiedGutenbergId = VERIFIED_MEC_GUTENBERG_IDS[item.id];
  if (verifiedGutenbergId) {
    const directUrl = `https://www.gutenberg.org/ebooks/${verifiedGutenbergId}.txt.utf-8`;
    try {
      const direct = await fetchDirectGutenbergText(directUrl, null, signal);
      if (direct) {
        return {
          ...direct,
          resolvedFromSource: 'Gutenberg',
          coverUrl: item.coverUrl,
          sourceUrl: item.sourceUrl ?? null,
          licenseNote: item.licenseNote ?? null,
        };
      }
    } catch {
      // Fall through to Gutendex & Wikisource PT
    }
  }

  // 1. Try Gutendex PT (snappy 5.5s timeout so slow third-party API never stalls downloads)
  const queries = [item.title.trim()];

  for (const q of queries) {
    try {
      const results = await searchGutendex(q, signal, 5500);
      const ranked = results
        .map((cand) => ({ cand, score: scoreBookMatch(cand, item.title, item.author) }))
        .filter((entry) => entry.score >= 35)
        .sort((a, b) => b.score - a.score);

      for (const { cand } of ranked.slice(0, 2)) {
        const fetched = await fetchDirectGutenbergText(cand.textUrl, cand.htmlUrl, signal);
        if (fetched) {
          return {
            ...fetched,
            resolvedFromSource: 'Gutenberg',
            coverUrl: item.coverUrl ?? cand.coverUrl,
            sourceUrl: item.sourceUrl ?? null,
            licenseNote: item.licenseNote ?? null,
          };
        }
      }
    } catch {
      // Proceed immediately to Wikisource PT fallback
    }
  }

  // 2. Fallback to Wikisource PT (exact title first, then search) — preserve CC BY-SA sourceUrl
  try {
    const exact = await fetchWikisourcePageClean(item.title, signal);
    if (exact) {
      return {
        ...exact,
        resolvedFromSource: 'Wikisource',
        coverUrl: item.coverUrl,
        sourceUrl: sanitizeHttpsExternalUrl(buildWikisourcePageUrl(item.title)),
        licenseNote: 'Texto disponibilizado sob licença aberta Creative Commons (CC BY-SA).',
      };
    }
  } catch {
    // Continue to Wikisource search
  }

  try {
    const wsCandidates = await searchWikisourcePt(`${item.title} ${item.author}`, signal);
    const best = wsCandidates
      .map((cand) => ({ cand, score: scoreBookMatch(cand, item.title, item.author) }))
      .sort((a, b) => b.score - a.score)[0];

    if (best && best.cand.wikisourceTitle) {
      const extracted = await fetchWikisourcePageClean(best.cand.wikisourceTitle, signal);
      if (extracted) {
        return {
          ...extracted,
          resolvedFromSource: 'Wikisource',
          coverUrl: item.coverUrl,
          sourceUrl: sanitizeHttpsExternalUrl(
            best.cand.sourceUrl || buildWikisourcePageUrl(best.cand.wikisourceTitle)
          ),
          licenseNote: 'Texto disponibilizado sob licença aberta Creative Commons (CC BY-SA).',
        };
      }
    }
  } catch {
    // Handled below
  }

  throw new Error(
    'Não encontramos o texto completo aberto desta obra no momento. Tente outra edição ou verifique sua conexão.'
  );
}

/**
 * Downloads, cleans, and packages a public-domain book into a `DownloadedPublicBook`
 * ready for private offline IndexedDB storage and neural voice playback.
 */
export async function downloadPublicBookContent(
  item: CatalogBookItem,
  signal?: AbortSignal
): Promise<DownloadedPublicBook> {
  let raw = '';
  let format: 'txt' | 'html' = item.format;
  let resolvedFromSource: PublicBookSource = item.source;
  let coverUrl: string | null = sanitizeHttpsCoverUrl(item.coverUrl);
  let sourceUrl: string | null = sanitizeHttpsExternalUrl(item.sourceUrl);
  let licenseNote: string | null = item.licenseNote ?? null;

  if (item.source === 'Gutenberg') {
    const direct = await fetchDirectGutenbergText(item.textUrl, item.htmlUrl, signal);
    if (!direct) {
      const fallback = await resolveTextViaGutendexOrWikisource(item, signal);
      raw = fallback.raw;
      format = fallback.format;
      resolvedFromSource = fallback.resolvedFromSource;
      coverUrl = coverUrl ?? fallback.coverUrl;
      sourceUrl = sourceUrl ?? fallback.sourceUrl;
      licenseNote = licenseNote ?? fallback.licenseNote;
    } else {
      raw = direct.raw;
      format = direct.format;
      resolvedFromSource = 'Gutenberg';
    }
  } else if (item.source === 'Wikisource') {
    const wsTitle = item.wikisourceTitle || item.title;
    const direct = await fetchWikisourcePageClean(wsTitle, signal);
    if (!direct) {
      throw new Error('Não foi possível extrair o texto desta edição no acervo colaborativo.');
    }
    raw = direct.raw;
    format = direct.format;
    resolvedFromSource = 'Wikisource';
    sourceUrl = sourceUrl ?? sanitizeHttpsExternalUrl(buildWikisourcePageUrl(wsTitle));
    licenseNote =
      licenseNote ?? 'Texto disponibilizado sob licença aberta Creative Commons (CC BY-SA).';
  } else {
    // Curated classics & open-catalog entries auto-resolve clean text via open archives
    const resolved = await resolveTextViaGutendexOrWikisource(item, signal);
    raw = resolved.raw;
    format = resolved.format;
    resolvedFromSource = resolved.resolvedFromSource;
    coverUrl = coverUrl ?? resolved.coverUrl;
    sourceUrl = sourceUrl ?? resolved.sourceUrl;
    licenseNote = licenseNote ?? resolved.licenseNote;
  }

  const cleaned = cleanPublicBookText(raw, format);
  if (cleaned.paragraphs.length === 0 || cleaned.wordCount < 30) {
    throw new Error(
      'O texto obtido para esta obra estava incompleto ou vazio. Tente outra coleção ou edição.'
    );
  }

  const now = Date.now();
  return {
    id: item.id,
    title: item.title,
    author: item.author,
    category: item.category,
    year: item.year,
    source: item.source,
    resolvedFromSource,
    coverUrl,
    summary: item.summary,
    sourceUrl,
    licenseNote,
    cleanText: cleaned.cleanText,
    paragraphs: cleaned.paragraphs,
    pages: cleaned.pages,
    wordCount: cleaned.wordCount,
    downloadedAt: now,
    lastReadAt: now,
    currentPage: 1,
    currentSentenceIndex: 0,
    progressPercent: 0,
  };
}
