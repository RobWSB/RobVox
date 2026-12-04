import { useEffect, useState } from 'react';
import { Download, Smartphone, WifiOff } from 'lucide-react';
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
 * Automatically hides itself whenever RobVox is already running installed.
 */
export function PWAInstallButton({ variant = 'header' }: PWAInstallButtonProps) {
  const { isInstalled, isPrompting, shouldShowBanner, triggerInstall } = useAppInstall();
  const { t } = useI18n();

  // Never show install UI when already running installed in standalone mode
  if (isInstalled) {
    return null;
  }

  // Avoid duplicate install buttons while the first-visit floating banner is already visible
  if (variant === 'header' && shouldShowBanner) {
    return null;
  }

  if (variant === 'header') {
    return (
      <button
        type="button"
        disabled={isPrompting}
        onClick={() => void triggerInstall()}
        aria-label={t('installBtn')}
        data-testid="header-install-button"
        className="hidden md:inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3.5 rounded-2xl border border-rv-border bg-rv-surface text-xs font-semibold text-rv-text hover:bg-rv-hover active:scale-95 transition-transform whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
      >
        <Download className="w-4 h-4 shrink-0 text-rv-accent" aria-hidden="true" />
        <span>{t('installBtn')}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      disabled={isPrompting}
      onClick={() => void triggerInstall()}
      data-testid="settings-install-button"
      className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-2xl rv-brand-cta text-xs font-semibold active:scale-95 transition-transform whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
    >
      <Smartphone className="w-4 h-4 shrink-0" aria-hidden="true" />
      <span>{isPrompting ? t('installBtnOpening') : t('installInDevice')}</span>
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
