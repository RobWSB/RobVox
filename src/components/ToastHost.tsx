import { useEffect } from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';

export interface ToastMessage {
  id: number;
  type: 'success' | 'error' | 'info';
  message: string;
}

interface ToastHostProps {
  toast: ToastMessage | null;
  onDismiss: () => void;
  elevatedAboveMiniPlayer?: boolean;
}

export function ToastHost({
  toast,
  onDismiss,
  elevatedAboveMiniPlayer = false,
}: ToastHostProps) {
  const { t } = useI18n();

  useEffect(() => {
    if (!toast) return;
    const duration = toast.type === 'error' ? 5200 : 3400;
    const timer = window.setTimeout(onDismiss, duration);
    return () => window.clearTimeout(timer);
  }, [toast, onDismiss]);

  if (!toast) return null;

  // In Reader / MiniPlayer views, anchor cleanly at top-center so it never collides
  // with the bottom-right floating PDF page capsule or its tooltip.
  const positionClass = elevatedAboveMiniPlayer
    ? 'inset-x-4 top-[calc(4.5rem+env(safe-area-inset-top))] justify-center'
    : 'inset-x-4 md:inset-x-auto md:right-6 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] md:bottom-6 justify-center md:justify-end';

  return (
    <div className={`fixed ${positionClass} z-50 flex pointer-events-none`}>
      <div
        role={toast.type === 'error' ? 'alert' : 'status'}
        aria-live="polite"
        data-testid="app-toast"
        className={`pointer-events-auto rv-animate-toast rv-float-shadow max-w-md w-full md:w-auto flex items-center gap-3 px-4 py-3 rounded-2xl border text-sm font-medium select-none ${
          toast.type === 'error'
            ? 'bg-rv-danger-soft border-rv-danger/35 text-rv-danger'
            : toast.type === 'info'
              ? 'bg-rv-elevated border-rv-border text-rv-text'
              : 'bg-rv-elevated border-rv-accent/35 text-rv-text'
        }`}
      >
        {toast.type === 'error' ? (
          <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
        ) : toast.type === 'info' ? (
          <Info className="w-4 h-4 text-rv-accent shrink-0" aria-hidden="true" />
        ) : (
          <CheckCircle2 className="w-4 h-4 text-rv-accent shrink-0" aria-hidden="true" />
        )}
        <span className="flex-1 leading-snug">{toast.message}</span>
        <button
          type="button"
          onClick={onDismiss}
          aria-label={t('commonClose')}
          className="min-h-[36px] min-w-[36px] -mr-1.5 flex items-center justify-center rounded-xl hover:bg-rv-hover/70 active:scale-95 transition-transform cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
