import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: ReactNode;
  maxWidthClass?: string;
  zIndexClass?: string;
}

const openSheetStack: symbol[] = [];

/**
 * Adaptive surface: slides up smoothly as a touch-friendly bottom sheet on mobile
 * and opens as a crisp centered dialog on tablet/desktop.
 */
export function BottomSheet({
  open,
  onClose,
  title,
  subtitle,
  children,
  maxWidthClass = 'md:max-w-xl',
  zIndexClass = 'z-50',
}: BottomSheetProps) {
  useEffect(() => {
    if (!open) return;
    const sheetId = Symbol('bottom-sheet');
    openSheetStack.push(sheetId);

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && openSheetStack[openSheetStack.length - 1] === sheetId) {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('keydown', handleKey);
      const idx = openSheetStack.lastIndexOf(sheetId);
      if (idx !== -1) openSheetStack.splice(idx, 1);
    };
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className={`fixed inset-0 ${zIndexClass} flex items-end md:items-center justify-center bg-black/60 backdrop-blur-[4px] pt-[env(safe-area-inset-top)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] md:p-6 rv-animate-backdrop select-none`}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={`w-full ${maxWidthClass} max-h-[90dvh] flex flex-col bg-rv-elevated text-rv-text border-t md:border border-rv-border rounded-t-3xl md:rounded-3xl rv-float-shadow overflow-hidden rv-animate-sheet`}
      >
        {/* Mobile grab handle */}
        <div className="md:hidden pt-3 pb-1 flex justify-center shrink-0" aria-hidden="true">
          <span className="w-10 h-1.5 rounded-full bg-rv-border/90" />
        </div>

        {/* Sheet Header */}
        <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-rv-border shrink-0">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold tracking-tight text-rv-text truncate">{title}</h2>
            {subtitle && <p className="text-xs text-rv-muted mt-0.5 leading-snug">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Fechar ${title}`}
            className="min-h-[44px] min-w-[44px] -mr-2 -mt-1 flex items-center justify-center rounded-2xl text-rv-muted hover:text-rv-text hover:bg-rv-hover active:scale-95 transition-transform cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable body with native touch scroll momentum and safe-area clearance */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y rv-touch-scroll px-5 py-5 pb-[calc(1.75rem+env(safe-area-inset-bottom))] space-y-6">
          {children}
        </div>
      </div>
    </div>,
    document.body
  );
}
