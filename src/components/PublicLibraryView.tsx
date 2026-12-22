/**
 * RobVox — Public-Domain Library View ("Biblioteca")
 *
 * Unified search & offline library across 4 open public-domain sources:
 * - Portal Domínio Público (MEC) — 20 curated Portuguese classics
 * - Projeto Gutenberg (via Gutendex API)
 * - Wikisource em Português
 * - Open Library
 *
 * Downloaded books are stored privately inside IndexedDB ("Minha Biblioteca")
 * for offline reading and neural voice narration — never exported as raw files.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  BookMarked,
  BookOpen,
  Check,
  ChevronDown,
  Download,
  Headphones,
  Info,
  Loader2,
  Scale,
  Search,
  Settings,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import {
  MEC_PUBLIC_CATALOG,
  downloadPublicBookContent,
  searchPublicLibrary,
} from '../services/publicLibraryService';
import {
  deleteDownloadedPublicBook,
  saveDownloadedPublicBook,
  type CatalogBookItem,
  type DownloadedPublicBook,
  type PublicBookSource,
  type PublicLibraryFilter,
} from '../services/publicLibraryStorage';
import {
  PUBLIC_FILTER_OPTIONS,
  getPublicSourceDisplayLabel,
} from '../utils/publicLibraryLabels';
import {
  createEmptyPaginationCursor,
  dedupeCatalogBooks,
  type PublicLibraryPaginationCursor,
} from '../utils/publicLibraryPagination';
import { LibraryLegalModal } from './LibraryLegalModal';
import {
  PublicBookDetailsModal,
  type PublicBookInfoTarget,
} from './PublicBookDetailsModal';
import { useAppLicense } from '../contexts/LicenseContext';
import type { ToastMessage } from './ToastHost';

interface PublicLibraryViewProps {
  downloadedBooks: DownloadedPublicBook[];
  hasMiniPlayer: boolean;
  onRefreshDownloadedBooks: () => Promise<void>;
  onOpenDownloadedBook: (book: DownloadedPublicBook, options?: { autoPlay?: boolean }) => void;
  onOpenSettings: () => void;
  onShowToast: (type: ToastMessage['type'], message: string) => void;
}

function getTypographicCoverAccent(source: PublicBookSource, id: string): string {
  // Subtle deterministic tonal accents that harmonize cleanly in dark, editorial, and studio themes
  const paletteBySource: Record<PublicBookSource, string[]> = {
    MEC: ['#2F5D50', '#3E4C6B', '#6B3F46', '#5A4D38'],
    Gutenberg: ['#3B4F6B', '#4A4366', '#2E5B5E', '#62483A'],
    Wikisource: ['#485263', '#3F5C52', '#5C4658', '#524B3B'],
    'Open Library': ['#5A4438', '#3B5668', '#4F4A66', '#3B5D4A'],
  };
  const choices = paletteBySource[source];
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  }
  return choices[hash % choices.length];
}

function BookCoverArt({
  title,
  author,
  year,
  source,
  coverUrl,
  id,
}: {
  title: string;
  author: string;
  year: number | null;
  source: PublicBookSource;
  coverUrl: string | null;
  id: string;
}) {
  const [imgFailed, setImgFailed] = useState(false);

  if (coverUrl && !imgFailed) {
    return (
      <div className="relative w-24 sm:w-28 aspect-[2/3] shrink-0 rounded-xl overflow-hidden border border-rv-border bg-rv-surface">
        <img
          src={coverUrl}
          alt={`Capa de ${title}`}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  const spineTint = getTypographicCoverAccent(source, id);
  const trimmedAuthor = author.trim();
  const isGenericAuthor =
    !trimmedAuthor ||
    /^edi[cç][aã]o colaborativa/i.test(trimmedAuthor) ||
    /^autor desconhecido/i.test(trimmedAuthor);
  const authorFooterLabel = isGenericAuthor
    ? 'Domínio Público'
    : trimmedAuthor.split(/\s+/).pop() || trimmedAuthor;
  const collectionLabel = getPublicSourceDisplayLabel(source);

  return (
    <div
      aria-hidden="true"
      className="relative w-24 sm:w-28 aspect-[2/3] shrink-0 rounded-xl overflow-hidden border border-rv-border bg-rv-surface flex flex-col justify-between p-2.5 select-none"
      style={{
        backgroundImage: `linear-gradient(155deg, ${spineTint}26 0%, transparent 62%)`,
      }}
    >
      <div className="space-y-1">
        <p className="text-[9px] font-semibold tracking-wide text-rv-muted truncate">
          {collectionLabel}
        </p>
        <p className="font-reading text-xs font-bold leading-snug text-rv-text line-clamp-4">
          {title}
        </p>
      </div>
      <div className="pt-2 border-t border-rv-border/70">
        <p className="text-[10px] font-medium text-rv-muted truncate">{authorFooterLabel}</p>
        {year && (
          <p className="text-[9px] text-rv-muted/80 tabular-nums">{year}</p>
        )}
      </div>
    </div>
  );
}

function CatalogSkeletonGrid() {
  return (
    <div
      data-testid="public-library-skeletons"
      aria-label="Carregando obras do acervo"
      className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4"
    >
      {Array.from({ length: 6 }).map((_, idx) => (
        <div
          key={idx}
          className="rounded-2xl border border-rv-border bg-rv-elevated p-3.5 sm:p-4 flex gap-3.5 animate-pulse"
        >
          <div className="w-24 sm:w-28 aspect-[2/3] shrink-0 rounded-xl bg-rv-surface border border-rv-border/60" />
          <div className="min-w-0 flex-1 flex flex-col justify-between gap-2.5 py-0.5">
            <div className="space-y-2">
              <div className="h-3 w-28 rounded-md bg-rv-surface" />
              <div className="h-4 w-11/12 rounded-md bg-rv-surface" />
              <div className="h-3.5 w-2/3 rounded-md bg-rv-surface" />
              <div className="space-y-1.5 pt-1">
                <div className="h-3 w-full rounded-md bg-rv-surface/80" />
                <div className="h-3 w-4/5 rounded-md bg-rv-surface/80" />
              </div>
            </div>
            <div className="h-11 w-full rounded-xl bg-rv-surface border border-rv-border/50" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function PublicLibraryView({
  downloadedBooks,
  hasMiniPlayer,
  onRefreshDownloadedBooks,
  onOpenDownloadedBook,
  onOpenSettings,
  onShowToast,
}: PublicLibraryViewProps) {
  const { canUse } = useAppLicense();
  const canUsePublicLibraryTts = canUse('public_library_tts');
  const [section, setSection] = useState<'explore' | 'my-library'>('explore');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [activeFilter, setActiveFilter] = useState<PublicLibraryFilter>('Todas');
  const [catalogItems, setCatalogItems] = useState<CatalogBookItem[]>(MEC_PUBLIC_CATALOG);
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [paginationCursor, setPaginationCursor] = useState<PublicLibraryPaginationCursor>(
    () => createEmptyPaginationCursor()
  );
  const [hasMore, setHasMore] = useState(false);
  const [sourceErrors, setSourceErrors] = useState<Partial<Record<PublicBookSource, string>>>({});
  const [downloadingIds, setDownloadingIds] = useState<Record<string, boolean>>({});
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [legalModalOpen, setLegalModalOpen] = useState(false);
  const [selectedBookInfo, setSelectedBookInfo] = useState<PublicBookInfoTarget | null>(null);
  const [isOffline, setIsOffline] = useState<boolean>(
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );

  const abortRef = useRef<AbortController | null>(null);
  const loadMoreAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const handleOnline = () => setIsOffline(false);
    const handleOffline = () => setIsOffline(true);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Debounce typing (~500ms) for live remote API queries while keeping local classics instant
  useEffect(() => {
    const trimmed = searchQuery.trim();
    const delay = activeFilter === 'MEC' ? 120 : trimmed === '' ? 120 : 500;
    const timer = window.setTimeout(() => {
      setDebouncedQuery(trimmed);
    }, delay);
    return () => window.clearTimeout(timer);
  }, [activeFilter, searchQuery]);

  const handleClearSearch = useCallback(() => {
    setSearchQuery('');
    setDebouncedQuery('');
  }, []);

  // Execute unified live search (Page 1) across selected sources
  useEffect(() => {
    if (section !== 'explore') return;

    abortRef.current?.abort();
    loadMoreAbortRef.current?.abort();
    setLoadingMore(false);

    const controller = new AbortController();
    abortRef.current = controller;

    // Clássicos Brasileiros is 100% local & instantaneous
    if (activeFilter === 'MEC') {
      setLoadingCatalog(false);
      setSourceErrors({});
      void searchPublicLibrary(debouncedQuery, 'MEC', {
        signal: controller.signal,
        cursor: null,
      }).then((res) => {
        if (!controller.signal.aborted) {
          setCatalogItems(res.items);
          setPaginationCursor(res.nextCursor);
          setHasMore(res.hasMore);
        }
      });
      return () => {
        controller.abort();
        loadMoreAbortRef.current?.abort();
      };
    }

    setLoadingCatalog(true);
    setCatalogItems([]);
    setSourceErrors({});
    setHasMore(false);
    setPaginationCursor(createEmptyPaginationCursor());

    void searchPublicLibrary(debouncedQuery, activeFilter, {
      signal: controller.signal,
      cursor: null,
    })
      .then((res) => {
        if (controller.signal.aborted) return;
        setCatalogItems(res.items);
        setSourceErrors(res.sourceErrors);
        setPaginationCursor(res.nextCursor);
        setHasMore(res.hasMore);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setCatalogItems(activeFilter === 'Todas' ? MEC_PUBLIC_CATALOG : []);
          setHasMore(false);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoadingCatalog(false);
        }
      });

    return () => {
      controller.abort();
      loadMoreAbortRef.current?.abort();
    };
  }, [activeFilter, debouncedQuery, section]);

  const handleLoadMore = useCallback(async () => {
    if (!hasMore || loadingMore || loadingCatalog) return;

    loadMoreAbortRef.current?.abort();
    const controller = new AbortController();
    loadMoreAbortRef.current = controller;
    setLoadingMore(true);

    try {
      const res = await searchPublicLibrary(debouncedQuery, activeFilter, {
        signal: controller.signal,
        cursor: paginationCursor,
      });
      if (controller.signal.aborted) return;

      setCatalogItems((prev) => dedupeCatalogBooks(prev, res.items));
      setPaginationCursor(res.nextCursor);
      setHasMore(res.hasMore);
      if (Object.keys(res.sourceErrors).length > 0) {
        setSourceErrors((prev) => ({ ...prev, ...res.sourceErrors }));
      }
    } catch {
      if (!controller.signal.aborted) {
        onShowToast('error', 'Não foi possível carregar mais obras agora. Tente novamente.');
      }
    } finally {
      if (!controller.signal.aborted) {
        setLoadingMore(false);
      }
    }
  }, [activeFilter, debouncedQuery, hasMore, loadingCatalog, loadingMore, onShowToast, paginationCursor]);

  const downloadedMap = useMemo(() => {
    const map = new Map<string, DownloadedPublicBook>();
    for (const book of downloadedBooks) {
      map.set(book.id, book);
    }
    return map;
  }, [downloadedBooks]);

  const handleDownloadBook = useCallback(
    async (item: CatalogBookItem) => {
      const existing = downloadedMap.get(item.id);
      if (existing) {
        onOpenDownloadedBook(existing, { autoPlay: false });
        return;
      }

      if (downloadingIds[item.id]) return;
      setDownloadingIds((prev) => ({ ...prev, [item.id]: true }));

      try {
        const downloaded = await downloadPublicBookContent(item);
        await saveDownloadedPublicBook(downloaded);
        await onRefreshDownloadedBooks();
        onShowToast(
          'success',
          canUsePublicLibraryTts
            ? `"${item.title}" salvo em Minha Biblioteca para ler e ouvir offline.`
            : `"${item.title}" salvo em Minha Biblioteca para leitura visual offline.`
        );
      } catch (err) {
        const msg =
          err instanceof Error && err.message
            ? err.message
            : 'Não foi possível baixar esta obra agora. Tente novamente.';
        onShowToast('error', msg);
      } finally {
        setDownloadingIds((prev) => {
          const next = { ...prev };
          delete next[item.id];
          return next;
        });
      }
    },
    [canUsePublicLibraryTts, downloadedMap, downloadingIds, onOpenDownloadedBook, onRefreshDownloadedBooks, onShowToast]
  );

  const handleDeleteDownloaded = useCallback(
    async (book: DownloadedPublicBook) => {
      try {
        await deleteDownloadedPublicBook(book.id);
        setConfirmDeleteId(null);
        await onRefreshDownloadedBooks();
        onShowToast('info', `"${book.title}" removido de Minha Biblioteca.`);
      } catch {
        onShowToast('error', 'Não foi possível remover a obra da memória local.');
      }
    },
    [onRefreshDownloadedBooks, onShowToast]
  );

  const activeErrorMessages = useMemo(
    () => Object.values(sourceErrors).filter((m): m is string => Boolean(m)),
    [sourceErrors]
  );

  return (
    <div
      data-testid="public-library-view"
      className="flex-1 min-h-0 flex flex-col overflow-hidden bg-rv-bg text-rv-text md:pl-[calc(84px+env(safe-area-inset-left))]"
    >
      {/* Editorial Top Header */}
      <header className="shrink-0 border-b border-rv-border bg-rv-bg/95 backdrop-blur-md px-4 sm:px-6 lg:px-8 pt-[max(1rem,env(safe-area-inset-top))] pb-3.5 z-10">
        <div className="max-w-6xl mx-auto space-y-3.5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-rv-text leading-tight">
                Biblioteca
              </h1>
              <p className="text-xs sm:text-sm text-rv-muted mt-0.5">
                {canUsePublicLibraryTts
                  ? 'Obras em domínio público para leitura e narração neural offline'
                  : 'Obras em domínio público para baixar e ler offline (narração em áudio no Plano Plus)'}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setLegalModalOpen(true)}
                aria-label="Sobre, fontes abertas e aviso jurídico"
                title="Sobre e Jurídico"
                data-testid="library-legal-btn"
                className="min-h-[40px] px-3 rounded-xl border border-rv-border bg-rv-surface hover:bg-rv-hover text-xs font-semibold text-rv-muted hover:text-rv-text inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
              >
                <Scale className="w-4 h-4 text-rv-accent shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">Sobre e Jurídico</span>
              </button>

              {/* Mobile Settings gear (matches LibraryView top-right pattern) */}
              <button
                type="button"
                onClick={onOpenSettings}
                aria-label="Abrir ajustes e vozes"
                data-testid="library-mobile-settings-btn"
                className="md:hidden w-10 h-10 rounded-xl border border-rv-border bg-rv-surface text-rv-muted hover:text-rv-text flex items-center justify-center cursor-pointer"
              >
                <Settings className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Primary Segmented Switch: Explorar Catálogo vs Minha Biblioteca */}
          <div
            role="tablist"
            aria-label="Seções da Biblioteca"
            className="inline-flex p-1 rounded-2xl border border-rv-border bg-rv-surface w-full sm:w-auto"
          >
            <button
              type="button"
              role="tab"
              aria-selected={section === 'explore'}
              data-testid="library-tab-explore"
              onClick={() => setSection('explore')}
              className={`flex-1 sm:flex-none h-10 px-4 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                section === 'explore'
                  ? 'bg-rv-elevated text-rv-text border border-rv-border rv-card-shadow'
                  : 'text-rv-muted hover:text-rv-text'
              }`}
            >
              Explorar Catálogo
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={section === 'my-library'}
              data-testid="library-tab-my-library"
              onClick={() => setSection('my-library')}
              className={`flex-1 sm:flex-none h-10 px-4 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                section === 'my-library'
                  ? 'bg-rv-elevated text-rv-text border border-rv-border rv-card-shadow'
                  : 'text-rv-muted hover:text-rv-text'
              }`}
            >
              <span>Minha Biblioteca</span>
              <span className="text-[11px] font-bold tabular-nums text-rv-accent">
                {downloadedBooks.length}
              </span>
            </button>
          </div>

          {/* Search & Source Filters (Explore mode) */}
          {section === 'explore' && (
            <div className="space-y-2.5">
              <div className="relative">
                <Search
                  className="w-4 h-4 text-rv-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="text"
                  inputMode="search"
                  enterKeyHint="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      setDebouncedQuery(searchQuery.trim());
                    }
                  }}
                  placeholder="Buscar por título, autor ou tema (ex.: Dom Casmurro, Machado de Assis...)"
                  aria-label="Buscar livros em domínio público"
                  data-testid="public-library-search-input"
                  className="w-full h-11 pl-10 pr-10 rounded-xl border border-rv-border bg-rv-surface text-sm text-rv-text placeholder:text-rv-muted/80 focus:outline-none focus:border-rv-accent transition-colors"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={handleClearSearch}
                    aria-label="Limpar busca e voltar à vitrine inicial"
                    data-testid="public-library-clear-search"
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 w-9 h-9 rounded-lg flex items-center justify-center text-rv-muted hover:text-rv-text hover:bg-rv-hover transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                )}
              </div>

              {/* Interactive Source Filter Chips */}
              <div
                role="radiogroup"
                aria-label="Filtrar por coleção"
                className="flex flex-wrap items-center gap-1.5 sm:gap-2"
              >
                {PUBLIC_FILTER_OPTIONS.map((filter) => {
                  const selected = activeFilter === filter.id;
                  return (
                    <button
                      key={filter.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      data-testid={`library-filter-${filter.id.toLowerCase().replace(/\s+/g, '-')}`}
                      onClick={() => setActiveFilter(filter.id)}
                      className={`h-10 px-3 sm:px-3.5 rounded-xl border text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                        selected
                          ? 'bg-rv-accent-soft border-rv-accent text-rv-accent'
                          : 'bg-rv-surface border-rv-border text-rv-muted hover:text-rv-text hover:bg-rv-hover'
                      }`}
                    >
                      {filter.label}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </header>

      {/* Scrollable Content Area */}
      <main
        className={`flex-1 min-h-0 overflow-y-auto overscroll-y-contain px-4 sm:px-6 lg:px-8 pt-5 ${
          hasMiniPlayer ? 'rv-library-scroll-safe-mini' : 'rv-library-scroll-safe'
        }`}
      >
        <div className="max-w-6xl mx-auto space-y-4">
          {section === 'explore' ? (
            <>
              {isOffline && (
                <div className="rounded-2xl border border-rv-border bg-rv-surface px-4 py-3 flex items-center gap-3 text-xs text-rv-muted">
                  <WifiOff className="w-4 h-4 text-rv-accent shrink-0" aria-hidden="true" />
                  <span>
                    Você está sem conexão. A coleção local de Clássicos Brasileiros continua disponível para consulta e seus livros baixados podem ser ouvidos em <strong>Minha Biblioteca</strong>.
                  </span>
                </div>
              )}

              {activeErrorMessages.length > 0 && !isOffline && (
                <div className="rounded-2xl border border-rv-border bg-rv-surface px-4 py-2.5 flex items-center gap-2.5 text-xs text-rv-muted">
                  <AlertCircle className="w-4 h-4 text-rv-accent shrink-0" aria-hidden="true" />
                  <span>{activeErrorMessages[0]}</span>
                </div>
              )}

              {/* Results header */}
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-rv-muted">
                <span className="inline-flex items-center gap-2">
                  {loadingCatalog ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-rv-accent shrink-0" aria-hidden="true" />
                      <span data-testid="public-library-live-status">
                        {debouncedQuery
                          ? `Buscando "${debouncedQuery}" no acervo completo...`
                          : 'Buscando no acervo completo...'}
                      </span>
                    </>
                  ) : (
                    <span data-testid="public-library-count">
                      {catalogItems.length}{' '}
                      {catalogItems.length === 1 ? 'obra encontrada' : 'obras encontradas'}
                      {debouncedQuery ? ` para "${debouncedQuery}"` : ''}
                    </span>
                  )}
                </span>
                {activeFilter === 'MEC' && !debouncedQuery ? (
                  <span className="tabular-nums">20 clássicos curados · Clássicos Brasileiros</span>
                ) : hasMore && !loadingCatalog ? (
                  <span className="tabular-nums">Mais obras disponíveis abaixo</span>
                ) : null}
              </div>

              {loadingCatalog ? (
                <CatalogSkeletonGrid />
              ) : catalogItems.length === 0 ? (
                <div
                  data-testid="public-library-empty-state"
                  className="py-14 px-6 rounded-3xl border border-rv-border bg-rv-surface text-center space-y-4"
                >
                  <BookMarked className="w-8 h-8 text-rv-muted mx-auto" aria-hidden="true" />
                  <div className="space-y-1.5">
                    <p className="text-sm sm:text-base font-semibold text-rv-text">
                      Nenhuma obra encontrada para esta busca
                    </p>
                    <p className="text-xs sm:text-sm text-rv-muted max-w-md mx-auto leading-relaxed">
                      Tente outro título, autor ou tema, ou altere o filtro para &ldquo;Todas&rdquo; para pesquisar em todo o acervo aberto.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                    {activeFilter !== 'Todas' && (
                      <button
                        type="button"
                        data-testid="library-empty-switch-all-btn"
                        onClick={() => setActiveFilter('Todas')}
                        className="h-11 px-4 rounded-xl rv-brand-cta text-xs font-bold whitespace-nowrap cursor-pointer"
                      >
                        Buscar em Todas
                      </button>
                    )}
                    {searchQuery.trim() && (
                      <button
                        type="button"
                        data-testid="library-empty-clear-btn"
                        onClick={handleClearSearch}
                        className="h-11 px-4 rounded-xl border border-rv-border bg-rv-elevated hover:bg-rv-hover text-xs font-semibold text-rv-text whitespace-nowrap transition-colors cursor-pointer"
                      >
                        Limpar busca
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <>
                  <div
                    data-testid="public-library-grid"
                    className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4"
                  >
                  {catalogItems.map((item) => {
                    const downloaded = downloadedMap.get(item.id);
                    const isDownloading = Boolean(downloadingIds[item.id]);

                    return (
                      <article
                        key={item.id}
                        data-testid={`library-card-${item.id}`}
                        className="rounded-2xl border border-rv-border bg-rv-elevated p-3.5 sm:p-4 flex gap-3.5 transition-colors hover:border-rv-accent/50"
                      >
                        <BookCoverArt
                          id={item.id}
                          title={item.title}
                          author={item.author}
                          year={item.year}
                          source={item.source}
                          coverUrl={item.coverUrl}
                        />

                        <div className="min-w-0 flex-1 flex flex-col justify-between gap-2.5">
                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-1.5">
                              <p className="text-[11px] font-semibold text-rv-accent truncate">
                                {getPublicSourceDisplayLabel(item.source)}
                                {item.year ? ` · ${item.year}` : ''}
                              </p>
                              <button
                                type="button"
                                onClick={() =>
                                  setSelectedBookInfo({
                                    id: item.id,
                                    title: item.title,
                                    author: item.author,
                                    category: item.category,
                                    year: item.year,
                                    source: item.source,
                                    summary: item.summary,
                                    sourceUrl: downloaded?.sourceUrl ?? item.sourceUrl ?? null,
                                    licenseNote: downloaded?.licenseNote ?? item.licenseNote ?? null,
                                    wordCount: downloaded?.wordCount,
                                    pageCount: downloaded?.pages.length,
                                    isOffline: Boolean(downloaded),
                                  })
                                }
                                aria-label={`Informações da obra ${item.title}`}
                                title="Detalhes da obra"
                                data-testid={`library-info-btn-${item.id}`}
                                className="w-7 h-7 -mr-1 rounded-lg text-rv-muted hover:text-rv-text hover:bg-rv-hover flex items-center justify-center transition-colors shrink-0 cursor-pointer"
                              >
                                <Info className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </div>
                            <h2 className="text-sm sm:text-[15px] font-bold text-rv-text leading-snug line-clamp-2">
                              {item.title}
                            </h2>
                            <p className="text-xs font-medium text-rv-muted truncate">
                              {item.author}
                            </p>
                            <p className="text-xs text-rv-muted/90 leading-relaxed line-clamp-2 pt-0.5">
                              {item.summary}
                            </p>
                          </div>

                          <div className="pt-1 flex items-center justify-between gap-2">
                            {downloaded ? (
                              <button
                                type="button"
                                data-testid={`library-listen-btn-${item.id}`}
                                onClick={() => onOpenDownloadedBook(downloaded, { autoPlay: false })}
                                className="w-full h-11 px-3.5 rounded-xl bg-rv-accent-soft border border-rv-accent/50 text-rv-accent hover:bg-rv-accent hover:text-rv-on-accent text-xs font-bold whitespace-nowrap inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
                              >
                                {canUsePublicLibraryTts ? (
                                  <Headphones className="w-4 h-4 shrink-0" aria-hidden="true" />
                                ) : (
                                  <BookOpen className="w-4 h-4 shrink-0" aria-hidden="true" />
                                )}
                                <span>{canUsePublicLibraryTts ? 'Ouvir Offline' : 'Ler Offline'}</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={isDownloading}
                                data-testid={`library-download-btn-${item.id}`}
                                onClick={() => void handleDownloadBook(item)}
                                className="w-full h-11 px-3.5 rounded-xl rv-brand-cta text-xs font-bold whitespace-nowrap inline-flex items-center justify-center gap-2 active:scale-[0.98] transition-transform disabled:opacity-75 disabled:cursor-wait cursor-pointer"
                              >
                                {isDownloading ? (
                                  <>
                                    <Loader2 className="w-4 h-4 animate-spin shrink-0" aria-hidden="true" />
                                    <span>Baixando...</span>
                                  </>
                                ) : (
                                  <>
                                    <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                                    <span>Baixar</span>
                                  </>
                                )}
                              </button>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                  </div>

                  {hasMore && (
                    <div className="pt-3 pb-1 flex flex-col items-center justify-center gap-2">
                      <button
                        type="button"
                        disabled={loadingMore}
                        data-testid="library-load-more-btn"
                        onClick={() => void handleLoadMore()}
                        className="min-h-[48px] px-6 rounded-2xl border border-rv-border bg-rv-elevated hover:bg-rv-hover hover:border-rv-accent/60 text-sm font-semibold text-rv-text inline-flex items-center justify-center gap-2.5 whitespace-nowrap transition-colors disabled:opacity-70 disabled:cursor-wait cursor-pointer"
                      >
                        {loadingMore ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin text-rv-accent shrink-0" aria-hidden="true" />
                            <span>Carregando mais livros...</span>
                          </>
                        ) : (
                          <>
                            <ChevronDown className="w-4 h-4 text-rv-accent shrink-0" aria-hidden="true" />
                            <span>Carregar mais livros</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </>
              )}
            </>
          ) : (
            /* MINHA BIBLIOTECA (Private Offline IndexedDB Books) */
            <section data-testid="my-public-library-section" className="space-y-4">
              {downloadedBooks.length === 0 ? (
                <div className="py-16 px-6 rounded-3xl border border-rv-border bg-rv-surface text-center space-y-3">
                  <Headphones className="w-9 h-9 text-rv-accent mx-auto" aria-hidden="true" />
                  <div className="space-y-1">
                    <h2 className="text-base font-bold text-rv-text">
                      Sua biblioteca offline ainda está vazia
                    </h2>
                    <p className="text-xs sm:text-sm text-rv-muted max-w-md mx-auto">
                      Baixe clássicos em domínio público de nossas coleções abertas para ouvir com voz neural sem precisar de internet.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSection('explore')}
                    className="h-11 px-5 rounded-xl rv-brand-cta text-xs sm:text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
                  >
                    <BookMarked className="w-4 h-4" aria-hidden="true" />
                    Explorar Catálogo
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {downloadedBooks.map((book) => {
                    const totalPages = Math.max(1, book.pages.length);
                    const confirmingDelete = confirmDeleteId === book.id;

                    return (
                      <article
                        key={book.id}
                        data-testid={`offline-book-card-${book.id}`}
                        className="rounded-2xl border border-rv-border bg-rv-elevated p-4 flex gap-3.5"
                      >
                        <BookCoverArt
                          id={book.id}
                          title={book.title}
                          author={book.author}
                          year={book.year}
                          source={book.source}
                          coverUrl={book.coverUrl}
                        />

                        <div className="min-w-0 flex-1 flex flex-col justify-between gap-2.5">
                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-semibold text-rv-accent inline-flex items-center gap-1 truncate">
                                <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                <span className="truncate">
                                  Offline · {getPublicSourceDisplayLabel(book.source)}
                                </span>
                              </span>
                              <div className="flex items-center gap-1 shrink-0">
                                <span className="text-[11px] text-rv-muted tabular-nums">
                                  {book.progressPercent}%
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setSelectedBookInfo({
                                      id: book.id,
                                      title: book.title,
                                      author: book.author,
                                      category: book.category,
                                      year: book.year,
                                      source: book.source,
                                      summary: book.summary,
                                      sourceUrl: book.sourceUrl ?? null,
                                      licenseNote: book.licenseNote ?? null,
                                      wordCount: book.wordCount,
                                      pageCount: totalPages,
                                      isOffline: true,
                                    })
                                  }
                                  aria-label={`Informações da obra ${book.title}`}
                                  title="Detalhes da obra"
                                  data-testid={`my-library-info-btn-${book.id}`}
                                  className="w-7 h-7 rounded-lg text-rv-muted hover:text-rv-text hover:bg-rv-hover flex items-center justify-center transition-colors cursor-pointer"
                                >
                                  <Info className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                              </div>
                            </div>

                            <h2 className="text-sm sm:text-[15px] font-bold text-rv-text leading-snug line-clamp-2">
                              {book.title}
                            </h2>
                            <p className="text-xs text-rv-muted truncate">{book.author}</p>
                            <p className="text-[11px] text-rv-muted tabular-nums">
                              Página {book.currentPage} de {totalPages} · {book.wordCount.toLocaleString('pt-BR')} palavras
                            </p>

                            {/* Progress bar */}
                            <div className="pt-1">
                              <div className="h-1.5 rounded-full bg-rv-surface overflow-hidden">
                                <div
                                  className="h-full bg-rv-accent transition-[width]"
                                  style={{ width: `${Math.max(2, book.progressPercent)}%` }}
                                />
                              </div>
                            </div>
                          </div>

                          {confirmingDelete ? (
                            <div className="flex items-center gap-2 pt-1">
                              <button
                                type="button"
                                onClick={() => void handleDeleteDownloaded(book)}
                                className="flex-1 h-10 px-3 rounded-xl bg-rv-danger text-white text-xs font-bold cursor-pointer"
                              >
                                Remover
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="h-10 px-3 rounded-xl border border-rv-border bg-rv-surface text-xs font-semibold text-rv-text cursor-pointer"
                              >
                                Cancelar
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center gap-2 pt-1">
                              <button
                                type="button"
                                data-testid={`my-library-listen-btn-${book.id}`}
                                onClick={() => onOpenDownloadedBook(book, { autoPlay: false })}
                                className="flex-1 h-11 px-3.5 rounded-xl rv-brand-cta text-xs font-bold whitespace-nowrap inline-flex items-center justify-center gap-2 active:scale-[0.98] transition-transform cursor-pointer"
                              >
                                {canUsePublicLibraryTts ? (
                                  <Headphones className="w-4 h-4 shrink-0" aria-hidden="true" />
                                ) : (
                                  <BookOpen className="w-4 h-4 shrink-0" aria-hidden="true" />
                                )}
                                <span>{canUsePublicLibraryTts ? 'Ouvir Offline' : 'Ler Offline'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(book.id)}
                                aria-label={`Remover ${book.title} de Minha Biblioteca`}
                                title="Remover da memória offline"
                                className="w-11 h-11 rounded-xl border border-rv-border bg-rv-surface hover:bg-rv-hover text-rv-muted hover:text-rv-danger flex items-center justify-center transition-colors shrink-0 cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" aria-hidden="true" />
                              </button>
                            </div>
                          )}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}
        </div>
      </main>

      <LibraryLegalModal
        open={legalModalOpen}
        onClose={() => setLegalModalOpen(false)}
      />

      <PublicBookDetailsModal
        book={selectedBookInfo}
        canUseTts={canUsePublicLibraryTts}
        onClose={() => setSelectedBookInfo(null)}
        onOpenLegalModal={() => setLegalModalOpen(true)}
        onListenOffline={
          selectedBookInfo?.isOffline
            ? () => {
                const match = downloadedMap.get(selectedBookInfo.id);
                if (match) onOpenDownloadedBook(match, { autoPlay: false });
              }
            : undefined
        }
      />
    </div>
  );
}
