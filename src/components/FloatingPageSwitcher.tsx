import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, CornerDownLeft, X } from 'lucide-react';
import { clampPageNumber, getPageStepAvailability } from '../utils/onboardingState';

interface FloatingPageSwitcherProps {
  currentPage: number;
  totalPages: number;
  focusMode: boolean;
  hidden?: boolean;
  elevatedAboveNotice?: boolean;
  showFirstOpenTip: boolean;
  onDismissFirstOpenTip: () => void;
  onJumpToPage: (page: number) => void;
  onPopoverOpenChange?: (open: boolean) => void;
}

/**
 * Ergonomic frosted-glass floating capsule inside the Reader for turning pages
 * and jumping directly to any page via numeric input + slider.
 * Positioned safely inside the reading viewport above the audio bar.
 */
export function FloatingPageSwitcher({
  currentPage,
  totalPages,
  focusMode,
  hidden = false,
  elevatedAboveNotice = false,
  showFirstOpenTip,
  onDismissFirstOpenTip,
  onJumpToPage,
  onPopoverOpenChange,
}: FloatingPageSwitcherProps) {
  const [jumpOpen, setJumpOpen] = useState(false);
  const [draftPage, setDraftPage] = useState<string>(String(currentPage));
  const [sliderPage, setSliderPage] = useState<number>(currentPage);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const { canPrev, canNext } = getPageStepAvailability(currentPage, totalPages);

  // Sync draft controls whenever currentPage changes externally
  useEffect(() => {
    setDraftPage(String(currentPage));
    setSliderPage(currentPage);
  }, [currentPage]);

  // Notify parent when jump popover opens/closes (so reader shortcuts pause while typing)
  useEffect(() => {
    onPopoverOpenChange?.(jumpOpen);
  }, [jumpOpen, onPopoverOpenChange]);

  // Close popover automatically if Focus Mode turns on or switcher is hidden
  useEffect(() => {
    if (focusMode || hidden) {
      setJumpOpen(false);
    }
  }, [focusMode, hidden]);

  // Auto-focus numeric input when opening the quick jump popover
  useEffect(() => {
    if (!jumpOpen) return;
    const id = window.setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 40);
    return () => window.clearTimeout(id);
  }, [jumpOpen]);

  // Close popover on outside pointer down or Escape key
  useEffect(() => {
    if (!jumpOpen) return;
    const handlePointerDown = (e: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setJumpOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setJumpOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [jumpOpen]);

  // Auto-dismiss first-open reader tip after 6.5 seconds
  useEffect(() => {
    if (!showFirstOpenTip || focusMode || hidden) return;
    const timer = window.setTimeout(() => {
      onDismissFirstOpenTip();
    }, 6500);
    return () => window.clearTimeout(timer);
  }, [showFirstOpenTip, focusMode, hidden, onDismissFirstOpenTip]);

  if (hidden || totalPages < 1) return null;

  const handleInteraction = () => {
    if (showFirstOpenTip) {
      onDismissFirstOpenTip();
    }
  };

  const handlePrev = () => {
    handleInteraction();
    if (canPrev) {
      onJumpToPage(currentPage - 1);
    }
  };

  const handleNext = () => {
    handleInteraction();
    if (canNext) {
      onJumpToPage(currentPage + 1);
    }
  };

  const handleToggleJump = () => {
    handleInteraction();
    setDraftPage(String(currentPage));
    setSliderPage(currentPage);
    setJumpOpen((prev) => !prev);
  };

  const handleSubmitJump = (e: React.FormEvent) => {
    e.preventDefault();
    const target = clampPageNumber(draftPage, totalPages, currentPage);
    onJumpToPage(target);
    setJumpOpen(false);
  };

  const handleSliderChange = (nextVal: number) => {
    const clamped = clampPageNumber(nextVal, totalPages, currentPage);
    setSliderPage(clamped);
    setDraftPage(String(clamped));
    onJumpToPage(clamped);
  };

  const bottomOffsetClass = elevatedAboveNotice
    ? 'bottom-16 sm:bottom-16'
    : 'bottom-3.5 sm:bottom-5';

  return (
    <div
      ref={containerRef}
      data-testid="floating-page-switcher"
      data-focus-hidden={focusMode ? 'true' : 'false'}
      aria-hidden={focusMode}
      className={`absolute ${bottomOffsetClass} right-[calc(0.875rem+env(safe-area-inset-right))] sm:right-[calc(1.5rem+env(safe-area-inset-right))] z-30 flex flex-col items-end select-none transition-[transform,opacity] duration-200 ease-out ${
        focusMode
          ? 'opacity-0 translate-y-2.5 scale-95 pointer-events-none'
          : 'opacity-100 translate-y-0 scale-100'
      }`}
    >
      {/* First-Open Reader Discreet Tip */}
      {showFirstOpenTip && !jumpOpen && !focusMode && (
        <div
          role="status"
          data-testid="reader-page-tip"
          onClick={onDismissFirstOpenTip}
          className="relative mb-3 max-w-[250px] sm:max-w-[270px] rounded-2xl rv-brand-surface px-3.5 py-2.5 rv-float-shadow rv-animate-toast cursor-pointer"
        >
          <div className="flex items-start gap-2">
            <p className="text-xs leading-snug text-[#F3F4F6] flex-1">
              Use as setas ou toque no número para mudar de página
            </p>
            <button
              type="button"
              aria-label="Fechar dica"
              onClick={(e) => {
                e.stopPropagation();
                onDismissFirstOpenTip();
              }}
              className="w-6 h-6 -mr-1 -mt-0.5 rounded-lg text-[#9CA3AF] hover:text-white flex items-center justify-center shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
          {/* Pointer tail toward the floating page switcher */}
          <span
            aria-hidden="true"
            className="absolute -bottom-1.5 right-10 w-3 h-3 rotate-45 bg-[#0E1117] border-r border-b border-[#38BDF8]/25"
          />
        </div>
      )}

      {/* Quick "Ir para página" Popover */}
      {jumpOpen && !focusMode && (
        <div
          role="dialog"
          aria-label="Ir para página"
          data-testid="quick-page-jump-popover"
          className="mb-2.5 w-64 sm:w-72 max-h-[75dvh] overflow-y-auto overscroll-y-contain rounded-2xl bg-rv-elevated/96 backdrop-blur-xl border border-rv-border p-4 rv-float-shadow rv-animate-toast space-y-3.5"
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold text-rv-text">Ir para página</h3>
            <button
              type="button"
              onClick={() => setJumpOpen(false)}
              aria-label="Fechar janela Ir para página"
              className="w-8 h-8 -mr-1.5 -my-1 rounded-xl text-rv-muted hover:text-rv-text hover:bg-rv-surface flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <form onSubmit={handleSubmitJump} className="flex items-center gap-2">
            <label htmlFor="quick-jump-page-input" className="sr-only">
              Número da página
            </label>
            <input
              ref={inputRef}
              id="quick-jump-page-input"
              data-testid="quick-page-jump-input"
              type="number"
              inputMode="numeric"
              min={1}
              max={totalPages}
              value={draftPage}
              onChange={(e) => {
                const raw = e.target.value;
                setDraftPage(raw);
                if (raw.trim().length > 0) {
                  setSliderPage(clampPageNumber(raw, totalPages, currentPage));
                }
              }}
              className="flex-1 min-w-0 min-h-[42px] px-3 rounded-xl bg-rv-surface border border-rv-border text-sm font-semibold text-rv-text tabular-nums"
            />
            <span className="text-xs text-rv-muted tabular-nums shrink-0">
              de {totalPages}
            </span>
            <button
              type="submit"
              data-testid="quick-page-jump-submit"
              className="min-h-[42px] px-3.5 rounded-xl rv-brand-cta text-xs font-semibold inline-flex items-center gap-1 active:scale-95 transition-transform cursor-pointer shrink-0"
            >
              <span>Ir</span>
              <CornerDownLeft className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </form>

          {totalPages > 1 && (
            <div className="space-y-1.5 pt-0.5">
              <label htmlFor="quick-jump-page-slider" className="sr-only">
                Deslizar para escolher a página
              </label>
              <input
                id="quick-jump-page-slider"
                data-testid="quick-page-jump-slider"
                type="range"
                min={1}
                max={totalPages}
                step={1}
                value={sliderPage}
                onChange={(e) => handleSliderChange(Number(e.target.value))}
                className="w-full accent-[var(--rv-accent)] h-2 cursor-pointer"
              />
              <div className="flex items-center justify-between text-[11px] text-rv-muted tabular-nums">
                <span>Pág. 1</span>
                <span className="font-semibold text-rv-accent">Pág. {sliderPage}</span>
                <span>Pág. {totalPages}</span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Frosted-Glass Floating Page Capsule */}
      <div
        role="group"
        aria-label="Navegação rápida de páginas"
        className="inline-flex items-center gap-0.5 p-1 rounded-full bg-rv-elevated/88 backdrop-blur-xl border border-rv-border rv-float-shadow"
      >
        <button
          type="button"
          onClick={handlePrev}
          disabled={!canPrev}
          aria-label="Página anterior"
          title="Página anterior"
          data-testid="floating-prev-page"
          className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-full text-rv-text hover:bg-rv-surface active:scale-95 transition-transform disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
        >
          <ChevronLeft className="w-5 h-5" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={handleToggleJump}
          aria-expanded={jumpOpen}
          aria-haspopup="dialog"
          aria-label={`Página ${currentPage} de ${totalPages}. Toque para ir direto a outra página`}
          title="Ir para página"
          data-testid="floating-page-indicator"
          className={`min-h-[42px] px-3 rounded-full text-xs sm:text-[13px] font-semibold tabular-nums whitespace-nowrap active:scale-95 transition-colors cursor-pointer ${
            jumpOpen
              ? 'bg-rv-accent-soft text-rv-accent'
              : 'text-rv-text hover:bg-rv-surface'
          }`}
        >
          <span>{currentPage}</span>
          <span className="text-rv-muted mx-1" aria-hidden="true">
            /
          </span>
          <span className="text-rv-muted font-medium">{totalPages}</span>
        </button>

        <button
          type="button"
          onClick={handleNext}
          disabled={!canNext}
          aria-label="Próxima página"
          title="Próxima página"
          data-testid="floating-next-page"
          className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-full text-rv-text hover:bg-rv-surface active:scale-95 transition-transform disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
        >
          <ChevronRight className="w-5 h-5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
