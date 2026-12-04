import { useEffect, useState } from 'react';
import { Download, Smartphone, WifiOff } from 'lucide-react';
import {
  DISTRIBUTION_CONFIG,
  shouldRedirectWebInstallToPlayStore,
} from '../config/distributionConfig';
import { useAppInstall } from '../contexts/AppInstallContext';
import { useI18n } from '../contexts/I18nContext';

export function useOnlineStatus() {
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return isOnline;
}

interface PWAInstallButtonProps {
  variant?: 'header' | 'settings';
}

/**
 * Reusable browser-only install button backed by the shared AppInstallContext.
 * Automatically hides itself whenever RobVox is already running installed or inside Play Store.
 */
export function PWAInstallButton({ variant = 'header' }: PWAInstallButtonProps) {
  const {
    isInstalled,
    isDesktopDevice,
    isPrompting,
    shouldShowBanner,
    triggerInstall,
    distributionChannel,
  } = useAppInstall();
  const { t } = useI18n();

  // Never show install UI when already running installed or inside the Play Store app
  if (isInstalled || distributionChannel === 'play_store') {
    return null;
  }

  // On desktop/laptop computers, use directly in browser without header install clutter
  // (keeps only the discreet optional shortcut inside Settings)
  if (variant === 'header' && (shouldShowBanner || isDesktopDevice)) {
    return null;
  }

  const redirectToPlayStore = shouldRedirectWebInstallToPlayStore(
    distributionChannel,
    undefined,
    isDesktopDevice
  );
  const handleInstallAction = () => {
    if (redirectToPlayStore && DISTRIBUTION_CONFIG.playStoreUrl) {
      window.location.href = DISTRIBUTION_CONFIG.playStoreUrl;
      return;
    }
    void triggerInstall();
  };

  if (variant === 'header') {
    return (
      <button
        type="button"
        disabled={isPrompting}
        onClick={handleInstallAction}
        aria-label={t('installBtn')}
        data-testid="header-install-button"
        className="hidden md:inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3.5 rounded-2xl border border-rv-border bg-rv-surface text-xs font-semibold text-rv-text hover:bg-rv-hover active:scale-95 transition-transform whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
      >
        <Download className="w-4 h-4 shrink-0 text-rv-accent" aria-hidden="true" />
        <span>{redirectToPlayStore ? t('plansOpenPlayStoreBtn') : t('installBtn')}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      disabled={isPrompting}
      onClick={handleInstallAction}
      data-testid="settings-install-button"
      className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-2xl rv-brand-cta text-xs font-semibold active:scale-95 transition-transform whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
    >
      <Smartphone className="w-4 h-4 shrink-0" aria-hidden="true" />
      <span>
        {isPrompting
          ? t('installBtnOpening')
          : redirectToPlayStore
            ? t('plansOpenPlayStoreBtn')
            : t('installInDevice')}
      </span>
    </button>
  );
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  const { t } = useI18n();
  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed top-16 md:top-5 right-4 z-40 inline-flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-rv-elevated border border-rv-warning/40 text-rv-warning text-xs font-semibold rv-float-shadow select-none"
    >
      <WifiOff className="w-4 h-4 shrink-0" aria-hidden="true" />
      <span>{t('shelfOfflineBanner')}</span>
    </div>
  );
}
