/**
 * RobVox — Aba/Modal de Pesquisa Científica e Cofre Local (`src/components/ScientificSearchModal.tsx`)
 *
 * Permite pesquisar artigos em bases científicas abertas (PubMed, Revisões Cochrane,
 * OpenAlex, Europe PMC, SciELO + link oficial pré-preenchido do PEDro), ouvir resumos
 * diretamente com o motor TTS do RobVox e salvar PDFs em Acesso Aberto no cofre offline
 * (IndexedDB) para leitura, narração completa ou exportação de cópia local.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  FileDown,
  FlaskConical,
  FolderLock,
  Headphones,
  Loader2,
  Pause,
  Search,
  Volume2,
  X,
} from 'lucide-react';
import { useTTS } from '../contexts/TTSContext';
import { useAppLicense } from '../contexts/LicenseContext';
import { useHistoryBackClose } from '../hooks/useHistoryBackClose';
import { BackNavButton } from './BackNavButton';
import { getBookBlob, saveBookWithBlob } from '../services/storage';
import { inspectPdfForImport } from '../services/pdfEngine';
import { computeSha256Hex } from '../utils/security';
import {
  splitTextIntoSentences,
  type NarrationSentence,
} from '../utils/sentenceSplitter';
import type { LanguageCode } from '../types/robvox';
import {
  buildPedroSearchUrl,
  buildSafePdfFileName,
  downloadScientificPdfBlob,
  exportLocalPdfBlob,
  getRecentScientificQueries,
  getSavedScientificVaultLinks,
  saveScientificVaultLink,
  searchScientificLiterature,
  type ScientificArticle,
  type ScientificSourceFilter,
  type ScientificSourceId,
} from '../services/scientificSearch';
import type { BookRecord } from '../types/robvox';
import type { ToastMessage } from './ToastHost';

interface ScientificSearchModalProps {
  open: boolean;
  books: BookRecord[];
  onClose: () => void;
  onVaultBookAdded: (book: BookRecord) => void;
  onOpenVaultBook: (book: BookRecord, options?: { autoPlay?: boolean }) => void;
  onShowToast: (type: ToastMessage['type'], message: string) => void;
}

const SOURCE_FILTERS: Array<{ id: ScientificSourceFilter; label: string }> = [
  { id: 'Todas', label: 'Todas as bases' },
  { id: 'PubMed', label: 'PubMed' },
  { id: 'OpenAlex', label: 'OpenAlex' },
  { id: 'Europe PMC', label: 'Europe PMC' },
  { id: 'SciELO', label: 'SciELO' },
];

export function ScientificSearchModal({
  open,
  books,
  onClose,
  onVaultBookAdded,
  onOpenVaultBook,
  onShowToast,
}: ScientificSearchModalProps) {
  const tts = useTTS();
  const { canUse, requestUpgrade } = useAppLicense();
  const canUseScientificSearch = canUse('scientific_search');

  const [activeTab, setActiveTab] = useState<'search' | 'vault'>('search');
  const [query, setQuery] = useState('');
  const [sourceFilter, setSourceFilter] = useState<ScientificSourceFilter>('Todas');
  const [cochraneOnly, setCochraneOnly] = useState(false);
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<ScientificArticle[]>([]);
  const [fromCache, setFromCache] = useState(false);
  const [sourceErrors, setSourceErrors] = useState<Partial<Record<ScientificSourceId, string>>>({});
  const [hasSearched, setHasSearched] = useState(false);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [savingIds, setSavingIds] = useState<Record<string, boolean>>({});
  const [speakingArticleId, setSpeakingArticleId] = useState<string | null>(null);
  const [recentQueries, setRecentQueries] = useState<string[]>(() => getRecentScientificQueries());
  const [vaultLinks, setVaultLinks] = useState<Record<string, string>>(() =>
    getSavedScientificVaultLinks()
  );

  const abortRef = useRef<AbortController | null>(null);

  useHistoryBackClose(open, onClose, 'scientific-search-modal');

  useEffect(() => {
    if (!open) return;
    if (!canUseScientificSearch) {
      requestUpgrade('scientific_search');
      onClose();
      return;
    }
    setRecentQueries(getRecentScientificQueries());
    setVaultLinks(getSavedScientificVaultLinks());

    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('keydown', handleEsc);
      abortRef.current?.abort();
    };
  }, [canUseScientificSearch, onClose, open, requestUpgrade]);

  // Sincroniza estado de leitura do resumo caso usuário pause/pare pelo mini-player
  useEffect(() => {
    if (!tts.isPlaying && speakingArticleId) {
      setSpeakingArticleId(null);
    }
  }, [speakingArticleId, tts.isPlaying]);

  const booksById = useMemo(() => {
    const map = new Map<string, BookRecord>();
    for (const book of books) {
      map.set(book.id, book);
    }
    return map;
  }, [books]);

  const scientificVaultBooks = useMemo(
    () =>
      books.filter(
        (b) => b.folder === 'Pesquisa Científica' || b.tags.includes('científico')
      ),
    [books]
  );

  const runSearch = useCallback(
    async (override?: {
      query?: string;
      sourceFilter?: ScientificSourceFilter;
      cochraneOnly?: boolean;
      bypassCache?: boolean;
    }) => {
      if (!canUseScientificSearch) {
        requestUpgrade('scientific_search');
        onClose();
        return;
      }

      const targetQuery = (override?.query ?? query).trim();
      const targetFilter = override?.sourceFilter ?? sourceFilter;
      const targetCochrane = override?.cochraneOnly ?? cochraneOnly;

      if (!targetQuery && !targetCochrane) {
        onShowToast('info', 'Digite um tema, doença, intervenção ou autor para pesquisar.');
        return;
      }

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setLoading(true);
      setHasSearched(true);
      setSourceErrors({});

      try {
        const res = await searchScientificLiterature({
          query: targetQuery,
          sourceFilter: targetFilter,
          cochraneOnly: targetCochrane,
          signal: controller.signal,
          bypassCache: override?.bypassCache,
        });
        if (controller.signal.aborted) return;

        setResults(res.items);
        setFromCache(res.fromCache);
        setSourceErrors(res.sourceErrors);
        setRecentQueries(getRecentScientificQueries());
      } catch {
        if (!controller.signal.aborted) {
          setResults([]);
          onShowToast(
            'error',
            'Não foi possível consultar as bases científicas. Verifique sua conexão.'
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    },
    [canUseScientificSearch, cochraneOnly, onClose, onShowToast, query, requestUpgrade, sourceFilter]
  );

  const handleToggleSpeakAbstract = useCallback(
    (article: ScientificArticle) => {
      if (!canUseScientificSearch) {
        requestUpgrade('scientific_search');
        onClose();
        return;
      }
      if (speakingArticleId === article.id && tts.isPlaying) {
        tts.pause();
        setSpeakingArticleId(null);
        return;
      }

      const fullSpeechText = article.abstract
        ? `${article.title}. ${article.abstract}`
        : `${article.title}. Resumo indisponível nesta base; utilize o link oficial para consultar o artigo.`;

      const rawSentences = splitTextIntoSentences(fullSpeechText);
      const docLang: LanguageCode =
        article.language === 'pt' || article.source === 'SciELO' ? 'pt-BR' : 'en';

      if (rawSentences.length > 0) {
        const pdfHash = `sci-${article.id}`;
        const sentences: NarrationSentence[] = rawSentences.map((text, index) => ({
          id: `${pdfHash}-s${index}`,
          pageNumber: 1,
          blockIndex: index,
          sentenceIndexInPage: index,
          text,
          blockType: index === 0 ? 'heading' : 'paragraph',
        }));

        const virtualBook: BookRecord = {
          id: `sci-abstract-${article.id}`,
          pdfHash,
          title: article.title,
          originalFileName: buildSafePdfFileName(article.title, article.year),
          fileSizeBytes: fullSpeechText.length,
          totalPages: 1,
          currentPage: 1,
          currentSentenceIndex: 0,
          progressPercent: 0,
          coverDataUrl: null,
          folder: 'Pesquisa Científica',
          tags: ['científico', article.source],
          isFavorite: false,
          hasTextLayer: true,
          addedAt: Date.now(),
          lastReadAt: Date.now(),
        };

        tts.bindSession({
          book: virtualBook,
          pdfHash,
          documentLanguage: docLang,
          volatile: true,
          currentPage: 1,
          totalPages: 1,
          sentences,
          onRequestPageTurn: () => undefined,
          onPersistPosition: () => undefined,
        });
        tts.play(0);
        setSpeakingArticleId(article.id);
      } else {
        tts.speakSnippet(fullSpeechText, docLang);
        setSpeakingArticleId(article.id);
      }
    },
    [canUseScientificSearch, onClose, requestUpgrade, speakingArticleId, tts]
  );

  const handleSavePdfToVault = useCallback(
    async (article: ScientificArticle) => {
      if (!canUseScientificSearch) {
        requestUpgrade('scientific_search');
        onClose();
        return;
      }
      if (!article.pdfUrl || savingIds[article.id]) return;

      const existingBookId = vaultLinks[article.id];
      const existingBook = existingBookId ? booksById.get(existingBookId) : undefined;
      if (existingBook) {
        onOpenVaultBook(existingBook, { autoPlay: false });
        onClose();
        return;
      }

      setSavingIds((prev) => ({ ...prev, [article.id]: true }));
      try {
        const blob = await downloadScientificPdfBlob(article.pdfUrl);
        const arrayBuffer = await blob.arrayBuffer();
        const [pdfInfo, pdfHash] = await Promise.all([
          inspectPdfForImport(arrayBuffer),
          computeSha256Hex(arrayBuffer),
        ]);

        const safeFileName = buildSafePdfFileName(article.title, article.year);
        const record: BookRecord = {
          id: `sci_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          pdfHash,
          title: article.title,
          originalFileName: safeFileName,
          fileSizeBytes: blob.size,
          totalPages: pdfInfo.totalPages,
          currentPage: 1,
          currentSentenceIndex: 0,
          progressPercent: 0,
          coverDataUrl: pdfInfo.coverDataUrl,
          folder: 'Pesquisa Científica',
          tags: ['científico', article.source, ...(article.doi ? [`DOI:${article.doi}`] : [])],
          isFavorite: false,
          hasTextLayer: pdfInfo.hasTextLayer,
          addedAt: Date.now(),
          lastReadAt: null,
        };

        await saveBookWithBlob(record, blob);
        saveScientificVaultLink(article.id, record.id);
        setVaultLinks((prev) => ({ ...prev, [article.id]: record.id }));
        onVaultBookAdded(record);
        onShowToast(
          'success',
          'PDF salvo no seu cofre offline! Você já pode ler, narrar ou exportar uma cópia.'
        );
      } catch (err) {
        const message =
          err instanceof Error && err.message
            ? err.message
            : 'Não foi possível baixar o PDF automaticamente (restrição CORS da revista). Use "Abrir Fonte Original".';
        onShowToast('error', message);
      } finally {
        setSavingIds((prev) => {
          const next = { ...prev };
          delete next[article.id];
          return next;
        });
      }
    },
    [booksById, canUseScientificSearch, onClose, onOpenVaultBook, onShowToast, onVaultBookAdded, requestUpgrade, savingIds, vaultLinks]
  );

  const handleExportVaultPdf = useCallback(
    async (book: BookRecord) => {
      try {
        const blob = await getBookBlob(book.id);
        if (!blob) {
          onShowToast('error', 'Arquivo PDF não encontrado na memória local.');
          return;
        }
        exportLocalPdfBlob(blob, book.originalFileName || buildSafePdfFileName(book.title));
        onShowToast('success', 'Cópia local do PDF exportada.');
      } catch {
        onShowToast('error', 'Não foi possível exportar a cópia do PDF.');
      }
    },
    [onShowToast]
  );

  if (!open || !canUseScientificSearch) return null;

  const activeErrorList = Object.values(sourceErrors).filter((m): m is string => Boolean(m));
  const pedroUrl = buildPedroSearchUrl(query);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="scientific-search-title"
      data-testid="scientific-search-modal"
      className="fixed inset-0 z-[80] flex flex-col bg-rv-bg text-rv-text"
    >
      {/* Cabeçalho Editorial Fixo */}
      <header className="shrink-0 border-b border-rv-border bg-rv-bg/95 backdrop-blur-md px-4 sm:px-6 lg:px-8 pt-[max(0.75rem,env(safe-area-inset-top))] pb-3.5">
        <div className="max-w-6xl mx-auto space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <BackNavButton
                onClick={onClose}
                ariaLabel="Voltar para a estante"
                hideLabelOnXs
              />
              <div className="min-w-0">
                <h1
                  id="scientific-search-title"
                  className="text-lg sm:text-xl font-bold tracking-tight text-rv-text truncate"
                >
                  Pesquisa Científica
                </h1>
                <p className="text-xs text-rv-muted truncate hidden sm:block">
                  PubMed, Cochrane, OpenAlex, Europe PMC, SciELO e cofre offline de PDFs
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <a
                href={pedroUrl}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="scientific-pedro-link"
                className="min-h-[40px] px-3 rounded-xl border border-rv-border bg-rv-surface hover:bg-rv-hover text-xs font-semibold text-rv-text inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5 text-rv-accent shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">Buscar este tema no PEDro</span>
                <span className="sm:hidden">PEDro</span>
              </a>

              <button
                type="button"
                onClick={onClose}
                aria-label="Fechar Pesquisa Científica"
                data-testid="scientific-modal-close"
                className="w-10 h-10 rounded-xl border border-rv-border bg-rv-surface hover:bg-rv-hover text-rv-muted hover:text-rv-text flex items-center justify-center transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Seletor: Buscar Artigos vs Cofre Científico Offline */}
          <div
            role="tablist"
            aria-label="Seções da Pesquisa Científica"
            className="inline-flex p-1 rounded-2xl border border-rv-border bg-rv-surface w-full sm:w-auto"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'search'}
              data-testid="scientific-tab-search"
              onClick={() => setActiveTab('search')}
              className={`flex-1 sm:flex-none h-10 px-4 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                activeTab === 'search'
                  ? 'bg-rv-elevated text-rv-text border border-rv-border rv-card-shadow'
                  : 'text-rv-muted hover:text-rv-text'
              }`}
            >
              Buscar Artigos
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'vault'}
              data-testid="scientific-tab-vault"
              onClick={() => setActiveTab('vault')}
              className={`flex-1 sm:flex-none h-10 px-4 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                activeTab === 'vault'
                  ? 'bg-rv-elevated text-rv-text border border-rv-border rv-card-shadow'
                  : 'text-rv-muted hover:text-rv-text'
              }`}
            >
              <span>Cofre Local</span>
              <span className="text-[11px] font-bold tabular-nums text-rv-accent">
                {scientificVaultBooks.length}
              </span>
            </button>
          </div>

          {/* Barra de Busca e Filtros */}
          {activeTab === 'search' && (
            <div className="space-y-2.5">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void runSearch();
                }}
                className="flex flex-col sm:flex-row gap-2"
              >
                <div className="relative flex-1">
                  <Search
                    className="w-4 h-4 text-rv-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="text"
                    inputMode="search"
                    enterKeyHint="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Ex.: low back pain exercise, fisioterapia respiratória, osteoartrite..."
                    aria-label="Buscar artigos científicos"
                    data-testid="scientific-search-input"
                    className="w-full h-11 pl-10 pr-10 rounded-xl border border-rv-border bg-rv-surface text-sm text-rv-text placeholder:text-rv-muted/80 focus:outline-none focus:border-rv-accent transition-colors"
                  />
                  {query && (
                    <button
                      type="button"
                      onClick={() => setQuery('')}
                      aria-label="Limpar busca científica"
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-lg flex items-center justify-center text-rv-muted hover:text-rv-text cursor-pointer"
                    >
                      <X className="w-4 h-4" aria-hidden="true" />
                    </button>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  data-testid="scientific-search-submit"
                  className="h-11 px-5 rounded-xl rv-brand-cta text-xs sm:text-sm font-semibold whitespace-nowrap inline-flex items-center justify-center gap-2 active:scale-[0.98] transition-transform cursor-pointer disabled:opacity-65 shrink-0"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                      <span>Buscando...</span>
                    </>
                  ) : (
                    <>
                      <Search className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>Pesquisar</span>
                    </>
                  )}
                </button>
              </form>

              {/* Filtros de Base + Checkbox Cochrane */}
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div
                  role="radiogroup"
                  aria-label="Filtrar base científica"
                  className="flex flex-wrap items-center gap-1.5"
                >
                  {SOURCE_FILTERS.map((f) => {
                    const selected = sourceFilter === f.id;
                    return (
                      <button
                        key={f.id}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        data-testid={`scientific-filter-${f.id.toLowerCase().replace(/\s+/g, '-')}`}
                        onClick={() => {
                          setSourceFilter(f.id);
                          if (hasSearched && (query.trim() || cochraneOnly)) {
                            void runSearch({ sourceFilter: f.id });
                          }
                        }}
                        className={`h-9 px-3 rounded-xl border text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                          selected
                            ? 'bg-rv-accent-soft border-rv-accent text-rv-accent'
                            : 'bg-rv-surface border-rv-border text-rv-muted hover:text-rv-text hover:bg-rv-hover'
                        }`}
                      >
                        {f.label}
                      </button>
                    );
                  })}
                </div>

                <label className="inline-flex items-center gap-2 min-h-[36px] px-3 rounded-xl border border-rv-border bg-rv-surface text-xs font-semibold text-rv-text cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={cochraneOnly}
                    data-testid="scientific-cochrane-checkbox"
                    onChange={(e) => {
                      const next = e.target.checked;
                      setCochraneOnly(next);
                      if (query.trim() || next) {
                        void runSearch({ cochraneOnly: next });
                      }
                    }}
                    className="w-4 h-4 rounded accent-[var(--rv-accent)] cursor-pointer"
                  />
                  <span>Apenas Revisões Cochrane</span>
                </label>
              </div>
            </div>
          )}
        </div>
      </header>

      {/* Conteúdo Rolável */}
      <main className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain px-4 sm:px-6 lg:px-8 py-5 pb-[max(2rem,env(safe-area-inset-bottom))]">
        <div className="max-w-6xl mx-auto space-y-4">
          {activeTab === 'search' ? (
            <>
              {activeErrorList.length > 0 && (
                <div className="rounded-2xl border border-rv-border bg-rv-surface px-4 py-2.5 flex items-center gap-2.5 text-xs text-rv-muted">
                  <AlertCircle className="w-4 h-4 text-rv-accent shrink-0" aria-hidden="true" />
                  <span>{activeErrorList[0]}</span>
                </div>
              )}

              {/* Estado inicial antes da primeira busca */}
              {!hasSearched && !loading && (
                <div className="rounded-3xl border border-rv-border bg-rv-surface p-6 sm:p-8 space-y-5">
                  <div className="flex items-start gap-3.5">
                    <span className="w-11 h-11 rounded-2xl bg-rv-accent-soft text-rv-accent flex items-center justify-center shrink-0">
                      <FlaskConical className="w-5 h-5" aria-hidden="true" />
                    </span>
                    <div className="space-y-1">
                      <h2 className="text-base font-bold text-rv-text">
                        Busca científica integrada com narração e cofre offline
                      </h2>
                      <p className="text-xs sm:text-sm text-rv-muted leading-relaxed max-w-2xl">
                        Pesquise simultaneamente no PubMed, Revisões Cochrane, OpenAlex, Europe PMC e SciELO. Ouça resumos na hora ou salve PDFs em Acesso Aberto no cofre local do seu aparelho.
                      </p>
                    </div>
                  </div>

                  {recentQueries.length > 0 && (
                    <div className="space-y-2 pt-2 border-t border-rv-border/70">
                      <p className="text-xs font-semibold text-rv-muted">Buscas recentes em cache</p>
                      <div className="flex flex-wrap gap-2">
                        {recentQueries.map((recent) => (
                          <button
                            key={recent}
                            type="button"
                            onClick={() => {
                              setQuery(recent);
                              void runSearch({ query: recent });
                            }}
                            className="h-9 px-3 rounded-xl border border-rv-border bg-rv-elevated hover:bg-rv-hover text-xs font-medium text-rv-text transition-colors cursor-pointer"
                          >
                            {recent}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Skeletons de Carregamento */}
              {loading && (
                <div
                  data-testid="scientific-loading-skeletons"
                  className="space-y-3"
                >
                  {Array.from({ length: 4 }).map((_, idx) => (
                    <div
                      key={idx}
                      className="rounded-2xl border border-rv-border bg-rv-elevated p-4 sm:p-5 space-y-3 animate-pulse"
                    >
                      <div className="h-3 w-48 rounded bg-rv-surface" />
                      <div className="h-4 w-5/6 rounded bg-rv-surface" />
                      <div className="h-3 w-2/3 rounded bg-rv-surface" />
                      <div className="h-10 w-64 rounded-xl bg-rv-surface" />
                    </div>
                  ))}
                </div>
              )}

              {/* Vazio */}
              {!loading && hasSearched && results.length === 0 && (
                <div
                  data-testid="scientific-empty-state"
                  className="py-12 px-6 rounded-3xl border border-rv-border bg-rv-surface text-center space-y-3"
                >
                  <FlaskConical className="w-8 h-8 text-rv-muted mx-auto" aria-hidden="true" />
                  <p className="text-sm font-semibold text-rv-text">
                    Nenhum artigo encontrado para esta consulta
                  </p>
                  <p className="text-xs text-rv-muted max-w-md mx-auto leading-relaxed">
                    Tente termos em inglês (ex.: &ldquo;low back pain&rdquo;), desmarque o filtro Cochrane ou consulte diretamente no PEDro.
                  </p>
                  <div className="pt-1 flex flex-wrap justify-center gap-2">
                    <a
                      href={pedroUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="h-10 px-4 rounded-xl border border-rv-border bg-rv-elevated hover:bg-rv-hover text-xs font-semibold text-rv-text inline-flex items-center gap-1.5"
                    >
                      <ExternalLink className="w-3.5 h-3.5 text-rv-accent" aria-hidden="true" />
                      <span>Buscar este tema no PEDro</span>
                    </a>
                  </div>
                </div>
              )}

              {/* Lista de Artigos */}
              {!loading && results.length > 0 && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-rv-muted">
                    <span data-testid="scientific-results-count" className="tabular-nums">
                      {results.length} {results.length === 1 ? 'artigo encontrado' : 'artigos encontrados'}
                      {fromCache ? ' · cache local' : ''}
                    </span>
                    <span>Respeito integral a direitos autorais (PDFs apenas em Acesso Aberto)</span>
                  </div>

                  <div data-testid="scientific-results-list" className="space-y-3.5">
                    {results.map((article) => {
                      const isExpanded = Boolean(expandedIds[article.id]);
                      const isSaving = Boolean(savingIds[article.id]);
                      const isSpeaking = speakingArticleId === article.id && tts.isPlaying;
                      const savedBookId = vaultLinks[article.id];
                      const savedBook = savedBookId ? booksById.get(savedBookId) : undefined;

                      return (
                        <article
                          key={article.id}
                          data-testid={`scientific-article-${article.id}`}
                          className="rounded-2xl border border-rv-border bg-rv-elevated p-4 sm:p-5 space-y-3"
                        >
                          {/* Metadados limpos sem cápsulas/pills estáticas */}
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-rv-muted min-w-0">
                              <span className="font-semibold text-rv-accent">{article.source}</span>
                              {article.year && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="tabular-nums">{article.year}</span>
                                </>
                              )}
                              <span aria-hidden="true">·</span>
                              <span className="truncate max-w-[260px] sm:max-w-[380px]">
                                {article.journal}
                              </span>
                            </div>

                            <span
                              className={`text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 ${
                                article.isOpenAccess ? 'text-rv-accent' : 'text-rv-muted'
                              }`}
                            >
                              {article.isOpenAccess ? (
                                <>
                                  <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                  <span>Acesso Aberto (PDF disponível)</span>
                                </>
                              ) : (
                                <span>Apenas Resumo / Link Oficial</span>
                              )}
                            </span>
                          </div>

                          <div className="space-y-1">
                            <h2 className="text-sm sm:text-base font-bold text-rv-text leading-snug">
                              {article.title}
                            </h2>
                            <p className="text-xs text-rv-muted">
                              {article.authors.join(', ')}
                              {article.doi ? (
                                <span className="ml-2 font-mono text-[11px] text-rv-muted/85">
                                  DOI: {article.doi}
                                </span>
                              ) : null}
                            </p>
                          </div>

                          {/* Resumo Expansível */}
                          {article.abstract ? (
                            <div className="space-y-1.5">
                              <p
                                className={`text-xs sm:text-[13px] text-rv-muted leading-relaxed whitespace-pre-line ${
                                  isExpanded ? '' : 'line-clamp-3'
                                }`}
                              >
                                {article.abstract}
                              </p>
                              {article.abstract.length > 220 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExpandedIds((prev) => ({
                                      ...prev,
                                      [article.id]: !prev[article.id],
                                    }))
                                  }
                                  className="text-xs font-semibold text-rv-accent hover:underline inline-flex items-center gap-1 cursor-pointer"
                                >
                                  {isExpanded ? (
                                    <>
                                      <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                                      <span>Recolher resumo</span>
                                    </>
                                  ) : (
                                    <>
                                      <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                                      <span>Ver resumo completo</span>
                                    </>
                                  )}
                                </button>
                              )}
                            </div>
                          ) : (
                            <p className="text-xs italic text-rv-muted/80">
                              Resumo não disponibilizado pela API desta revista.
                            </p>
                          )}

                          {/* Ações: Ouvir Resumo | Salvar no Cofre / Ler / Narrar / Exportar | Abrir Fonte Original */}
                          <div className="pt-1 flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleToggleSpeakAbstract(article)}
                              data-testid={`scientific-speak-btn-${article.id}`}
                              className="min-h-[42px] px-3.5 rounded-xl border border-rv-border bg-rv-surface hover:bg-rv-hover text-xs font-semibold text-rv-text inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                            >
                              {isSpeaking ? (
                                <>
                                  <Pause className="w-4 h-4 text-rv-accent shrink-0" aria-hidden="true" />
                                  <span>Pausar Resumo</span>
                                </>
                              ) : (
                                <>
                                  <Volume2 className="w-4 h-4 text-rv-accent shrink-0" aria-hidden="true" />
                                  <span>Ouvir Resumo</span>
                                </>
                              )}
                            </button>

                            {article.isOpenAccess && article.pdfUrl && !savedBook && (
                              <button
                                type="button"
                                disabled={isSaving}
                                onClick={() => void handleSavePdfToVault(article)}
                                data-testid={`scientific-save-pdf-btn-${article.id}`}
                                className="min-h-[42px] px-4 rounded-xl rv-brand-cta text-xs font-semibold inline-flex items-center gap-2 active:scale-[0.98] transition-transform cursor-pointer disabled:opacity-70 whitespace-nowrap"
                              >
                                {isSaving ? (
                                  <>
                                    <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                                    <span>Salvando no Cofre...</span>
                                  </>
                                ) : (
                                  <>
                                    <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                                    <span>Salvar no Cofre / Baixar PDF</span>
                                  </>
                                )}
                              </button>
                            )}

                            {savedBook && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    onOpenVaultBook(savedBook, { autoPlay: false });
                                    onClose();
                                  }}
                                  className="min-h-[42px] px-3.5 rounded-xl rv-brand-cta text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                                >
                                  <BookOpen className="w-4 h-4 shrink-0" aria-hidden="true" />
                                  <span>Ler PDF</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    onOpenVaultBook(savedBook, { autoPlay: true });
                                    onClose();
                                  }}
                                  className="min-h-[42px] px-3.5 rounded-xl bg-rv-accent-soft border border-rv-accent/40 text-rv-accent text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                                >
                                  <Headphones className="w-4 h-4 shrink-0" aria-hidden="true" />
                                  <span>Narrar PDF</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleExportVaultPdf(savedBook)}
                                  className="min-h-[42px] px-3.5 rounded-xl border border-rv-border bg-rv-surface hover:bg-rv-hover text-xs font-semibold text-rv-text inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                                >
                                  <FileDown className="w-4 h-4 text-rv-accent shrink-0" aria-hidden="true" />
                                  <span>Exportar Cópia</span>
                                </button>
                              </>
                            )}

                            <a
                              href={article.officialUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              data-testid={`scientific-source-link-${article.id}`}
                              className="min-h-[42px] px-3.5 rounded-xl border border-rv-border bg-rv-surface hover:bg-rv-hover text-xs font-semibold text-rv-muted hover:text-rv-text inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                            >
                              <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                              <span>Abrir Fonte Original</span>
                            </a>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          ) : (
            /* COFRE LOCAL (PDFs Científicos salvos offline em IndexedDB) */
            <section data-testid="scientific-vault-section" className="space-y-4">
              {scientificVaultBooks.length === 0 ? (
                <div className="py-14 px-6 rounded-3xl border border-rv-border bg-rv-surface text-center space-y-3">
                  <FolderLock className="w-9 h-9 text-rv-accent mx-auto" aria-hidden="true" />
                  <h2 className="text-base font-bold text-rv-text">
                    Seu Cofre Científico está vazio
                  </h2>
                  <p className="text-xs sm:text-sm text-rv-muted max-w-md mx-auto leading-relaxed">
                    Artigos em Acesso Aberto salvos na busca científica ficam armazenados de forma privada no seu dispositivo para leitura, narração offline e exportação.
                  </p>
                  <button
                    type="button"
                    onClick={() => setActiveTab('search')}
                    className="h-11 px-5 rounded-xl rv-brand-cta text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Search className="w-4 h-4" aria-hidden="true" />
                    <span>Buscar Artigos</span>
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {scientificVaultBooks.map((book) => (
                    <article
                      key={book.id}
                      data-testid={`scientific-vault-card-${book.id}`}
                      className="rounded-2xl border border-rv-border bg-rv-elevated p-4 space-y-3 flex flex-col justify-between"
                    >
                      <div className="space-y-1">
                        <p className="text-[11px] font-semibold text-rv-accent tabular-nums">
                          Cofre Offline · {book.totalPages} {book.totalPages === 1 ? 'página' : 'páginas'}
                        </p>
                        <h3 className="text-sm font-bold text-rv-text leading-snug line-clamp-2">
                          {book.title}
                        </h3>
                        <p className="text-xs text-rv-muted truncate">{book.originalFileName}</p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            onOpenVaultBook(book, { autoPlay: false });
                            onClose();
                          }}
                          className="min-h-[40px] px-3.5 rounded-xl rv-brand-cta text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          <BookOpen className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span>Visualizar PDF</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onOpenVaultBook(book, { autoPlay: true });
                            onClose();
                          }}
                          className="min-h-[40px] px-3.5 rounded-xl bg-rv-accent-soft border border-rv-accent/40 text-rv-accent text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          <Headphones className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span>Narrar PDF</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleExportVaultPdf(book)}
                          className="min-h-[40px] px-3.5 rounded-xl border border-rv-border bg-rv-surface hover:bg-rv-hover text-xs font-semibold text-rv-text inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          <FileDown className="w-4 h-4 text-rv-accent shrink-0" aria-hidden="true" />
                          <span>Exportar Cópia</span>
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      </main>
    </div>
  );
}
