import { useEffect, useState } from 'react';
import { Download, MoreVertical, PlusSquare, Share } from 'lucide-react';
import { BottomSheet } from './BottomSheet';
import { RobVoxLogo } from './RobVoxLogo';
import { useI18n } from '../contexts/I18nContext';
import type { InstallPlatform } from '../utils/installPrompt';

interface InstallGateModalProps {
  open: boolean;
  platform: InstallPlatform;
  isPrompting: boolean;
  onClose: () => void;
  onInstallClick: () => Promise<'accepted' | 'dismissed' | 'ios-guide' | 'browser-guide'>;
}

/**
 * Modern install-required modal displayed when a user running in a regular browser
 * tries to import a 2nd PDF after already using their 1 free browser test.
 */
export function InstallGateModal({
  open,
  platform,
  isPrompting,
  onClose,
  onInstallClick,
}: InstallGateModalProps) {
  const { t } = useI18n();
  const [inlineGuide, setInlineGuide] = useState<'ios-guide' | 'browser-guide' | null>(null);

  // Reset inline step guide cleanly whenever the modal opens or closes
  useEffect(() => {
    if (!open) {
      setInlineGuide(null);
    }
  }, [open]);

  const handlePrimaryInstall = async () => {
    const outcome = await onInstallClick();
    if (outcome === 'ios-guide' || outcome === 'browser-guide') {
      setInlineGuide(outcome);
    }
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={t('installGateTitle')}
      maxWidthClass="md:max-w-md"
    >
      <div
        className="space-y-4 select-none"
        data-testid="install-gate-modal"
        data-platform={platform}
      >
        {/* Brand showcase header with official RobVox emblem */}
        <div className="rounded-3xl rv-brand-surface p-5 text-center flex flex-col items-center gap-3.5">
          <RobVoxLogo size={64} className="rounded-2xl shadow-xl" />

          <div className="space-y-2">
            <h3 className="text-base sm:text-lg font-bold tracking-tight text-white leading-snug">
              {t('installGateHeadline')}
            </h3>
            <p className="text-xs sm:text-[13px] text-[#D1D5DB] leading-relaxed">
              {t('installGateBody')}
            </p>
          </div>

          <div className="w-28 h-1 rounded-full rv-brand-progress opacity-90" aria-hidden="true" />
        </div>

        {/* Primary Brand CTA */}
        <div className="space-y-2.5">
          <button
            type="button"
            disabled={isPrompting}
            onClick={() => void handlePrimaryInstall()}
            data-testid="install-gate-cta"
            className="w-full min-h-[48px] px-5 rounded-2xl rv-brand-cta text-sm font-semibold inline-flex items-center justify-center gap-2 active:scale-[0.98] transition-transform cursor-pointer disabled:opacity-60"
          >
            <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{isPrompting ? t('installBtnOpening') : t('installBtn')}</span>
          </button>

          {/* Inline 2-step visual guide for Safari (iPhone/iPad) or browsers without automatic prompt */}
          {inlineGuide && (
            <div
              data-testid="install-gate-inline-steps"
              data-inline-guide={inlineGuide}
              className="p-3.5 rounded-2xl bg-rv-surface border border-rv-accent/35 space-y-2.5 rv-animate-sheet"
            >
              <p className="text-xs font-semibold text-rv-text">
                {inlineGuide === 'ios-guide'
                  ? t('installGuideTitleIos')
                  : t('installGuideTitleBrowser')}
              </p>

              {inlineGuide === 'ios-guide' ? (
                <ol className="space-y-2">
                  <li className="flex items-start gap-2.5 text-xs text-rv-text leading-relaxed">
                    <span className="w-7 h-7 rounded-lg bg-rv-accent-soft text-rv-accent flex items-center justify-center shrink-0">
                      <Share className="w-3.5 h-3.5" aria-hidden="true" />
                    </span>
                    <span className="pt-0.5">
                      <strong className="font-semibold">1.</strong> {t('installGuideIosStep1')}
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5 text-xs text-rv-text leading-relaxed">
                    <span className="w-7 h-7 rounded-lg bg-rv-accent-soft text-rv-accent flex items-center justify-center shrink-0">
                      <PlusSquare className="w-3.5 h-3.5" aria-hidden="true" />
                    </span>
                    <span className="pt-0.5">
                      <strong className="font-semibold">2.</strong> {t('installGuideIosStep2')}
                    </span>
                  </li>
                </ol>
              ) : (
                <ol className="space-y-2">
                  <li className="flex items-start gap-2.5 text-xs text-rv-text leading-relaxed">
                    <span className="w-7 h-7 rounded-lg bg-rv-accent-soft text-rv-accent flex items-center justify-center shrink-0">
                      <MoreVertical className="w-3.5 h-3.5" aria-hidden="true" />
                    </span>
                    <span className="pt-0.5">
                      <strong className="font-semibold">1.</strong> {t('installGuideBrowserStep1')}
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5 text-xs text-rv-text leading-relaxed">
                    <span className="w-7 h-7 rounded-lg bg-rv-accent-soft text-rv-accent flex items-center justify-center shrink-0">
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    </span>
                    <span className="pt-0.5">
                      <strong className="font-semibold">2.</strong> {t('installGuideBrowserStep2')}
                    </span>
                  </li>
                </ol>
              )}
            </div>
          )}

          {/* Discreet secondary action */}
          <button
            type="button"
            onClick={onClose}
            data-testid="install-gate-continue"
            className="w-full min-h-[44px] px-4 rounded-2xl text-xs sm:text-sm font-semibold text-rv-muted hover:text-rv-text hover:bg-rv-surface active:scale-[0.98] transition-transform cursor-pointer"
          >
            {t('installGateContinue')}
          </button>
        </div>
      </div>
    </BottomSheet>
  );
}
