import { Play, Pause, BookOpen, X } from 'lucide-react';
import { useTTS } from '../contexts/TTSContext';
import { useAppLicense } from '../contexts/LicenseContext';
import { PUBLIC_BOOK_SESSION_PREFIX } from './PublicBookReaderView';
import { sanitizeSafeImageSrc } from '../utils/security';
import type { BookRecord } from '../types/robvox';

interface FloatingMiniPlayerProps {
  book: BookRecord;
  currentPage: number;
  totalPages: number;
  onReturnToReader: () => void;
  onDismiss: () => void;
}

/**
 * Spotify/Speechify-style floating mini-player anchored above the mobile bottom bar
 * (or neatly floating at the bottom on tablet/desktop) whenever narration is active or paused.
 */
export function FloatingMiniPlayer({
  book,
  currentPage,
  totalPages,
  onReturnToReader,
  onDismiss,
}: FloatingMiniPlayerProps) {
  const tts = useTTS();
  const { canUse, requestUpgrade } = useAppLicense();
  const isBlockedPublicBook =
    book.id.startsWith(PUBLIC_BOOK_SESSION_PREFIX) && !canUse('public_library_tts');

  const handleTogglePlayPause = () => {
    if (!tts.isPlaying && isBlockedPublicBook) {
      requestUpgrade('public_library_tts');
      return;
    }
    tts.togglePlayPause();
  };

  const progressPct =
    totalPages > 0 ? Math.min(100, Math.max(4, Math.round((currentPage / totalPages) * 100))) : 0;

  return (
    <div
      data-testid="floating-mini-player"
      className="fixed z-40 left-[calc(0.75rem+env(safe-area-inset-left))] right-[calc(0.75rem+env(safe-area-inset-right))] bottom-[calc(4.65rem+env(safe-area-inset-bottom))] md:left-[calc(108px+env(safe-area-inset-left))] md:right-[calc(1.5rem+env(safe-area-inset-right))] md:bottom-[max(1.25rem,env(safe-area-inset-bottom))] pointer-events-none flex justify-center select-none"
    >
      <div className="pointer-events-auto w-full max-w-xl rounded-2xl bg-rv-elevated/95 backdrop-blur-xl border border-rv-border rv-float-shadow overflow-hidden rv-animate-toast">
        <div className="flex items-center gap-3 px-3 py-2.5">
          {/* Tap cover/title area to jump straight back to Reader */}
          <button
            type="button"
            onClick={onReturnToReader}
            aria-label={`Voltar à leitura de ${book.title}`}
            data-testid="mini-player-open-reader"
            className="flex items-center gap-3 flex-1 min-w-0 text-left active:scale-[0.99] transition-transform cursor-pointer"
          >
            <div className="w-9 h-12 rounded-lg overflow-hidden border border-rv-border/80 bg-rv-surface shrink-0">
              {sanitizeSafeImageSrc(book.coverDataUrl) ? (
                <img
                  src={sanitizeSafeImageSrc(book.coverDataUrl)!}
                  alt={`Capa de ${book.title}`}
                  draggable={false}
                  onContextMenu={(e) => e.preventDefault()}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover object-top select-none"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-rv-accent">
                  <BookOpen className="w-4 h-4" aria-hidden="true" />
                </div>
              )}
            </div>

            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-rv-text truncate leading-tight">
                {book.title}
              </p>
              <p className="text-xs text-rv-muted truncate mt-0.5 tabular-nums">
                <span className={tts.isPlaying ? 'text-rv-accent font-medium' : ''}>
                  {tts.isPlaying ? 'Ouvindo agora' : 'Pausado'}
                </span>
                <span aria-hidden="true"> · </span>
                Página {currentPage} de {totalPages}
              </p>
            </div>
          </button>

          {/* Direct Play/Pause & Dismiss */}
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={handleTogglePlayPause}
              aria-label={tts.isPlaying ? 'Pausar narração' : 'Continuar ouvindo'}
              data-testid="mini-player-play-pause"
              className="w-11 h-11 rounded-full rv-brand-cta flex items-center justify-center active:scale-95 transition-transform cursor-pointer"
            >
              {tts.isPlaying ? (
                <Pause className="w-4 h-4 fill-current" aria-hidden="true" />
              ) : (
                <Play className="w-4 h-4 fill-current translate-x-[1px]" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                tts.stop();
                onDismiss();
              }}
              aria-label="Fechar mini-player"
              className="w-9 h-9 rounded-full text-rv-muted hover:text-rv-text hover:bg-rv-surface flex items-center justify-center active:scale-95 transition-transform cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Thin reading progress bar along the bottom edge */}
        <div className="h-[3px] w-full bg-rv-surface overflow-hidden">
          <div
            className="h-full rv-brand-progress transition-[width] duration-300"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>
    </div>
  );
}
