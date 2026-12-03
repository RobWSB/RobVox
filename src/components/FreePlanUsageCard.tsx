import { Sparkles } from 'lucide-react';
import { useAppInstall } from '../contexts/AppInstallContext';

interface FreePlanUsageCardProps {
  variant?: 'shelf' | 'settings';
}

/**
 * Discreet free-plan usage indicator visible ONLY when RobVox is running installed
 * on the free plan. Displays used count out of 5 with a subtle brand progress bar.
 */
export function FreePlanUsageCard({ variant = 'shelf' }: FreePlanUsageCardProps) {
  const { freeUsage, openPlusLimitModal } = useAppInstall();

  if (!freeUsage.visible) {
    return null;
  }

  return (
    <div
      data-testid={`free-plan-usage-${variant}`}
      className={
        variant === 'shelf'
          ? 'rounded-2xl border border-rv-border/80 bg-rv-elevated/90 px-4 py-3 rv-card-shadow space-y-2 select-none'
          : 'rounded-2xl border border-rv-border bg-rv-surface px-4 py-3.5 space-y-2 select-none'
      }
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <p className="text-xs font-semibold text-rv-text tabular-nums">{freeUsage.label}</p>
        {freeUsage.isLimitReached ? (
          <button
            type="button"
            onClick={openPlusLimitModal}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-rv-accent hover:underline cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>RobVox Plus • Em breve</span>
          </button>
        ) : (
          <span className="text-[11px] text-rv-muted tabular-nums">
            {freeUsage.limit - freeUsage.used}{' '}
            {freeUsage.limit - freeUsage.used === 1 ? 'restante' : 'restantes'}
          </span>
        )}
      </div>

      <div
        className="w-full h-1.5 rounded-full bg-rv-surface overflow-hidden border border-rv-border/40"
        role="progressbar"
        aria-label={freeUsage.label}
        aria-valuemin={0}
        aria-valuemax={freeUsage.limit}
        aria-valuenow={freeUsage.used}
      >
        <div
          className="h-full rounded-full rv-brand-progress transition-[width] duration-300"
          style={{ width: `${freeUsage.percent}%` }}
        />
      </div>
    </div>
  );
}
