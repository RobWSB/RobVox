import { useMemo, useState, type DragEvent } from 'react';
import {
  FileUp,
  Search,
  LayoutGrid,
  List,
  Star,
  Pencil,
  Trash2,
  FolderOpen,
  FileText,
  X,
  Upload,
  Play,
  Palette,
  HelpCircle,
} from 'lucide-react';
import { RobVoxLogo } from './RobVoxLogo';
import { ThemeSwitcher } from './ThemeSwitcher';
import { BottomSheet } from './BottomSheet';
import { FreePlanUsageCard } from './FreePlanUsageCard';
import { PWAInstallButton, OfflineIndicator } from './PWAInstallButton';
import {
  extractLibraryTaxonomies,
  filterAndSortBooks,
  formatBytesPt,
  formatLastReadPt,
} from '../utils/libraryFilters';
import { getLanguageShortLabel } from '../utils/languageDetector';
import { parseTagsInput, sanitizePlainLabel } from '../utils/security';
import type {
  BookRecord,
  LibraryFilter,
  LibraryViewMode,
  ThemeProfile,
  UserPreferences,
} from '../types/robvox';

interface LibraryViewProps {
  books: BookRecord[];
  loading: boolean;
  importing: boolean;
  hasMiniPlayer: boolean;
  preferences: UserPreferences;
  onTriggerImport: () => void;
  onImportFiles: (files: FileList | File[]) => void;
  onOpenBook: (book: BookRecord, options?: { autoPlay?: boolean }) => void;
  onUpdateBook: (book: BookRecord) => void;
  onDeleteBook: (bookId: string) => void;
  onChangeTheme: (theme: ThemeProfile) => void;
  onToggleSepia: () => void;
  onChangeViewMode: (mode: LibraryViewMode) => void;
  onOpenTutorial: () => void;
}

const FILTER_TABS: Array<{ id: LibraryFilter; label: string }> = [
  { id: 'all', label: 'Todos' },
  { id: 'recent', label: 'Recentes' },
  { id: 'reading', label: 'Em leitura' },
  { id: 'completed', label: 'Concluídos' },
  { id: 'favorites', label: 'Favoritos' },
];

function getBookLanguageBadge(book: BookRecord): string {
  const code = book.languageOverride ?? book.detectedLanguage;
  if (code) {
    return code === 'pt-BR' ? 'PT' : getLanguageShortLabel(code);
  }
  return 'PT';
}

export function LibraryView({
  books,
  loading,
  importing,
  hasMiniPlayer,
  preferences,
  onTriggerImport,
  onImportFiles,
  onOpenBook,
  onUpdateBook,
  onDeleteBook,
  onChangeTheme,
  onToggleSepia,
  onChangeViewMode,
  onOpenTutorial,
}: LibraryViewProps) {
  const [filter, setFilter] = useState<LibraryFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeFolder, setActiveFolder] = useState<string | null>(null);
  const [activeTag, setActiveTag] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [mobileThemeSheetOpen, setMobileThemeSheetOpen] = useState(false);

  const [editingBook, setEditingBook] = useState<BookRecord | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editFolder, setEditFolder] = useState('');
  const [editTags, setEditTags] = useState('');

  const [pendingDelete, setPendingDelete] = useState<BookRecord | null>(null);

  const dragDepthRef = { current: 0 };

  const { folders, tags } = useMemo(() => extractLibraryTaxonomies(books), [books]);

  const visibleBooks = useMemo(
    () => filterAndSortBooks(books, filter, searchQuery, activeFolder, activeTag),
    [books, filter, searchQuery, activeFolder, activeTag]
  );

  // Pick the most recently read document for "Continuar de onde parou" hero card
  const continueReadingBook = useMemo(() => {
    if (books.length === 0) return null;
    const sorted = [...books].sort((a, b) => {
      const aRead = a.lastReadAt ?? 0;
      const bRead = b.lastReadAt ?? 0;
      if (bRead !== aRead) return bRead - aRead;
      return b.addedAt - a.addedAt;
    });
    return sorted[0];
  }, [books]);

  const handleDragEnter = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragDepthRef.current += 1;
    setIsDragging(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDragging(false);
    }
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragDepthRef.current = 0;
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onImportFiles(e.dataTransfer.files);
    }
  };

  const openEditor = (book: BookRecord) => {
    setEditingBook(book);
    setEditTitle(book.title);
    setEditFolder(book.folder);
    setEditTags(book.tags.join(', '));
  };

  const saveEdit = () => {
    if (!editingBook) return;
    const cleanedTitle = sanitizePlainLabel(editTitle, 120) || editingBook.title;
    const cleanedFolder = sanitizePlainLabel(editFolder, 40);
    const cleanedTags = parseTagsInput(editTags);

    onUpdateBook({
      ...editingBook,
      title: cleanedTitle,
      folder: cleanedFolder,
      tags: cleanedTags,
    });
    setEditingBook(null);
  };

  const clearAllFilters = () => {
    setFilter('all');
    setSearchQuery('');
    setActiveFolder(null);
    setActiveTag(null);
  };

  const hasActiveFilters =
    filter !== 'all' ||
    searchQuery.trim().length > 0 ||
    activeFolder !== null ||
    activeTag !== null;

  const bottomPaddingClass = hasMiniPlayer
    ? 'pb-48 md:pb-28'
    : 'pb-36 md:pb-16';

  return (
    <div
      className={`min-h-screen flex flex-col bg-rv-bg text-rv-text md:pl-[84px] rv-app-shell ${bottomPaddingClass}`}
      onDragEnter={handleDragEnter}
      onDragLeave={handleDragLeave}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
    >
      {/* Mobile Minimal Native Top Bar (<= 56px, zero clutter) */}
      <header className="md:hidden sticky top-0 z-30 bg-rv-bg/90 backdrop-blur-xl border-b border-rv-border/70 pt-safe">
        <div className="h-14 px-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <RobVoxLogo size={32} className="shrink-0 rounded-lg" />
            <span className="text-lg font-bold tracking-tight text-rv-text">RobVox</span>
          </div>

          <div className="flex items-center gap-0.5 -mr-1.5">
            <button
              type="button"
              onClick={onOpenTutorial}
              aria-label="Como usar o RobVox"
              title="Como usar o RobVox"
              data-testid="mobile-help-button"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-2xl text-rv-muted hover:text-rv-text hover:bg-rv-surface active:scale-95 transition-transform cursor-pointer"
            >
              <HelpCircle className="w-5 h-5" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setMobileThemeSheetOpen(true)}
              aria-label="Escolher estilo visual"
              data-testid="mobile-theme-button"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-2xl text-rv-muted hover:text-rv-text hover:bg-rv-surface active:scale-95 transition-transform cursor-pointer"
            >
              <Palette className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      {/* Centered Commercial Showcase Content */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-10 pt-5 md:pt-8 space-y-7">
        {/* Desktop & Tablet Clean Header Row */}
        <section className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-rv-text">
              Estante
            </h1>
            <p className="text-sm text-rv-muted">
              {books.length === 0
                ? 'Seus PDFs salvos com privacidade direto no aparelho.'
                : `${books.length} ${books.length === 1 ? 'livro na sua estante' : 'livros na sua estante'}`}
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <PWAInstallButton variant="header" />
            <button
              type="button"
              onClick={onOpenTutorial}
              aria-label="Como usar o RobVox"
              title="Como usar o RobVox"
              data-testid="shelf-help-button"
              className="hidden md:inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-2xl bg-rv-surface border border-rv-border text-rv-muted hover:text-rv-text hover:bg-rv-hover active:scale-95 transition-transform cursor-pointer shrink-0"
            >
              <HelpCircle className="w-5 h-5" aria-hidden="true" />
            </button>
            {books.length > 0 && (
              <div
                className="inline-flex items-center p-1 rounded-2xl bg-rv-surface border border-rv-border shrink-0"
                role="group"
                aria-label="Modo de exibição da estante"
              >
                <button
                  type="button"
                  aria-pressed={preferences.libraryView === 'grid'}
                  onClick={() => onChangeViewMode('grid')}
                  className={`inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl text-xs font-semibold whitespace-nowrap active:scale-95 transition-transform cursor-pointer ${
                    preferences.libraryView === 'grid'
                      ? 'bg-rv-elevated text-rv-text shadow-xs border border-rv-border/80'
                      : 'text-rv-muted hover:text-rv-text'
                  }`}
                >
                  <LayoutGrid className="w-4 h-4" aria-hidden="true" />
                  <span>Grade</span>
                </button>
                <button
                  type="button"
                  aria-pressed={preferences.libraryView === 'list'}
                  onClick={() => onChangeViewMode('list')}
                  className={`inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl text-xs font-semibold whitespace-nowrap active:scale-95 transition-transform cursor-pointer ${
                    preferences.libraryView === 'list'
                      ? 'bg-rv-elevated text-rv-text shadow-xs border border-rv-border/80'
                      : 'text-rv-muted hover:text-rv-text'
                  }`}
                >
                  <List className="w-4 h-4" aria-hidden="true" />
                  <span>Lista</span>
                </button>
              </div>
            )}
          </div>
        </section>

        {/* Discreet Free Plan Usage Bar (visible only in installed app on free tier) */}
        {!loading && <FreePlanUsageCard variant="shelf" />}

        {/* Loading State: Branded RobVox Header + Smooth Shimmer Skeletons */}
        {loading ? (
          <div className="space-y-7" aria-label="Carregando sua estante">
            <div className="rounded-3xl rv-brand-surface p-5 sm:p-6 flex items-center gap-4 sm:gap-5 rv-card-shadow">
              <RobVoxLogo size={56} className="shrink-0 animate-pulse" />
              <div className="min-w-0 space-y-1">
                <p className="text-base font-bold tracking-tight rv-brand-text-gradient">RobVox</p>
                <p className="text-xs sm:text-sm text-[#A7B1C4]">
                  Preparando sua biblioteca local no aparelho...
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-5">
              {[1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  className="rounded-2xl border border-rv-border bg-rv-elevated p-3 space-y-3"
                >
                  <div className="aspect-[3/4] rounded-xl rv-skeleton" />
                  <div className="h-4 w-4/5 rounded rv-skeleton" />
                  <div className="h-3 w-1/2 rounded rv-skeleton" />
                </div>
              ))}
            </div>
          </div>
        ) : books.length === 0 ? (
          /* Inviting Commercial Empty State */
          <section
            data-testid="empty-shelf-welcome"
            className="rounded-3xl border border-rv-border bg-rv-elevated rv-card-shadow px-6 py-16 sm:py-20 text-center flex flex-col items-center justify-center gap-5"
          >
            <RobVoxLogo size={76} className="rv-float-shadow rounded-[20px]" />

            <div className="space-y-2 max-w-md">
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-rv-text text-balance">
                Sua biblioteca pessoal começa aqui
              </h2>
              <p className="text-sm text-rv-muted leading-relaxed">
                Leia, ouça em segundo plano ou traduza seus PDFs diretamente no seu aparelho, com
                total privacidade.
              </p>
            </div>

            <button
              type="button"
              onClick={onTriggerImport}
              disabled={importing}
              data-testid="empty-import-cta"
              className="inline-flex items-center justify-center gap-2.5 min-h-[52px] px-7 rounded-2xl rv-brand-cta text-sm font-semibold active:scale-95 transition-transform cursor-pointer disabled:opacity-60"
            >
              <FileUp className="w-5 h-5" aria-hidden="true" />
              <span>{importing ? 'Adicionando PDF...' : 'Importar primeiro PDF'}</span>
            </button>

            <p className="text-xs text-rv-muted pt-1">
              Você também pode arrastar e soltar PDFs em qualquer lugar desta tela.
            </p>
          </section>
        ) : (
          <>
            {/* HERO SHOWCASE CARD: "Continuar de onde parou" */}
            {continueReadingBook && !hasActiveFilters && (
              <section aria-label="Continuar de onde parou">
                <div
                  data-testid="continue-reading-card"
                  className="rounded-3xl bg-rv-elevated border border-rv-border rv-card-shadow p-4 sm:p-6 flex items-center gap-4 sm:gap-6 transition-colors hover:border-rv-accent/45"
                >
                  {/* Clickable cover + book info opens Reader directly */}
                  <button
                    type="button"
                    onClick={() => onOpenBook(continueReadingBook)}
                    className="flex items-center gap-4 sm:gap-6 flex-1 min-w-0 text-left group cursor-pointer"
                  >
                    <div className="relative w-20 sm:w-28 aspect-[3/4] rounded-2xl overflow-hidden bg-rv-surface border border-rv-border/60 rv-cover-shadow shrink-0">
                      {continueReadingBook.coverDataUrl ? (
                        <img
                          src={continueReadingBook.coverDataUrl}
                          alt={`Capa de ${continueReadingBook.title}`}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover object-top"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-rv-accent">
                          <FileText className="w-8 h-8" aria-hidden="true" />
                        </div>
                      )}
                      <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded-md bg-black/65 backdrop-blur-xs text-[10px] font-semibold text-white tracking-wide">
                        {getBookLanguageBadge(continueReadingBook)}
                      </span>
                    </div>

                    <div className="flex-1 min-w-0 space-y-2.5">
                      <p className="text-xs font-semibold text-rv-accent">
                        Continuar de onde parou
                      </p>

                      <div className="space-y-1">
                        <h2 className="text-lg sm:text-xl font-bold tracking-tight text-rv-text leading-snug line-clamp-2 group-hover:text-rv-accent transition-colors">
                          {continueReadingBook.title}
                        </h2>
                        <p className="text-xs sm:text-sm text-rv-muted tabular-nums truncate">
                          Página {continueReadingBook.currentPage} de{' '}
                          {continueReadingBook.totalPages}
                          <span aria-hidden="true"> · </span>
                          {continueReadingBook.progressPercent}% concluído
                          <span aria-hidden="true"> · </span>
                          {formatLastReadPt(continueReadingBook.lastReadAt)}
                        </p>
                      </div>

                      {/* Sleek progress bar */}
                      <div className="w-full max-w-md pt-0.5">
                        <div
                          className="h-2 rounded-full bg-rv-surface overflow-hidden"
                          role="progressbar"
                          aria-valuenow={continueReadingBook.progressPercent}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-label={`Progresso de leitura: ${continueReadingBook.progressPercent}%`}
                        >
                          <div
                            className="h-full rounded-full rv-brand-progress transition-[width] duration-300"
                            style={{
                              width: `${Math.max(continueReadingBook.progressPercent, 4)}%`,
                            }}
                          />
                        </div>
                      </div>
                    </div>
                  </button>

                  {/* Round Immediate Play Button */}
                  <button
                    type="button"
                    onClick={() => onOpenBook(continueReadingBook, { autoPlay: true })}
                    aria-label={`Ouvir "${continueReadingBook.title}" agora`}
                    title="Ouvir agora"
                    data-testid="continue-reading-play-btn"
                    className="w-13 h-13 sm:w-14 sm:h-14 rounded-full rv-brand-cta flex items-center justify-center shrink-0 active:scale-95 transition-transform cursor-pointer"
                  >
                    <Play className="w-5 h-5 sm:w-6 sm:h-6 fill-current translate-x-[1px]" aria-hidden="true" />
                  </button>
                </div>
              </section>
            )}

            {/* Search & Clean Filter Bar */}
            <section className="space-y-3.5" aria-label="Busca e filtros da estante">
              <div className="flex flex-col md:flex-row md:items-center gap-3">
                <div className="relative flex-1">
                  <Search
                    className="w-4 h-4 text-rv-muted absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Buscar livro, pasta ou assunto..."
                    aria-label="Buscar documentos na estante"
                    className="w-full min-h-[46px] pl-11 pr-10 rounded-2xl bg-rv-surface/90 border border-rv-border text-sm text-rv-text placeholder:text-rv-muted"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Limpar busca"
                      className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-rv-muted hover:text-rv-text active:scale-95 transition-transform cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  )}
                </div>

                {/* Filter Segmented Rail */}
                <div
                  className="flex items-center gap-1 p-1 rounded-2xl bg-rv-surface border border-rv-border overflow-x-auto rv-no-scrollbar shrink-0"
                  role="tablist"
                  aria-label="Filtrar estante"
                >
                  {FILTER_TABS.map((tab) => {
                    const active = filter === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setFilter(tab.id)}
                        className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 active:scale-95 transition-transform cursor-pointer ${
                          active
                            ? 'bg-rv-accent text-rv-accent-contrast shadow-xs'
                            : 'text-rv-muted hover:text-rv-text hover:bg-rv-hover/60'
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Clean Folder & Tag Text Filters */}
              {(folders.length > 0 || tags.length > 0 || hasActiveFilters) && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                    {folders.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="text-rv-muted font-medium inline-flex items-center gap-1 mr-0.5">
                          <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
                          Pastas:
                        </span>
                        {folders.map((folder) => {
                          const selected = activeFolder === folder;
                          return (
                            <button
                              key={folder}
                              type="button"
                              aria-pressed={selected}
                              onClick={() => setActiveFolder(selected ? null : folder)}
                              className={`min-h-[34px] px-2.5 rounded-xl whitespace-nowrap active:scale-95 transition-transform cursor-pointer ${
                                selected
                                  ? 'bg-rv-accent-soft text-rv-accent font-semibold'
                                  : 'text-rv-text hover:bg-rv-surface'
                              }`}
                            >
                              {folder}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    {tags.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1">
                        <span className="text-rv-muted font-medium mr-0.5">Assuntos:</span>
                        {tags.map((tag) => {
                          const selected = activeTag === tag;
                          return (
                            <button
                              key={tag}
                              type="button"
                              aria-pressed={selected}
                              onClick={() => setActiveTag(selected ? null : tag)}
                              className={`min-h-[34px] px-2.5 rounded-xl whitespace-nowrap active:scale-95 transition-transform cursor-pointer ${
                                selected
                                  ? 'bg-rv-accent-soft text-rv-accent font-semibold'
                                  : 'text-rv-muted hover:text-rv-text hover:bg-rv-surface'
                              }`}
                            >
                              #{tag}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {hasActiveFilters && (
                    <button
                      type="button"
                      onClick={clearAllFilters}
                      className="min-h-[36px] px-2.5 text-xs font-semibold text-rv-accent hover:underline whitespace-nowrap cursor-pointer"
                    >
                      Limpar filtros
                    </button>
                  )}
                </div>
              )}
            </section>

            {/* Book Collection Showcase */}
            <section aria-label="Documentos salvos">
              {visibleBooks.length === 0 ? (
                <div className="rounded-3xl border border-dashed border-rv-border bg-rv-surface/50 px-6 py-12 text-center space-y-3">
                  <p className="text-base font-semibold text-rv-text">
                    Nenhum livro encontrado com os filtros atuais
                  </p>
                  <p className="text-sm text-rv-muted">
                    Tente buscar por outro termo ou limpe os filtros selecionados.
                  </p>
                  <button
                    type="button"
                    onClick={clearAllFilters}
                    className="min-h-[44px] px-5 rounded-2xl border border-rv-border bg-rv-elevated text-sm font-semibold text-rv-text hover:bg-rv-hover active:scale-95 transition-transform cursor-pointer"
                  >
                    Limpar filtros
                  </button>
                </div>
              ) : preferences.libraryView === 'grid' ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
                  {visibleBooks.map((book) => (
                    <article
                      key={book.id}
                      data-testid="book-card"
                      className="group flex flex-col rounded-2xl bg-rv-elevated border border-rv-border/80 rv-card-shadow overflow-hidden hover:border-rv-accent/55 transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => onOpenBook(book)}
                        className="text-left flex-1 flex flex-col cursor-pointer focus-visible:outline-offset-[-2px]"
                      >
                        {/* 3:4 Book Cover */}
                        <div className="relative w-full aspect-[3/4] bg-rv-surface overflow-hidden">
                          {book.coverDataUrl ? (
                            <img
                              src={book.coverDataUrl}
                              alt={`Capa de ${book.title}`}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover object-top transition-transform duration-300 group-hover:scale-[1.02]"
                            />
                          ) : (
                            <div className="w-full h-full flex flex-col items-center justify-center p-5 text-center gap-3 bg-rv-surface">
                              <FileText className="w-9 h-9 text-rv-accent" aria-hidden="true" />
                              <span className="text-xs font-medium text-rv-muted line-clamp-3">
                                {book.title}
                              </span>
                            </div>
                          )}

                          {/* Discreet Language Tag */}
                          <span
                            data-testid="book-lang-tag"
                            className="absolute top-2.5 right-2.5 px-1.5 py-0.5 rounded-md bg-black/62 backdrop-blur-xs text-[10px] font-semibold text-white tracking-wide"
                          >
                            {getBookLanguageBadge(book)}
                          </span>

                          {/* Minimalist Progress Line */}
                          <div className="absolute bottom-0 inset-x-0 h-1 bg-black/15">
                            <div
                              className="h-full rv-brand-progress transition-[width] duration-300"
                              style={{ width: `${book.progressPercent}%` }}
                            />
                          </div>
                        </div>

                        <div className="p-3.5 sm:p-4 flex-1 flex flex-col justify-between gap-2">
                          <div className="space-y-1">
                            <h3 className="text-sm sm:text-[15px] font-semibold text-rv-text leading-snug line-clamp-2 group-hover:text-rv-accent transition-colors">
                              {book.title}
                            </h3>
                            <p className="text-xs text-rv-muted tabular-nums truncate">
                              {book.totalPages} {book.totalPages === 1 ? 'pág.' : 'págs.'}
                              <span aria-hidden="true"> · </span>
                              {book.progressPercent}%
                            </p>
                          </div>

                          {(book.folder || !book.hasTextLayer) && (
                            <p className="text-[11px] text-rv-muted/90 truncate">
                              {[book.folder || null, !book.hasTextLayer ? 'PDF em imagem' : null]
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                          )}
                        </div>
                      </button>

                      {/* Clean Action Row */}
                      <div className="px-2 py-1 border-t border-rv-border/70 flex items-center justify-between gap-1">
                        <span className="text-[11px] text-rv-muted pl-2 tabular-nums">
                          {formatBytesPt(book.fileSizeBytes)}
                        </span>
                        <div className="flex items-center">
                          <button
                            type="button"
                            aria-label={
                              book.isFavorite
                                ? `Remover "${book.title}" dos favoritos`
                                : `Favoritar "${book.title}"`
                            }
                            aria-pressed={book.isFavorite}
                            onClick={() => onUpdateBook({ ...book, isFavorite: !book.isFavorite })}
                            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-rv-muted hover:text-rv-accent hover:bg-rv-surface active:scale-95 transition-transform cursor-pointer"
                          >
                            <Star
                              className={`w-4 h-4 ${
                                book.isFavorite ? 'fill-current text-rv-accent' : ''
                              }`}
                            />
                          </button>
                          <button
                            type="button"
                            aria-label={`Editar informações de "${book.title}"`}
                            onClick={() => openEditor(book)}
                            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-rv-muted hover:text-rv-text hover:bg-rv-surface active:scale-95 transition-transform cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Excluir "${book.title}"`}
                            onClick={() => setPendingDelete(book)}
                            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-rv-muted hover:text-rv-danger hover:bg-rv-danger-soft/70 active:scale-95 transition-transform cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                /* Clean List View */
                <div className="rounded-3xl border border-rv-border bg-rv-elevated rv-card-shadow divide-y divide-rv-border/80 overflow-hidden">
                  {visibleBooks.map((book) => (
                    <article
                      key={book.id}
                      data-testid="book-row"
                      className="flex items-center justify-between gap-3 p-3.5 sm:px-5 sm:py-4 hover:bg-rv-surface/50 transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => onOpenBook(book)}
                        className="flex items-center gap-4 text-left flex-1 min-w-0 cursor-pointer"
                      >
                        <div className="relative w-12 h-16 rounded-xl overflow-hidden border border-rv-border/70 bg-rv-surface shrink-0">
                          {book.coverDataUrl ? (
                            <img
                              src={book.coverDataUrl}
                              alt={`Capa de ${book.title}`}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover object-top"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center">
                              <FileText className="w-5 h-5 text-rv-accent" aria-hidden="true" />
                            </div>
                          )}
                        </div>

                        <div className="min-w-0 flex-1 space-y-1.5">
                          <h3 className="text-sm sm:text-base font-semibold text-rv-text truncate">
                            {book.title}
                          </h3>
                          <p className="text-xs text-rv-muted tabular-nums truncate">
                            {getBookLanguageBadge(book)}
                            <span aria-hidden="true"> · </span>
                            {book.totalPages} págs
                            <span aria-hidden="true"> · </span>
                            {book.progressPercent}% concluído
                            <span aria-hidden="true"> · </span>
                            {formatLastReadPt(book.lastReadAt)}
                          </p>
                          <div className="w-full max-w-xs h-1.5 rounded-full bg-rv-surface overflow-hidden">
                            <div
                              className="h-full rounded-full rv-brand-progress"
                              style={{ width: `${book.progressPercent}%` }}
                            />
                          </div>
                        </div>
                      </button>

                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          aria-label={
                            book.isFavorite
                              ? `Remover "${book.title}" dos favoritos`
                              : `Favoritar "${book.title}"`
                          }
                          aria-pressed={book.isFavorite}
                          onClick={() => onUpdateBook({ ...book, isFavorite: !book.isFavorite })}
                          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-rv-muted hover:text-rv-accent hover:bg-rv-surface active:scale-95 transition-transform cursor-pointer"
                        >
                          <Star
                            className={`w-4 h-4 ${
                              book.isFavorite ? 'fill-current text-rv-accent' : ''
                            }`}
                          />
                        </button>
                        <button
                          type="button"
                          aria-label={`Editar informações de "${book.title}"`}
                          onClick={() => openEditor(book)}
                          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-rv-muted hover:text-rv-text hover:bg-rv-surface active:scale-95 transition-transform cursor-pointer"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Excluir "${book.title}"`}
                          onClick={() => setPendingDelete(book)}
                          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-rv-muted hover:text-rv-danger hover:bg-rv-danger-soft/70 active:scale-95 transition-transform cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </main>

      {/* Drag-and-Drop Overlay */}
      {isDragging && (
        <div
          className="fixed inset-0 z-50 bg-rv-bg/90 backdrop-blur-sm flex items-center justify-center p-6 pointer-events-none rv-animate-backdrop"
          aria-live="polite"
        >
          <div className="max-w-md w-full rounded-3xl border-2 border-dashed border-rv-accent bg-rv-elevated p-10 text-center space-y-3 rv-float-shadow">
            <div className="w-14 h-14 rounded-2xl bg-rv-accent-soft text-rv-accent mx-auto flex items-center justify-center">
              <Upload className="w-7 h-7" aria-hidden="true" />
            </div>
            <h2 className="text-xl font-bold text-rv-text">Solte seus PDFs aqui</h2>
            <p className="text-sm text-rv-muted">
              Seus documentos serão adicionados diretamente à estante do seu aparelho.
            </p>
          </div>
        </div>
      )}

      {/* Mobile Quick Theme Bottom Sheet */}
      <BottomSheet
        open={mobileThemeSheetOpen}
        onClose={() => setMobileThemeSheetOpen(false)}
        title="Estilo visual"
        subtitle="Escolha o visual mais confortável para ler ou ouvir"
        maxWidthClass="md:max-w-lg"
      >
        <ThemeSwitcher
          theme={preferences.theme}
          editorialSepia={preferences.editorialSepia}
          onChangeTheme={(next) => {
            onChangeTheme(next);
          }}
          onToggleSepia={onToggleSepia}
          variant="cards"
        />
      </BottomSheet>

      {/* Edit Metadata Sheet */}
      <BottomSheet
        open={editingBook !== null}
        onClose={() => setEditingBook(null)}
        title="Editar livro"
        subtitle="Organize título, pasta e assuntos na sua estante"
      >
        {editingBook && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              saveEdit();
            }}
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <label htmlFor="edit-book-title" className="text-xs font-semibold text-rv-muted">
                Título
              </label>
              <input
                id="edit-book-title"
                type="text"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                required
                maxLength={120}
                className="w-full min-h-[46px] px-3.5 rounded-2xl bg-rv-surface border border-rv-border text-sm text-rv-text"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="edit-book-folder" className="text-xs font-semibold text-rv-muted">
                Pasta (opcional)
              </label>
              <input
                id="edit-book-folder"
                type="text"
                value={editFolder}
                onChange={(e) => setEditFolder(e.target.value)}
                placeholder="Ex.: Estudos, Livros, Artigos"
                maxLength={40}
                className="w-full min-h-[46px] px-3.5 rounded-2xl bg-rv-surface border border-rv-border text-sm text-rv-text"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="edit-book-tags" className="text-xs font-semibold text-rv-muted">
                Assuntos (separados por vírgula)
              </label>
              <input
                id="edit-book-tags"
                type="text"
                value={editTags}
                onChange={(e) => setEditTags(e.target.value)}
                placeholder="Ex.: Leitura, Idiomas, Revisão"
                className="w-full min-h-[46px] px-3.5 rounded-2xl bg-rv-surface border border-rv-border text-sm text-rv-text"
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setEditingBook(null)}
                className="min-h-[44px] px-4 rounded-2xl border border-rv-border bg-rv-surface text-sm font-semibold text-rv-text hover:bg-rv-hover active:scale-95 transition-transform cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="min-h-[44px] px-5 rounded-2xl bg-rv-accent hover:bg-rv-accent-hover text-rv-accent-contrast text-sm font-semibold active:scale-95 transition-transform cursor-pointer"
              >
                Salvar
              </button>
            </div>
          </form>
        )}
      </BottomSheet>

      {/* Delete Confirmation Sheet */}
      <BottomSheet
        open={pendingDelete !== null}
        onClose={() => setPendingDelete(null)}
        title="Remover da estante?"
        maxWidthClass="md:max-w-md"
      >
        {pendingDelete && (
          <div className="space-y-5">
            <p className="text-sm text-rv-muted leading-relaxed">
              O documento{' '}
              <strong className="text-rv-text font-semibold">{pendingDelete.title}</strong> (
              {formatBytesPt(pendingDelete.fileSizeBytes)}) e seu progresso serão removidos deste
              aparelho.
            </p>
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setPendingDelete(null)}
                className="min-h-[44px] px-4 rounded-2xl border border-rv-border bg-rv-surface text-sm font-semibold text-rv-text hover:bg-rv-hover active:scale-95 transition-transform cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={() => {
                  onDeleteBook(pendingDelete.id);
                  setPendingDelete(null);
                }}
                className="min-h-[44px] px-5 rounded-2xl bg-rv-danger text-white text-sm font-semibold hover:opacity-90 active:scale-95 transition-transform cursor-pointer"
              >
                Remover PDF
              </button>
            </div>
          </div>
        )}
      </BottomSheet>

      <OfflineIndicator />
    </div>
  );
}
