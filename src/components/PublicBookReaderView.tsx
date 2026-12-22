/**
 * RobVox — Offline Public-Domain Book Reader & Neural TTS Player
 *
 * Reads books privately saved in IndexedDB from the "Biblioteca" tab and binds
 * directly into the app's existing `useTTS()` engine (Hugging Face ONNX neural voices,
 * Piper offline packs, Web Speech fallback, speed control, karaoke highlight, and
 * MediaSession lock-screen controls).
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Headphones,
  Info,
  Loader2,
  Lock,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Settings,
  SkipBack,
  SkipForward,
  Sparkles,
  Square,
  Volume2,
} from 'lucide-react';
import { BackNavButton } from './BackNavButton';
import { LibraryLegalModal } from './LibraryLegalModal';
import { PublicBookDetailsModal } from './PublicBookDetailsModal';
import { PlusBadge } from './FeatureUpgradeModal';
import { useAppLicense } from '../contexts/LicenseContext';
import { useTTS, type ActiveNarrationSession } from '../contexts/TTSContext';
import { useHistoryBackClose } from '../hooks/useHistoryBackClose';
import { useKeepScreenAwake } from '../hooks/useKeepScreenAwake';
import { useImmersiveReader } from '../hooks/useImmersiveReader';
import {
  buildPageNarrationUnits,
  formatRemainingTimePt,
  type BlockWithSentences,
  type NarrationSentence,
} from '../utils/sentenceSplitter';
import { getPublicSourceDisplayLabel } from '../utils/publicLibraryLabels';
import type { ReflowBlock } from '../utils/textReflow';
import {
  updatePublicBookProgress,
  type DownloadedPublicBook,
} from '../services/publicLibraryStorage';
import type { BookRecord, UserPreferences } from '../types/robvox';
import type { ToastMessage } from './ToastHost';

interface PublicBookReaderViewProps {
  book: DownloadedPublicBook;
  autoStartNarration?: boolean;
  preferences: UserPreferences;
  onBack: () => void;
  onBookUpdated: (updated: DownloadedPublicBook) => void;
  onOpenSettings: () => void;
  onShowToast: (type: ToastMessage['type'], message: string) => void;
}

const SPEED_STEPS = [0.85, 1.0, 1.15, 1.3, 1.5, 1.75, 2.0];

export const PUBLIC_BOOK_SESSION_PREFIX = 'public-book:';

export function getPublicBookSessionId(publicBookId: string): string {
  return `${PUBLIC_BOOK_SESSION_PREFIX}${publicBookId}`;
}

function classifyParagraphBlock(text: string): ReflowBlock['type'] {
  const trimmed = text.trim();
  if (
    trimmed.length <= 72 &&
    (/^(?:cap[íi]tulo|parte|livro|ato|cena|pr[óo]logo|ep[íi]logo|pref[áa]cio|introdu[çc][ãa]o)\b/i.test(
      trimmed
    ) ||
      /^[IVXLCDM]+\.?$/.test(trimmed) ||
      (trimmed === trimmed.toUpperCase() && /[A-ZÀ-Ö]/.test(trimmed)))
  ) {
    return 'heading';
  }
  return 'paragraph';
}

function buildBlocksForPage(paragraphs: string[]): ReflowBlock[] {
  return paragraphs.map((text) => ({
    type: classifyParagraphBlock(text),
    text,
  }));
}

function buildSyntheticBookRecord(book: DownloadedPublicBook): BookRecord {
  const totalPages = Math.max(1, book.pages.length);
  return {
    id: getPublicBookSessionId(book.id),
    title: book.title,
    originalFileName: `${book.id}.txt`,
    fileSizeBytes: book.cleanText.length,
    totalPages,
    currentPage: Math.max(1, Math.min(totalPages, book.currentPage || 1)),
    currentSentenceIndex: Math.max(0, book.currentSentenceIndex || 0),
    progressPercent: book.progressPercent || 0,
    coverDataUrl: book.coverUrl,
    folder: getPublicSourceDisplayLabel(book.source),
    tags: [book.category, getPublicSourceDisplayLabel(book.source)],
    isFavorite: false,
    addedAt: book.downloadedAt,
    lastReadAt: book.lastReadAt || book.downloadedAt,
    hasTextLayer: true,
    pdfHash: `public-library-${book.id}`,
    detectedLanguage: 'pt-BR',
  };
}

export function PublicBookReaderView({
  book,
  autoStartNarration = false,
  preferences,
  onBack,
  onBookUpdated,
  onOpenSettings,
  onShowToast,
}: PublicBookReaderViewProps) {
  const tts = useTTS();
  const { canUse, requestUpgrade } = useAppLicense();
  const canUsePublicLibraryTts = canUse('public_library_tts');
  const totalPages = Math.max(1, book.pages.length);
  const [currentPage, setCurrentPage] = useState<number>(() =>
    Math.max(1, Math.min(totalPages, book.currentPage || 1))
  );
  const [resumeSentenceIdx, setResumeSentenceIdx] = useState<number>(() =>
    Math.max(0, book.currentSentenceIndex || 0)
  );
  const [fontScale, setFontScale] = useState<number>(
    preferences.reflowFontSize >= 20 ? 1.15 : preferences.reflowFontSize <= 15 ? 0.92 : 1.0
  );
  const [immersiveMode, setImmersiveMode] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [legalOpen, setLegalOpen] = useState(false);
  const collectionLabel = getPublicSourceDisplayLabel(book.source);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const pendingAutoPlayPageRef = useRef<boolean>(false);
  const autoStartHandledRef = useRef<boolean>(false);
  const bookRef = useRef(book);
  bookRef.current = book;

  const handleExitImmersiveMode = useCallback(() => {
    setImmersiveMode(false);
  }, []);

  useKeepScreenAwake(preferences.keepScreenAwake, 'public-book-reader');
  useImmersiveReader(immersiveMode, handleExitImmersiveMode);
  useHistoryBackClose(true, onBack, 'public-book-reader');

  const sessionBookId = getPublicBookSessionId(book.id);
  const isCurrentTtsSession = canUsePublicLibraryTts && tts.sessionBook?.id === sessionBookId;

  const pageData = useMemo((): {
    blocksWithSentences: BlockWithSentences[];
    sentences: NarrationSentence[];
  } => {
    const paragraphs = book.pages[currentPage - 1] ?? [];
    return buildPageNarrationUnits(currentPage, buildBlocksForPage(paragraphs));
  }, [book.pages, currentPage]);

  const nextPageSentences = useMemo((): NarrationSentence[] | undefined => {
    if (currentPage >= totalPages) return undefined;
    const nextParas = book.pages[currentPage] ?? [];
    if (nextParas.length === 0) return undefined;
    return buildPageNarrationUnits(currentPage + 1, buildBlocksForPage(nextParas)).sentences;
  }, [book.pages, currentPage, totalPages]);

  const persistProgress = useCallback(
    (page: number, sentenceIndex: number) => {
      const safePage = Math.max(1, Math.min(totalPages, page));
      const progressPercent =
        totalPages <= 1
          ? Math.min(
              100,
              Math.round(
                ((sentenceIndex + 1) / Math.max(1, pageData.sentences.length)) * 100
              )
            )
          : Math.min(100, Math.round((safePage / totalPages) * 100));

      void updatePublicBookProgress(bookRef.current.id, {
        currentPage: safePage,
        currentSentenceIndex: sentenceIndex,
        progressPercent,
      }).then((updated) => {
        if (updated) {
          onBookUpdated(updated);
        }
      });
    },
    [onBookUpdated, pageData.sentences.length, totalPages]
  );

  const handleRequestPageTurn = useCallback(
    (nextPage: number, source?: 'tts-auto') => {
      const clamped = Math.max(1, Math.min(totalPages, nextPage));
      if (clamped === currentPage) return;
      if (source === 'tts-auto') {
        pendingAutoPlayPageRef.current = true;
      }
      setCurrentPage(clamped);
      setResumeSentenceIdx(0);
      persistProgress(clamped, 0);
      if (scrollContainerRef.current) {
        scrollContainerRef.current.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },
    [currentPage, persistProgress, totalPages]
  );

  const syntheticBookRecord = useMemo(
    () => ({
      ...buildSyntheticBookRecord(book),
      currentPage,
      currentSentenceIndex: resumeSentenceIdx,
    }),
    [book, currentPage, resumeSentenceIdx]
  );

  // Bind current page to global TTSContext ONLY when Plus Public Library narration is active
  useEffect(() => {
    if (!canUsePublicLibraryTts) return;

    const session: ActiveNarrationSession = {
      book: syntheticBookRecord,
      pdfHash: `public-library-${book.id}`,
      documentLanguage: 'pt-BR',
      currentPage,
      totalPages,
      sentences: pageData.sentences,
      nextPageSentences,
      onRequestPageTurn: handleRequestPageTurn,
      onPersistPosition: (page, sentenceIdx) => {
        setResumeSentenceIdx(sentenceIdx);
        persistProgress(page, sentenceIdx);
      },
    };

    tts.bindSession(session);
  }, [
    book.id,
    canUsePublicLibraryTts,
    currentPage,
    handleRequestPageTurn,
    nextPageSentences,
    pageData.sentences,
    persistProgress,
    syntheticBookRecord,
    totalPages,
    tts.bindSession,
  ]);

  // Auto-continue narration seamlessly after TTS auto-turns the page (Plus only)
  useEffect(() => {
    if (!canUsePublicLibraryTts) return;
    if (!pendingAutoPlayPageRef.current) return;
    if (pageData.sentences.length === 0) return;
    pendingAutoPlayPageRef.current = false;
    const timer = window.setTimeout(() => {
      tts.play(0);
    }, 80);
    return () => window.clearTimeout(timer);
  }, [canUsePublicLibraryTts, currentPage, pageData.sentences.length, tts.play]);

  // Optional autoStartNarration when user clicked "Ouvir Offline" (Plus only)
  useEffect(() => {
    if (!canUsePublicLibraryTts) return;
    if (!autoStartNarration || autoStartHandledRef.current) return;
    if (pageData.sentences.length === 0) return;
    autoStartHandledRef.current = true;
    const startIdx = Math.min(
      Math.max(0, resumeSentenceIdx),
      Math.max(0, pageData.sentences.length - 1)
    );
    const timer = window.setTimeout(() => {
      tts.play(startIdx);
    }, 160);
    return () => window.clearTimeout(timer);
  }, [autoStartNarration, canUsePublicLibraryTts, pageData.sentences.length, resumeSentenceIdx, tts.play]);

  // Smoothly scroll the currently spoken sentence into view
  const activeSentenceIdx = isCurrentTtsSession ? tts.currentSentenceIndex : resumeSentenceIdx;
  useEffect(() => {
    if (!isCurrentTtsSession || !tts.isPlaying) return;
    const el = document.querySelector<HTMLElement>(
      `[data-public-sentence="${currentPage}-${activeSentenceIdx}"]`
    );
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeSentenceIdx, currentPage, isCurrentTtsSession, tts.isPlaying]);

  const handleCycleRate = () => {
    if (!canUsePublicLibraryTts) {
      requestUpgrade('public_library_tts');
      return;
    }
    const idx = SPEED_STEPS.findIndex((s) => Math.abs(s - tts.rate) < 0.06);
    const nextRate = SPEED_STEPS[(idx + 1) % SPEED_STEPS.length];
    tts.setRate(nextRate);
    onShowToast('info', `Velocidade de narração: ${nextRate.toFixed(2).replace(/\.00$/, '.0')}x`);
  };

  const handleTogglePlay = () => {
    if (!canUsePublicLibraryTts) {
      requestUpgrade('public_library_tts');
      return;
    }
    if (isCurrentTtsSession && tts.isPlaying) {
      tts.pause();
      return;
    }
    const startIdx = Math.min(
      Math.max(0, activeSentenceIdx),
      Math.max(0, pageData.sentences.length - 1)
    );
    tts.play(startIdx);
  };

  const handleSentenceActivate = (sentenceIndexInPage: number) => {
    if (!canUsePublicLibraryTts) {
      requestUpgrade('public_library_tts');
      return;
    }
    setResumeSentenceIdx(sentenceIndexInPage);
    tts.jumpToSentence(sentenceIndexInPage, true);
  };

  const progressPercent = Math.min(100, Math.round((currentPage / totalPages) * 100));

  return (
    <div
      data-testid="public-book-reader"
      data-immersive-mode={immersiveMode ? 'true' : 'false'}
      className="h-full w-full flex flex-col bg-rv-bg text-rv-text overflow-hidden relative"
    >
      {/* Floating Exit Immersive Mode Button (respects safe-area insets) */}
      {immersiveMode && (
        <button
          type="button"
          onClick={() => setImmersiveMode(false)}
          aria-label="Sair do modo imersivo"
          data-testid="public-reader-exit-immersive-btn"
          className="fixed top-[calc(1rem+env(safe-area-inset-top))] right-[calc(1rem+env(safe-area-inset-right))] z-40 min-h-[44px] px-3.5 rounded-xl bg-rv-elevated/92 backdrop-blur-md border border-rv-border text-xs font-semibold text-rv-text shadow-lg inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Minimize2 className="w-4 h-4 text-rv-accent" aria-hidden="true" />
          <span>Mostrar barras</span>
        </button>
      )}

      {/* Clean Editorial Header (hidden smoothly in immersive reading mode) */}
      {!immersiveMode && (
        <header className="shrink-0 border-b border-rv-border bg-rv-elevated/95 backdrop-blur-md px-3 sm:px-6 pt-[max(0.65rem,env(safe-area-inset-top))] pb-2.5 z-20">
          <div className="max-w-4xl mx-auto flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <BackNavButton
                onClick={onBack}
                label="Biblioteca"
                ariaLabel="Voltar para a Biblioteca"
                testId="public-reader-back-btn"
              />
              <div className="min-w-0">
                <h1 className="text-sm sm:text-base font-bold text-rv-text truncate leading-tight">
                  {book.title}
                </h1>
                <p className="text-[11px] sm:text-xs text-rv-muted truncate">
                  {book.author} · {collectionLabel} · Offline
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setImmersiveMode(true)}
                aria-label="Modo tela cheia imersivo"
                title="Tela cheia"
                data-testid="public-reader-fullscreen-btn"
                className="w-10 h-10 rounded-xl border border-rv-border bg-rv-surface hover:bg-rv-hover text-rv-muted hover:text-rv-text flex items-center justify-center transition-colors cursor-pointer"
              >
                <Maximize2 className="w-4 h-4" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => setDetailsOpen(true)}
                aria-label="Detalhes da obra e origem da edição"
                title="Detalhes da obra"
                data-testid="public-reader-info-btn"
                className="w-10 h-10 rounded-xl border border-rv-border bg-rv-surface hover:bg-rv-hover text-rv-muted hover:text-rv-text flex items-center justify-center transition-colors cursor-pointer"
              >
                <Info className="w-4 h-4" aria-hidden="true" />
              </button>

              {/* Font size quick adjust */}
              <div className="hidden sm:flex items-center rounded-xl border border-rv-border bg-rv-surface overflow-hidden">
                <button
                  type="button"
                  onClick={() => setFontScale((s) => Math.max(0.85, Number((s - 0.1).toFixed(2))))}
                  aria-label="Diminuir fonte"
                  className="px-2.5 h-9 text-xs font-semibold text-rv-muted hover:text-rv-text hover:bg-rv-hover transition-colors cursor-pointer"
                >
                  A-
                </button>
                <button
                  type="button"
                  onClick={() => setFontScale((s) => Math.min(1.4, Number((s + 0.1).toFixed(2))))}
                  aria-label="Aumentar fonte"
                  className="px-2.5 h-9 text-xs font-semibold text-rv-muted hover:text-rv-text hover:bg-rv-hover border-l border-rv-border transition-colors cursor-pointer"
                >
                  A+
                </button>
              </div>

              <button
                type="button"
                onClick={onOpenSettings}
                aria-label="Gerenciar vozes e ajustes"
                title="Gerenciar vozes e ajustes"
                data-testid="public-reader-voices-btn"
                className="h-10 px-3 rounded-xl border border-rv-border bg-rv-surface hover:bg-rv-hover text-xs font-semibold text-rv-text inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Volume2 className="w-4 h-4 text-rv-accent shrink-0" aria-hidden="true" />
                <span className="hidden md:inline max-w-[140px] truncate">
                  {tts.activeVoiceShortLabel || 'Voz Neural'}
                </span>
                <Settings className="w-3.5 h-3.5 text-rv-muted shrink-0" aria-hidden="true" />
              </button>
            </div>
          </div>

          {/* Hairline reading progress track */}
          <div className="max-w-4xl mx-auto mt-2.5 h-1 rounded-full bg-rv-surface overflow-hidden">
            <div
              className="h-full bg-rv-accent transition-[width] duration-300"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
        </header>
      )}

      {/* Scrollable Editorial Reading Canvas */}
      <main
        ref={scrollContainerRef}
        className={`flex-1 min-h-0 overflow-y-auto overscroll-y-contain px-4 sm:px-8 ${
          immersiveMode
            ? 'pt-[max(3.5rem,env(safe-area-inset-top))] pb-[max(2rem,env(safe-area-inset-bottom))]'
            : 'py-6 sm:py-10'
        }`}
      >
        <article
          className="max-w-2xl mx-auto space-y-5 font-reading"
          style={{
            fontSize: `${Math.round(18 * fontScale)}px`,
            lineHeight: 1.78,
          }}
        >
          {currentPage === 1 && (
            <div className="pb-6 mb-4 border-b border-rv-border">
              <p className="text-xs font-sans font-semibold text-rv-accent">
                {book.category} {book.year ? `· ${book.year}` : ''}
              </p>
              <h2 className="text-2xl sm:text-3xl font-bold text-rv-text mt-1.5 leading-snug">
                {book.title}
              </h2>
              <p className="text-sm font-sans text-rv-muted mt-1.5">
                {book.author} · {collectionLabel}
              </p>
            </div>
          )}

          {pageData.blocksWithSentences.map((block) => {
            const isHeading = block.type === 'heading';
            return (
              <div
                key={`b-${currentPage}-${block.blockIndex}`}
                className={
                  isHeading
                    ? 'pt-4 pb-1 text-lg sm:text-xl font-bold tracking-tight text-rv-text'
                    : 'text-rv-text/95'
                }
              >
                {block.sentences.map((sentence) => {
                  const isActive =
                    isCurrentTtsSession &&
                    (tts.isPlaying || tts.isBuffering || activeSentenceIdx === sentence.sentenceIndexInPage) &&
                    activeSentenceIdx === sentence.sentenceIndexInPage;

                  return (
                    <span
                      key={sentence.id}
                      data-public-sentence={`${currentPage}-${sentence.sentenceIndexInPage}`}
                      onClick={() => handleSentenceActivate(sentence.sentenceIndexInPage)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          handleSentenceActivate(sentence.sentenceIndexInPage);
                        }
                      }}
                      className={`rv-karaoke-sentence cursor-pointer rounded px-0.5 transition-colors hover:bg-rv-accent-soft/45 ${
                        isActive ? 'rv-karaoke-active bg-rv-accent-soft text-rv-text font-medium' : ''
                      }`}
                    >
                      {sentence.text}{' '}
                    </span>
                  );
                })}
              </div>
            );
          })}

          {/* Bottom Page Navigation Inline */}
          <div className="pt-8 pb-6 mt-8 border-t border-rv-border flex items-center justify-between gap-3 font-sans">
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => handleRequestPageTurn(currentPage - 1)}
              className="h-11 px-4 rounded-xl border border-rv-border bg-rv-surface hover:bg-rv-hover text-sm font-semibold text-rv-text inline-flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
              Anterior
            </button>
            <span className="text-xs font-medium text-rv-muted tabular-nums">
              Página {currentPage} de {totalPages}
            </span>
            <button
              type="button"
              disabled={currentPage >= totalPages}
              onClick={() => handleRequestPageTurn(currentPage + 1)}
              className="h-11 px-4 rounded-xl border border-rv-border bg-rv-surface hover:bg-rv-hover text-sm font-semibold text-rv-text inline-flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              Próxima
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </article>
      </main>

      {/* Integrated Neural TTS Control Dock (hidden in immersive mode) */}
      {!immersiveMode && (
        <footer
          data-testid="public-reader-player-dock"
          className="shrink-0 border-t border-rv-border bg-rv-elevated/95 backdrop-blur-xl pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] sm:px-6 pt-3 rv-audio-bar-safe z-20"
        >
          <div className="max-w-3xl mx-auto flex flex-col gap-2">
            {/* Voice & remaining time metadata */}
            <div className="flex items-center justify-between gap-2 text-[11px] text-rv-muted px-1">
              <span className="inline-flex items-center gap-1.5 truncate">
                {!canUsePublicLibraryTts ? (
                  <>
                    <Lock className="w-3.5 h-3.5 text-rv-accent shrink-0" aria-hidden="true" />
                    <span className="truncate font-medium text-rv-text/90">
                      Narração de acervos exclusiva do Plano Plus
                    </span>
                  </>
                ) : tts.activeEngine === 'neural-offline' ? (
                  <>
                    <Sparkles className="w-3.5 h-3.5 text-rv-accent shrink-0" aria-hidden="true" />
                    <span className="truncate font-medium text-rv-text/90">
                      {tts.activeVoiceLabel || 'Voz Neural RobVox'}
                    </span>
                  </>
                ) : (
                  <>
                    <Headphones className="w-3.5 h-3.5 text-rv-accent shrink-0" aria-hidden="true" />
                    <span className="truncate font-medium text-rv-text/90">
                      {tts.activeVoiceLabel || 'Voz Neural RobVox'}
                    </span>
                  </>
                )}
              </span>
              <span className="tabular-nums shrink-0">
                {isCurrentTtsSession && tts.remainingPageSeconds > 0
                  ? `~${formatRemainingTimePt(tts.remainingPageSeconds)} nesta página · ${progressPercent}%`
                  : `Pág. ${currentPage}/${totalPages} · ${progressPercent}%`}
              </span>
            </div>

            {/* Transport Controls */}
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleCycleRate}
                data-testid="public-reader-rate-btn"
                aria-label="Alterar velocidade de leitura"
                className="h-11 min-w-[56px] px-3 rounded-xl border border-rv-border bg-rv-surface hover:bg-rv-hover text-xs font-bold text-rv-text tabular-nums transition-colors cursor-pointer"
              >
                {tts.rate.toFixed(2).replace(/\.00$/, '.0')}x
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (!canUsePublicLibraryTts) {
                      requestUpgrade('public_library_tts');
                      return;
                    }
                    tts.previousSentence();
                  }}
                  aria-label="Frase anterior"
                  className="w-11 h-11 rounded-xl border border-rv-border bg-rv-surface hover:bg-rv-hover text-rv-text flex items-center justify-center transition-colors cursor-pointer"
                >
                  <SkipBack className="w-4 h-4" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={handleTogglePlay}
                  data-testid="public-reader-play-btn"
                  aria-label={
                    !canUsePublicLibraryTts
                      ? 'Narração da Biblioteca exclusiva do Plano Plus'
                      : isCurrentTtsSession && tts.isPlaying
                        ? 'Pausar narração'
                        : 'Ouvir com voz neural'
                  }
                  className="h-12 px-5 sm:px-6 rounded-2xl rv-brand-cta font-semibold text-sm inline-flex items-center justify-center gap-2 active:scale-95 transition-transform cursor-pointer"
                >
                  {!canUsePublicLibraryTts ? (
                    <>
                      <Play className="w-4 h-4 fill-current shrink-0" aria-hidden="true" />
                      <span>Ouvir</span>
                      <PlusBadge className="bg-black/20 border-white/25 text-white" />
                    </>
                  ) : isCurrentTtsSession && tts.isBuffering ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
                      <span>Carregando</span>
                    </>
                  ) : isCurrentTtsSession && tts.isPlaying ? (
                    <>
                      <Pause className="w-5 h-5" aria-hidden="true" />
                      <span>Pausar</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-5 h-5 fill-current" aria-hidden="true" />
                      <span>Ouvir</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (!canUsePublicLibraryTts) {
                      requestUpgrade('public_library_tts');
                      return;
                    }
                    tts.nextSentence();
                  }}
                  aria-label="Próxima frase"
                  className="w-11 h-11 rounded-xl border border-rv-border bg-rv-surface hover:bg-rv-hover text-rv-text flex items-center justify-center transition-colors cursor-pointer"
                >
                  <SkipForward className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => {
                  if (!canUsePublicLibraryTts) {
                    requestUpgrade('public_library_tts');
                    return;
                  }
                  tts.stop();
                }}
                aria-label="Parar narração"
                className="w-11 h-11 rounded-xl border border-rv-border bg-rv-surface hover:bg-rv-hover text-rv-muted hover:text-rv-text flex items-center justify-center transition-colors cursor-pointer"
              >
                <Square className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </footer>
      )}

      <PublicBookDetailsModal
        book={
          detailsOpen
            ? {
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
              }
            : null
        }
        canUseTts={canUsePublicLibraryTts}
        onClose={() => setDetailsOpen(false)}
        onOpenLegalModal={() => setLegalOpen(true)}
      />

      <LibraryLegalModal open={legalOpen} onClose={() => setLegalOpen(false)} />
    </div>
  );
}
