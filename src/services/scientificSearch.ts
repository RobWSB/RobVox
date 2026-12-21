/**
 * RobVox — Serviço de Pesquisa Científica e Cofre Local (`src/services/scientificSearch.ts`)
 *
 * Integra fontes abertas e gratuitas respeitando direitos autorais:
 *  - PubMed (NCBI E-utilities) + filtro rápido de Revisões Cochrane ("Cochrane Database Syst Rev"[Journal])
 *  - OpenAlex (cobertura global + descoberta de PDFs em Acesso Aberto)
 *  - Europe PMC (artigos biomédicos + links diretos de PDF Open Access)
 *  - SciELO / Literatura Latino-Americana (via índice aberto OpenAlex filtrado para periódicos SciELO/LatAm)
 *  - PEDro (Physiotherapy Evidence Database — link externo oficial pré-preenchido)
 *
 * Configuração opcional no `.env`:
 *   VITE_SCIENTIFIC_CONTACT_EMAIL="seu-email@dominio.com"
 *   (recomendado pelo pool educado do OpenAlex e NCBI E-utilities)
 */

export type ScientificSourceId = 'PubMed' | 'Cochrane' | 'OpenAlex' | 'Europe PMC' | 'SciELO';
export type ScientificSourceFilter = 'Todas' | 'PubMed' | 'OpenAlex' | 'Europe PMC' | 'SciELO';

export interface ScientificArticle {
  id: string;
  title: string;
  authors: string[];
  year: number | null;
  journal: string;
  doi: string | null;
  abstract: string;
  source: ScientificSourceId;
  isCochraneReview: boolean;
  isOpenAccess: boolean;
  pdfUrl: string | null;
  officialUrl: string;
  language?: string | null;
}

export interface ScientificSearchParams {
  query: string;
  sourceFilter?: ScientificSourceFilter;
  cochraneOnly?: boolean;
  signal?: AbortSignal;
  bypassCache?: boolean;
}

export interface ScientificSearchResult {
  items: ScientificArticle[];
  fromCache: boolean;
  sourceErrors: Partial<Record<ScientificSourceId, string>>;
}

interface CachedScientificEntry {
  key: string;
  query: string;
  savedAt: number;
  items: ScientificArticle[];
}

const CACHE_STORAGE_KEY = 'robvox_scientific_search_cache_v1';
const VAULT_LINKS_STORAGE_KEY = 'robvox_scientific_vault_links_v1';
const CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutos
const MAX_CACHE_ENTRIES = 15;
const REQUEST_TIMEOUT_MS = 12_000;

// Configure `VITE_SCIENTIFIC_CONTACT_EMAIL` no `.env` para o pool educado do OpenAlex e NCBI
export function getScientificContactEmail(): string {
  try {
    const env = (import.meta as unknown as { env?: Record<string, string | undefined> })?.env;
    const configured = env?.VITE_SCIENTIFIC_CONTACT_EMAIL?.trim();
    if (configured && configured.includes('@')) return configured;
  } catch {
    // ignore
  }
  return 'contato@robvox.app';
}

export function sanitizeHttpsUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (parsed.protocol === 'http:') {
      parsed.protocol = 'https:';
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function normalizeDoi(rawDoi: string | null | undefined): string | null {
  if (!rawDoi || typeof rawDoi !== 'string') return null;
  const cleaned = rawDoi
    .trim()
    .replace(/^https?:\/\/(dx\.)?doi\.org\//i, '')
    .replace(/^doi:\s*/i, '')
    .trim();
  return cleaned || null;
}

export function buildPubMedQuery(query: string, cochraneOnly = false): string {
  const trimmed = query.trim();
  if (!trimmed) {
    return cochraneOnly ? '"Cochrane Database Syst Rev"[Journal]' : '';
  }
  return cochraneOnly ? `(${trimmed}) AND "Cochrane Database Syst Rev"[Journal]` : trimmed;
}

export function buildPedroSearchUrl(query: string): string {
  const trimmed = query.trim();
  if (!trimmed) return 'https://search.pedro.org.au/search';
  return `https://search.pedro.org.au/search?abstract_with_title=${encodeURIComponent(trimmed)}`;
}

/**
 * Reconstrói o resumo legível a partir do `abstract_inverted_index` do OpenAlex.
 */
export function reconstructOpenAlexAbstract(
  invertedIndex: Record<string, number[]> | null | undefined
): string {
  if (!invertedIndex || typeof invertedIndex !== 'object') return '';
  const words: string[] = [];
  for (const [word, positions] of Object.entries(invertedIndex)) {
    if (!Array.isArray(positions)) continue;
    for (const pos of positions) {
      if (typeof pos === 'number' && pos >= 0 && pos < 10_000) {
        words[pos] = word;
      }
    }
  }
  return words.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
}

function stripXmlTags(input: string): string {
  return input
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Faz o parse do XML retornado pelo `efetch.fcgi` do PubMed (funciona no navegador e em Node/testes).
 */
export function parsePubMedXmlArticles(
  xmlText: string,
  cochraneOnly = false
): ScientificArticle[] {
  if (!xmlText || typeof xmlText !== 'string') return [];

  const articleBlocks = xmlText.match(/<PubmedArticle[\s\S]*?<\/PubmedArticle>/g) ?? [];
  const results: ScientificArticle[] = [];

  for (const block of articleBlocks) {
    const pmidMatch = block.match(/<PMID[^>]*>(\d+)<\/PMID>/);
    const pmid = pmidMatch?.[1]?.trim();
    if (!pmid) continue;

    const titleMatch = block.match(/<ArticleTitle[^>]*>([\s\S]*?)<\/ArticleTitle>/);
    const title = stripXmlTags(titleMatch?.[1] || '');
    if (!title) continue;

    const journalMatch =
      block.match(/<Journal>[\s\S]*?<Title[^>]*>([\s\S]*?)<\/Title>/) ||
      block.match(/<ISOAbbreviation[^>]*>([\s\S]*?)<\/ISOAbbreviation>/);
    const journal = stripXmlTags(journalMatch?.[1] || 'PubMed');

    const yearMatch =
      block.match(/<PubDate>[\s\S]*?<Year>(\d{4})<\/Year>/) ||
      block.match(/<PubDate>[\s\S]*?<MedlineDate>(\d{4})/) ||
      block.match(/<ArticleDate[^>]*>[\s\S]*?<Year>(\d{4})<\/Year>/);
    const year = yearMatch ? Number.parseInt(yearMatch[1], 10) : null;

    const authorBlocks = block.match(/<Author\b[^>]*>[\s\S]*?<\/Author>/g) ?? [];
    const authors: string[] = [];
    for (const ab of authorBlocks.slice(0, 8)) {
      const last = stripXmlTags(ab.match(/<LastName[^>]*>([\s\S]*?)<\/LastName>/)?.[1] || '');
      const fore = stripXmlTags(
        ab.match(/<ForeName[^>]*>([\s\S]*?)<\/ForeName>/)?.[1] ||
          ab.match(/<Initials[^>]*>([\s\S]*?)<\/Initials>/)?.[1] ||
          ''
      );
      const collective = stripXmlTags(
        ab.match(/<CollectiveName[^>]*>([\s\S]*?)<\/CollectiveName>/)?.[1] || ''
      );
      if (last) {
        authors.push(fore ? `${fore} ${last}` : last);
      } else if (collective) {
        authors.push(collective);
      }
    }

    const doiMatch = block.match(/<ArticleId\s+IdType="doi"[^>]*>([\s\S]*?)<\/ArticleId>/i);
    const doi = normalizeDoi(doiMatch ? stripXmlTags(doiMatch[1]) : null);

    const pmcMatch = block.match(/<ArticleId\s+IdType="pmc"[^>]*>([\s\S]*?)<\/ArticleId>/i);
    const pmcId = pmcMatch ? stripXmlTags(pmcMatch[1]).toUpperCase() : null;

    const abstractMatches = Array.from(
      block.matchAll(/<AbstractText([^>]*)>([\s\S]*?)<\/AbstractText>/g)
    );
    const abstractParts: string[] = [];
    for (const match of abstractMatches) {
      const attrs = match[1] || '';
      const labelMatch = attrs.match(/Label="([^"]+)"/i);
      const body = stripXmlTags(match[2] || '');
      if (!body) continue;
      abstractParts.push(labelMatch?.[1] ? `${labelMatch[1]}: ${body}` : body);
    }
    const abstract = abstractParts.join('\n\n').trim();

    const isCochrane =
      cochraneOnly || /cochrane database\s+syst/i.test(journal);

    // PMC artigos em acesso aberto possuem renderização PDF pública via Europe PMC
    const pdfUrl =
      pmcId && /^PMC\d+$/.test(pmcId)
        ? `https://europepmc.org/backend/ptpmcrender.fcgi?accid=${pmcId}&blobtype=pdf`
        : null;

    results.push({
      id: `pubmed:${pmid}`,
      title,
      authors: authors.length > 0 ? authors : ['Autores não informados'],
      year: Number.isFinite(year) ? year : null,
      journal,
      doi,
      abstract,
      source: isCochrane ? 'Cochrane' : 'PubMed',
      isCochraneReview: isCochrane,
      isOpenAccess: Boolean(pdfUrl),
      pdfUrl,
      officialUrl: doi ? `https://doi.org/${doi}` : `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`,
    });
  }

  return results;
}

async function fetchJsonWithTimeout<T>(
  url: string,
  signal?: AbortSignal
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });

  try {
    const res = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

async function fetchTextWithTimeout(
  url: string,
  signal?: AbortSignal
): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });

  try {
    const res = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return await res.text();
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

export async function searchPubMedArticles(
  query: string,
  options?: { cochraneOnly?: boolean; limit?: number; signal?: AbortSignal }
): Promise<ScientificArticle[]> {
  const term = buildPubMedQuery(query, Boolean(options?.cochraneOnly));
  if (!term) return [];

  const email = encodeURIComponent(getScientificContactEmail());
  const limit = Math.min(20, Math.max(5, options?.limit ?? 10));
  const esearchUrl =
    `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&retmode=json` +
    `&sort=relevance&retmax=${limit}&tool=RobVox&email=${email}&term=${encodeURIComponent(term)}`;

  const searchData = await fetchJsonWithTimeout<{
    esearchresult?: { idlist?: string[] };
  }>(esearchUrl, options?.signal);

  const ids = searchData.esearchresult?.idlist ?? [];
  if (ids.length === 0) return [];

  const efetchUrl =
    `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi?db=pubmed&retmode=xml` +
    `&tool=RobVox&email=${email}&id=${encodeURIComponent(ids.join(','))}`;

  const xml = await fetchTextWithTimeout(efetchUrl, options?.signal);
  return parsePubMedXmlArticles(xml, Boolean(options?.cochraneOnly));
}

interface OpenAlexWork {
  id?: string;
  doi?: string | null;
  title?: string | null;
  display_name?: string | null;
  publication_year?: number | null;
  language?: string | null;
  abstract_inverted_index?: Record<string, number[]> | null;
  authorships?: Array<{ author?: { display_name?: string } }>;
  open_access?: { is_oa?: boolean; oa_url?: string | null };
  best_oa_location?: {
    pdf_url?: string | null;
    landing_page_url?: string | null;
    source?: { display_name?: string | null };
  } | null;
  primary_location?: {
    pdf_url?: string | null;
    landing_page_url?: string | null;
    source?: { display_name?: string | null; country_code?: string | null };
  } | null;
}

function mapOpenAlexWorkToArticle(
  work: OpenAlexWork,
  sourceOverride?: ScientificSourceId
): ScientificArticle | null {
  const title = (work.display_name || work.title || '').trim();
  if (!title) return null;

  const doi = normalizeDoi(work.doi);
  const journal =
    work.primary_location?.source?.display_name ||
    work.best_oa_location?.source?.display_name ||
    (sourceOverride === 'SciELO' ? 'SciELO / Periódico Latino-Americano' : 'OpenAlex');

  const authors = (work.authorships ?? [])
    .map((a) => a.author?.display_name?.trim())
    .filter((name): name is string => Boolean(name))
    .slice(0, 8);

  const candidatePdf =
    sanitizeHttpsUrl(work.best_oa_location?.pdf_url) ||
    sanitizeHttpsUrl(work.primary_location?.pdf_url) ||
    (work.open_access?.is_oa && work.open_access.oa_url?.toLowerCase().includes('.pdf')
      ? sanitizeHttpsUrl(work.open_access.oa_url)
      : null);

  const officialUrl =
    (doi ? `https://doi.org/${doi}` : null) ||
    sanitizeHttpsUrl(work.primary_location?.landing_page_url) ||
    sanitizeHttpsUrl(work.best_oa_location?.landing_page_url) ||
    sanitizeHttpsUrl(work.id) ||
    'https://openalex.org';

  const isScieloUrl =
    /scielo\./i.test(officialUrl) || /scielo\./i.test(candidatePdf || '') || /scielo/i.test(journal);
  const source: ScientificSourceId = sourceOverride ?? (isScieloUrl ? 'SciELO' : 'OpenAlex');
  const isCochrane = /cochrane database\s+syst/i.test(journal);

  const rawId = (work.id || doi || title).replace(/^https?:\/\/openalex\.org\//i, '');

  return {
    id: `${source.toLowerCase()}:${rawId}`,
    title,
    authors: authors.length > 0 ? authors : ['Autores não informados'],
    year: typeof work.publication_year === 'number' ? work.publication_year : null,
    journal,
    doi,
    abstract: reconstructOpenAlexAbstract(work.abstract_inverted_index),
    source: isCochrane ? 'Cochrane' : source,
    isCochraneReview: isCochrane,
    isOpenAccess: Boolean(candidatePdf),
    pdfUrl: candidatePdf,
    officialUrl,
    language: work.language ?? null,
  };
}

export async function searchOpenAlexArticles(
  query: string,
  options?: { limit?: number; scieloMode?: boolean; signal?: AbortSignal }
): Promise<ScientificArticle[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const limit = Math.min(20, Math.max(5, options?.limit ?? 10));
  const mailto = encodeURIComponent(getScientificContactEmail());
  const filterParam = options?.scieloMode
    ? '&filter=primary_location.source.country_code:BR|AR|CL|CO|MX|PE|UY|PT,is_oa:true'
    : '';
  const url =
    `https://api.openalex.org/works?search=${encodeURIComponent(trimmed)}` +
    `${filterParam}&per-page=${limit}&mailto=${mailto}`;

  const data = await fetchJsonWithTimeout<{ results?: OpenAlexWork[] }>(url, options?.signal);
  const mapped: ScientificArticle[] = [];

  for (const work of data.results ?? []) {
    const item = mapOpenAlexWorkToArticle(work, options?.scieloMode ? 'SciELO' : undefined);
    if (item) mapped.push(item);
  }
  return mapped;
}

interface EuropePmcRecord {
  id?: string;
  pmid?: string;
  pmcid?: string;
  doi?: string;
  title?: string;
  authorString?: string;
  journalTitle?: string;
  pubYear?: string;
  abstractText?: string;
  isOpenAccess?: string;
  fullTextUrlList?: {
    fullTextUrl?: Array<{
      availabilityCode?: string;
      documentStyle?: string;
      url?: string;
    }>;
  };
}

export async function searchEuropePmcArticles(
  query: string,
  options?: { cochraneOnly?: boolean; limit?: number; signal?: AbortSignal }
): Promise<ScientificArticle[]> {
  const trimmed = query.trim();
  if (!trimmed && !options?.cochraneOnly) return [];

  const limit = Math.min(20, Math.max(5, options?.limit ?? 10));
  const queryExpr = options?.cochraneOnly
    ? trimmed
      ? `(${trimmed}) AND JOURNAL:"Cochrane Database Syst Rev"`
      : 'JOURNAL:"Cochrane Database Syst Rev"'
    : trimmed;

  const url =
    `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${encodeURIComponent(queryExpr)}` +
    `&resultType=core&format=json&pageSize=${limit}`;

  const data = await fetchJsonWithTimeout<{
    resultList?: { result?: EuropePmcRecord[] };
  }>(url, options?.signal);

  const results: ScientificArticle[] = [];
  for (const rec of data.resultList?.result ?? []) {
    const title = stripXmlTags(rec.title || '');
    if (!title) continue;

    const doi = normalizeDoi(rec.doi);
    const journal = (rec.journalTitle || 'Europe PMC').trim();
    const year = rec.pubYear ? Number.parseInt(rec.pubYear, 10) : null;
    const authors = (rec.authorString || '')
      .split(',')
      .map((s) => s.replace(/\.$/, '').trim())
      .filter(Boolean)
      .slice(0, 8);

    const oaPdfEntry = (rec.fullTextUrlList?.fullTextUrl ?? []).find(
      (entry) =>
        entry.documentStyle?.toLowerCase() === 'pdf' &&
        (entry.availabilityCode?.toUpperCase() === 'OA' || rec.isOpenAccess === 'Y') &&
        Boolean(sanitizeHttpsUrl(entry.url))
    );

    const pmcPdfFallback =
      rec.isOpenAccess === 'Y' && rec.pmcid && /^PMC\d+$/i.test(rec.pmcid)
        ? `https://europepmc.org/backend/ptpmcrender.fcgi?accid=${rec.pmcid.toUpperCase()}&blobtype=pdf`
        : null;

    const pdfUrl = sanitizeHttpsUrl(oaPdfEntry?.url) || pmcPdfFallback;
    const officialUrl =
      (doi ? `https://doi.org/${doi}` : null) ||
      (rec.pmid ? `https://pubmed.ncbi.nlm.nih.gov/${rec.pmid}/` : null) ||
      `https://europepmc.org/article/MED/${rec.id || ''}`;

    const isCochrane =
      Boolean(options?.cochraneOnly) || /cochrane database\s+syst/i.test(journal);

    results.push({
      id: `europepmc:${rec.pmid || rec.id || doi || title.slice(0, 24)}`,
      title,
      authors: authors.length > 0 ? authors : ['Autores não informados'],
      year: Number.isFinite(year) ? year : null,
      journal,
      doi,
      abstract: stripXmlTags(rec.abstractText || ''),
      source: isCochrane ? 'Cochrane' : 'Europe PMC',
      isCochraneReview: isCochrane,
      isOpenAccess: Boolean(pdfUrl),
      pdfUrl,
      officialUrl,
    });
  }

  return results;
}

function normalizeTitleKey(title: string): string {
  return title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Remove duplicatas entre PubMed, OpenAlex, Europe PMC e SciELO,
 * preservando sempre o resumo mais completo e o link de PDF em Acesso Aberto.
 */
export function dedupeScientificArticles(items: ScientificArticle[]): ScientificArticle[] {
  const byKey = new Map<string, ScientificArticle>();
  const orderedKeys: string[] = [];

  for (const item of items) {
    const key = item.doi
      ? `doi:${item.doi.toLowerCase()}`
      : `title:${normalizeTitleKey(item.title)}`;
    if (!key || key === 'title:') continue;

    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, item);
      orderedKeys.push(key);
      continue;
    }

    // Mescla metadados preservando o melhor resumo e o PDF OA se descoberto por outra base
    byKey.set(key, {
      ...existing,
      abstract:
        item.abstract.length > existing.abstract.length ? item.abstract : existing.abstract,
      isOpenAccess: existing.isOpenAccess || item.isOpenAccess,
      pdfUrl: existing.pdfUrl || item.pdfUrl,
      doi: existing.doi || item.doi,
      isCochraneReview: existing.isCochraneReview || item.isCochraneReview,
      source: existing.isCochraneReview || item.isCochraneReview ? 'Cochrane' : existing.source,
    });
  }

  return orderedKeys
    .map((k) => byKey.get(k)!)
    .sort((a, b) => {
      // Prioriza revisões Cochrane quando relevantes, depois PDFs em Acesso Aberto e ano mais recente
      if (a.isOpenAccess !== b.isOpenAccess) return a.isOpenAccess ? -1 : 1;
      return (b.year ?? 0) - (a.year ?? 0);
    });
}

function readSearchCache(): CachedScientificEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(CACHE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as CachedScientificEntry[];
    if (!Array.isArray(parsed)) return [];
    const now = Date.now();
    return parsed.filter((entry) => now - entry.savedAt < CACHE_TTL_MS);
  } catch {
    return [];
  }
}

function writeSearchCache(entry: CachedScientificEntry): void {
  if (typeof window === 'undefined') return;
  try {
    const current = readSearchCache().filter((item) => item.key !== entry.key);
    const next = [entry, ...current].slice(0, MAX_CACHE_ENTRIES);
    window.localStorage.setItem(CACHE_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore quota errors
  }
}

export function getRecentScientificQueries(): string[] {
  const unique = new Set<string>();
  for (const entry of readSearchCache()) {
    const q = entry.query.trim();
    if (q) unique.add(q);
  }
  return Array.from(unique).slice(0, 6);
}

export async function searchScientificLiterature(
  params: ScientificSearchParams
): Promise<ScientificSearchResult> {
  const query = params.query.trim();
  const sourceFilter = params.sourceFilter ?? 'Todas';
  const cochraneOnly = Boolean(params.cochraneOnly);

  if (!query && !cochraneOnly) {
    return { items: [], fromCache: false, sourceErrors: {} };
  }

  const cacheKey = `${sourceFilter}|${cochraneOnly ? 'cochrane' : 'all'}|${query.toLowerCase()}`;
  if (!params.bypassCache) {
    const cached = readSearchCache().find((entry) => entry.key === cacheKey);
    if (cached && cached.items.length > 0) {
      return { items: cached.items, fromCache: true, sourceErrors: {} };
    }
  }

  const tasks: Array<{ source: ScientificSourceId; run: () => Promise<ScientificArticle[]> }> = [];

  if (cochraneOnly) {
    tasks.push({
      source: 'Cochrane',
      run: () => searchPubMedArticles(query, { cochraneOnly: true, limit: 12, signal: params.signal }),
    });
    if (sourceFilter === 'Todas' || sourceFilter === 'Europe PMC') {
      tasks.push({
        source: 'Europe PMC',
        run: () =>
          searchEuropePmcArticles(query, { cochraneOnly: true, limit: 10, signal: params.signal }),
      });
    }
  } else {
    if (sourceFilter === 'Todas' || sourceFilter === 'PubMed') {
      tasks.push({
        source: 'PubMed',
        run: () => searchPubMedArticles(query, { limit: 10, signal: params.signal }),
      });
    }
    if (sourceFilter === 'Todas' || sourceFilter === 'OpenAlex') {
      tasks.push({
        source: 'OpenAlex',
        run: () => searchOpenAlexArticles(query, { limit: 10, signal: params.signal }),
      });
    }
    if (sourceFilter === 'Todas' || sourceFilter === 'Europe PMC') {
      tasks.push({
        source: 'Europe PMC',
        run: () => searchEuropePmcArticles(query, { limit: 10, signal: params.signal }),
      });
    }
    if (sourceFilter === 'Todas' || sourceFilter === 'SciELO') {
      tasks.push({
        source: 'SciELO',
        run: () => searchOpenAlexArticles(query, { limit: 8, scieloMode: true, signal: params.signal }),
      });
    }
  }

  const settled = await Promise.allSettled(tasks.map((t) => t.run()));
  const collected: ScientificArticle[] = [];
  const sourceErrors: Partial<Record<ScientificSourceId, string>> = {};

  settled.forEach((outcome, index) => {
    const source = tasks[index].source;
    if (outcome.status === 'fulfilled') {
      collected.push(...outcome.value);
    } else {
      sourceErrors[source] = `Não foi possível consultar ${source} agora.`;
    }
  });

  const deduped = dedupeScientificArticles(collected);
  if (deduped.length > 0 && query) {
    writeSearchCache({
      key: cacheKey,
      query,
      savedAt: Date.now(),
      items: deduped,
    });
  }

  return {
    items: deduped,
    fromCache: false,
    sourceErrors,
  };
}

/**
 * Baixa um PDF em Acesso Aberto validando a assinatura binária `%PDF-` antes de salvar no cofre local.
 */
export async function downloadScientificPdfBlob(
  pdfUrl: string,
  signal?: AbortSignal
): Promise<Blob> {
  const safeUrl = sanitizeHttpsUrl(pdfUrl);
  if (!safeUrl) {
    throw new Error('Link de PDF inválido ou inseguro.');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 25_000);
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort, { once: true });

  try {
    const res = await fetch(safeUrl, {
      method: 'GET',
      signal: controller.signal,
      headers: { Accept: 'application/pdf,*/*;q=0.8' },
    });

    if (!res.ok) {
      throw new Error(`O servidor retornou status ${res.status} ao baixar o PDF.`);
    }

    const buffer = await res.arrayBuffer();
    if (buffer.byteLength < 1024) {
      throw new Error('O arquivo retornado não contém um PDF completo.');
    }

    const header = new Uint8Array(buffer.slice(0, 5));
    const isPdfMagic =
      header[0] === 0x25 &&
      header[1] === 0x50 &&
      header[2] === 0x44 &&
      header[3] === 0x46 &&
      header[4] === 0x2d;

    if (!isPdfMagic) {
      throw new Error(
        'Este link retornou uma página HTML em vez do PDF direto. Use "Abrir Fonte Original" para acessar o artigo.'
      );
    }

    return new Blob([buffer], { type: 'application/pdf' });
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

export function buildSafePdfFileName(title: string, year?: number | null): string {
  const clean = title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9\s-]+/g, '')
    .trim()
    .replace(/\s+/g, '_')
    .slice(0, 70);
  const suffix = year ? `_${year}` : '';
  return `${clean || 'artigo_cientifico'}${suffix}.pdf`;
}

export function getSavedScientificVaultLinks(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(VAULT_LINKS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, string>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function saveScientificVaultLink(articleId: string, bookId: string): void {
  if (typeof window === 'undefined') return;
  try {
    const map = getSavedScientificVaultLinks();
    map[articleId] = bookId;
    window.localStorage.setItem(VAULT_LINKS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

export function exportLocalPdfBlob(blob: Blob, fileName: string): void {
  if (typeof document === 'undefined') return;
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName.endsWith('.pdf') ? fileName : `${fileName}.pdf`;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}
