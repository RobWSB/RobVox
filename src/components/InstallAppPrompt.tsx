/**
 * RobVox — Aplicativo de Leitura e Narração
 * Desenvolvedor: RWSB Ecossistema de Soluções Inteligentes
 *
 * Multi-Channel Compliant Install Prompt (`InstallAppPrompt.tsx`):
 * - Play Store / TWA / Capacitor / Standalone PWA: renders `null` (100% hidden).
 * - Web Desktop / iOS: renders standard PWA install prompt (`beforeinstallprompt` or guide).
 * - Web Android: prioritizes Google Play Store (`VITE_PLAY_STORE_URL`) or optional APK
 *   (`VITE_APK_DOWNLOAD_URL`, strictly outside Play Store), with discreet secondary PWA option.
 */

import { useMemo } from 'react';
import { Download, ExternalLink, Smartphone } from 'lucide-react';
import { RobVoxLogo } from './RobVoxLogo';
import { useAppInstall } from '../contexts/AppInstallContext';
import { useI18n } from '../contexts/I18nContext';
import { detectPlatformEnvironment } from '../utils/platformDetect';

export interface InstallAppPromptProps {
  visible: boolean;
}

export function InstallAppPrompt({ visible }: InstallAppPromptProps) {
  const { shouldShowBanner, isPrompting, triggerInstall, dismissBanner, distributionChannel } =
    useAppInstall();
  const { t } = useI18n();

  const platformEnv = useMemo(() => detectPlatformEnvironment(), []);

  // Strict Google Play Store & installed-app compliance: NEVER render install/APK prompts
  if (
    !visible ||
    !shouldShowBanner ||
    distributionChannel === 'play_store' ||
    platformEnv.shouldHideInstallPrompts ||
    platformEnv.installPromptMode === 'hidden'
  ) {
    return null;
  }

  const isAndroidStoreMode = platformEnv.installPromptMode === 'android_store_first';
  const externalStoreUrl = isAndroidStoreMode
    ? platformEnv.playStoreUrl || platformEnv.apkDownloadUrl
    : null;
  const isPlayStoreLink = Boolean(isAndroidStoreMode && platformEnv.playStoreUrl);

  return (
    <aside
      role="region"
      aria-label={t('installBannerTitle')}
      data-testid="install-banner"
      data-install-mode={platformEnv.installPromptMode}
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
              {isPlayStoreLink
                ? 'Instale o aplicativo oficial do RobVox para Android com leitura offline e atualizações automáticas.'
                : t('installBannerDesc')}
            </p>
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center gap-2">
            {externalStoreUrl ? (
              <a
                href={externalStoreUrl}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="install-banner-store-cta"
                className="flex-1 min-h-[44px] px-4 rounded-2xl rv-brand-cta text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 active:scale-[0.98] transition-transform whitespace-nowrap"
              >
                <Smartphone className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{isPlayStoreLink ? 'Baixar na Google Play' : 'Baixar App Android (APK)'}</span>
                <ExternalLink className="w-3.5 h-3.5 shrink-0 opacity-85" aria-hidden="true" />
              </a>
            ) : (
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
            )}

            <button
              type="button"
              onClick={dismissBanner}
              data-testid="install-banner-dismiss"
              className="min-h-[44px] px-3.5 rounded-2xl text-xs font-semibold text-rv-muted hover:text-rv-text hover:bg-rv-surface active:scale-95 transition-transform cursor-pointer whitespace-nowrap"
            >
              {t('installLater')}
            </button>
          </div>

          {/* Discreet secondary PWA install option on Android Web when Play Store / APK is primary */}
          {externalStoreUrl && (
            <div className="flex justify-end">
              <button
                type="button"
                disabled={isPrompting}
                onClick={() => void triggerInstall()}
                data-testid="install-banner-pwa-secondary"
                className="text-[11px] font-medium text-rv-muted hover:text-rv-accent underline underline-offset-2 cursor-pointer py-0.5"
              >
                Ou instalar versão Web (PWA)
              </button>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}
