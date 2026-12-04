import { Download } from 'lucide-react';
import { RobVoxLogo } from './RobVoxLogo';
import { useAppInstall } from '../contexts/AppInstallContext';
import { useI18n } from '../contexts/I18nContext';

interface InstallBannerProps {
  visible: boolean;
}

/**
 * First-visit non-intrusive floating install card shown in the browser
 * (bottom of Shelf on mobile/tablet, bottom-right on desktop) and hidden
 * automatically once installed or dismissed.
 */
export function InstallBanner({ visible }: InstallBannerProps) {
  const { shouldShowBanner, isPrompting, triggerInstall, dismissBanner } = useAppInstall();
  const { t } = useI18n();

  if (!visible || !shouldShowBanner) {
    return null;
  }

  return (
    <aside
      role="region"
      aria-label={t('installBannerTitle')}
      data-testid="install-banner"
      className="fixed left-[calc(0.75rem+env(safe-area-inset-left))] right-[calc(0.75rem+env(safe-area-inset-right))] bottom-[calc(5.1rem+env(safe-area-inset-bottom))] md:left-auto md:right-[calc(1.5rem+env(safe-area-inset-right))] md:bottom-[max(1.5rem,env(safe-area-inset-bottom))] z-40 max-w-md mx-auto md:mx-0 md:w-[378px] rounded-3xl border border-rv-border bg-rv-elevated/96 backdrop-blur-xl rv-float-shadow overflow-hidden rv-animate-sheet select-none"
    >
      {/* Subtle brand teal-to-cyan accent stripe */}
      <div className="h-1 w-full rv-brand-progress" aria-hidden="true" />

      <div className="p-4 space-y-3.5">
        <div className="flex items-start gap-3.5">
          <RobVoxLogo size={48} className="shrink-0 rounded-xl shadow-md" />

          <div className="min-w-0 flex-1 space-y-0.5 pt-0.5">
            <h2 className="text-[15px] font-bold tracking-tight text-rv-text leading-snug">
              {t('installBannerTitle')}
            </h2>
            <p className="text-xs text-rv-muted leading-relaxed">
              {t('installBannerDesc')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={isPrompting}
            onClick={() => void triggerInstall()}
            data-testid="install-banner-cta"
            className="flex-1 min-h-[44px] px-4 rounded-2xl rv-brand-cta text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 active:scale-[0.98] transition-transform cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{isPrompting ? t('installBtnOpening') : t('installBtn')}</span>
          </button>

          <button
            type="button"
            onClick={dismissBanner}
            data-testid="install-banner-dismiss"
            className="min-h-[44px] px-3.5 rounded-2xl text-xs font-semibold text-rv-muted hover:text-rv-text hover:bg-rv-surface active:scale-95 transition-transform cursor-pointer whitespace-nowrap"
          >
            {t('installLater')}
          </button>
        </div>
      </div>
    </aside>
  );
}
