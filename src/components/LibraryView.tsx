/**
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 */

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { createPortal } from 'react-dom';
import {
  Camera,
  Check,
  ChevronDown,
  FileText,
  FileUp,
  HelpCircle,
  LayoutGrid,
  List,
  Palette,
  Pencil,
  Play,
  Search,
  Star,
  TextCursorInput,
  Trash2,
  Upload,
  X,
  Lock,
  AlertTriangle,
  LifeBuoy,
} from 'lucide-react';
import { RobVoxLogo } from './RobVoxLogo';
import { ThemeSwitcher } from './ThemeSwitcher';
import { BottomSheet } from './BottomSheet';
import { FreePlanUsageCard } from './FreePlanUsageCard';
import { FullEditionInviteCard } from './FullEditionInviteCard';
import { PWAInstallButton, OfflineIndicator } from './PWAInstallButton';
import {
  filterAndSortBooks,
  formatBytesPt,
  formatLastReadPt,
} from '../utils/libraryFilters';
import { getLanguageShortLabel } from '../utils/languageDetector';
import { sanitizePlainLabel } from '../utils/security';
import {
  clampFloatingMenuPosition,
  hasExceededLongPressMoveTolerance,
  LONG_PRESS_DURATION_MS,
  LONG_PRESS_MOVE_TOLERANCE_PX,
} from '../utils/longPressGuard';
import { useAppInstall } from '../contexts/AppInstallContext';
import { useI18n } from '../contexts/I18nContext';
import { COMMERCIAL_PLAN_MATRIX } from '../config/planConfig';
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
  onOpenCameraReader: () => void;
  onUpgradeToFullEdition: () => void;
  onDismissFullEditionInvite: () => void;
  onOpenSupport?: () => void;
}

type CardMenuState =
  | { book: BookRecord; mode: 'sheet' }
  | { book: BookRecord; mode: 'floating'; x: number; y: number };

const FLOATING_MENU_WIDTH = 240;
const FLOATING_MENU_HEIGHT = 228;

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
  onOpenCameraReader,
  onUpgradeToFullEdition,
  onDismissFullEditionInvite,
  onOpenSupport,
}: LibraryViewProps) {
  const { t } = useI18n();
  const {
    activePlan,
    monthlyUsage,
    canAccessFeature,
    checkDeleteSlotSwapWarning,
  } = useAppInstall();
  const cameraAllowed = canAccessFeature('camera-reading').allowed;
  const [filter, setFilter] = useState<LibraryFilter>('all');

  const filterTabs: Array<{ id: LibraryFilter; label: string }> = [
    { id: 'all', label: t('shelfFilterAll') },
    { id: 'recent', label: t('shelfFilterRecent') },
    { id: 'reading', label: t('shelfFilterReading') },
    { id: 'completed', label: t('shelfFilterCompleted') },
  ];

  const getBookLanguageFullLabel = (book: BookRecord): string => {
    const code = book.languageOverride ?? book.detectedLanguage;
    if (!code || code === 'pt-BR') return t('langPt');
    if (code === 'en') return t('langEn');
    if (code === 'es') return t('langEs');
    if (code === 'fr') return t('langFr');
    if (code === 'de') return t('langDe');
    if (code === 'it') return t('langIt');
    return getLanguageShortLabel(code);
  };
  const [searchQuery, setSearchQuery] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [mobileThemeSheetOpen, setMobileThemeSheetOpen] = useState(false);
  const [viewMenuOpen, setViewMenuOpen] = useState(false);

  // Long-press & right-click action menu state
  const [cardMenu, setCardMenu] = useState<CardMenuState | null>(null);
  const [pressingBookId, setPressingBookId] = useState<string | null>(null);

  // Quick Rename modal state
  const [renamingBook, setRenamingBook] = useState<BookRecord | null>(null);
  const [renameTitle, setRenameTitle] = useState('');
  const renameInputRef = useRef<HTMLInputElement | null>(null);

  // Lean Edit modal state (no Pasta, no Assuntos)
  const [editingBook, setEditingBook] = useState<BookRecord | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editFavorite, setEditFavorite] = useState(false);

  // Quick Delete confirmation state
  const [pendingDelete, setPendingDelete] = useState<BookRecord | null>(null);

  const dragDepthRef = useRef(0);
  const viewMenuContainerRef = useRef<HTMLDivElement | null>(null);
  const floatingMenuRef = useRef<HTMLDivElement | null>(null);

  // Long-press pointer tracking refs
  const longPressTimerRef = useRef<number | null>(null);
  const longPressOriginRef = useRef<{
    bookId: string;
    x: number;
    y: number;
    pointerType: string;
  } | null>(null);
  const suppressNextClickRef = useRef<{ bookId: string; at: number } | null>(null);

  const visibleBooks = useMemo(
    () => filterAndSortBooks(books, filter, searchQuery, null, null),
    [books, filter, searchQuery]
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

  // Close compact Grade/Lista popover on outside click or Escape
  useEffect(() => {
    if (!viewMenuOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (
        viewMenuContainerRef.current &&
        !viewMenuContainerRef.current.contains(e.target as Node)
      ) {
        setViewMenuOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setViewMenuOpen(false);
      }
    };
    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [viewMenuOpen]);

  // Close desktop floating context menu on outside click, Escape, or scroll/resize
  useEffect(() => {
    if (!cardMenu || cardMenu.mode !== 'floating') return;
    const handlePointerDown = (e: PointerEvent) => {
      if (floatingMenuRef.current && !floatingMenuRef.current.contains(e.target as Node)) {
        setCardMenu(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setCardMenu(null);
      }
    };
    const handleViewportShift = () => setCardMenu(null);

    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleViewportShift);
    window.addEventListener('scroll', handleViewportShift, true);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleViewportShift);
      window.removeEventListener('scroll', handleViewportShift, true);
    };
  }, [cardMenu]);

  // Auto-focus and auto-select text whenever Quick Rename modal opens
  useEffect(() => {
    if (!renamingBook) return;
    const frame = window.requestAnimationFrame(() => {
      const input = renameInputRef.current;
      if (input) {
        input.focus();
        input.select();
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [renamingBook]);

  // Clear click suppression whenever the card action menu closes so a quick Cancel -> short tap opens the PDF immediately
  useEffect(() => {
    if (cardMenu === null) {
      suppressNextClickRef.current = null;
    }
  }, [cardMenu]);

  // Clean up any pending long-press timer on unmount
  useEffect(() => {
    return () => {
      if (longPressTimerRef.current !== null) {
        window.clearTimeout(longPressTimerRef.current);
      }
    };
  }, []);

  const cancelLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressOriginRef.current = null;
    setPressingBookId(null);
  };

  const openCardActionMenu = (
    book: BookRecord,
    clientX: number,
    clientY: number,
    preferSheet: boolean
  ) => {
    if (preferSheet || window.innerWidth < 768) {
      setCardMenu({ book, mode: 'sheet' });
      return;
    }
    const clamped = clampFloatingMenuPosition({
      clientX,
      clientY,
      menuWidth: FLOATING_MENU_WIDTH,
      menuHeight: FLOATING_MENU_HEIGHT,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
    });
    setCardMenu({ book, mode: 'floating', x: clamped.left, y: clamped.top });
  };

  const handleCardPointerDown = (book: BookRecord, e: ReactPointerEvent<HTMLElement>) => {
    // Only respond to primary touch/mouse button
    if (e.pointerType === 'mouse' && e.button !== 0) return;

    // Do not start long-press when pressing inline action buttons (e.g. Favoritar)
    const target = e.target as HTMLElement | null;
    if (target?.closest('[data-card-inline-action="true"]')) return;

    cancelLongPress();

    const startX = e.clientX;
    const startY = e.clientY;
    const pointerType = e.pointerType;

    longPressOriginRef.current = {
      bookId: book.id,
      x: startX,
      y: startY,
      pointerType,
    };
    setPressingBookId(book.id);

    longPressTimerRef.current = window.setTimeout(() => {
      longPressTimerRef.current = null;
      longPressOriginRef.current = null;
      setPressingBookId(null);
      suppressNextClickRef.current = { bookId: book.id, at: Date.now() };

      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try {
          navigator.vibrate(20);
        } catch {
          // Ignore devices/browsers that restrict vibration
        }
      }

      openCardActionMenu(book, startX, startY, pointerType === 'touch');
    }, LONG_PRESS_DURATION_MS);
  };

  const handleCardPointerMove = (e: ReactPointerEvent<HTMLElement>) => {
    const origin = longPressOriginRef.current;
    if (!origin) return;
    if (
      hasExceededLongPressMoveTolerance(
        { x: origin.x, y: origin.y },
        { x: e.clientX, y: e.clientY },
        LONG_PRESS_MOVE_TOLERANCE_PX
      )
    ) {
      cancelLongPress();
    }
  };

  const handleCardPointerEnd = () => {
    cancelLongPress();
  };

  const handleCardContextMenu = (book: BookRecord, e: ReactMouseEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
    cancelLongPress();
    suppressNextClickRef.current = { bookId: book.id, at: Date.now() };
    openCardActionMenu(book, e.clientX, e.clientY, false);
  };

  const handleCardActivate = (book: BookRecord, e: ReactMouseEvent<HTMLButtonElement>) => {
    const suppressed = suppressNextClickRef.current;
    if (suppressed && suppressed.bookId === book.id && Date.now() - suppressed.at < 750) {
      e.preventDefault();
      e.stopPropagation();
      suppressNextClickRef.current = null;
      return;
    }
    suppressNextClickRef.current = null;
    onOpenBook(book);
  };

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

  const openQuickRename = (book: BookRecord) => {
    setCardMenu(null);
    setRenamingBook(book);
    setRenameTitle(book.title);
  };

  const saveQuickRename = () => {
    if (!renamingBook) return;
    const cleanedTitle = sanitizePlainLabel(renameTitle, 120) || renamingBook.title;
    onUpdateBook({
      ...renamingBook,
      title: cleanedTitle,
    });
    setRenamingBook(null);
  };

  const openEditor = (book: BookRecord) => {
    setCardMenu(null);
    setEditingBook(book);
    setEditTitle(book.title);
    setEditFavorite(book.isFavorite);
  };

  const saveEdit = () => {
    if (!editingBook) return;
    const cleanedTitle = sanitizePlainLabel(editTitle, 120) || editingBook.title;

    // Preserve legacy fields (folder, tags) untouched so saved records remain compatible
    onUpdateBook({
      ...editingBook,
      title: cleanedTitle,
      isFavorite: editFavorite,
    });
    setEditingBook(null);
  };

  const openDeleteConfirm = (book: BookRecord) => {
    setCardMenu(null);
    setPendingDelete(book);
  };

  const clearAllFilters = () => {
    setFilter('all');
    setSearchQuery('');
  };

  const hasActiveFilters = filter !== 'all' || searchQuery.trim().length > 0;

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
            {onOpenSupport && (
              <button
                type="button"
                onClick={onOpenSupport}
                aria-label={t('settingsSupportReportBtn')}
                title={t('settingsSupportReportBtn')}
                data-testid="mobile-support-button"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-2xl text-rv-muted hover:text-rv-text hover:bg-rv-surface active:scale-95 transition-transform cursor-pointer"
              >
                <LifeBuoy className="w-5 h-5" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              onClick={onOpenTutorial}
              aria-label={t('navHelp')}
              title={t('navHelp')}
              data-testid="mobile-help-button"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-2xl text-rv-muted hover:text-rv-text hover:bg-rv-surface active:scale-95 transition-transform cursor-pointer"
            >
              <HelpCircle className="w-5 h-5" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setMobileThemeSheetOpen(true)}
              aria-label={t('navVisualStyle')}
              data-testid="mobile-theme-button"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-2xl text-rv-muted hover:text-rv-text hover:bg-rv-surface active:scale-95 transition-transform cursor-pointer"
            >
              <Palette className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      {/* Centered Commercial Showcase Content */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-10 pt-5 md:pt-8 space-y-6">
        {/* Top Estante Header: Title + Compact View-Mode Popover | Search Bar + Actions */}
        <section className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-rv-text">
                {t('shelfTitle')}
              </h1>

              {books.length > 0 && (
                <div ref={viewMenuContainerRef} className="relative">
                  <button
                    type="button"
                    onClick={() => setViewMenuOpen((prev) => !prev)}
                    aria-haspopup="menu"
                    aria-expanded={viewMenuOpen}
                    aria-label={t('shelfViewModeAria')}
                    title={t('shelfViewModeAria')}
                    data-testid="view-mode-menu-trigger"
                    className={`inline-flex items-center gap-1 min-h-[36px] px-2.5 rounded-xl border text-xs font-semibold transition-colors active:scale-95 cursor-pointer ${
                      viewMenuOpen
                        ? 'bg-rv-elevated border-rv-accent/60 text-rv-accent'
                        : 'bg-rv-surface/90 border-rv-border text-rv-muted hover:text-rv-text hover:bg-rv-elevated'
                    }`}
                  >
                    {preferences.libraryView === 'grid' ? (
                      <LayoutGrid className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <List className="w-4 h-4" aria-hidden="true" />
                    )}
                    <ChevronDown
                      className={`w-3.5 h-3.5 transition-transform duration-150 ${
                        viewMenuOpen ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>

                  {viewMenuOpen && (
                    <div
                      role="menu"
                      aria-label={t('shelfViewModeAria')}
                      data-testid="view-mode-menu"
                      className="absolute left-0 top-full mt-2 w-40 p-1.5 rounded-2xl bg-rv-elevated/95 backdrop-blur-xl border border-rv-border rv-float-shadow z-40 space-y-0.5"
                    >
                      {(
                        [
                          { id: 'grid' as const, label: t('shelfViewGrid'), Icon: LayoutGrid },
                          { id: 'list' as const, label: t('shelfViewList'), Icon: List },
                        ]
                      ).map(({ id, label, Icon }) => {
                        const active = preferences.libraryView === id;
                        return (
                          <button
                            key={id}
                            type="button"
                            role="menuitemradio"
                            aria-checked={active}
                            data-testid={`view-mode-option-${id}`}
                            onClick={() => {
                              onChangeViewMode(id);
                              setViewMenuOpen(false);
                            }}
                            className={`w-full min-h-[40px] px-3 rounded-xl flex items-center justify-between gap-2 text-xs font-semibold transition-colors cursor-pointer ${
                              active
                                ? 'bg-rv-accent-soft text-rv-accent'
                                : 'text-rv-text hover:bg-rv-surface'
                            }`}
                          >
                            <span className="inline-flex items-center gap-2">
                              <Icon className="w-4 h-4" aria-hidden="true" />
                              <span>{label}</span>
                            </span>
                            {active && <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>

            <p className="text-sm text-rv-muted">
              {books.length === 0
                ? t('shelfSubtitleEmpty')
                : books.length === 1
                  ? t('shelfBookCountOne')
                  : t('shelfBookCountMany', { count: books.length })}
            </p>
          </div>

          {/* Search bar moved to top header right slot alongside install & help actions */}
          <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 w-full md:w-auto">
            {books.length > 0 && (
              <div className="relative flex-1 md:w-72 lg:w-80">
                <Search
                  className="w-4 h-4 text-rv-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t('shelfSearchPlaceholder')}
                  aria-label={t('shelfSearchPlaceholder')}
                  data-testid="shelf-search-input"
                  className="w-full min-h-[42px] pl-10 pr-9 rounded-2xl bg-rv-surface/90 border border-rv-border text-sm text-rv-text placeholder:text-rv-muted focus:border-rv-accent/70 focus:outline-none transition-colors"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label={t('shelfSearchClear')}
                    data-testid="shelf-search-clear"
                    className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-rv-muted hover:text-rv-text active:scale-95 transition-transform cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            )}

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onOpenCameraReader}
                aria-label={t('cameraReadBtn')}
                title={t('cameraReadBtn')}
                data-testid="shelf-camera-read-btn"
                className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 rounded-2xl bg-rv-surface border border-rv-border text-xs font-semibold text-rv-text hover:border-rv-accent/55 hover:bg-rv-hover active:scale-95 transition-transform cursor-pointer shrink-0"
              >
                <Camera className="w-4 h-4 text-rv-accent shrink-0" aria-hidden="true" />
                <span>{t('cameraReadBtn')}</span>
                {!cameraAllowed && (
                  <Lock className="w-3 h-3 text-rv-accent shrink-0" aria-hidden="true" />
                )}
                {activePlan === 'basic' && (
                  <span className="text-[10px] font-semibold text-rv-muted tabular-nums">
                    {monthlyUsage.cameraUsesThisMonth}/{COMMERCIAL_PLAN_MATRIX.basic.monthlyCameraCapturesLimit ?? 10}
                  </span>
                )}
              </button>
              <PWAInstallButton variant="header" />
              <button
                type="button"
                onClick={onOpenTutorial}
                aria-label={t('navHelp')}
                title={t('navHelp')}
                data-testid="shelf-help-button"
                className="hidden md:inline-flex min-h-[42px] min-w-[42px] items-center justify-center rounded-2xl bg-rv-surface border border-rv-border text-rv-muted hover:text-rv-text hover:bg-rv-hover active:scale-95 transition-transform cursor-pointer shrink-0"
              >
                <HelpCircle className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </section>

        {/* Discreet Free Plan Usage Bar (visible only in installed app on free tier) */}
        {!loading && <FreePlanUsageCard variant="shelf" />}

        {/* Optional Lightweight Basic -> Full Edition Invitation Card (installed only, dismissed permanently if declined) */}
        {!loading && (
          <FullEditionInviteCard
            appEdition={preferences.appEdition}
            inviteDismissed={preferences.fullEditionInviteDismissed}
            onUpgradeToFull={onUpgradeToFullEdition}
            onKeepBasic={onDismissFullEditionInvite}
          />
        )}

        {/* Loading State: Branded RobVox Header + Smooth Shimmer Skeletons */}
        {loading ? (
          <div className="space-y-7" aria-label={t('shelfLoading')}>
            <div className="rounded-3xl rv-brand-surface p-5 sm:p-6 flex items-center gap-4 sm:gap-5 rv-card-shadow">
              <RobVoxLogo size={56} className="shrink-0 animate-pulse" />
              <div className="min-w-0 space-y-1">
                <p className="text-base font-bold tracking-tight rv-brand-text-gradient">RobVox</p>
                <p className="text-xs sm:text-sm text-[#A7B1C4]">
                  {t('shelfLoading')}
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
                {t('shelfEmptyTitle')}
              </h2>
              <p className="text-sm text-rv-muted leading-relaxed">
                {t('shelfEmptyDesc')}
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
              <span>{importing ? t('shelfImporting') : t('shelfEmptyCta')}</span>
            </button>

            <p className="text-xs text-rv-muted pt-1">
              {t('shelfEmptyDragHint')}
            </p>
          </section>
        ) : (
          <>
            {/* HERO SHOWCASE CARD: "Continuar de onde parou" */}
            {continueReadingBook && !hasActiveFilters && (
              <section aria-label={t('shelfContinueLabel')}>
                <div
                  data-testid="continue-reading-card"
                  onContextMenu={(e) => e.preventDefault()}
                  className="rv-protected-card rounded-3xl bg-rv-elevated border border-rv-border rv-card-shadow p-4 sm:p-6 flex items-center gap-4 sm:gap-6 transition-colors hover:border-rv-accent/45"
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
                          alt={continueReadingBook.title}
                          draggable={false}
                          onContextMenu={(e) => e.preventDefault()}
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
                        {t('shelfContinueLabel')}
                      </p>

                      <div className="space-y-1">
                        <h2 className="text-lg sm:text-xl font-bold tracking-tight text-rv-text leading-snug line-clamp-2 group-hover:text-rv-accent transition-colors">
                          {continueReadingBook.title}
                        </h2>
                        <p className="text-xs sm:text-sm text-rv-muted tabular-nums truncate">
                          {t('shelfPageOf', {
                            page: continueReadingBook.currentPage,
                            total: continueReadingBook.totalPages,
                          })}
                          <span aria-hidden="true"> · </span>
                          {t('shelfCompletedPct', { pct: continueReadingBook.progressPercent })}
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
                          aria-label={t('shelfCompletedPct', {
                            pct: continueReadingBook.progressPercent,
                          })}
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
                    aria-label={`${t('shelfListenNow')}: ${continueReadingBook.title}`}
                    title={t('shelfListenNow')}
                    data-testid="continue-reading-play-btn"
                    className="w-13 h-13 sm:w-14 sm:h-14 rounded-full rv-brand-cta flex items-center justify-center shrink-0 active:scale-95 transition-transform cursor-pointer"
                  >
                    <Play
                      className="w-5 h-5 sm:w-6 sm:h-6 fill-current translate-x-[1px]"
                      aria-hidden="true"
                    />
                  </button>
                </div>
              </section>
            )}

            {/* Clean Main Filter Row Only */}
            <section
              className="flex flex-wrap items-center justify-between gap-3"
              aria-label={t('shelfTitle')}
            >
              <div
                className="flex items-center gap-1 p-1 rounded-2xl bg-rv-surface border border-rv-border overflow-x-auto rv-no-scrollbar"
                role="tablist"
                aria-label={t('shelfTitle')}
                data-testid="shelf-filter-tabs"
              >
                {filterTabs.map((tab) => {
                  const active = filter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      data-testid={`shelf-filter-${tab.id}`}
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

              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="min-h-[36px] px-2.5 text-xs font-semibold text-rv-accent hover:underline whitespace-nowrap cursor-pointer"
                >
                  {t('shelfClearFilters')}
                </button>
              )}
            </section>

            {/* Book Collection Showcase (directly below main filters) */}
            <section aria-label={t('shelfTitle')}>
              {visibleBooks.length === 0 ? (
                <div className="rounded-3xl border border-dashed border-rv-border bg-rv-surface/50 px-6 py-12 text-center space-y-3">
                  <p className="text-base font-semibold text-rv-text">
                    {t('shelfNoMatchTitle')}
                  </p>
                  <p className="text-sm text-rv-muted">
                    {t('shelfNoMatchDesc')}
                  </p>
                  <button
                    type="button"
                    onClick={clearAllFilters}
                    className="min-h-[44px] px-5 rounded-2xl border border-rv-border bg-rv-elevated text-sm font-semibold text-rv-text hover:bg-rv-hover active:scale-95 transition-transform cursor-pointer"
                  >
                    {t('shelfClearFilters')}
                  </button>
                </div>
              ) : preferences.libraryView === 'grid' ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
                  {visibleBooks.map((book) => {
                    const isPressing = pressingBookId === book.id;
                    return (
                      <article
                        key={book.id}
                        data-testid="book-card"
                        data-book-id={book.id}
                        onPointerDown={(e) => handleCardPointerDown(book, e)}
                        onPointerMove={handleCardPointerMove}
                        onPointerUp={handleCardPointerEnd}
                        onPointerCancel={handleCardPointerEnd}
                        onPointerLeave={handleCardPointerEnd}
                        onContextMenu={(e) => handleCardContextMenu(book, e)}
                        className={`rv-protected-card group flex flex-col rounded-2xl bg-rv-elevated border border-rv-border/80 rv-card-shadow overflow-hidden hover:border-rv-accent/55 transition-[transform,border-color] duration-150 ${
                          isPressing ? 'scale-[0.97] border-rv-accent/70' : ''
                        }`}
                      >
                        <button
                          type="button"
                          onClick={(e) => handleCardActivate(book, e)}
                          className="text-left flex-1 flex flex-col cursor-pointer focus-visible:outline-offset-[-2px]"
                        >
                          {/* 3:4 Book Cover */}
                          <div className="relative w-full aspect-[3/4] bg-rv-surface overflow-hidden">
                            {book.coverDataUrl ? (
                              <img
                                src={book.coverDataUrl}
                                alt={`Capa de ${book.title}`}
                                draggable={false}
                                onContextMenu={(e) => e.preventDefault()}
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
                                {book.totalPages}{' '}
                                {book.totalPages === 1
                                  ? t('shelfPageShortOne')
                                  : t('shelfPageShortMany')}
                                <span aria-hidden="true"> · </span>
                                {book.progressPercent}%
                              </p>
                            </div>

                            {!book.hasTextLayer && (
                              <p className="text-[11px] text-rv-muted/90 truncate">
                                {t('shelfImagePdfBadge')}
                              </p>
                            )}
                          </div>
                        </button>

                        {/* Clean Card Footer (size + favorite, edit, delete — zero share buttons) */}
                        <div className="px-2 py-1 border-t border-rv-border/70 flex items-center justify-between gap-1">
                          <span className="text-[11px] text-rv-muted pl-2 tabular-nums">
                            {formatBytesPt(book.fileSizeBytes)}
                          </span>
                          <div className="flex items-center">
                            <button
                              type="button"
                              data-card-inline-action="true"
                              aria-label={
                                book.isFavorite
                                  ? `Remover "${book.title}" dos favoritos`
                                  : `Favoritar "${book.title}"`
                              }
                              aria-pressed={book.isFavorite}
                              onClick={() =>
                                onUpdateBook({ ...book, isFavorite: !book.isFavorite })
                              }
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
                              data-card-inline-action="true"
                              aria-label={`Editar informações de "${book.title}"`}
                              onClick={() => openEditor(book)}
                              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-rv-muted hover:text-rv-text hover:bg-rv-surface active:scale-95 transition-transform cursor-pointer"
                            >
                              <Pencil className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              data-card-inline-action="true"
                              aria-label={`Excluir "${book.title}"`}
                              onClick={() => openDeleteConfirm(book)}
                              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-rv-muted hover:text-rv-danger hover:bg-rv-danger-soft/70 active:scale-95 transition-transform cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              ) : (
                /* Clean List View */
                <div className="rounded-3xl border border-rv-border bg-rv-elevated rv-card-shadow divide-y divide-rv-border/80 overflow-hidden">
                  {visibleBooks.map((book) => {
                    const isPressing = pressingBookId === book.id;
                    return (
                      <article
                        key={book.id}
                        data-testid="book-row"
                        data-book-id={book.id}
                        onPointerDown={(e) => handleCardPointerDown(book, e)}
                        onPointerMove={handleCardPointerMove}
                        onPointerUp={handleCardPointerEnd}
                        onPointerCancel={handleCardPointerEnd}
                        onPointerLeave={handleCardPointerEnd}
                        onContextMenu={(e) => handleCardContextMenu(book, e)}
                        className={`rv-protected-card flex items-center justify-between gap-3 p-3.5 sm:px-5 sm:py-4 hover:bg-rv-surface/50 transition-[transform,background-color] duration-150 ${
                          isPressing ? 'scale-[0.985] bg-rv-surface/80' : ''
                        }`}
                      >
                        <button
                          type="button"
                          onClick={(e) => handleCardActivate(book, e)}
                          className="flex items-center gap-4 text-left flex-1 min-w-0 cursor-pointer"
                        >
                          <div className="relative w-12 h-16 rounded-xl overflow-hidden border border-rv-border/70 bg-rv-surface shrink-0">
                            {book.coverDataUrl ? (
                              <img
                                src={book.coverDataUrl}
                                alt={`Capa de ${book.title}`}
                                draggable={false}
                                onContextMenu={(e) => e.preventDefault()}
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
                              {book.totalPages}{' '}
                              {book.totalPages === 1
                                ? t('shelfPageShortOne')
                                : t('shelfPageShortMany')}
                              <span aria-hidden="true"> · </span>
                              {t('shelfCompletedPct', { pct: book.progressPercent })}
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
                            data-card-inline-action="true"
                            aria-label={
                              book.isFavorite
                                ? `Remover "${book.title}" dos favoritos`
                                : `Favoritar "${book.title}"`
                            }
                            aria-pressed={book.isFavorite}
                            onClick={() =>
                              onUpdateBook({ ...book, isFavorite: !book.isFavorite })
                            }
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
                            data-card-inline-action="true"
                            aria-label={`Editar informações de "${book.title}"`}
                            onClick={() => openEditor(book)}
                            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-rv-muted hover:text-rv-text hover:bg-rv-surface active:scale-95 transition-transform cursor-pointer"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            data-card-inline-action="true"
                            aria-label={`Excluir "${book.title}"`}
                            onClick={() => openDeleteConfirm(book)}
                            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-rv-muted hover:text-rv-danger hover:bg-rv-danger-soft/70 active:scale-95 transition-transform cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </article>
                    );
                  })}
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
            <h2 className="text-xl font-bold text-rv-text">{t('shelfDropTitle')}</h2>
            <p className="text-sm text-rv-muted">{t('shelfDropDesc')}</p>
          </div>
        </div>
      )}

      {/* Mobile / Touch Card Action BottomSheet (Long-press menu: exactly 3 actions + Cancel) */}
      <BottomSheet
        open={cardMenu !== null && cardMenu.mode === 'sheet'}
        onClose={() => setCardMenu(null)}
        title={cardMenu?.book.title ?? ''}
        subtitle={t('cardMenuSubtitle')}
        maxWidthClass="md:max-w-md"
      >
        {cardMenu && cardMenu.mode === 'sheet' && (
          <div data-testid="card-action-sheet" className="space-y-2">
            <button
              type="button"
              data-testid="card-action-rename"
              onClick={() => openQuickRename(cardMenu.book)}
              className="w-full min-h-[50px] px-4 rounded-2xl bg-rv-surface border border-rv-border hover:bg-rv-hover flex items-center gap-3 text-sm font-semibold text-rv-text active:scale-[0.99] transition-transform cursor-pointer"
            >
              <TextCursorInput className="w-4 h-4 text-rv-accent shrink-0" aria-hidden="true" />
              <span>{t('cardActionRename')}</span>
            </button>

            <button
              type="button"
              data-testid="card-action-edit"
              onClick={() => openEditor(cardMenu.book)}
              className="w-full min-h-[50px] px-4 rounded-2xl bg-rv-surface border border-rv-border hover:bg-rv-hover flex items-center gap-3 text-sm font-semibold text-rv-text active:scale-[0.99] transition-transform cursor-pointer"
            >
              <Pencil className="w-4 h-4 text-rv-accent shrink-0" aria-hidden="true" />
              <span>{t('cardActionEdit')}</span>
            </button>

            <button
              type="button"
              data-testid="card-action-delete"
              onClick={() => openDeleteConfirm(cardMenu.book)}
              className="w-full min-h-[50px] px-4 rounded-2xl bg-rv-danger-soft/45 border border-rv-danger/25 hover:bg-rv-danger-soft/75 flex items-center gap-3 text-sm font-semibold text-rv-danger active:scale-[0.99] transition-transform cursor-pointer"
            >
              <Trash2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{t('cardActionDelete')}</span>
            </button>

            <button
              type="button"
              onClick={() => setCardMenu(null)}
              className="w-full min-h-[46px] mt-1 px-4 rounded-2xl border border-rv-border bg-rv-elevated text-sm font-semibold text-rv-muted hover:text-rv-text hover:bg-rv-surface active:scale-[0.99] transition-transform cursor-pointer"
            >
              {t('commonCancel')}
            </button>
          </div>
        )}
      </BottomSheet>

      {/* Desktop Compact Floating Context Menu (clamped inside viewport, exactly 3 actions) */}
      {cardMenu &&
        cardMenu.mode === 'floating' &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={floatingMenuRef}
            role="menu"
            aria-label={cardMenu.book.title}
            data-testid="card-floating-menu"
            style={{
              left: `${cardMenu.x}px`,
              top: `${cardMenu.y}px`,
              width: `${FLOATING_MENU_WIDTH}px`,
            }}
            className="fixed z-50 rounded-2xl bg-rv-elevated/95 backdrop-blur-xl border border-rv-border rv-float-shadow overflow-hidden p-1.5 space-y-0.5 select-none"
          >
            <div className="px-3 py-2 border-b border-rv-border/80 mb-1">
              <p className="text-xs font-bold text-rv-text truncate" title={cardMenu.book.title}>
                {cardMenu.book.title}
              </p>
            </div>

            <button
              type="button"
              role="menuitem"
              data-testid="card-action-rename"
              onClick={() => openQuickRename(cardMenu.book)}
              className="w-full min-h-[40px] px-3 rounded-xl flex items-center gap-2.5 text-xs font-semibold text-rv-text hover:bg-rv-surface cursor-pointer transition-colors"
            >
              <TextCursorInput className="w-4 h-4 text-rv-accent shrink-0" aria-hidden="true" />
              <span>{t('cardActionRename')}</span>
            </button>

            <button
              type="button"
              role="menuitem"
              data-testid="card-action-edit"
              onClick={() => openEditor(cardMenu.book)}
              className="w-full min-h-[40px] px-3 rounded-xl flex items-center gap-2.5 text-xs font-semibold text-rv-text hover:bg-rv-surface cursor-pointer transition-colors"
            >
              <Pencil className="w-4 h-4 text-rv-accent shrink-0" aria-hidden="true" />
              <span>{t('cardActionEdit')}</span>
            </button>

            <div className="my-1 border-t border-rv-border/70" />

            <button
              type="button"
              role="menuitem"
              data-testid="card-action-delete"
              onClick={() => openDeleteConfirm(cardMenu.book)}
              className="w-full min-h-[40px] px-3 rounded-xl flex items-center gap-2.5 text-xs font-semibold text-rv-danger hover:bg-rv-danger-soft/70 cursor-pointer transition-colors"
            >
              <Trash2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{t('cardActionDelete')}</span>
            </button>
          </div>,
          document.body
        )}

      {/* Mobile Quick Theme Bottom Sheet */}
      <BottomSheet
        open={mobileThemeSheetOpen}
        onClose={() => setMobileThemeSheetOpen(false)}
        title={t('themeSheetTitle')}
        subtitle={t('themeSheetSubtitle')}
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

      {/* Quick Rename Sheet (auto-focused & auto-selected input) */}
      <BottomSheet
        open={renamingBook !== null}
        onClose={() => setRenamingBook(null)}
        title={t('renameModalTitle')}
        subtitle={t('renameModalSubtitle')}
        maxWidthClass="md:max-w-md"
      >
        {renamingBook && (
          <form
            data-testid="quick-rename-modal"
            onSubmit={(e) => {
              e.preventDefault();
              saveQuickRename();
            }}
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <label htmlFor="quick-rename-input" className="text-xs font-semibold text-rv-muted">
                {t('renameInputLabel')}
              </label>
              <input
                ref={renameInputRef}
                id="quick-rename-input"
                data-testid="quick-rename-input"
                type="text"
                value={renameTitle}
                onChange={(e) => setRenameTitle(e.target.value)}
                required
                maxLength={120}
                className="w-full min-h-[46px] px-3.5 rounded-2xl bg-rv-surface border border-rv-border text-sm text-rv-text"
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-1">
              <button
                type="button"
                onClick={() => setRenamingBook(null)}
                className="min-h-[44px] px-4 rounded-2xl border border-rv-border bg-rv-surface text-sm font-semibold text-rv-text hover:bg-rv-hover active:scale-95 transition-transform cursor-pointer"
              >
                {t('commonCancel')}
              </button>
              <button
                type="submit"
                data-testid="quick-rename-save"
                className="min-h-[44px] px-5 rounded-2xl rv-brand-cta text-sm font-semibold active:scale-95 transition-transform cursor-pointer"
              >
                {t('renameSaveBtn')}
              </button>
            </div>
          </form>
        )}
      </BottomSheet>

      {/* Lean Edit Modal (Title + Favorite + progress — zero Pasta/Assuntos) */}
      <BottomSheet
        open={editingBook !== null}
        onClose={() => setEditingBook(null)}
        title={t('editModalTitle')}
        subtitle={t('editModalSubtitle')}
        maxWidthClass="md:max-w-md"
      >
        {editingBook && (
          <form
            data-testid="edit-book-modal"
            onSubmit={(e) => {
              e.preventDefault();
              saveEdit();
            }}
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <label htmlFor="edit-book-title" className="text-xs font-semibold text-rv-muted">
                {t('editNameLabel')}
              </label>
              <input
                id="edit-book-title"
                data-testid="edit-book-title-input"
                type="text"
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                required
                maxLength={120}
                className="w-full min-h-[46px] px-3.5 rounded-2xl bg-rv-surface border border-rv-border text-sm text-rv-text"
              />
            </div>

            <div className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-rv-surface border border-rv-border">
              <div className="space-y-0.5">
                <p className="text-sm font-medium text-rv-text">{t('editFavoriteTitle')}</p>
                <p className="text-xs text-rv-muted">{t('editFavoriteDesc')}</p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={editFavorite}
                aria-label={t('editFavoriteTitle')}
                onClick={() => setEditFavorite((prev) => !prev)}
                className={`min-h-[40px] px-3.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer active:scale-95 transition-transform ${
                  editFavorite
                    ? 'bg-rv-accent text-rv-accent-contrast border-rv-accent'
                    : 'bg-rv-elevated text-rv-text border-rv-border hover:bg-rv-hover'
                }`}
              >
                <Star className={`w-3.5 h-3.5 ${editFavorite ? 'fill-current' : ''}`} />
                <span>{editFavorite ? t('editFavoriteActive') : t('editFavoriteMark')}</span>
              </button>
            </div>

            <div className="p-3.5 rounded-2xl bg-rv-surface/70 border border-rv-border/80 grid grid-cols-2 gap-3 text-xs">
              <div>
                <p className="text-rv-muted">{t('editProgressLabel')}</p>
                <p className="font-semibold text-rv-text tabular-nums mt-0.5">
                  {t('shelfPageOf', {
                    page: editingBook.currentPage,
                    total: editingBook.totalPages,
                  })}{' '}
                  ({editingBook.progressPercent}%)
                </p>
              </div>
              <div>
                <p className="text-rv-muted">{t('editLangSizeLabel')}</p>
                <p className="font-semibold text-rv-text tabular-nums mt-0.5">
                  {getBookLanguageFullLabel(editingBook)} ·{' '}
                  {formatBytesPt(editingBook.fileSizeBytes)}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setEditingBook(null)}
                className="min-h-[44px] px-4 rounded-2xl border border-rv-border bg-rv-surface text-sm font-semibold text-rv-text hover:bg-rv-hover active:scale-95 transition-transform cursor-pointer"
              >
                {t('commonCancel')}
              </button>
              <button
                type="submit"
                data-testid="edit-book-save"
                className="min-h-[44px] px-5 rounded-2xl rv-brand-cta text-sm font-semibold active:scale-95 transition-transform cursor-pointer"
              >
                {t('commonSave')}
              </button>
            </div>
          </form>
        )}
      </BottomSheet>

      {/* Quick Delete Confirmation Sheet */}
      <BottomSheet
        open={pendingDelete !== null}
        onClose={() => setPendingDelete(null)}
        title={t('deleteModalTitle')}
        maxWidthClass="md:max-w-md"
      >
        {pendingDelete && (
          <div data-testid="delete-confirm-modal" className="space-y-5">
            <div className="space-y-2.5">
              <p className="text-sm font-medium text-rv-text leading-relaxed">
                {t('deleteConfirmQuestion')}
              </p>
              <p className="text-xs text-rv-muted leading-relaxed">
                {t('deleteConfirmSubtext', {
                  title: pendingDelete.title,
                  size: formatBytesPt(pendingDelete.fileSizeBytes),
                })}
              </p>
              {checkDeleteSlotSwapWarning(pendingDelete.id) && (
                <div
                  role="alert"
                  data-testid="basic-slot-swap-warning"
                  className="p-3.5 rounded-2xl bg-rv-warning-soft border border-rv-warning/35 flex items-start gap-2.5 text-xs text-rv-warning"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <p className="leading-relaxed">
                    {t('basicDeleteSlotSwapWarning')}
                  </p>
                </div>
              )}
            </div>
            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setPendingDelete(null)}
                className="min-h-[44px] px-4 rounded-2xl border border-rv-border bg-rv-surface text-sm font-semibold text-rv-text hover:bg-rv-hover active:scale-95 transition-transform cursor-pointer"
              >
                {t('commonCancel')}
              </button>
              <button
                type="button"
                data-testid="delete-confirm-submit"
                onClick={() => {
                  onDeleteBook(pendingDelete.id);
                  setPendingDelete(null);
                }}
                className="min-h-[44px] px-5 rounded-2xl bg-rv-danger text-white text-sm font-semibold hover:opacity-90 active:scale-95 transition-transform cursor-pointer"
              >
                {t('deleteConfirmSubmit')}
              </button>
            </div>
          </div>
        )}
      </BottomSheet>

      <OfflineIndicator />
    </div>
  );
}
