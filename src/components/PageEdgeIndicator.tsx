import { ArrowDown, ArrowUp } from 'lucide-react';
import type { EdgePullIndicatorState } from '../hooks/useReaderPageGestures';

interface PageEdgeIndicatorProps {
  indicator: EdgePullIndicatorState | null;
}

/**
 * Discreet frosted edge indicator pill shown when pulling or scrolling past the
 * top or bottom boundary of the current page to preview an automatic page change.
 */
export function PageEdgeIndicator({ indicator }: PageEdgeIndicatorProps) {
  if (!indicator) return null;

  const isPrev = indicator.direction === 'prev';
  const label = isPrev
    ? indicator.ready && indicator.source === 'touch'
      ? 'Solte para página anterior'
      : 'Página anterior'
    : indicator.ready && indicator.source === 'touch'
      ? 'Solte para próxima página'
      : 'Próxima página';

  const offsetPx = Math.round(indicator.progress * 10);
  const transformValue = isPrev
    ? `translate(-50%, ${offsetPx}px)`
    : `translate(-50%, ${-offsetPx}px)`;

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="page-edge-indicator"
      data-direction={indicator.direction}
      data-ready={indicator.ready ? 'true' : 'false'}
      style={{ transform: transformValue }}
      className={`pointer-events-none select-none absolute left-1/2 z-30 transition-colors duration-150 ${
        isPrev ? 'top-3.5' : 'bottom-16 sm:bottom-5'
      }`}
    >
      <div
        className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold whitespace-nowrap backdrop-blur-xl border rv-float-shadow ${
          indicator.ready
            ? 'rv-brand-cta border-transparent'
            : 'bg-rv-elevated/92 text-rv-text border-rv-border'
        }`}
      >
        {isPrev ? (
          <ArrowUp
            className={`w-3.5 h-3.5 shrink-0 ${indicator.ready ? '' : 'text-rv-accent'}`}
            aria-hidden="true"
          />
        ) : (
          <ArrowDown
            className={`w-3.5 h-3.5 shrink-0 ${indicator.ready ? '' : 'text-rv-accent'}`}
            aria-hidden="true"
          />
        )}
        <span>{label}</span>
      </div>
    </div>
  );
}
