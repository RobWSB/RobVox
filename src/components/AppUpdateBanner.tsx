import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';
import {
  applyPendingAppUpdate,
  dismissPendingAppUpdate,
  getAppUpdateSnapshot,
  subscribeAppUpdate,
} from '../services/pwa';
import { isUpdateBannerVisible, type ManualUpdateBannerState } from '../utils/appEdition';

interface AppUpdateBannerProps {
  /** Keep clear of reader overlays or splash screens */
  suppressed?: boolean;
}

/**
 * Discreet top-floating notification shown ONLY when a newer version of RobVox
 * is downloaded and waiting for explicit user authorization.
 * Never forces reload automatically.
 */
export function AppUpdateBanner({ suppressed = false }: AppUpdateBannerProps) {
  const { t } = useI18n();
  const [state, setState] = useState<ManualUpdateBannerState>(() => getAppUpdateSnapshot());

  useEffect(() => {
    return subscribeAppUpdate(setState);
  }, []);

  if (suppressed || !isUpdateBannerVisible(state)) {
    return null;
  }

  return (
    <aside
      role="status"
      aria-live="polite"
      aria-label={t('updateBannerTitle')}
      data-testid="app-update-banner"
      className="fixed top-3 inset-x-3 md:left-[100px] md:right-6 z-50 flex justify-center pointer-events-none"
    >
      <div className="pointer-events-auto w-full max-w-2xl rounded-2xl bg-[#0E1117]/95 backdrop-blur-xl border border-[#38BDF8]/35 rv-float-shadow px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <span className="w-9 h-9 rounded-xl bg-[#0F766E]/25 border border-[#38BDF8]/30 text-[#38BDF8] flex items-center justify-center shrink-0">
            <RefreshCw
              className={`w-4 h-4 ${state.applying ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
          </span>
          <div className="min-w-0">
            <p className="text-xs sm:text-[13px] font-semibold text-white leading-snug">
              {t('updateBannerTitle')}
            </p>
            <p className="text-[11px] text-[#A7B1C4] leading-snug">
              {t('updateBannerSubtitle')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={state.applying}
            onClick={dismissPendingAppUpdate}
            data-testid="app-update-keep-current-btn"
            className="min-h-[38px] px-3 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-xs font-semibold text-[#D1D5DB] active:scale-95 transition-transform cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            {t('updateKeepCurrentBtn')}
          </button>
          <button
            type="button"
            disabled={state.applying}
            onClick={applyPendingAppUpdate}
            data-testid="app-update-apply-btn"
            className="min-h-[38px] px-3.5 rounded-xl rv-brand-cta text-xs font-semibold active:scale-95 transition-transform cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            {state.applying ? t('updateApplyingBtn') : t('updateApplyNowBtn')}
          </button>
        </div>
      </div>
    </aside>
  );
}
