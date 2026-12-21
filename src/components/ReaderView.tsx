/*
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist/types/src/display/api';
import {
  ArrowLeft,
  ZoomIn,
  ZoomOut,
  FileText,
  AlignLeft,
  SlidersHorizontal,
  PanelLeft,
  Maximize2,
  Minimize2,
  AlertTriangle,
  ExternalLink,
  ShieldAlert,
  LocateFixed,
  Languages,
  BookMarked,
  HelpCircle,
  StickyNote,
  Image as ImageIcon,
  Table2,
  Lock,
} from 'lucide-react';
import { PdfOriginalCanvas } from './PdfOriginalCanvas';
import {
  PdfAnnotationViewer,
  PdfNoteComposerModal,
  PdfNotesPanel,
} from './PdfAnnotationModals';
import { RobVoxLogo } from './RobVoxLogo';
import { ThemeSwitcher } from './ThemeSwitcher';
import { BottomSheet } from './BottomSheet';
import { TtsPlayerBar } from './TtsPlayerBar';
import { FloatingPageSwitcher } from './FloatingPageSwitcher';
import { PageEdgeIndicator } from './PageEdgeIndicator';
import { BookPageTurnStage, type ActiveBookFlip } from './BookPageTurnStage';
import { TranslationControlsSheet } from './TranslationControlsSheet';
import { PdfTranslationPanel } from './PdfTranslationPanel';
import { SelectionTranslateMenu } from './SelectionTranslateMenu';
import { GlossarySheet } from './GlossarySheet';
import { Reader3DQuickBar } from '../reader3d/Reader3DQuickBar';
import { SectionIndexSheet } from '../reader3d/SectionIndexSheet';
import { FigureViewerModal } from '../reader3d/FigureViewerModal';
import {
  useReaderPageGestures,
  type PageTurnSource,
} from '../hooks/useReaderPageGestures';
import { useViewportOrientation } from '../hooks/useViewportOrientation';
import { useKeepScreenAwake } from '../hooks/useKeepScreenAwake';
import { useImmersiveReader } from '../hooks/useImmersiveReader';
import {
  BOOK_TURN_DURATION_MS,
  BOOK_TURN_LOCK_MS,
  resolveBookTurnDirection,
  resolveKeyboardReaderAction,
  shouldUseBookFlipAnimation,
} from '../utils/bookPageTurn';
import {
  PAGE_SWITCHER_TIP_SEEN_STORAGE_KEY,
  readSeenFlag,
  writeSeenFlag,
} from '../utils/onboardingState';
import { useAppInstall } from '../contexts/AppInstallContext';
import { useAppLicense } from '../contexts/LicenseContext';
import { PlusBadge } from './FeatureUpgradeModal';
import { useI18n } from '../contexts/I18nContext';
import { useTTS } from '../contexts/TTSContext';
import { useTranslation } from '../contexts/TranslationContext';
import { usePagePaper } from '../hooks/usePagePaper';
import {
  PAGE_PAPER_IVORY_HEX,
  PAGE_PAPER_TEXT_HEX,
  PAGE_PAPER_WHITE_HEX,
  type PagePaperColor,
} from '../utils/pagePaper';
import { buildSegmentId } from '../services/textSegmenter';
import { stopUnifiedDeviceSpeech } from '../services/unifiedTts';
import { extractRawPageGeometry, loadPdfDocument } from '../services/pdfEngine';
import { parsePageGeometryInWorker } from '../parser/pdfLayoutWorkerClient';
import { stitchCrossPageParagraph } from '../parser/geometricLayout';
import type {
  DetectedFigureCaption,
  DetectedSection,
  PageBandFingerprint,
  StructuredPageData,
} from '../parser/types';
import {
  RamSlidingWindow,
  computeSlidingWindowPages,
} from '../storage/ramSlidingWindow';
import {
  getIndexedSectionsForBook,
  getStructuredPageFromDb,
  saveStructuredPageToDb,
} from '../storage/structuredPageDb';
import { nativeCacheRepo } from '../storage/nativeCacheRepo';
import { getOrGenerateFigureCrop } from '../storage/figureCropService';
import {
  deleteAnnotation,
  deleteGlossaryEntry,
  getAnnotationsByBook,
  getGlossaryByBook,
  getTranslationsByPdfHash,
  saveAnnotation,
  saveGlossaryEntry,
} from '../services/storage';
import type { PdfAnnotationRecord, PdfHighlightRect } from '../utils/pdfHighlights';
import { buildStructuredPageNarrationUnits } from '../utils/sentenceSplitter';
import {
  detectLanguageLocally,
  getLanguageShortLabel,
} from '../utils/languageDetector';
import { buildTranslationCacheKey } from '../utils/offlineTranslator';
import { isBlockedReaderShortcut } from '../utils/mediaAccessPolicy';
import {
  computeSha256Hex,
  validateExternalHttpsUrl,
  type ExternalUrlValidation,
} from '../utils/security';
import { calculateProgressPercent, formatBytesPt } from '../utils/libraryFilters';
import type {
  BookRecord,
  GlossaryEntry,
  LanguageCode,
  ReaderMode,
  ReflowMargin,
  ThemeProfile,
  TranslationViewMode,
  UserPreferences,
} from '../types/robvox';

interface ReaderViewProps {
  book: BookRecord;
  blob: Blob;
  autoStartNarration?: boolean;
  preferences: UserPreferences;
  tutorialOpen?: boolean;
  onBack: () => void;
  onProgressChange: (
    page: number,
    totalPages: number,
    hasTextLayer: boolean,
    sentenceIndex?: number
  ) => void;
  onUpdateBookMeta: (patch: Partial<BookRecord>) => void;
  onUpdatePreferences: (patch: Partial<UserPreferences>) => void;
  onOpenSettings: () => void;
  onOpenTutorial: () => void;
  onShowToast?: (type: 'success' | 'error' | 'info', message: string) => void;
}

const MARGIN_CLASSES: Record<ReflowMargin, string> = {
  compact: 'max-w-3xl px-4 sm:px-6',
  comfortable: 'max-w-2xl px-5 sm:px-10',
  wide: 'max-w-xl px-6 sm:px-14',
};

export function ReaderView({
  book,
  blob,
  autoStartNarration = false,
  preferences,
  tutorialOpen = false,
  onBack,
  onProgressChange,
  onUpdateBookMeta,
  onUpdatePreferences,
  onOpenSettings,
  onOpenTutorial,
  onShowToast,
}: ReaderViewProps) {
  const { t } = useI18n();
  const tts = useTTS();
  const translation = useTranslation();
  const { canAccessFeature, openPlusLimitModal, onlineLicense } = useAppInstall();
  const { canUse, requestUpgrade } = useAppLicense();
  const canReading3D = canUse('reading_3d');
  const canInlineFigures = canUse('inline_figures');
  const canCustomDictionary = canUse('custom_dictionary');
  const canMultiBookmarks = canUse('multi_bookmarks');
  const { pagePaper, setPagePaper } = usePagePaper({
    onlineLicense,
    syncOnMount: true,
    syncOnVisibilityChange: true,
  });
  const [paperRenderEpoch, setPaperRenderEpoch] = useState(0);
  const autoStartedRef = useRef(false);

  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [pdfHash, setPdfHash] = useState<string>(book.pdfHash || book.id);
  const [loadingDoc, setLoadingDoc] = useState(true);
  const [docError, setDocError] = useState<string | null>(null);

  const [currentPage, setCurrentPage] = useState<number>(Math.max(1, book.currentPage || 1));
  const [totalPages, setTotalPages] = useState<number>(Math.max(1, book.totalPages || 1));
  const [mode, setMode] = useState<ReaderMode>(() =>
    preferences.defaultReaderMode === 'reflow' && !canReading3D
      ? 'original'
      : preferences.defaultReaderMode
  );
  const [zoom, setZoom] = useState<number>(1);
  const [focusMode, setFocusMode] = useState(false);

  const handleExitFocusMode = useCallback(() => {
    setFocusMode(false);
  }, []);

  // Keep screen awake during PDF reading mode and sync Web Fullscreen / Android sticky immersive mode
  useKeepScreenAwake(preferences.keepScreenAwake, 'pdf-reader');
  useImmersiveReader(focusMode, handleExitFocusMode);

  useEffect(() => {
    if (mode === 'reflow' && !canReading3D) {
      setMode('original');
    }
  }, [canReading3D, mode]);

  // Floating page switcher quick-jump & first-open discreet tip
  const [pageJumpOpen, setPageJumpOpen] = useState(false);
  const [showPageSwitcherTip, setShowPageSwitcherTip] = useState<boolean>(
    () => !readSeenFlag(PAGE_SWITCHER_TIP_SEEN_STORAGE_KEY)
  );
  const [pageTransition, setPageTransition] = useState<{
    key: number;
    variant: 'none' | 'next' | 'prev' | 'h-next' | 'h-prev';
  }>({ key: 0, variant: 'none' });
  const [bookFlip, setBookFlip] = useState<ActiveBookFlip | null>(null);
  const bookFlipIdRef = useRef<number>(0);
  const bookFlipTimerRef = useRef<number | null>(null);
  const bookTurnLockUntilRef = useRef<number>(0);
  const notifyGestureTurnRef = useRef<() => void>(() => {});

  const handleSelectPagePaper = useCallback(
    (nextPaper: PagePaperColor) => {
      setPagePaper(nextPaper);
      // Clear any active 3D flip cache so neighboring sheets immediately reflect the new paper color
      if (bookFlipTimerRef.current !== null) {
        window.clearTimeout(bookFlipTimerRef.current);
        bookFlipTimerRef.current = null;
      }
      setBookFlip(null);
      setPaperRenderEpoch((prev) => prev + 1);
    },
    [setPagePaper]
  );

  useEffect(() => {
    return () => {
      if (bookFlipTimerRef.current !== null) {
        window.clearTimeout(bookFlipTimerRef.current);
      }
    };
  }, []);

  const handleDismissPageSwitcherTip = useCallback(() => {
    writeSeenFlag(PAGE_SWITCHER_TIP_SEEN_STORAGE_KEY, true);
    setShowPageSwitcherTip(false);
  }, []);

  // Desktop/tablet retractable sidebar & mobile bottom sheets
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarTab, setSidebarTab] = useState<'pages' | 'appearance'>('pages');
  const [mobileControlsOpen, setMobileControlsOpen] = useState(false);
  const [mobilePagesOpen, setMobilePagesOpen] = useState(false);

  // v2.0 Layer 1 RAM Sliding Window ([currentPage - 1, currentPage, currentPage + 1]) + Structured Page state
  const ramWindowRef = useRef<RamSlidingWindow>(new RamSlidingWindow(book.totalPages || 1, book.currentPage || 1));
  const [windowPages, setWindowPages] = useState<Record<number, StructuredPageData>>({});
  const [extractingText, setExtractingText] = useState(false);
  const [detectedImageOnly, setDetectedImageOnly] = useState(!book.hasTextLayer);
  const [forceSingleColumn, setForceSingleColumn] = useState(false);
  const [sectionsOpen, setSectionsOpen] = useState(false);
  const [discoveredSections, setDiscoveredSections] = useState<DetectedSection[]>([]);
  const [figureViewer, setFigureViewer] = useState<{
    open: boolean;
    loading: boolean;
    error: string | null;
    caption: DetectedFigureCaption | null;
    imageUri: string | null;
    fromCache: boolean;
  }>({
    open: false,
    loading: false,
    error: null,
    caption: null,
    imageUri: null,
    fromCache: false,
  });

  const cleanReadingEnabled = preferences.cleanReadingEnabled ?? true;

  // Etapa 3: Language detection, Translation & Glossary state
  const [detectedLanguage, setDetectedLanguage] = useState<LanguageCode>(
    book.detectedLanguage ?? 'pt-BR'
  );
  const [languageOverride, setLanguageOverride] = useState<LanguageCode | null>(
    book.languageOverride ?? null
  );
  const [detectionMethod, setDetectionMethod] = useState<'native-api' | 'offline-trigrams'>(
    'offline-trigrams'
  );
  const [translationSheetOpen, setTranslationSheetOpen] = useState(false);
  const [translationViewMode, setTranslationViewMode] = useState<TranslationViewMode>('original');
  const [pdfTranslationPanelOpen, setPdfTranslationPanelOpen] = useState(false);
  const [pageTranslations, setPageTranslations] = useState<Record<number, Record<number, string>>>(
    {}
  );
  const [isTranslatingPage, setIsTranslatingPage] = useState(false);
  const [fullDocProgress, setFullDocProgress] = useState<{
    completed: number;
    total: number;
  } | null>(null);
  const fullDocAbortRef = useRef<AbortController | null>(null);
  const [copiedTranslatedPage, setCopiedTranslatedPage] = useState(false);
  const [glossaryEntries, setGlossaryEntries] = useState<GlossaryEntry[]>([]);
  const [glossaryOpen, setGlossaryOpen] = useState(false);

  // PDF Mode Light-Yellow Highlights & Clickable Notes state (encrypted vault)
  const [annotations, setAnnotations] = useState<PdfAnnotationRecord[]>([]);
  const [pdfSelectionActive, setPdfSelectionActive] = useState(false);
  const [notesPanelOpen, setNotesPanelOpen] = useState(false);
  const [pulsingAnnotationId, setPulsingAnnotationId] = useState<string | null>(null);
  const [viewingAnnotation, setViewingAnnotation] = useState<{
    annotation: PdfAnnotationRecord;
    anchor: { x: number; y: number };
  } | null>(null);
  const [noteComposer, setNoteComposer] = useState<{
    annotation: PdfAnnotationRecord;
    isEditing: boolean;
  } | null>(null);

  const effectiveSourceLang: LanguageCode = languageOverride ?? detectedLanguage;
  const targetLang: LanguageCode = preferences.translationTargetLang;

  // Smart Karaoke auto-scroll state (pauses on manual scroll, offers "Voltar para a leitura")
  const [autoScrollPaused, setAutoScrollPaused] = useState(false);
  const sentenceElsRef = useRef<Map<number, HTMLElement>>(new Map());
  const programmaticScrollUntilRef = useRef<number>(0);

  // AppSec external link confirmation state
  const [pendingLinkCheck, setPendingLinkCheck] = useState<{
    rawUrl: string;
    result: ExternalUrlValidation;
  } | null>(null);

  // Measure viewport stage width for crisp PDF scaling
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [stageWidth, setStageWidth] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerWidth : 800
  );

  // Recalculate stage width & bar positioning automatically on 360° rotation (150ms debounce)
  // without interrupting active TTS audio or resetting currentPage.
  const viewport = useViewportOrientation(150, () => {
    const el = stageRef.current;
    if (el) {
      setStageWidth(el.clientWidth || window.innerWidth);
    } else if (typeof window !== 'undefined') {
      setStageWidth(window.innerWidth);
    }
  });

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const updateWidth = () => {
      setStageWidth(el.clientWidth || window.innerWidth);
    };
    updateWidth();
    const observer = new ResizeObserver(updateWidth);
    observer.observe(el);
    return () => observer.disconnect();
  }, [sidebarOpen, pdfTranslationPanelOpen, viewport.layoutRevision]);

  // Load glossary entries & encrypted PDF annotations for this book from IndexedDB
  useEffect(() => {
    let active = true;
    Promise.all([getGlossaryByBook(book.id), getAnnotationsByBook(book.id)])
      .then(([entries, annRows]) => {
        if (!active) return;
        setGlossaryEntries(entries);
        setAnnotations(annRows);
      })
      .catch(() => {
        // Ignore IDB errors
      });
    return () => {
      active = false;
    };
  }, [book.id]);

  // Load local PDF Blob using PDF.js with isEvalSupported: false + compute SHA-256 hash
  useEffect(() => {
    let active = true;
    let destroyHandle: (() => Promise<void>) | null = null;

    async function initPdf() {
      setLoadingDoc(true);
      setDocError(null);
      ramWindowRef.current.clearAll();
      setWindowPages({});
      setDiscoveredSections([]);
      setPageTranslations({});
      setTranslationViewMode('original');
      setPdfTranslationPanelOpen(false);

      try {
        const buffer = await blob.arrayBuffer();
        if (!active) return;

        // Compute deterministic PDF hash for IndexedDB structured page & translation caches
        let resolvedHash = book.pdfHash || book.id;
        if (book.pdfHash) {
          setPdfHash(book.pdfHash);
        } else {
          resolvedHash = await computeSha256Hex(buffer);
          if (active) {
            setPdfHash(resolvedHash);
            onUpdateBookMeta({ pdfHash: resolvedHash });
          }
        }

        const handle = await loadPdfDocument(buffer);
        if (!active) {
          await handle.destroy();
          return;
        }
        destroyHandle = handle.destroy;

        const safeTotal = handle.doc.numPages;
        const safePage = Math.min(safeTotal, Math.max(1, book.currentPage || 1));
        ramWindowRef.current.setDocumentBounds(safeTotal, safePage);
        setPdfDoc(handle.doc);
        setTotalPages(safeTotal);
        setCurrentPage(safePage);
        setLoadingDoc(false);

        // Silently pre-warm TTS engine & enforce 200 MB disk LRU cache limit without blocking render
        try {
          tts.prewarmEngine();
          void nativeCacheRepo.enforceLruCap(resolvedHash);
          void getIndexedSectionsForBook(resolvedHash).then((savedSections) => {
            if (active && savedSections.length > 0) {
              setDiscoveredSections(savedSections);
            }
          });
        } catch {
          // Non-fatal warmup/cache side effects must never mark a valid PDF as corrupted
        }
      } catch {
        if (!active) return;
        setDocError(
          'Não foi possível abrir este PDF localmente. O arquivo pode estar corrompido ou protegido por senha.'
        );
        setLoadingDoc(false);
      }
    }

    initPdf();

    return () => {
      active = false;
      fullDocAbortRef.current?.abort();
      ramWindowRef.current.clearAll();
      if (destroyHandle) {
        void destroyHandle();
      }
    };
  }, [blob, book.id]);

  // v2.0 3-Layer Sliding Window Loader: parses ONLY [currentPage - 1, currentPage, currentPage + 1]
  // Layer 1 (RAM Sliding Window) -> Layer 2 (IndexedDB) -> Web Worker geometric parser + page.cleanup()
  useEffect(() => {
    if (!pdfDoc || !pdfHash) return;
    let cancelled = false;

    const allowedPages = computeSlidingWindowPages(currentPage, totalPages);
    ramWindowRef.current.setDocumentBounds(totalPages, currentPage);

    // Immediately evict pages outside the [p-1, p, p+1] window from React state
    setWindowPages((prev) => {
      const next: Record<number, StructuredPageData> = {};
      let changed = false;
      for (const [k, v] of Object.entries(prev)) {
        const pNum = Number(k);
        if (allowedPages.includes(pNum)) {
          next[pNum] = v;
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });

    async function loadSlidingWindow() {
      const existingCurrent = ramWindowRef.current.getStructuredPage(currentPage);
      const needsCurrentRecompute =
        !existingCurrent ||
        existingCurrent.forceSingleColumn !== forceSingleColumn;

      if (needsCurrentRecompute) {
        setExtractingText(true);
      }

      try {
        const rawCache = new Map<number, Awaited<ReturnType<typeof extractRawPageGeometry>>>();
        const neighborBands: PageBandFingerprint[] = [];

        // Prioritize currentPage first, then neighbors (currentPage + 1, currentPage - 1)
        const orderedTargets = [
          currentPage,
          ...allowedPages.filter((p) => p !== currentPage),
        ];

        const loadedMap: Record<number, StructuredPageData> = {};

        for (const pageNum of orderedTargets) {
          if (cancelled) return;

          // Check Layer 2 IndexedDB cache first
          const cached = await getStructuredPageFromDb({
            fileHash: pdfHash,
            pageNumber: pageNum,
            forceSingleColumn,
            cleanReadingEnabled,
          });

          if (cached && cached.forceSingleColumn === forceSingleColumn) {
            loadedMap[pageNum] = cached;
            neighborBands.push(cached.bandFingerprint);
            ramWindowRef.current.setStructuredPage(pageNum, cached);
            continue;
          }

          // Extract raw coordinates on demand & immediately clean up PDF.js page resources
          const pdfPage = await pdfDoc!.getPage(pageNum);
          if (cancelled) {
            pdfPage.cleanup();
            return;
          }
          ramWindowRef.current.setPdfPage(pageNum, pdfPage);
          const rawGeom = await extractRawPageGeometry(pdfPage, pageNum);
          rawCache.set(pageNum, rawGeom);

          // Early scanned/image-only detection: skip Web Worker dispatch when page has zero selectable text
          const hasSelectableText = rawGeom.items.some((it) => it.str.trim().length > 0);
          const parsed: StructuredPageData = hasSelectableText
            ? await parsePageGeometryInWorker(rawGeom, {
                fileHash: pdfHash,
                forceSingleColumn,
                stripHeadersFooters: preferences.stripHeadersFooters,
                cleanReadingEnabled,
                neighborBands,
              })
            : {
                fileHash: pdfHash,
                parserVersion: '2.0.0',
                pageNumber: pageNum,
                forceSingleColumn,
                detectedColumns: 1,
                strippedHeaderFooterCount: 0,
                isScannedEmpty: true,
                blocks: [],
                sections: [],
                captions: [],
                bandFingerprint: { topTexts: [], bottomTexts: [] },
                updatedAt: Date.now(),
              };
          if (cancelled) return;

          loadedMap[pageNum] = parsed;
          neighborBands.push(parsed.bandFingerprint);
          ramWindowRef.current.setStructuredPage(pageNum, parsed);
          void saveStructuredPageToDb(parsed, cleanReadingEnabled);
        }

        // Cross-page paragraph stitching when previous page ends mid-sentence
        const prevPageData = loadedMap[currentPage - 1];
        const currPageData = loadedMap[currentPage];
        if (prevPageData && currPageData) {
          const stitched = stitchCrossPageParagraph(prevPageData, currPageData);
          loadedMap[currentPage - 1] = stitched.prevPage;
          loadedMap[currentPage] = stitched.nextPage;
        }

        if (cancelled) return;

        setWindowPages((prev) => {
          const next: Record<number, StructuredPageData> = {};
          for (const pNum of allowedPages) {
            if (loadedMap[pNum]) {
              next[pNum] = loadedMap[pNum];
            } else if (prev[pNum]) {
              next[pNum] = prev[pNum];
            }
          }
          return next;
        });

        // Early scanned/image-only PDF detection from active page
        const activeLoaded = loadedMap[currentPage];
        if (activeLoaded) {
          const isEmpty = activeLoaded.isScannedEmpty;
          setDetectedImageOnly(isEmpty);
          if (isEmpty && book.hasTextLayer && currentPage === 1) {
            onProgressChange(currentPage, totalPages, false, book.currentSentenceIndex);
          } else if (!isEmpty && !book.hasTextLayer) {
            onProgressChange(currentPage, totalPages, true, book.currentSentenceIndex);
          }
        }

        // Merge any newly discovered structural headings into the Section Index
        const newSections = Object.values(loadedMap).flatMap((p) => p.sections);
        if (newSections.length > 0) {
          setDiscoveredSections((prev) => {
            const seen = new Set(prev.map((s) => `${s.pageNumber}:${s.title.toLowerCase()}`));
            const merged = [...prev];
            let added = false;
            for (const sec of newSections) {
              const key = `${sec.pageNumber}:${sec.title.toLowerCase()}`;
              if (!seen.has(key)) {
                seen.add(key);
                merged.push(sec);
                added = true;
              }
            }
            if (!added) return prev;
            return merged.sort((a, b) => a.pageNumber - b.pageNumber || a.blockIndex - b.blockIndex);
          });
        }
      } finally {
        if (!cancelled) {
          setExtractingText(false);
        }
      }
    }

    void loadSlidingWindow();

    return () => {
      cancelled = true;
    };
  }, [
    pdfDoc,
    pdfHash,
    currentPage,
    totalPages,
    forceSingleColumn,
    cleanReadingEnabled,
    preferences.stripHeadersFooters,
    book.hasTextLayer,
    book.currentSentenceIndex,
    onProgressChange,
  ]);

  // Persist reading progress whenever page changes (buttons, keyboard, jump, TTS, or gestures)
  const goToPage = useCallback(
    (next: number, options?: { source?: 'button' | 'keyboard' | 'tts-auto' | PageTurnSource }) => {
      const clamped = Math.min(totalPages, Math.max(1, next));
      if (clamped === currentPage) return;

      const source = options?.source ?? 'button';
      const now = Date.now();
      // Prevent accidental double-skip taps/keys while a 3D book page turn is mid-flight
      if (source !== 'tts-auto' && now < bookTurnLockUntilRef.current) {
        return;
      }

      if (source !== 'tts-auto') {
        stopUnifiedDeviceSpeech();
      }

      const isForward = clamped > currentPage;
      const variant: 'next' | 'prev' | 'h-next' | 'h-prev' =
        source === 'horizontal-gesture'
          ? isForward
            ? 'h-next'
            : 'h-prev'
          : isForward
            ? 'next'
            : 'prev';

      notifyGestureTurnRef.current();
      setPageTransition((prev) => ({ key: prev.key + 1, variant }));

      // Realistic 3D book page-turn in Modo Leitura (fixed direction; never blocks background narration)
      const documentHidden = typeof document !== 'undefined' && document.hidden;
      const reducedMotion =
        typeof window !== 'undefined' &&
        Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
      const bookDirection = resolveBookTurnDirection(currentPage, clamped);

      if (
        bookDirection &&
        shouldUseBookFlipAnimation({ mode, documentHidden, reducedMotion })
      ) {
        if (bookFlipTimerRef.current !== null) {
          window.clearTimeout(bookFlipTimerRef.current);
        }
        bookFlipIdRef.current += 1;
        bookTurnLockUntilRef.current = now + BOOK_TURN_LOCK_MS;
        setBookFlip({
          id: bookFlipIdRef.current,
          direction: bookDirection,
          leavingPage: currentPage,
        });
        bookFlipTimerRef.current = window.setTimeout(() => {
          bookFlipTimerRef.current = null;
          setBookFlip(null);
        }, BOOK_TURN_DURATION_MS);
      } else {
        if (bookFlipTimerRef.current !== null) {
          window.clearTimeout(bookFlipTimerRef.current);
          bookFlipTimerRef.current = null;
        }
        setBookFlip(null);
      }

      setCurrentPage(clamped);
      setAutoScrollPaused(false);
      if (mode === 'original' && showPageSwitcherTip) {
        handleDismissPageSwitcherTip();
      }
      onProgressChange(clamped, totalPages, !detectedImageOnly, 0);

      if (stageRef.current) {
        const isImmediateTopSnap =
          mode === 'reflow' ||
          source === 'vertical-gesture' ||
          source === 'horizontal-gesture' ||
          source === 'wheel' ||
          source === 'tts-auto';
        programmaticScrollUntilRef.current = Date.now() + 520;
        stageRef.current.scrollTo({
          top: 0,
          behavior: isImmediateTopSnap ? 'auto' : 'smooth',
        });
      }
    },
    [
      currentPage,
      totalPages,
      mode,
      detectedImageOnly,
      onProgressChange,
      showPageSwitcherTip,
      handleDismissPageSwitcherTip,
    ]
  );

  const handleGestureTurnPage = useCallback(
    (direction: 'prev' | 'next', source: PageTurnSource) => {
      goToPage(direction === 'next' ? currentPage + 1 : currentPage - 1, { source });
    },
    [currentPage, goToPage]
  );

  const { edgeIndicator, notifyExternalPageTurn, wasRecentGesture } = useReaderPageGestures({
    stageRef,
    currentPage,
    totalPages,
    mode,
    zoom,
    disabled:
      loadingDoc ||
      Boolean(docError) ||
      Boolean(pendingLinkCheck) ||
      Boolean(bookFlip) ||
      mobileControlsOpen ||
      mobilePagesOpen ||
      translationSheetOpen ||
      glossaryOpen ||
      notesPanelOpen ||
      Boolean(viewingAnnotation) ||
      Boolean(noteComposer) ||
      pdfSelectionActive ||
      pageJumpOpen ||
      tutorialOpen,
    onTurnPage: handleGestureTurnPage,
  });
  notifyGestureTurnRef.current = notifyExternalPageTurn;

  const pageTransitionClass =
    pageTransition.variant === 'next'
      ? 'rv-page-enter-next'
      : pageTransition.variant === 'prev'
        ? 'rv-page-enter-prev'
        : pageTransition.variant === 'h-next'
          ? 'rv-page-enter-h-next'
          : pageTransition.variant === 'h-prev'
            ? 'rv-page-enter-h-prev'
            : '';

  const activeStructuredPage = windowPages[currentPage] ?? null;

  const { blocksWithSentences, sentences } = useMemo(() => {
    if (!activeStructuredPage) {
      return { blocksWithSentences: [], sentences: [] };
    }
    return buildStructuredPageNarrationUnits(
      currentPage,
      activeStructuredPage.blocks,
      cleanReadingEnabled
    );
  }, [activeStructuredPage, currentPage, cleanReadingEnabled]);

  // Next page sentences fed to TTSProvider so Dubbed Mode pre-translates page N+1 before page N finishes
  const nextPageSentences = useMemo(() => {
    if (currentPage >= totalPages) return [];
    const nextPageData = windowPages[currentPage + 1];
    if (!nextPageData) return [];
    return buildStructuredPageNarrationUnits(
      currentPage + 1,
      nextPageData.blocks,
      cleanReadingEnabled
    ).sentences;
  }, [windowPages, currentPage, totalPages, cleanReadingEnabled]);

  // Lookup map of detected figure/table captions inside the active sliding window
  const captionById = useMemo(() => {
    const map = new Map<string, DetectedFigureCaption>();
    for (const page of Object.values(windowPages)) {
      for (const cap of page.captions) {
        map.set(cap.id, cap);
      }
    }
    return map;
  }, [windowPages]);

  const handleOpenFigureCaption = useCallback(
    async (caption: DetectedFigureCaption) => {
      if (!canInlineFigures) {
        requestUpgrade('inline_figures');
        return;
      }
      if (!pdfDoc) return;
      setFigureViewer({
        open: true,
        loading: true,
        error: null,
        caption,
        imageUri: null,
        fromCache: false,
      });
      try {
        const cropped = await getOrGenerateFigureCrop({
          pdfDoc,
          fileHash: pdfHash,
          caption,
        });
        setFigureViewer({
          open: true,
          loading: false,
          error: null,
          caption,
          imageUri: cropped.uri,
          fromCache: cropped.fromCache,
        });
      } catch (err) {
        setFigureViewer({
          open: true,
          loading: false,
          error:
            err instanceof Error
              ? err.message
              : 'Não foi possível gerar o recorte visual desta página.',
          caption,
          imageUri: null,
          fromCache: false,
        });
      }
    },
    [canInlineFigures, pdfDoc, pdfHash, requestUpgrade]
  );

  // Run local language detection once active page text is available (without parsing the entire PDF)
  const langDetectedForBookRef = useRef<string | null>(null);
  useEffect(() => {
    if (!activeStructuredPage || langDetectedForBookRef.current === book.id) return;
    const sampleText = activeStructuredPage.blocks
      .map((b) => b.displayText)
      .join(' ')
      .slice(0, 3500);
    if (sampleText.trim().length < 16) return;

    langDetectedForBookRef.current = book.id;
    let active = true;
    void detectLanguageLocally(sampleText).then((result) => {
      if (!active) return;
      setDetectedLanguage(result.language);
      setDetectionMethod(result.method);
      if (book.detectedLanguage !== result.language) {
        onUpdateBookMeta({ detectedLanguage: result.language });
      }
    });

    return () => {
      active = false;
    };
  }, [activeStructuredPage, book.id, book.detectedLanguage, onUpdateBookMeta]);

  // Hydrate any cached translations from IndexedDB for pages inside the active sliding window
  useEffect(() => {
    const pagesInWindow = Object.values(windowPages);
    if (!pdfHash || pagesInWindow.length === 0 || effectiveSourceLang === targetLang) return;
    let active = true;

    void getTranslationsByPdfHash(pdfHash).then((records) => {
      if (!active || records.length === 0) return;
      const byKey = new Map(records.map((r) => [r.cacheKey, r.translatedText]));
      const hydrated: Record<number, Record<number, string>> = {};

      for (const page of pagesInWindow) {
        const units = buildStructuredPageNarrationUnits(
          page.pageNumber,
          page.blocks,
          cleanReadingEnabled
        );
        const pageMap: Record<number, string> = {};
        let foundInPage = false;
        for (const s of units.sentences) {
          const key = buildTranslationCacheKey(pdfHash, effectiveSourceLang, targetLang, s.text);
          const hit = byKey.get(key);
          if (hit) {
            pageMap[s.sentenceIndexInPage] = hit;
            foundInPage = true;
          }
        }
        if (foundInPage) {
          hydrated[page.pageNumber] = pageMap;
        }
      }

      if (Object.keys(hydrated).length > 0) {
        setPageTranslations((prev) => ({ ...prev, ...hydrated }));
      }
    });

    return () => {
      active = false;
    };
  }, [pdfHash, windowPages, effectiveSourceLang, targetLang, cleanReadingEnabled]);

  const currentPageTranslations = pageTranslations[currentPage] ?? {};
  const hasCurrentPageTranslation = Object.keys(currentPageTranslations).length > 0;
  const translatedPagesCount = Object.keys(pageTranslations).length;

  // Bind current page sentences, PDF hash & document language into the persistent TTSProvider
  const handlePersistSentencePosition = useCallback(
    (page: number, sentenceIndex: number) => {
      onProgressChange(page, totalPages, !detectedImageOnly, sentenceIndex);
    },
    [detectedImageOnly, onProgressChange, totalPages]
  );

  const handleDubbedSentenceReady = useCallback(
    (sentenceIndex: number, translatedText: string, pageNumber?: number) => {
      const targetPage = pageNumber ?? currentPage;
      setPageTranslations((prev) => ({
        ...prev,
        [targetPage]: {
          ...(prev[targetPage] ?? {}),
          [sentenceIndex]: translatedText,
        },
      }));
    },
    [currentPage]
  );

  const handleTtsPageTurn = useCallback(
    (nextPage: number, source?: 'tts-auto') => {
      goToPage(nextPage, { source: source ?? 'tts-auto' });
    },
    [goToPage]
  );

  const bindSession = tts.bindSession;
  useEffect(() => {
    bindSession({
      book,
      pdfHash,
      documentLanguage: effectiveSourceLang,
      currentPage,
      totalPages,
      sentences,
      nextPageSentences,
      onRequestPageTurn: handleTtsPageTurn,
      onPersistPosition: handlePersistSentencePosition,
      onDubbedSentenceReady: handleDubbedSentenceReady,
    });
  }, [
    bindSession,
    book,
    pdfHash,
    effectiveSourceLang,
    currentPage,
    totalPages,
    sentences,
    nextPageSentences,
    handleTtsPageTurn,
    handlePersistSentencePosition,
    handleDubbedSentenceReady,
  ]);

  // Unconditionally stop audio, clear queue, cancel worker batch, and stop AndroidTTS when leaving Reader
  const ttsStopRef = useRef(tts.stop);
  ttsStopRef.current = tts.stop;
  useEffect(() => {
    return () => {
      stopUnifiedDeviceSpeech();
      ttsStopRef.current();
    };
  }, []);

  // Auto-start narration when launched via the "Continuar de onde parou" round Play button
  useEffect(() => {
    if (!autoStartNarration || autoStartedRef.current) return;
    if (sentences.length === 0) return;
    autoStartedRef.current = true;
    const savedIndex =
      typeof book.currentSentenceIndex === 'number' &&
      book.currentSentenceIndex >= 0 &&
      book.currentSentenceIndex < sentences.length
        ? book.currentSentenceIndex
        : 0;
    tts.play(savedIndex);
  }, [autoStartNarration, book.currentSentenceIndex, sentences.length, tts]);

  // Smart Auto-Scroll to highlighted Karaoke sentence
  const scrollToActiveSentence = useCallback((sentenceIdx: number) => {
    const el = sentenceElsRef.current.get(sentenceIdx);
    if (!el) return;
    programmaticScrollUntilRef.current = Date.now() + 700;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, []);

  useEffect(() => {
    if (mode !== 'reflow' || !tts.isPlaying || autoScrollPaused) return;
    scrollToActiveSentence(tts.currentSentenceIndex);
  }, [mode, tts.isPlaying, tts.currentSentenceIndex, autoScrollPaused, scrollToActiveSentence]);

  const handleManualScrollIntent = useCallback(() => {
    if (mode !== 'reflow' || !tts.isPlaying) return;
    if (Date.now() < programmaticScrollUntilRef.current) return;
    setAutoScrollPaused(true);
  }, [mode, tts.isPlaying]);

  const handleResumeAutoScroll = () => {
    setAutoScrollPaused(false);
    scrollToActiveSentence(tts.currentSentenceIndex);
  };

  // Keyboard Shortcuts (Space = Play/Pause, Arrows = Page / Sentence while playing, +/- = Speed, PgUp/PgDn = Page, R = Mode, F = Focus)
  // Also intercepts Ctrl/Cmd+S and Ctrl/Cmd+P to keep protected documents strictly inside the app.
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (isBlockedReaderShortcut({ ctrlKey: e.ctrlKey, metaKey: e.metaKey, key: e.key })) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }

      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (
        pendingLinkCheck ||
        mobileControlsOpen ||
        mobilePagesOpen ||
        translationSheetOpen ||
        glossaryOpen ||
        notesPanelOpen ||
        Boolean(viewingAnnotation) ||
        Boolean(noteComposer) ||
        pageJumpOpen ||
        tutorialOpen
      ) {
        return;
      }

      const navAction = resolveKeyboardReaderAction({
        key: e.key,
        shiftKey: e.shiftKey,
        isPlaying: tts.isPlaying,
        hasSentences: sentences.length > 0,
      });

      if (navAction === 'next-page') {
        e.preventDefault();
        goToPage(currentPage + 1, { source: 'keyboard' });
        return;
      }
      if (navAction === 'prev-page') {
        e.preventDefault();
        goToPage(currentPage - 1, { source: 'keyboard' });
        return;
      }
      if (navAction === 'next-sentence') {
        e.preventDefault();
        tts.nextSentence();
        return;
      }
      if (navAction === 'prev-sentence') {
        e.preventDefault();
        tts.previousSentence();
        return;
      }

      if (e.code === 'Space' || e.key === ' ') {
        // Avoid hijacking spacebar when a specific button/link has explicit keyboard focus
        if (tag === 'BUTTON' || tag === 'A') return;
        e.preventDefault();
        tts.togglePlayPause();
      } else if (e.key === 't' || e.key === 'T') {
        e.preventDefault();
        if (!canAccessFeature('translation').allowed) {
          openPlusLimitModal('translation');
          return;
        }
        setTranslationSheetOpen(true);
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        tts.setRate(tts.rate + 0.25);
      } else if (e.key === '-') {
        e.preventDefault();
        tts.setRate(tts.rate - 0.25);
      } else if (e.key === '0') {
        e.preventDefault();
        if (mode === 'original' && !tts.isPlaying) {
          setZoom(1);
        } else {
          tts.setRate(1);
        }
      } else if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        const nextMode: ReaderMode = mode === 'original' ? 'reflow' : 'original';
        setMode(nextMode);
        onUpdatePreferences({ defaultReaderMode: nextMode });
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        setFocusMode((prev) => !prev);
      } else if (e.key === 'Escape' && focusMode) {
        setFocusMode(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    currentPage,
    focusMode,
    glossaryOpen,
    goToPage,
    mode,
    mobileControlsOpen,
    mobilePagesOpen,
    onUpdatePreferences,
    pageJumpOpen,
    pendingLinkCheck,
    sentences.length,
    translationSheetOpen,
    tts,
    tutorialOpen,
  ]);

  // Etapa 3: Translation & Glossary action handlers
  const handleOverrideSourceLang = useCallback(
    (lang: LanguageCode | null) => {
      setLanguageOverride(lang);
      setPageTranslations({});
      onUpdateBookMeta({ languageOverride: lang });
    },
    [onUpdateBookMeta]
  );

  const handleChangeTargetLang = useCallback(
    (lang: LanguageCode) => {
      setPageTranslations({});
      onUpdatePreferences({
        translationTargetLang: lang,
        translationTargetManuallySet: true,
      });
    },
    [onUpdatePreferences]
  );

  // PDF Mode Selection, Copy, Light-Yellow Highlight & Clickable Note handlers
  const handleCopyPdfText = useCallback(
    async (text: string) => {
      try {
        await navigator.clipboard.writeText(text);
      } catch {
        // Fallback silently if clipboard permission is unavailable
      }
      onShowToast?.('success', t('readerToastCopied'));
    },
    [onShowToast, t]
  );

  const handleCreatePdfHighlight = useCallback(
    async (payload: {
      selectedText: string;
      rects: PdfHighlightRect[];
      openNoteImmediately: boolean;
    }) => {
      if (!canMultiBookmarks) {
        requestUpgrade('multi_bookmarks');
        return;
      }
      if (!canAccessFeature('highlights-notes').allowed) {
        openPlusLimitModal('highlights-notes');
        return;
      }
      const now = Date.now();
      const record: PdfAnnotationRecord = {
        id:
          typeof crypto !== 'undefined' && crypto.randomUUID
            ? crypto.randomUUID()
            : `hl-${now}-${Math.random().toString(36).slice(2, 8)}`,
        bookId: book.id,
        pageNumber: currentPage,
        selectedText: payload.selectedText,
        note: '',
        rects: payload.rects,
        createdAt: now,
        updatedAt: now,
      };

      await saveAnnotation(record);
      setAnnotations((prev) =>
        [...prev, record].sort((a, b) =>
          a.pageNumber !== b.pageNumber ? a.pageNumber - b.pageNumber : a.createdAt - b.createdAt
        )
      );

      if (payload.openNoteImmediately) {
        setNoteComposer({ annotation: record, isEditing: false });
      } else {
        onShowToast?.('success', t('readerToastHighlighted'));
      }
    },
    [book.id, currentPage, onShowToast, t]
  );

  const handleSaveAnnotationNote = useCallback(
    async (noteText: string) => {
      if (!noteComposer) return;
      const updated: PdfAnnotationRecord = {
        ...noteComposer.annotation,
        note: noteText,
        updatedAt: Date.now(),
      };
      await saveAnnotation(updated);
      setAnnotations((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      setNoteComposer(null);
      setViewingAnnotation((prev) =>
        prev && prev.annotation.id === updated.id ? { ...prev, annotation: updated } : prev
      );
      onShowToast?.('success', t('readerToastNoteSaved'));
    },
    [noteComposer, onShowToast, t]
  );

  const handleDeletePdfAnnotation = useCallback(
    async (id: string) => {
      await deleteAnnotation(id);
      setAnnotations((prev) => prev.filter((item) => item.id !== id));
      setViewingAnnotation((prev) => (prev?.annotation.id === id ? null : prev));
      setNoteComposer((prev) => (prev?.annotation.id === id ? null : prev));
      onShowToast?.('info', t('readerToastHighlightRemoved'));
    },
    [onShowToast, t]
  );

  const handleJumpToAnnotation = useCallback(
    (ann: PdfAnnotationRecord) => {
      setNotesPanelOpen(false);
      if (mode !== 'original') {
        setMode('original');
      }
      if (ann.pageNumber !== currentPage) {
        goToPage(ann.pageNumber, { source: 'button' });
      }
      setPulsingAnnotationId(ann.id);
      window.setTimeout(() => {
        setPulsingAnnotationId((curr) => (curr === ann.id ? null : curr));
      }, 2400);
    },
    [currentPage, goToPage, mode]
  );

  const handleTranslateCurrentPage = useCallback(async () => {
    if (sentences.length === 0 || effectiveSourceLang === targetLang) return;
    if (!canAccessFeature('translation').allowed) {
      openPlusLimitModal('translation');
      return;
    }
    setIsTranslatingPage(true);
    try {
      const batch = await translation.translateBatch(
        pdfHash,
        sentences.map((s) => ({ index: s.sentenceIndexInPage, text: s.text })),
        effectiveSourceLang,
        targetLang,
        undefined,
        undefined,
        currentPage
      );

      if (batch.status === 'needs-engine') {
        onShowToast?.(
          'info',
          batch.errorReason ||
            'Ative a Tradução online rápida ou baixe o pacote offline para traduzir este documento.'
        );
        return;
      }

      if (Object.keys(batch.translations).length === 0) {
        onShowToast?.(
          'error',
          batch.errorReason || 'Não foi possível traduzir esta página agora. Verifique sua conexão.'
        );
        return;
      }

      setPageTranslations((prev) => ({
        ...prev,
        [currentPage]: batch.translations,
      }));
      setTranslationViewMode((prev) => (prev === 'original' ? 'translated' : prev));
      if (mode === 'original') {
        setPdfTranslationPanelOpen(true);
      }
      setTranslationSheetOpen(false);
    } finally {
      setIsTranslatingPage(false);
    }
  }, [
    currentPage,
    effectiveSourceLang,
    mode,
    onShowToast,
    pdfHash,
    sentences,
    targetLang,
    translation,
  ]);

  const handleTranslateFullDocument = useCallback(async () => {
    if (!pdfDoc || effectiveSourceLang === targetLang) return;
    const abortCtrl = new AbortController();
    fullDocAbortRef.current = abortCtrl;

    // Stream page-by-page with immediate page.cleanup() so RAM stays flat even on large PDFs
    const allTasks: Array<{ pageNumber: number; index: number; text: string }> = [];
    for (let pageNumber = 1; pageNumber <= totalPages; pageNumber += 1) {
      if (abortCtrl.signal.aborted) break;
      let structured =
        windowPages[pageNumber] ??
        (await getStructuredPageFromDb({
          fileHash: pdfHash,
          pageNumber,
          forceSingleColumn,
          cleanReadingEnabled,
        }));
      if (!structured) {
        const page = await pdfDoc.getPage(pageNumber);
        try {
          const rawGeom = await extractRawPageGeometry(page, pageNumber);
          structured = await parsePageGeometryInWorker(rawGeom, {
            fileHash: pdfHash,
            forceSingleColumn,
            stripHeadersFooters: preferences.stripHeadersFooters,
            cleanReadingEnabled,
          });
          void saveStructuredPageToDb(structured, cleanReadingEnabled);
        } finally {
          page.cleanup();
        }
      }
      const units = buildStructuredPageNarrationUnits(
        pageNumber,
        structured.blocks,
        cleanReadingEnabled
      );
      for (const s of units.sentences) {
        allTasks.push({
          pageNumber,
          index: s.sentenceIndexInPage,
          text: s.text,
        });
      }
    }

    if (allTasks.length === 0) return;
    setFullDocProgress({ completed: 0, total: allTasks.length });

    try {
      let completed = 0;
      let translatedCount = 0;
      for (const task of allTasks) {
        if (abortCtrl.signal.aborted) break;
        const res = await translation.translateSentence({
          pdfHash,
          text: task.text,
          sourceLang: effectiveSourceLang,
          targetLang,
        });

        if (res.status === 'needs-engine') {
          onShowToast?.(
            'info',
            res.errorReason ||
              'Ative a Tradução online rápida ou baixe o pacote offline para traduzir o documento.'
          );
          break;
        }

        completed += 1;
        if (res.status === 'ok') {
          translatedCount += 1;
          setPageTranslations((prev) => ({
            ...prev,
            [task.pageNumber]: {
              ...(prev[task.pageNumber] ?? {}),
              [task.index]: res.translatedText,
            },
          }));
        }
        setFullDocProgress({ completed, total: allTasks.length });
      }

      if (!abortCtrl.signal.aborted && translatedCount > 0) {
        setTranslationViewMode((prev) => (prev === 'original' ? 'translated' : prev));
        if (mode === 'original') {
          setPdfTranslationPanelOpen(true);
        }
      }
    } finally {
      fullDocAbortRef.current = null;
      setFullDocProgress(null);
    }
  }, [
    cleanReadingEnabled,
    effectiveSourceLang,
    forceSingleColumn,
    mode,
    onShowToast,
    pdfDoc,
    pdfHash,
    preferences.stripHeadersFooters,
    targetLang,
    totalPages,
    translation,
    windowPages,
  ]);

  const handleCancelFullDocument = useCallback(() => {
    fullDocAbortRef.current?.abort();
  }, []);

  const handleCopyTranslatedPage = useCallback(async () => {
    if (!hasCurrentPageTranslation) return;
    const text = sentences
      .map((s) => currentPageTranslations[s.sentenceIndexInPage] ?? s.text)
      .join('\n\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedTranslatedPage(true);
      setTimeout(() => setCopiedTranslatedPage(false), 1800);
    } catch {
      // Ignore clipboard restrictions
    }
  }, [currentPageTranslations, hasCurrentPageTranslation, sentences]);

  const handleSaveGlossaryEntry = useCallback(
    async (entry: GlossaryEntry) => {
      if (!canCustomDictionary) {
        requestUpgrade('custom_dictionary');
        return;
      }
      await saveGlossaryEntry(entry);
      setGlossaryEntries((prev) => [entry, ...prev]);
      onShowToast?.('success', 'Trecho salvo no glossário.');
    },
    [canCustomDictionary, onShowToast, requestUpgrade]
  );

  const handleDeleteGlossaryEntry = useCallback(async (id: string) => {
    await deleteGlossaryEntry(id);
    setGlossaryEntries((prev) => prev.filter((e) => e.id !== id));
  }, []);

  const handleSelectPdfLink = useCallback((rawUrl: string) => {
    const result = validateExternalHttpsUrl(rawUrl);
    setPendingLinkCheck({ rawUrl, result });
  }, []);

  const handleSwitchMode = (nextMode: ReaderMode) => {
    if (nextMode === 'reflow' && !canReading3D) {
      setMobileControlsOpen(false);
      requestUpgrade('reading_3d');
      return;
    }
    setMode(nextMode);
    setPageJumpOpen(false);
    setBookFlip(null);
    if (bookFlipTimerRef.current !== null) {
      window.clearTimeout(bookFlipTimerRef.current);
      bookFlipTimerRef.current = null;
    }
    if (nextMode === 'original' && translationViewMode !== 'original') {
      setPdfTranslationPanelOpen(true);
    }
    onUpdatePreferences({ defaultReaderMode: nextMode });
  };

  const progressPct = calculateProgressPercent(currentPage, totalPages);

  // Reusable Appearance & Reflow Controls panel
  const renderAppearanceControls = () => (
    <div className="space-y-5">
      <div className="space-y-2">
        <p className="text-xs font-semibold text-rv-muted">Perfil Visual</p>
        <ThemeSwitcher
          theme={preferences.theme}
          editorialSepia={preferences.editorialSepia}
          onChangeTheme={(theme: ThemeProfile) => onUpdatePreferences({ theme })}
          onToggleSepia={() =>
            onUpdatePreferences({ editorialSepia: !preferences.editorialSepia })
          }
          variant="compact"
        />
      </div>

      {/* Mode Switch */}
      <div className="space-y-2">
        <p className="text-xs font-semibold text-rv-muted">Modo de Leitura</p>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            aria-pressed={mode === 'original'}
            onClick={() => handleSwitchMode('original')}
            className={`min-h-[44px] px-3 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
              mode === 'original'
                ? 'bg-rv-accent text-rv-accent-contrast border-rv-accent'
                : 'bg-rv-surface text-rv-text border-rv-border hover:bg-rv-hover'
            }`}
          >
            <FileText className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>PDF Original</span>
          </button>
          <button
            type="button"
            aria-pressed={mode === 'reflow'}
            onClick={() => handleSwitchMode('reflow')}
            className={`min-h-[44px] px-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer ${
              mode === 'reflow'
                ? 'bg-rv-accent text-rv-accent-contrast border-rv-accent'
                : 'bg-rv-surface text-rv-text border-rv-border hover:bg-rv-hover'
            }`}
          >
            <AlignLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Modo Leitura</span>
            {!canReading3D && <PlusBadge />}
          </button>
        </div>
      </div>

      {/* Mode-specific controls */}
      {mode === 'original' ? (
        <div className="space-y-2 pt-3 border-t border-rv-border">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-rv-muted">Zoom da página</span>
            <span className="text-xs font-semibold text-rv-text tabular-nums">
              {Math.round(zoom * 100)}%
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.6, Math.round((z - 0.15) * 100) / 100))}
              aria-label="Diminuir zoom"
              className="flex-1 min-h-[44px] rounded-xl border border-rv-border bg-rv-surface hover:bg-rv-hover flex items-center justify-center cursor-pointer"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(1)}
              className="min-h-[44px] px-4 rounded-xl border border-rv-border bg-rv-surface hover:bg-rv-hover text-xs font-medium cursor-pointer"
            >
              100%
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2.5, Math.round((z + 0.15) * 100) / 100))}
              aria-label="Aumentar zoom"
              className="flex-1 min-h-[44px] rounded-xl border border-rv-border bg-rv-surface hover:bg-rv-hover flex items-center justify-center cursor-pointer"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4 pt-3 border-t border-rv-border">
          {/* Font Size */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="reflow-font-size" className="font-semibold text-rv-muted">
                Tamanho da fonte
              </label>
              <span className="font-semibold text-rv-text tabular-nums">
                {preferences.reflowFontSize}px
              </span>
            </div>
            <input
              id="reflow-font-size"
              type="range"
              min={14}
              max={28}
              step={1}
              value={preferences.reflowFontSize}
              onChange={(e) =>
                onUpdatePreferences({ reflowFontSize: Number(e.target.value) })
              }
              className="w-full accent-[var(--rv-accent)] cursor-pointer"
            />
          </div>

          {/* Line Height */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="reflow-line-height" className="font-semibold text-rv-muted">
                Espaçamento entre linhas
              </label>
              <span className="font-semibold text-rv-text tabular-nums">
                {preferences.reflowLineHeight.toFixed(2)}
              </span>
            </div>
            <input
              id="reflow-line-height"
              type="range"
              min={1.4}
              max={2.2}
              step={0.05}
              value={preferences.reflowLineHeight}
              onChange={(e) =>
                onUpdatePreferences({ reflowLineHeight: Number(e.target.value) })
              }
              className="w-full accent-[var(--rv-accent)] cursor-pointer"
            />
          </div>

          {/* Margins */}
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-rv-muted">Margens laterais</p>
            <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="Margens de leitura">
              {(
                [
                  ['compact', 'Estreita'],
                  ['comfortable', 'Média'],
                  ['wide', 'Ampla'],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  aria-pressed={preferences.reflowMargin === val}
                  onClick={() => onUpdatePreferences({ reflowMargin: val })}
                  className={`min-h-[44px] rounded-xl border text-xs font-medium cursor-pointer ${
                    preferences.reflowMargin === val
                      ? 'bg-rv-accent text-rv-accent-contrast border-rv-accent'
                      : 'bg-rv-surface text-rv-text border-rv-border hover:bg-rv-hover'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Strip repetitive headers & footers */}
          <div className="flex items-center justify-between gap-3 pt-2 border-t border-rv-border">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-rv-text">
                Ignorar cabeçalhos e rodapés repetitivos
              </p>
              <p className="text-[11px] text-rv-muted mt-0.5">
                Oculta numeração solta e títulos repetidos no topo/rodapé.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={preferences.stripHeadersFooters}
              aria-label="Ignorar cabeçalhos e rodapés repetitivos"
              onClick={() =>
                onUpdatePreferences({
                  stripHeadersFooters: !preferences.stripHeadersFooters,
                })
              }
              className={`min-h-[44px] px-3.5 rounded-xl border text-xs font-semibold shrink-0 cursor-pointer ${
                preferences.stripHeadersFooters
                  ? 'bg-rv-accent text-rv-accent-contrast border-rv-accent'
                  : 'bg-rv-surface text-rv-text border-rv-border hover:bg-rv-hover'
              }`}
            >
              {preferences.stripHeadersFooters ? 'Ativo' : 'Desativado'}
            </button>
          </div>
        </div>
      )}

      {/* Quick Reader Tools inside Appearance Panel/Sheet to keep top bar whisper-clean */}
      <div className="pt-4 border-t border-rv-border space-y-2">
        <p className="text-xs font-semibold text-rv-muted">Ações rápidas</p>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            data-testid="reader-inline-figures-btn"
            onClick={() => {
              setMobileControlsOpen(false);
              if (!canInlineFigures) {
                requestUpgrade('inline_figures');
                return;
              }
              const firstCaption = activeStructuredPage?.captions?.[0];
              if (firstCaption) {
                void handleOpenFigureCaption(firstCaption);
              } else {
                onShowToast?.('info', 'Nenhuma figura ou tabela detectada nesta página.');
              }
            }}
            className="col-span-2 min-h-[44px] px-3 rounded-xl border border-rv-border bg-rv-surface hover:bg-rv-hover text-xs font-semibold text-rv-text inline-flex items-center justify-between gap-2 active:scale-95 transition-transform cursor-pointer touch-manipulation"
          >
            <span className="inline-flex items-center gap-1.5 min-w-0">
              <ImageIcon className="w-4 h-4 text-rv-accent shrink-0" aria-hidden="true" />
              <span className="truncate">Extração de figuras inline</span>
            </span>
            {!canInlineFigures && <PlusBadge />}
          </button>
          <button
            type="button"
            data-testid="reader-glossary-btn"
            onClick={() => {
              setMobileControlsOpen(false);
              if (!canCustomDictionary) {
                requestUpgrade('custom_dictionary');
                return;
              }
              setGlossaryOpen(true);
            }}
            className="min-h-[44px] px-2.5 rounded-xl border border-rv-border bg-rv-surface hover:bg-rv-hover text-xs font-semibold text-rv-text inline-flex items-center justify-center gap-1.5 active:scale-95 transition-transform cursor-pointer"
          >
            <BookMarked className="w-4 h-4 text-rv-accent shrink-0" aria-hidden="true" />
            <span>Glossário ({glossaryEntries.length})</span>
            {!canCustomDictionary && <PlusBadge />}
          </button>
          <button
            type="button"
            onClick={() => {
              setMobileControlsOpen(false);
              setSidebarOpen(false);
              setFocusMode(true);
            }}
            className="min-h-[44px] px-3 rounded-xl border border-rv-border bg-rv-surface hover:bg-rv-hover text-xs font-semibold text-rv-text inline-flex items-center justify-center gap-1.5 active:scale-95 transition-transform cursor-pointer"
          >
            <Maximize2 className="w-4 h-4 text-rv-accent" aria-hidden="true" />
            <span>Tela cheia</span>
          </button>
        </div>
      </div>
    </div>
  );

  // Reusable Page Jump list
  const renderPagesList = () => (
    <div className="space-y-4">
      <div className="text-xs text-rv-muted space-y-1 pb-3 border-b border-rv-border">
        <p className="font-semibold text-rv-text truncate">{book.title}</p>
        <p className="tabular-nums">
          {totalPages} {totalPages === 1 ? 'página' : 'páginas'} · {progressPct}% concluído ·{' '}
          {formatBytesPt(book.fileSizeBytes)}
        </p>
      </div>
      <div className="grid grid-cols-4 sm:grid-cols-5 gap-2">
        {Array.from({ length: totalPages }, (_, idx) => idx + 1).map((pageNum) => {
          const isCurrent = pageNum === currentPage;
          return (
            <button
              key={pageNum}
              type="button"
              aria-current={isCurrent ? 'page' : undefined}
              onClick={() => {
                goToPage(pageNum);
                setMobilePagesOpen(false);
              }}
              className={`min-h-[44px] rounded-xl border text-sm font-medium tabular-nums cursor-pointer ${
                isCurrent
                  ? 'bg-rv-accent text-rv-accent-contrast border-rv-accent'
                  : 'bg-rv-surface text-rv-text border-rv-border hover:bg-rv-hover'
              }`}
            >
              {pageNum}
            </button>
          );
        })}
      </div>
    </div>
  );

  // Safe plain-text renderer with HTTPS link interception inside Karaoke sentence spans
  const renderSafeSentenceText = (text: string) => {
    const parts = text.split(/(https?:\/\/[^\s]+)/g);
    return parts.map((part, partIdx) => {
      if (/^https?:\/\//i.test(part)) {
        const cleanUrl = part.replace(/[.,;)]+$/, '');
        const trailing = part.slice(cleanUrl.length);
        return (
          <span key={partIdx}>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleSelectPdfLink(cleanUrl);
              }}
              className="text-rv-accent underline underline-offset-4 hover:opacity-80 break-all text-left cursor-pointer"
            >
              {cleanUrl}
            </button>
            {trailing}
          </span>
        );
      }
      return <span key={partIdx}>{part}</span>;
    });
  };

  return (
    <div
      data-testid="reader-root"
      className="h-full flex-1 min-h-0 flex flex-col bg-rv-bg text-rv-text overflow-hidden relative rv-app-shell"
      data-reader-mode={mode}
      data-focus-mode={focusMode ? 'true' : 'false'}
      data-orientation={viewport.orientation}
      data-layout-revision={viewport.layoutRevision}
    >
      {/* Top Reader Bar — glides away smoothly in Focus Mode */}
      <header
        aria-hidden={focusMode}
        className={`fixed top-0 inset-x-0 z-30 mt-0 pt-[env(safe-area-inset-top)] px-safe border-b border-rv-border bg-rv-bg/95 backdrop-blur-xl transition-[transform,opacity] duration-200 ease-out ${
          focusMode
            ? '-translate-y-full opacity-0 pointer-events-none'
            : 'translate-y-0 opacity-100'
        }`}
      >
        <div className="h-14 sm:h-16 px-1.5 sm:px-4 flex items-center justify-between gap-1 sm:gap-2">
          {/* Left: Back + Desktop Pages Sidebar + Title */}
          <div className="flex items-center gap-1 min-w-0 sm:flex-1">
            <button
              type="button"
              onClick={onBack}
              aria-label="Voltar para a Estante"
              className="min-h-[38px] min-w-[36px] sm:min-h-[44px] sm:min-w-[44px] flex items-center justify-center rounded-xl sm:rounded-2xl text-rv-text hover:bg-rv-surface active:scale-95 transition-transform cursor-pointer shrink-0"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => {
                if (window.innerWidth >= 768) {
                  setSidebarTab('pages');
                  setSidebarOpen((prev) => (sidebarTab === 'pages' ? !prev : true));
                } else {
                  setMobilePagesOpen(true);
                }
              }}
              aria-label="Abrir lista de páginas"
              title="Páginas"
              className="hidden md:flex min-h-[44px] min-w-[44px] items-center justify-center rounded-2xl text-rv-muted hover:text-rv-text hover:bg-rv-surface active:scale-95 transition-transform cursor-pointer shrink-0"
            >
              <PanelLeft className="w-5 h-5" aria-hidden="true" />
            </button>

            <div className="hidden sm:flex items-center gap-2.5 min-w-0 pl-0.5 sm:pl-1">
              <RobVoxLogo
                size={28}
                interactive
                ariaLabel="Sobre o RobVox"
                testId="reader-brand-logo-btn"
                className="hidden sm:inline-flex shrink-0 rounded-lg"
              />
              <div className="min-w-0">
                <h1 className="text-sm sm:text-base font-semibold text-rv-text truncate leading-tight">
                  {book.title}
                </h1>
                <p className="text-[11px] text-rv-muted tabular-nums truncate leading-tight mt-0.5">
                  <span className="sm:hidden">
                    Pág. {currentPage}/{totalPages} · {progressPct}%
                  </span>
                  <span className="hidden sm:inline">
                    Página {currentPage} de {totalPages} · {progressPct}%
                  </span>
                </p>
              </div>
            </div>
          </div>

          {/* Center: Clean Mode Switch (PDF Original vs Modo Leitura) */}
          <div
            className="hidden sm:inline-flex items-center p-1 rounded-2xl bg-rv-surface border border-rv-border shrink-0"
            role="tablist"
            aria-label={t('readerModeReading')}
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'original'}
              onClick={() => handleSwitchMode('original')}
              className={`inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap active:scale-95 transition-transform cursor-pointer ${
                mode === 'original'
                  ? 'rv-brand-cta shadow-xs'
                  : 'text-rv-muted hover:text-rv-text'
              }`}
            >
              <FileText className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t('readerModePdf')}</span>
            </button>
            <button
              type="button"
              role="tab"
              data-testid="reader-mode-3d-tab"
              aria-selected={mode === 'reflow'}
              onClick={() => handleSwitchMode('reflow')}
              className={`inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-xl text-xs font-semibold whitespace-nowrap active:scale-95 transition-transform cursor-pointer ${
                mode === 'reflow'
                  ? 'rv-brand-cta shadow-xs'
                  : 'text-rv-muted hover:text-rv-text'
              }`}
            >
              <AlignLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t('readerModeReading')}</span>
              {!canReading3D && <PlusBadge />}
            </button>
          </div>

          {/* Right: Compact Paper Sheet Selector (Branco / Palha) + Essential Actions */}
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            <div
              data-testid="reader-paper-selector"
              role="group"
              aria-label="Cor da folha da página"
              className="inline-flex items-center p-0.5 rounded-xl bg-rv-surface border border-rv-border shrink-0"
            >
              <button
                type="button"
                data-testid="reader-paper-white"
                aria-pressed={pagePaper === 'white'}
                onClick={() => handleSelectPagePaper('white')}
                title="Folha branca"
                className={`inline-flex items-center gap-1 sm:gap-1.5 min-h-[32px] sm:min-h-[34px] px-1.5 sm:px-2.5 rounded-lg text-[10px] sm:text-[11px] font-semibold transition-colors cursor-pointer ${
                  pagePaper === 'white'
                    ? 'bg-rv-accent text-rv-accent-contrast shadow-xs'
                    : 'text-rv-muted hover:text-rv-text'
                }`}
              >
                <span
                  aria-hidden="true"
                  className="w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full border border-black/25 bg-[#FFFFFF] shrink-0"
                />
                <span>Branco</span>
              </button>
              <button
                type="button"
                data-testid="reader-paper-ivory"
                aria-pressed={pagePaper === 'ivory'}
                onClick={() => handleSelectPagePaper('ivory')}
                title="Folha palha (papel de livro)"
                className={`inline-flex items-center gap-1 sm:gap-1.5 min-h-[32px] sm:min-h-[34px] px-1.5 sm:px-2.5 rounded-lg text-[10px] sm:text-[11px] font-semibold transition-colors cursor-pointer ${
                  pagePaper === 'ivory'
                    ? 'bg-rv-accent text-rv-accent-contrast shadow-xs'
                    : 'text-rv-muted hover:text-rv-text'
                }`}
              >
                <span
                  aria-hidden="true"
                  className="w-2 h-2 sm:w-2.5 sm:h-2.5 rounded-full border border-black/25 bg-[#F7F1E1] shrink-0"
                />
                <span>Palha</span>
              </button>
            </div>
            {mode === 'original' && (
              <button
                type="button"
                data-testid="reader-notes-btn"
                onClick={() => {
                  if (!canMultiBookmarks) {
                    requestUpgrade('multi_bookmarks');
                    return;
                  }
                  if (!canAccessFeature('highlights-notes').allowed) {
                    openPlusLimitModal('highlights-notes');
                    return;
                  }
                  setNotesPanelOpen(true);
                }}
                aria-label={t('readerNotes')}
                title={t('readerNotes')}
                className={`relative inline-flex items-center justify-center gap-1.5 min-h-[38px] min-w-[36px] sm:min-h-[42px] px-2 sm:px-3 rounded-xl sm:rounded-2xl border text-xs font-semibold whitespace-nowrap active:scale-95 transition-transform cursor-pointer ${
                  notesPanelOpen
                    ? 'bg-rv-accent text-rv-accent-contrast border-rv-accent'
                    : 'bg-rv-surface text-rv-text border-rv-border hover:bg-rv-hover'
                }`}
              >
                <StickyNote className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="hidden lg:inline">{t('readerNotes')}</span>
                {!canMultiBookmarks && (
                  <>
                    <span className="hidden sm:inline-flex">
                      <PlusBadge />
                    </span>
                    <span
                      data-testid="plus-feature-badge"
                      className="sm:hidden absolute -top-1.5 -right-1 inline-flex items-center gap-0.5 px-1 py-[1px] rounded bg-rv-elevated border border-rv-accent/50 text-rv-accent text-[7px] font-bold uppercase leading-none pointer-events-none"
                    >
                      <Lock className="w-2 h-2 shrink-0" aria-hidden="true" />
                      <span>Plus</span>
                    </span>
                  </>
                )}
                {annotations.length > 0 && (
                  <span
                    data-testid="reader-notes-badge"
                    className="inline-flex h-4.5 min-w-[18px] px-1 items-center justify-center rounded-full bg-amber-300 text-[#0E1117] text-[10px] font-bold tabular-nums"
                  >
                    {annotations.length}
                  </span>
                )}
              </button>
            )}

            <button
              type="button"
              data-testid="reader-translate-btn"
              onClick={() => {
                if (!canAccessFeature('translation').allowed) {
                  openPlusLimitModal('translation');
                  return;
                }
                setTranslationSheetOpen(true);
              }}
              aria-label={t('readerTranslate')}
              title={`${t('readerTranslate')} (T)`}
              className={`inline-flex items-center justify-center gap-1.5 min-h-[38px] min-w-[36px] sm:min-h-[42px] px-2 sm:px-3.5 rounded-xl sm:rounded-2xl border text-xs font-semibold whitespace-nowrap active:scale-95 transition-transform cursor-pointer ${
                translationViewMode !== 'original' || pdfTranslationPanelOpen
                  ? 'bg-rv-accent text-rv-accent-contrast border-rv-accent'
                  : 'bg-rv-surface text-rv-text border-rv-border hover:bg-rv-hover'
              }`}
            >
              <Languages className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span className="hidden sm:inline">{t('readerTranslate')}</span>
            </button>

            <button
              type="button"
              data-testid="reader-mode-3d-mobile-btn"
              onClick={() => handleSwitchMode(mode === 'original' ? 'reflow' : 'original')}
              aria-label={
                mode === 'original' ? t('readerModeReading') : t('readerModePdf')
              }
              className="relative sm:hidden inline-flex items-center justify-center min-h-[38px] px-2 rounded-xl bg-rv-surface border border-rv-border text-[11px] font-semibold text-rv-text whitespace-nowrap active:scale-95 transition-transform cursor-pointer"
            >
              <span>{mode === 'original' ? t('readerModeReadingShort') : t('readerModePdfShort')}</span>
              {mode === 'original' && !canReading3D && (
                <span
                  data-testid="plus-feature-badge"
                  className="absolute -top-1.5 -right-1 inline-flex items-center gap-0.5 px-1 py-[1px] rounded bg-rv-elevated border border-rv-accent/50 text-rv-accent text-[7px] font-bold uppercase leading-none pointer-events-none"
                >
                  <Lock className="w-2 h-2 shrink-0" aria-hidden="true" />
                  <span>Plus</span>
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={onOpenTutorial}
              aria-label={t('navHelp')}
              title={t('navHelp')}
              data-testid="reader-help-button"
              className="min-h-[38px] min-w-[34px] sm:min-h-[42px] sm:min-w-[42px] flex items-center justify-center rounded-xl sm:rounded-2xl text-rv-muted hover:text-rv-text hover:bg-rv-surface active:scale-95 transition-transform cursor-pointer"
            >
              <HelpCircle className="w-4.5 h-4.5 sm:w-5 sm:h-5" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => {
                if (window.innerWidth >= 768) {
                  setSidebarTab('appearance');
                  setSidebarOpen((prev) => (sidebarTab === 'appearance' ? !prev : true));
                } else {
                  setMobileControlsOpen(true);
                }
              }}
              aria-label="Aparência, tema e ajustes de leitura"
              title="Aparência e leitura"
              className={`min-h-[40px] min-w-[40px] sm:min-h-[42px] sm:min-w-[42px] flex items-center justify-center rounded-2xl border active:scale-95 transition-transform cursor-pointer relative ${
                sidebarOpen && sidebarTab === 'appearance'
                  ? 'bg-rv-accent-soft text-rv-accent border-rv-accent/40'
                  : 'border-transparent text-rv-text hover:bg-rv-surface'
              }`}
            >
              <SlidersHorizontal className="w-5 h-5" />
              {glossaryEntries.length > 0 && (
                <span className="sr-only">{glossaryEntries.length} anotações salvas</span>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Workspace — expands seamlessly to 100% of viewport in Focus Mode */}
      <div
        className={`flex-1 flex min-h-0 relative transition-[padding] duration-200 ease-out ${
          focusMode
            ? 'pt-0 pb-0'
            : 'pt-[calc(3.5rem+env(safe-area-inset-top))] sm:pt-[calc(4rem+env(safe-area-inset-top))] pb-[calc(106px+env(safe-area-inset-bottom))] sm:pb-[calc(74px+env(safe-area-inset-bottom))]'
        }`}
      >
        {/* Retractable Desktop/Tablet Sidebar */}
        {!focusMode && sidebarOpen && (
          <aside
            aria-label="Painel lateral do leitor"
            className="hidden md:flex w-80 shrink-0 flex-col border-r border-rv-border bg-rv-elevated pl-safe"
          >
            <div className="p-2 border-b border-rv-border grid grid-cols-2 gap-1">
              <button
                type="button"
                aria-pressed={sidebarTab === 'pages'}
                onClick={() => setSidebarTab('pages')}
                className={`min-h-[40px] rounded-lg text-xs font-semibold cursor-pointer ${
                  sidebarTab === 'pages'
                    ? 'bg-rv-accent-soft text-rv-accent'
                    : 'text-rv-muted hover:text-rv-text hover:bg-rv-surface'
                }`}
              >
                Páginas
              </button>
              <button
                type="button"
                aria-pressed={sidebarTab === 'appearance'}
                onClick={() => setSidebarTab('appearance')}
                className={`min-h-[40px] rounded-lg text-xs font-semibold cursor-pointer ${
                  sidebarTab === 'appearance'
                    ? 'bg-rv-accent-soft text-rv-accent'
                    : 'text-rv-muted hover:text-rv-text hover:bg-rv-surface'
                }`}
              >
                Aparência e Texto
              </button>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y p-4">
              {sidebarTab === 'pages' ? renderPagesList() : renderAppearanceControls()}
            </div>
          </aside>
        )}

        {/* Reading Viewport Wrapper — keeps FloatingPageSwitcher & PageEdgeIndicator anchored cleanly above audio bar */}
        <div className="flex-1 min-w-0 relative flex flex-col">
          <main
            ref={stageRef}
            onWheel={handleManualScrollIntent}
            onTouchMove={handleManualScrollIntent}
            className="flex-1 min-h-0 overflow-auto relative bg-rv-bg rv-reader-scroll px-safe"
            aria-label="Área de leitura do documento"
          >
            {/* Floating Exit Focus Mode button */}
            {focusMode && (
              <button
                type="button"
                onClick={() => setFocusMode(false)}
                aria-label="Sair do Modo Foco"
                className="fixed top-[calc(1rem+env(safe-area-inset-top))] right-[calc(1rem+env(safe-area-inset-right))] z-40 min-h-[44px] px-3.5 rounded-xl bg-rv-elevated/90 backdrop-blur-md border border-rv-border text-xs font-semibold text-rv-text shadow-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Minimize2 className="w-4 h-4" aria-hidden="true" />
                <span>Mostrar barras</span>
              </button>
            )}

            {/* Floating "Voltar para a leitura" button when user manually scrolled during Karaoke playback */}
            {mode === 'reflow' && tts.isPlaying && autoScrollPaused && (
              <button
                type="button"
                data-testid="return-to-reading-button"
                onClick={handleResumeAutoScroll}
                className="fixed bottom-[calc(176px+env(safe-area-inset-bottom))] sm:bottom-[calc(146px+env(safe-area-inset-bottom))] right-[calc(0.875rem+env(safe-area-inset-right))] sm:right-[calc(1.5rem+env(safe-area-inset-right))] z-40 min-h-[44px] px-4 rounded-full rv-brand-cta text-xs font-semibold shadow-lg inline-flex items-center gap-2 cursor-pointer"
              >
                <LocateFixed className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Voltar para a leitura</span>
              </button>
            )}

          {/* Friendly notice when PDF has no selectable text layer (scanned/image-only) */}
          {detectedImageOnly && !loadingDoc && !docError && (
            <div className="max-w-2xl mx-auto px-4 pt-4">
              <div
                role="status"
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3.5 rounded-xl bg-rv-warning-soft border border-rv-warning/30 text-rv-warning text-xs sm:text-sm"
              >
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
                  <p className="leading-snug">
                    Este PDF parece ser digitalizado (apenas imagem). Recomendamos ler no modo{' '}
                    <strong>PDF Original</strong>.
                  </p>
                </div>
                {mode === 'reflow' && (
                  <button
                    type="button"
                    onClick={() => handleSwitchMode('original')}
                    className="min-h-[44px] px-4 rounded-xl bg-rv-elevated text-rv-text border border-rv-border text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Ir para PDF Original
                  </button>
                )}
              </div>
            </div>
          )}

          {loadingDoc ? (
            <div className="h-full flex flex-col items-center justify-center p-6 sm:p-10">
              <div className="w-full max-w-xl rounded-3xl border border-rv-border bg-rv-elevated p-8 space-y-5 rv-card-shadow">
                <div className="flex items-center gap-3 pb-1">
                  <RobVoxLogo size={42} className="shrink-0 animate-pulse" />
                  <div className="min-w-0 flex-1 space-y-2">
                    <div className="h-5 w-2/3 rounded-lg rv-skeleton" />
                    <div className="h-1.5 w-24 rounded-full rv-brand-progress opacity-85" />
                  </div>
                </div>
                <div className="space-y-3 pt-1">
                  <div className="h-3.5 w-full rounded rv-skeleton" />
                  <div className="h-3.5 w-11/12 rounded rv-skeleton" />
                  <div className="h-3.5 w-full rounded rv-skeleton" />
                  <div className="h-3.5 w-4/5 rounded rv-skeleton" />
                </div>
                <div className="space-y-3 pt-2">
                  <div className="h-3.5 w-full rounded rv-skeleton" />
                  <div className="h-3.5 w-5/6 rounded rv-skeleton" />
                  <div className="h-3.5 w-3/4 rounded rv-skeleton" />
                </div>
                <p className="text-xs text-rv-muted pt-2 text-center">Preparando sua leitura...</p>
              </div>
            </div>
          ) : docError ? (
            <div className="h-full flex items-center justify-center p-6">
              <div
                role="alert"
                className="max-w-md w-full rounded-3xl border border-rv-danger/30 bg-rv-danger-soft p-6 text-center space-y-4"
              >
                <p className="text-sm text-rv-danger font-medium">{docError}</p>
                <button
                  type="button"
                  onClick={onBack}
                  className="min-h-[44px] px-5 rounded-2xl bg-rv-elevated border border-rv-border text-sm font-semibold text-rv-text active:scale-95 transition-transform cursor-pointer"
                >
                  Voltar à Estante
                </button>
              </div>
            </div>
          ) : mode === 'original' && pdfDoc ? (
            <PdfOriginalCanvas
              doc={pdfDoc}
              pageNumber={currentPage}
              zoom={zoom}
              containerWidth={stageWidth}
              layoutRevision={viewport.layoutRevision}
              pagePaper={pagePaper}
              pageTransitionClass={pageTransitionClass}
              pageTransitionKey={pageTransition.key}
              annotations={annotations}
              pulsingAnnotationId={pulsingAnnotationId}
              onZoomChange={setZoom}
              onSelectLink={handleSelectPdfLink}
              onCenterTap={() => {
                if (wasRecentGesture()) return;
                setFocusMode((prev) => !prev);
              }}
              onCopySelection={(text) => void handleCopyPdfText(text)}
              onCreateHighlight={(payload) => void handleCreatePdfHighlight(payload)}
              onSelectAnnotation={(annotation, anchor) =>
                setViewingAnnotation({ annotation, anchor })
              }
              onSelectionActiveChange={setPdfSelectionActive}
            />
          ) : (
            /* Modo Leitura com virada 3D de livro físico, Karaokê sincronizado e cor aplicada SOMENTE à folha */
            <BookPageTurnStage
              key={`book-stage-${paperRenderEpoch}`}
              currentPage={currentPage}
              flipState={bookFlip}
              renderPage={(pageNum, isOverlaySnapshot) => {
                const pageData =
                  pageNum === currentPage
                    ? activeStructuredPage
                    : windowPages[pageNum] ?? null;
                const pageBlocks =
                  pageNum === currentPage
                    ? blocksWithSentences
                    : pageData
                      ? buildStructuredPageNarrationUnits(
                          pageNum,
                          pageData.blocks,
                          cleanReadingEnabled
                        ).blocksWithSentences
                      : [];
                const pageMap = pageTranslations[pageNum] ?? {};
                const pageHasTranslations = Object.keys(pageMap).length > 0;
                const pageCaptions = pageData?.captions ?? [];

                return (
                  <div
                    className="min-h-full py-5 sm:py-8 px-3 sm:px-6 bg-rv-bg"
                    onClick={
                      isOverlaySnapshot
                        ? undefined
                        : (e) => {
                            if (wasRecentGesture()) return;
                            const selection = window.getSelection();
                            if (selection && selection.toString().trim().length > 0) return;
                            if ((e.target as HTMLElement).closest('button, [data-sentence-index]')) {
                              return;
                            }
                            setFocusMode((prev) => !prev);
                          }
                    }
                  >
                    <article
                      data-testid={isOverlaySnapshot ? 'reflow-article-overlay' : 'reflow-article'}
                      data-page-paper={pagePaper}
                      data-clean-reading={cleanReadingEnabled ? 'true' : 'false'}
                      data-columns={pageData?.detectedColumns ?? 1}
                      className={`mx-auto rv-selectable-content rv-paper-sheet rounded-xl shadow-[0_14px_40px_rgba(0,0,0,0.45)] border border-black/10 py-6 sm:py-9 ${MARGIN_CLASSES[preferences.reflowMargin]}`}
                      style={{
                        backgroundColor:
                          pagePaper === 'ivory' ? PAGE_PAPER_IVORY_HEX : PAGE_PAPER_WHITE_HEX,
                        color: PAGE_PAPER_TEXT_HEX,
                        fontFamily: 'var(--rv-font-reading)',
                        fontSize: `${preferences.reflowFontSize}px`,
                        lineHeight: preferences.reflowLineHeight,
                      }}
                    >
                      {extractingText && pageBlocks.length === 0 ? (
                        <div className="space-y-4 py-8">
                          <div className="h-6 w-2/3 rounded-lg rv-skeleton" />
                          <div className="h-4 w-full rounded rv-skeleton" />
                          <div className="h-4 w-11/12 rounded rv-skeleton" />
                          <div className="h-4 w-4/5 rounded rv-skeleton" />
                          <p className="text-xs text-rv-muted font-sans pt-3">
                            Organizando o texto para leitura...
                          </p>
                        </div>
                      ) : pageBlocks.length > 0 ? (
                        <div className="space-y-5">
                          <Reader3DQuickBar
                            cleanReadingEnabled={cleanReadingEnabled}
                            onToggleCleanReading={() =>
                              onUpdatePreferences({ cleanReadingEnabled: !cleanReadingEnabled })
                            }
                            forceSingleColumn={forceSingleColumn}
                            detectedColumns={pageData?.detectedColumns ?? 1}
                            onToggleForceSingleColumn={() =>
                              setForceSingleColumn((prev) => !prev)
                            }
                            sectionsCount={discoveredSections.length}
                            onOpenSections={() => setSectionsOpen(true)}
                            strippedHeaderFooterCount={pageData?.strippedHeaderFooterCount ?? 0}
                            isOverlaySnapshot={isOverlaySnapshot}
                          />

                          {/* Quick Original / Traduzido / Bilíngue switcher bar when page has translations */}
                          {pageHasTranslations && (
                            <div
                              data-testid={
                                isOverlaySnapshot ? undefined : 'reflow-translation-mode-bar'
                              }
                              className="font-sans flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-xl bg-rv-surface border border-rv-border"
                            >
                              <div
                                className="inline-flex items-center gap-1"
                                role="group"
                                aria-label="Alternar exibição do texto traduzido"
                              >
                                {(
                                  [
                                    ['original', 'Original'],
                                    ['translated', 'Traduzido'],
                                    ['bilingual', 'Bilíngue'],
                                  ] as Array<[TranslationViewMode, string]>
                                ).map(([vMode, label]) => (
                                  <button
                                    key={vMode}
                                    type="button"
                                    aria-pressed={translationViewMode === vMode}
                                    onClick={
                                      isOverlaySnapshot
                                        ? undefined
                                        : () => setTranslationViewMode(vMode)
                                    }
                                    className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold cursor-pointer ${
                                      translationViewMode === vMode
                                        ? 'bg-rv-accent text-rv-accent-contrast'
                                        : 'text-rv-muted hover:text-rv-text hover:bg-rv-hover'
                                    }`}
                                  >
                                    {label}
                                  </button>
                                ))}
                              </div>
                              <span className="text-[11px] text-rv-muted">
                                {getLanguageShortLabel(effectiveSourceLang)} →{' '}
                                {getLanguageShortLabel(targetLang)}
                              </span>
                            </div>
                          )}

                          {pageBlocks.map((block) => {
                            const renderSentences = () =>
                              block.sentences.map((sentence, sIdx) => {
                                const deterministicSegId = buildSegmentId(
                                  pageNum,
                                  sentence.sentenceIndexInPage
                                );
                                const isActive =
                                  !isOverlaySnapshot &&
                                  (tts.activeSegmentId
                                    ? tts.activeSegmentId === deterministicSegId
                                    : sentence.sentenceIndexInPage === tts.currentSentenceIndex &&
                                      (tts.isPlaying || tts.currentSentenceIndex > 0));
                                const translated = pageMap[sentence.sentenceIndexInPage];

                                if (translationViewMode === 'bilingual' && translated) {
                                  return (
                                    <span
                                      key={sentence.id}
                                      ref={
                                        isOverlaySnapshot
                                          ? undefined
                                          : (node) => {
                                              if (node) {
                                                sentenceElsRef.current.set(
                                                  sentence.sentenceIndexInPage,
                                                  node
                                                );
                                              } else {
                                                sentenceElsRef.current.delete(
                                                  sentence.sentenceIndexInPage
                                                );
                                              }
                                            }
                                      }
                                      role={isOverlaySnapshot ? undefined : 'button'}
                                      tabIndex={isOverlaySnapshot ? undefined : 0}
                                      data-sentence-index={
                                        isOverlaySnapshot
                                          ? undefined
                                          : sentence.sentenceIndexInPage
                                      }
                                      data-karaoke-active={isActive ? 'true' : 'false'}
                                      aria-label={
                                        isOverlaySnapshot
                                          ? undefined
                                          : `Ouvir frase bilíngue ${sentence.sentenceIndexInPage + 1}`
                                      }
                                      onClick={
                                        isOverlaySnapshot
                                          ? undefined
                                          : (e) => {
                                              const sel = window.getSelection();
                                              if (sel && sel.toString().trim().length > 0) return;
                                              e.stopPropagation();
                                              setAutoScrollPaused(false);
                                              tts.jumpToSentence(
                                                sentence.sentenceIndexInPage,
                                                true
                                              );
                                            }
                                      }
                                      onKeyDown={
                                        isOverlaySnapshot
                                          ? undefined
                                          : (e) => {
                                              if (e.key === 'Enter' || e.key === ' ') {
                                                e.preventDefault();
                                                e.stopPropagation();
                                                setAutoScrollPaused(false);
                                                tts.jumpToSentence(
                                                  sentence.sentenceIndexInPage,
                                                  true
                                                );
                                              }
                                            }
                                      }
                                      className={`block mb-3 p-2.5 rounded-xl border border-rv-border/70 bg-rv-surface/40 rv-karaoke-sentence cursor-pointer ${
                                        isActive ? 'rv-karaoke-active border-rv-accent' : ''
                                      }`}
                                    >
                                      <span className="block text-rv-text">
                                        {renderSafeSentenceText(sentence.text)}
                                      </span>
                                      <span className="block mt-1.5 pt-1.5 border-t border-rv-border/60 text-rv-accent font-medium">
                                        {translated}
                                      </span>
                                    </span>
                                  );
                                }

                                const displayText =
                                  translationViewMode === 'translated' && translated
                                    ? translated
                                    : sentence.text;

                                return (
                                  <span key={sentence.id}>
                                    <span
                                      ref={
                                        isOverlaySnapshot
                                          ? undefined
                                          : (node) => {
                                              if (node) {
                                                sentenceElsRef.current.set(
                                                  sentence.sentenceIndexInPage,
                                                  node
                                                );
                                              } else {
                                                sentenceElsRef.current.delete(
                                                  sentence.sentenceIndexInPage
                                                );
                                              }
                                            }
                                      }
                                      role={isOverlaySnapshot ? undefined : 'button'}
                                      tabIndex={isOverlaySnapshot ? undefined : 0}
                                      data-sentence-index={
                                        isOverlaySnapshot
                                          ? undefined
                                          : sentence.sentenceIndexInPage
                                      }
                                      data-karaoke-active={isActive ? 'true' : 'false'}
                                      aria-label={
                                        isOverlaySnapshot
                                          ? undefined
                                          : `Ouvir a partir da frase ${sentence.sentenceIndexInPage + 1}: ${displayText.slice(0, 60)}`
                                      }
                                      onClick={
                                        isOverlaySnapshot
                                          ? undefined
                                          : (e) => {
                                              const sel = window.getSelection();
                                              if (sel && sel.toString().trim().length > 0) return;
                                              e.stopPropagation();
                                              setAutoScrollPaused(false);
                                              tts.jumpToSentence(
                                                sentence.sentenceIndexInPage,
                                                true
                                              );
                                            }
                                      }
                                      onKeyDown={
                                        isOverlaySnapshot
                                          ? undefined
                                          : (e) => {
                                              if (e.key === 'Enter' || e.key === ' ') {
                                                e.preventDefault();
                                                e.stopPropagation();
                                                setAutoScrollPaused(false);
                                                tts.jumpToSentence(
                                                  sentence.sentenceIndexInPage,
                                                  true
                                                );
                                              }
                                            }
                                      }
                                      className={`rv-karaoke-sentence cursor-pointer ${
                                        isActive ? 'rv-karaoke-active' : ''
                                      }`}
                                    >
                                      {renderSafeSentenceText(displayText)}
                                    </span>
                                    {sIdx < block.sentences.length - 1 ? ' ' : ''}
                                  </span>
                                );
                              });

                            const resolveCaptionForChip = (captionId: string): DetectedFigureCaption | null =>
                              pageCaptions.find((c) => c.id === captionId) ??
                              captionById.get(captionId) ??
                              null;

                            const renderFigureChips = () => {
                              if (isOverlaySnapshot) return null;
                              const chipCaps: DetectedFigureCaption[] = [];
                              const seenCapIds = new Set<string>();

                              if (block.captionId) {
                                const c = resolveCaptionForChip(block.captionId);
                                if (c && !seenCapIds.has(c.id)) {
                                  seenCapIds.add(c.id);
                                  chipCaps.push(c);
                                }
                              }
                              if (block.mentions && block.mentions.length > 0) {
                                for (const m of block.mentions) {
                                  const c = resolveCaptionForChip(m.captionId);
                                  if (c && !seenCapIds.has(c.id)) {
                                    seenCapIds.add(c.id);
                                    chipCaps.push(c);
                                  }
                                }
                              }

                              if (chipCaps.length === 0) return null;
                              return (
                                <div className="font-sans flex flex-wrap items-center gap-1.5 mt-2">
                                  {chipCaps.map((cap) => (
                                    <button
                                      key={cap.id}
                                      type="button"
                                      data-testid={`figure-chip-${cap.id}`}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        void handleOpenFigureCaption(cap);
                                      }}
                                      className="inline-flex items-center gap-1.5 min-h-[32px] px-2.5 rounded-lg border border-rv-accent/30 bg-rv-accent/10 hover:bg-rv-accent/18 text-rv-accent text-[11px] font-semibold transition-colors cursor-pointer"
                                    >
                                      {cap.kind === 'table' ? (
                                        <Table2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                      ) : (
                                        <ImageIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                      )}
                                      <span>Ver {cap.label}</span>
                                      {!canInlineFigures && <PlusBadge />}
                                    </button>
                                  ))}
                                </div>
                              );
                            };

                            if (block.excludedFromTts) {
                              const tableCap = block.captionId
                                ? resolveCaptionForChip(block.captionId)
                                : pageCaptions.find((c) => c.kind === 'table') ?? null;
                              return (
                                <div
                                  key={`${pageNum}-tbl-${block.blockIndex}`}
                                  className="font-sans rounded-xl border border-black/10 bg-black/[0.03] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#475569]"
                                >
                                  <span className="inline-flex items-center gap-1.5">
                                    <Table2 className="w-3.5 h-3.5 text-rv-accent shrink-0" aria-hidden="true" />
                                    <span>Tabela omitida na narração para manter a leitura fluida</span>
                                  </span>
                                  {!isOverlaySnapshot && tableCap && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        void handleOpenFigureCaption(tableCap);
                                      }}
                                      className="inline-flex items-center gap-1.5 min-h-[30px] px-2.5 rounded-lg bg-rv-accent text-rv-accent-contrast text-[11px] font-semibold cursor-pointer"
                                    >
                                      <span>Ver {tableCap.label}</span>
                                      {!canInlineFigures && <PlusBadge />}
                                    </button>
                                  )}
                                </div>
                              );
                            }

                            if (block.type === 'heading') {
                              return (
                                <h2
                                  key={`${pageNum}-h-${block.blockIndex}`}
                                  className="font-semibold text-rv-text tracking-tight pt-3"
                                  style={{
                                    fontSize: `${Math.round(preferences.reflowFontSize * 1.32)}px`,
                                    lineHeight: 1.35,
                                  }}
                                >
                                  {renderSentences()}
                                </h2>
                              );
                            }
                            if (block.type === 'list-item') {
                              return (
                                <div key={`${pageNum}-li-${block.blockIndex}`}>
                                  <p className="text-rv-text pl-4">{renderSentences()}</p>
                                  {renderFigureChips()}
                                </div>
                              );
                            }
                            return (
                              <div key={`${pageNum}-p-${block.blockIndex}`}>
                                <p
                                  className={
                                    block.structuredType === 'caption'
                                      ? 'text-[0.9em] text-[#475569] italic'
                                      : 'text-rv-text'
                                  }
                                >
                                  {renderSentences()}
                                </p>
                                {renderFigureChips()}
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="font-sans rounded-2xl border border-rv-border bg-rv-surface p-6 text-center space-y-3">
                          <p className="text-sm font-medium text-rv-text">
                            Nenhum texto extraível encontrado nesta página ({pageNum}).
                          </p>
                          <p className="text-xs text-rv-muted">
                            Esta página pode conter apenas ilustrações, capa gráfica ou
                            digitalização.
                          </p>
                          {!isOverlaySnapshot && (
                            <button
                              type="button"
                              onClick={() => handleSwitchMode('original')}
                              className="min-h-[44px] px-4 rounded-xl bg-rv-accent text-rv-accent-contrast text-xs font-semibold cursor-pointer"
                            >
                              Ver no modo PDF Original
                            </button>
                          )}
                        </div>
                      )}
                    </article>
                  </div>
                );
              }}
            />
          )}

            {/* Selection Floating Menu for Reflow Mode (Modo PDF has its dedicated Copy / Highlight / Note toolbar) */}
            {mode === 'reflow' && (
              <SelectionTranslateMenu
                containerRef={stageRef}
                bookId={book.id}
                pdfHash={pdfHash}
                currentPage={currentPage}
                sourceLang={effectiveSourceLang}
                targetLang={targetLang}
                resetKey={`${mode}:${currentPage}`}
                onSpeakSelection={tts.speakSnippet}
                onSaveToGlossary={handleSaveGlossaryEntry}
              />
            )}
          </main>

          {/* Discreet vertical boundary indicator pill while pulling/scrolling past page edge */}
          <PageEdgeIndicator indicator={edgeIndicator} />

          {/* Floating Page Switcher: EXCLUSIVELY visible in PDF Original mode (Modo Leitura stays 100% clean) */}
          {mode === 'original' && (
            <FloatingPageSwitcher
              currentPage={currentPage}
              totalPages={totalPages}
              focusMode={focusMode}
              hidden={loadingDoc || Boolean(docError)}
              elevatedAboveNotice={Boolean(tts.statusNotice) || tts.isTranslatingCurrent}
              showFirstOpenTip={showPageSwitcherTip && !loadingDoc && !docError && !tutorialOpen}
              onDismissFirstOpenTip={handleDismissPageSwitcherTip}
              onJumpToPage={(target) => goToPage(target, { source: 'button' })}
              onPopoverOpenChange={setPageJumpOpen}
            />
          )}
        </div>

        {/* Synchronized Translation Panel in PDF Original Mode (Side-by-side on Desktop/Tablet Landscape) */}
        {!focusMode && mode === 'original' && pdfTranslationPanelOpen && (
          <PdfTranslationPanel
            variant="desktop-split"
            currentPage={currentPage}
            sourceLang={effectiveSourceLang}
            targetLang={targetLang}
            viewMode={translationViewMode === 'original' ? 'translated' : translationViewMode}
            sentences={sentences}
            translationsByIndex={currentPageTranslations}
            activeSentenceIndex={tts.currentSentenceIndex}
            isPlaying={tts.isPlaying}
            isTranslating={isTranslatingPage}
            copied={copiedTranslatedPage}
            onChangeViewMode={(next) => setTranslationViewMode(next)}
            onTranslatePage={() => void handleTranslateCurrentPage()}
            onSentenceClick={(idx) => tts.jumpToSentence(idx, true)}
            onCopy={() => void handleCopyTranslatedPage()}
            onClose={() => setPdfTranslationPanelOpen(false)}
          />
        )}
      </div>

      {/* Synchronized Mobile Retractable Bottom Drawer in PDF Original Mode */}
      {!focusMode && mode === 'original' && pdfTranslationPanelOpen && (
        <PdfTranslationPanel
          variant="mobile-drawer"
          currentPage={currentPage}
          sourceLang={effectiveSourceLang}
          targetLang={targetLang}
          viewMode={translationViewMode === 'original' ? 'translated' : translationViewMode}
          sentences={sentences}
          translationsByIndex={currentPageTranslations}
          activeSentenceIndex={tts.currentSentenceIndex}
          isPlaying={tts.isPlaying}
          isTranslating={isTranslatingPage}
          copied={copiedTranslatedPage}
          onChangeViewMode={(next) => setTranslationViewMode(next)}
          onTranslatePage={() => void handleTranslateCurrentPage()}
          onSentenceClick={(idx) => tts.jumpToSentence(idx, true)}
          onCopy={() => void handleCopyTranslatedPage()}
          onClose={() => setPdfTranslationPanelOpen(false)}
        />
      )}

      {/* Adaptive Smart Audio Player Dock — glides smoothly away in Focus Mode */}
      <div
        aria-hidden={focusMode}
        className={`fixed bottom-0 inset-x-0 z-30 transition-[transform,opacity] duration-200 ease-out ${
          focusMode
            ? 'translate-y-full opacity-0 pointer-events-none'
            : 'translate-y-0 opacity-100'
        }`}
      >
        <TtsPlayerBar
          book={book}
          theme={preferences.theme}
          currentPage={currentPage}
          totalPages={totalPages}
          onPrevPage={() => goToPage(currentPage - 1)}
          onNextPage={() => goToPage(currentPage + 1)}
          onOpenVoiceSettings={onOpenSettings}
        />
      </div>

      {/* Dedicated Translation Sheet (button "Traduzir" or shortcut T) */}
      <TranslationControlsSheet
        open={translationSheetOpen}
        onClose={() => setTranslationSheetOpen(false)}
        detectedLanguage={detectedLanguage}
        languageOverride={languageOverride}
        detectionMethod={detectionMethod}
        effectiveSourceLang={effectiveSourceLang}
        targetLang={targetLang}
        viewMode={translationViewMode}
        hasPageTranslation={hasCurrentPageTranslation}
        translatedPagesCount={translatedPagesCount}
        totalPages={totalPages}
        currentPage={currentPage}
        isTranslatingPage={isTranslatingPage}
        fullDocProgress={fullDocProgress}
        copiedPage={copiedTranslatedPage}
        glossaryCount={glossaryEntries.length}
        onOverrideSourceLang={handleOverrideSourceLang}
        onChangeTargetLang={handleChangeTargetLang}
        onChangeViewMode={(nextMode) => {
          setTranslationViewMode(nextMode);
          if (mode === 'original') {
            setPdfTranslationPanelOpen(nextMode !== 'original');
          }
        }}
        onTranslateCurrentPage={() => void handleTranslateCurrentPage()}
        onTranslateFullDocument={() => void handleTranslateFullDocument()}
        onCancelFullDocument={handleCancelFullDocument}
        onCopyTranslatedPage={() => void handleCopyTranslatedPage()}
        onOpenGlossary={() => {
          if (!canCustomDictionary) {
            requestUpgrade('custom_dictionary');
            return;
          }
          setGlossaryOpen(true);
        }}
        onOpenTranslationSettings={onOpenSettings}
      />

      {/* Document Glossary & Notes Sheet */}
      <GlossarySheet
        open={glossaryOpen}
        onClose={() => setGlossaryOpen(false)}
        bookTitle={book.title}
        entries={glossaryEntries}
        onJumpToPage={goToPage}
        onSpeakText={tts.speakSnippet}
        onDeleteEntry={(id) => void handleDeleteGlossaryEntry(id)}
      />

      {/* PDF Light-Yellow Highlights & Clickable Notes Modals */}
      <PdfAnnotationViewer
        annotation={viewingAnnotation?.annotation ?? null}
        anchor={viewingAnnotation?.anchor ?? null}
        onClose={() => setViewingAnnotation(null)}
        onEditNote={(ann) => {
          setViewingAnnotation(null);
          setNoteComposer({ annotation: ann, isEditing: ann.note.trim().length > 0 });
        }}
        onCopyExcerpt={(text) => void handleCopyPdfText(text)}
        onDelete={(id) => void handleDeletePdfAnnotation(id)}
      />

      <PdfNoteComposerModal
        open={noteComposer !== null}
        isEditing={noteComposer?.isEditing ?? false}
        excerpt={noteComposer?.annotation.selectedText ?? ''}
        initialNote={noteComposer?.annotation.note ?? ''}
        onCancel={() => setNoteComposer(null)}
        onSave={(noteText) => void handleSaveAnnotationNote(noteText)}
      />

      <PdfNotesPanel
        open={notesPanelOpen}
        annotations={annotations}
        onClose={() => setNotesPanelOpen(false)}
        onJumpToAnnotation={handleJumpToAnnotation}
        onEditAnnotation={(ann) => {
          setNotesPanelOpen(false);
          setNoteComposer({ annotation: ann, isEditing: ann.note.trim().length > 0 });
        }}
        onDeleteAnnotation={(id) => void handleDeletePdfAnnotation(id)}
      />

      {/* Mobile Bottom Sheet: Reading Controls */}
      <BottomSheet
        open={mobileControlsOpen}
        onClose={() => setMobileControlsOpen(false)}
        title="Ajustes de leitura"
        subtitle="Tema, modo de visualização e tipografia"
      >
        {renderAppearanceControls()}
      </BottomSheet>

      {/* Mobile Bottom Sheet: Page Picker */}
      <BottomSheet
        open={mobilePagesOpen}
        onClose={() => setMobilePagesOpen(false)}
        title="Páginas do documento"
      >
        {renderPagesList()}
      </BottomSheet>

      {/* v2.0 Quick Section Index Sheet */}
      <SectionIndexSheet
        open={sectionsOpen}
        onClose={() => setSectionsOpen(false)}
        sections={discoveredSections}
        currentPage={currentPage}
        onSelectSection={(sec) => {
          goToPage(sec.pageNumber, { source: 'button' });
        }}
      />

      {/* v2.0 On-Demand Visual Figure & Table Viewer Modal */}
      <FigureViewerModal
        open={figureViewer.open}
        loading={figureViewer.loading}
        error={figureViewer.error}
        caption={figureViewer.caption}
        imageUri={figureViewer.imageUri}
        fromCache={figureViewer.fromCache}
        onClose={() =>
          setFigureViewer((prev) => ({
            ...prev,
            open: false,
          }))
        }
      />

      {/* AppSec External HTTPS Link Confirmation Modal */}
      <BottomSheet
        open={pendingLinkCheck !== null}
        onClose={() => setPendingLinkCheck(null)}
        title={
          pendingLinkCheck?.result.valid
            ? 'Confirmar abertura de link externo'
            : 'Link bloqueado por segurança'
        }
        maxWidthClass="md:max-w-md"
      >
        {pendingLinkCheck && (
          <div className="space-y-4">
            {pendingLinkCheck.result.valid ? (
              <>
                <p className="text-sm text-rv-muted leading-relaxed">
                  Você clicou em um link dentro do PDF. Confirme se deseja abrir o endereço seguro
                  abaixo em uma nova aba:
                </p>
                <div className="p-3.5 rounded-xl bg-rv-surface border border-rv-border space-y-1">
                  <p className="text-xs font-semibold text-rv-accent">
                    {pendingLinkCheck.result.hostname}
                  </p>
                  <p className="text-xs text-rv-text break-all font-mono">
                    {pendingLinkCheck.result.href}
                  </p>
                </div>
                <div className="flex items-center justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setPendingLinkCheck(null)}
                    className="min-h-[44px] px-4 rounded-xl border border-rv-border bg-rv-surface text-sm font-medium text-rv-text hover:bg-rv-hover cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <a
                    href={pendingLinkCheck.result.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setPendingLinkCheck(null)}
                    className="inline-flex items-center gap-2 min-h-[44px] px-5 rounded-xl bg-rv-accent hover:bg-rv-accent-hover text-rv-accent-contrast text-sm font-semibold"
                  >
                    <span>Abrir site seguro</span>
                    <ExternalLink className="w-4 h-4" aria-hidden="true" />
                  </a>
                </div>
              </>
            ) : (
              <>
                <div className="flex items-start gap-3 p-3.5 rounded-xl bg-rv-danger-soft border border-rv-danger/30 text-rv-danger text-sm">
                  <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
                  <p>{pendingLinkCheck.result.reason}</p>
                </div>
                <p className="text-xs text-rv-muted break-all font-mono">
                  Destino original: {pendingLinkCheck.rawUrl}
                </p>
                <div className="flex justify-end pt-1">
                  <button
                    type="button"
                    onClick={() => setPendingLinkCheck(null)}
                    className="min-h-[44px] px-5 rounded-xl bg-rv-surface border border-rv-border text-sm font-medium text-rv-text cursor-pointer"
                  >
                    Entendido
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </BottomSheet>
    </div>
  );
}
