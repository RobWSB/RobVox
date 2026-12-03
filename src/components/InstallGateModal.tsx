import { useEffect, useState } from 'react';
import { Download, MoreVertical, PlusSquare, Share } from 'lucide-react';
import { BottomSheet } from './BottomSheet';
import { RobVoxLogo } from './RobVoxLogo';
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
      title="Instalar o RobVox"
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
              Instale o RobVox para liberar mais 5 arquivos
            </h3>
            <p className="text-xs sm:text-[13px] text-[#D1D5DB] leading-relaxed">
              Você já testou o RobVox com seu primeiro arquivo pelo navegador. Instale o aplicativo
              gratuitamente no seu aparelho para desbloquear mais 5 arquivos em PDF e usar mesmo sem
              internet.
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
            <span>{isPrompting ? 'Abrindo instalação...' : 'Instalar aplicativo'}</span>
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
                  ? 'Como instalar no iPhone ou iPad:'
                  : 'Como instalar pelo navegador:'}
              </p>

              {inlineGuide === 'ios-guide' ? (
                <ol className="space-y-2">
                  <li className="flex items-start gap-2.5 text-xs text-rv-text leading-relaxed">
                    <span className="w-7 h-7 rounded-lg bg-rv-accent-soft text-rv-accent flex items-center justify-center shrink-0">
                      <Share className="w-3.5 h-3.5" aria-hidden="true" />
                    </span>
                    <span className="pt-0.5">
                      <strong className="font-semibold">1.</strong> Toque no ícone{' '}
                      <strong className="font-semibold">Compartilhar</strong> na barra do Safari.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5 text-xs text-rv-text leading-relaxed">
                    <span className="w-7 h-7 rounded-lg bg-rv-accent-soft text-rv-accent flex items-center justify-center shrink-0">
                      <PlusSquare className="w-3.5 h-3.5" aria-hidden="true" />
                    </span>
                    <span className="pt-0.5">
                      <strong className="font-semibold">2.</strong> Escolha{' '}
                      <strong className="font-semibold">
                        &ldquo;Adicionar à Tela de Início&rdquo;
                      </strong>
                      .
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
                      <strong className="font-semibold">1.</strong> Toque no menu do navegador{' '}
                      <strong className="font-semibold">(⋮)</strong> no canto da tela.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5 text-xs text-rv-text leading-relaxed">
                    <span className="w-7 h-7 rounded-lg bg-rv-accent-soft text-rv-accent flex items-center justify-center shrink-0">
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    </span>
                    <span className="pt-0.5">
                      <strong className="font-semibold">2.</strong> Escolha{' '}
                      <strong className="font-semibold">&ldquo;Instalar aplicativo&rdquo;</strong> ou{' '}
                      <strong className="font-semibold">
                        &ldquo;Adicionar à tela inicial&rdquo;
                      </strong>
                      .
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
            Continuar lendo meu arquivo atual
          </button>
        </div>
      </div>
    </BottomSheet>
  );
}
