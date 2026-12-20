import { Crown, Lightbulb, Sparkles } from 'lucide-react';
import { COMMERCIAL_PLAN_MATRIX } from '../config/planConfig';
import { useAppInstall } from '../contexts/AppInstallContext';
import { useI18n } from '../contexts/I18nContext';

interface FreePlanUsageCardProps {
  variant?: 'shelf' | 'settings';
}

/**
 * Discreet plan usage & monthly quota summary card across Free, Básico Mensal, and Plus Mensal.
 */
export function FreePlanUsageCard({ variant = 'shelf' }: FreePlanUsageCardProps) {
  const {
    activePlan,
    freeUsage,
    browserTrialUsage,
    basicSlotInfo,
    monthlyUsage,
    openPlusLimitModal,
  } = useAppInstall();
  const { t } = useI18n();

  // Plus plan: show a clean, ultra-discreet badge only in Settings (zero clutter on Shelf)
  if (activePlan === 'plus') {
    if (variant !== 'settings') return null;
    return (
      <div
        data-testid="plus-plan-active-card"
        className="rounded-2xl border border-rv-brand-accent/35 rv-brand-surface px-4 py-3 flex items-center justify-between gap-3 select-none"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-8 h-8 rounded-xl bg-rv-brand-accent/15 border border-rv-brand-accent/30 text-rv-brand-accent flex items-center justify-center shrink-0">
            <Crown className="w-4 h-4" aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <p className="text-xs font-bold text-white truncate">{t('planPlusName')}</p>
            <p className="text-[11px] text-[#A7B1C4] truncate">{t('planPlusActiveSummary')}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => openPlusLimitModal()}
          className="text-[11px] font-semibold text-rv-brand-accent hover:underline shrink-0 cursor-pointer"
        >
          {t('planCompareShortBtn')}
        </button>
      </div>
    );
  }

  // Básico Mensal: show 10 simultaneous shelf slots + monthly quotas (Offline 20p, Camera 10, Translation 20p)
  if (activePlan === 'basic') {
    const basicSpec = COMMERCIAL_PLAN_MATRIX.basic;
    const slotsUsed = basicSlotInfo.occupiedSlots;
    const slotsTotal = basicSlotInfo.totalSlots;
    const slotPct = Math.min(100, Math.round((slotsUsed / Math.max(1, slotsTotal)) * 100));

    return (
      <div
        data-testid={`basic-plan-usage-${variant}`}
        className={
          variant === 'shelf'
            ? 'rounded-2xl border border-rv-border/80 bg-rv-elevated/90 px-4 py-3 rv-card-shadow space-y-2.5 select-none'
            : 'rounded-2xl border border-rv-border bg-rv-surface px-4 py-3.5 space-y-2.5 select-none'
        }
      >
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-rv-accent">{t('planBasicName')}</span>
            <span className="text-xs text-rv-text font-semibold tabular-nums">
              · {t('basicSlotsCount', { used: slotsUsed, total: slotsTotal })}
            </span>
          </div>
          <button
            type="button"
            onClick={() => openPlusLimitModal()}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-rv-accent hover:underline cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{t('planCompareShortBtn')}</span>
          </button>
        </div>

        <div
          className="w-full h-1.5 rounded-full bg-rv-surface overflow-hidden border border-rv-border/40"
          role="progressbar"
          aria-label={t('basicSlotsCount', { used: slotsUsed, total: slotsTotal })}
          aria-valuemin={0}
          aria-valuemax={slotsTotal}
          aria-valuenow={slotsUsed}
        >
          <div
            className="h-full rounded-full rv-brand-progress transition-[width] duration-300"
            style={{ width: `${slotPct}%` }}
          />
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-rv-muted tabular-nums">
          <span data-testid="basic-quota-offline">
            {t('basicQuotaOffline', {
              used: monthlyUsage.offlineNarratedPageKeysThisMonth.length,
              limit: basicSpec.monthlyOfflinePagesLimit ?? 20,
            })}
          </span>
          <span aria-hidden="true">·</span>
          <span data-testid="basic-quota-camera">
            {t('basicQuotaCamera', {
              used: monthlyUsage.cameraUsesThisMonth,
              limit: basicSpec.monthlyCameraCapturesLimit ?? 10,
            })}
          </span>
          <span aria-hidden="true">·</span>
          <span data-testid="basic-quota-translation">
            {t('basicQuotaTranslation', {
              used: monthlyUsage.translatedPageKeysThisMonth.length,
              limit: basicSpec.monthlyTranslatedPagesLimit ?? 20,
            })}
          </span>
        </div>
      </div>
    );
  }

  // Free Plan in Browser (desktop/laptop or non-installed mobile web):
  // 1 active PDF at a time, max 2 PDFs total (1 swap)
  if (browserTrialUsage.visible) {
    const statusLabel = browserTrialUsage.isExhausted
      ? t('browserTrialStatusEnded')
      : browserTrialUsage.isLastFileActive
        ? t('browserTrialStatusLastFile')
        : browserTrialUsage.importsUsed === 1
          ? t('browserTrialStatusOneSwapLeft')
          : t('browserTrialStatusInitial');

    return (
      <div
        data-testid={`browser-trial-usage-${variant}`}
        data-trial-used={browserTrialUsage.importsUsed}
        data-trial-active={browserTrialUsage.activeFilesCount}
        className={
          variant === 'shelf'
            ? 'rounded-2xl border border-rv-border/80 bg-rv-elevated/90 px-4 py-3 rv-card-shadow space-y-2 select-none'
            : 'rounded-2xl border border-rv-border bg-rv-surface px-4 py-3.5 space-y-2 select-none'
        }
      >
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <p className="text-xs font-semibold text-rv-text" data-testid="browser-trial-status-label">
            {statusLabel}
          </p>
          <button
            type="button"
            onClick={() => openPlusLimitModal()}
            data-testid="browser-trial-compare-plans-btn"
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-rv-accent hover:underline shrink-0 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{t('planCompareShortBtn')}</span>
          </button>
        </div>

        <div
          className="w-full h-1.5 rounded-full bg-rv-surface overflow-hidden border border-rv-border/40"
          role="progressbar"
          aria-label={statusLabel}
          aria-valuemin={0}
          aria-valuemax={browserTrialUsage.importsLimit}
          aria-valuenow={browserTrialUsage.importsUsed}
        >
          <div
            className="h-full rounded-full rv-brand-progress transition-[width] duration-300"
            style={{ width: `${browserTrialUsage.percent}%` }}
          />
        </div>

        {browserTrialUsage.isFirstImportPending && (
          <p
            data-testid="browser-trial-first-tip"
            className="flex items-start gap-1.5 text-[11px] text-rv-muted leading-relaxed pt-0.5"
          >
            <Lightbulb className="w-3.5 h-3.5 text-rv-accent shrink-0 mt-0.5" aria-hidden="true" />
            <span>{t('browserTrialFirstImportTip')}</span>
          </p>
        )}
      </div>
    );
  }

  // Free Plan (installed shows X/5 usage; fallback for unexpected state)
  if (!freeUsage.visible) {
    if (variant !== 'settings') return null;
    return (
      <div
        data-testid="free-plan-usage-settings"
        className="rounded-2xl border border-rv-border bg-rv-surface px-4 py-3 flex items-center justify-between gap-2 select-none"
      >
        <div className="min-w-0">
          <p className="text-xs font-semibold text-rv-text">{t('planFreeName')}</p>
          <p className="text-[11px] text-rv-muted truncate">{t('planFreeTagline')}</p>
        </div>
        <button
          type="button"
          onClick={() => openPlusLimitModal()}
          className="inline-flex items-center gap-1 text-[11px] font-semibold text-rv-accent hover:underline shrink-0 cursor-pointer"
        >
          <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{t('planCompareShortBtn')}</span>
        </button>
      </div>
    );
  }

  const usageLabel = t('usageFilesCount', {
    used: freeUsage.used,
    limit: freeUsage.limit,
  });
  const remaining = Math.max(0, freeUsage.limit - freeUsage.used);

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
        <p className="text-xs font-semibold text-rv-text tabular-nums">{usageLabel}</p>
        {freeUsage.isLimitReached ? (
          <button
            type="button"
            onClick={() => openPlusLimitModal()}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-rv-accent hover:underline cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{t('planCompareShortBtn')}</span>
          </button>
        ) : (
          <span className="text-[11px] text-rv-muted tabular-nums">
            {remaining === 1
              ? t('usageRemainingOne')
              : t('usageRemainingMany', { count: remaining })}
          </span>
        )}
      </div>

      <div
        className="w-full h-1.5 rounded-full bg-rv-surface overflow-hidden border border-rv-border/40"
        role="progressbar"
        aria-label={usageLabel}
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
