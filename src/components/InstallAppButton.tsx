/**
 * RobVox — Botão Inteligente de Instalação (`src/components/InstallAppButton.tsx`)
 *
 * - Oculto automaticamente quando o app já roda como APK nativo (Capacitor) ou PWA standalone.
 * - Inicia oculto (`useState(true)`) para evitar flicker na abertura do APK/PWA.
 * - Exibe opções sob medida por plataforma:
 *     • Android: Baixar APK + Instalar App Web (PWA)
 *     • iOS/iPadOS: Apenas instrução visual do PWA (sem menção a APK)
 *     • Desktop: Apenas instalação PWA / instruções por navegador (sem menção a APK)
 */

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Download,
  Globe,
  Monitor,
  PlusSquare,
  Share,
  Smartphone,
  X,
} from 'lucide-react';
import {
  getCapturedInstallPrompt,
  subscribeCapturedInstallPrompt,
  type BeforeInstallPromptEvent,
} from '../services/pwa';
import { useHistoryBackClose } from '../hooks/useHistoryBackClose';
import { BackNavButton } from './BackNavButton';
import {
  detectInstallPlatform,
  isInstalledOrNativeEnvironment,
  isSafariDesktopBrowser,
  type InstallTargetPlatform,
} from '../utils/installPlatform';

export const DEFAULT_APK_DOWNLOAD_URL =
  'https://github.com/RobWSB/RobVox/releases/latest/download/app-release.apk';

export const APK_FALLBACK_RELEASE_URL =
  'https://github.com/RobWSB/RobVox/releases/download/v6.0.0/app-release.apk';

function resolveApkDownloadUrl(): string {
  try {
    const env = (import.meta as unknown as { env?: Record<string, string | undefined> })?.env;
    const raw = env?.VITE_APK_DOWNLOAD_URL?.trim();
    if (raw) {
      const parsed = new URL(raw);
      if (parsed.protocol === 'https:') {
        return parsed.toString();
      }
    }
  } catch {
    // usa fallback padrão do GitHub Releases
  }
  return DEFAULT_APK_DOWNLOAD_URL;
}

export const APK_DOWNLOAD_URL = resolveApkDownloadUrl();

interface InstallAppButtonProps {
  compact?: boolean;
  className?: string;
}

export function InstallAppButton({ compact = false, className = '' }: InstallAppButtonProps) {
  // Inicia oculto para nunca piscar ao abrir o APK nativo ou PWA instalado
  const [isHidden, setIsHidden] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [platform, setPlatform] = useState<InstallTargetPlatform>('desktop');
  const [isSafariDesktop, setIsSafariDesktop] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installingPwa, setInstallingPwa] = useState(false);

  const closeModal = () => setModalOpen(false);
  useHistoryBackClose(modalOpen, closeModal, 'install-app-modal');

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const alreadyInstalled = isInstalledOrNativeEnvironment();
    setPlatform(detectInstallPlatform());
    setIsSafariDesktop(isSafariDesktopBrowser());
    setIsHidden(alreadyInstalled);

    if (alreadyInstalled) return;

    // Aproveita prompt precoce capturado na inicialização do app
    const earlyEvt = getCapturedInstallPrompt();
    if (earlyEvt) setDeferredPrompt(earlyEvt);
    const unsubscribeEarly = subscribeCapturedInstallPrompt((evt) => {
      if (evt) setDeferredPrompt(evt);
    });

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsHidden(true);
      setModalOpen(false);
      setDeferredPrompt(null);
    };

    const standaloneMql =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(display-mode: standalone)')
        : null;
    const handleDisplayModeChange = (e: MediaQueryListEvent) => {
      if (e.matches) {
        setIsHidden(true);
        setModalOpen(false);
      }
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    standaloneMql?.addEventListener?.('change', handleDisplayModeChange);

    return () => {
      unsubscribeEarly();
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
      standaloneMql?.removeEventListener?.('change', handleDisplayModeChange);
    };
  }, []);

  useEffect(() => {
    if (!modalOpen) return;
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setModalOpen(false);
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [modalOpen]);

  const handleTriggerPwaInstall = async () => {
    if (!deferredPrompt || installingPwa) return;
    setInstallingPwa(true);
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setIsHidden(true);
        setModalOpen(false);
      }
    } catch {
      // Usuário cancelou ou navegador bloqueou o diálogo
    } finally {
      setDeferredPrompt(null);
      setInstallingPwa(false);
    }
  };

  if (isHidden) {
    return null;
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setModalOpen(true)}
        aria-label="Instalar App RobVox"
        title="Instalar App"
        data-testid={compact ? 'mobile-install-app-btn' : 'header-install-app-btn'}
        className={
          compact
            ? `inline-flex items-center justify-center gap-1.5 min-h-[40px] px-2.5 rounded-xl bg-rv-accent-soft border border-rv-accent/35 text-xs font-semibold text-rv-accent hover:bg-rv-accent hover:text-rv-on-accent active:scale-95 transition-all cursor-pointer whitespace-nowrap shrink-0 ${className}`
            : `inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3.5 rounded-2xl bg-rv-accent-soft border border-rv-accent/35 text-xs font-semibold text-rv-accent hover:bg-rv-accent hover:text-rv-on-accent active:scale-95 transition-all cursor-pointer whitespace-nowrap shrink-0 ${className}`
        }
      >
        <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>{compact ? 'Instalar' : 'Instalar App'}</span>
      </button>

      {modalOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="install-robvox-modal-title"
            data-testid="install-app-modal"
            className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm p-0 sm:p-4 rv-animate-backdrop"
            onClick={(e) => {
              if (e.target === e.currentTarget) closeModal();
            }}
          >
            <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-rv-elevated border border-rv-border rv-float-shadow overflow-hidden rv-animate-sheet pb-[env(safe-area-inset-bottom)]">
              {/* Header */}
              <div className="px-4 sm:px-5 py-3.5 border-b border-rv-border flex items-center justify-between gap-2">
                <BackNavButton
                  onClick={closeModal}
                  ariaLabel="Voltar para a tela inicial"
                  hideLabelOnXs
                />
                <h2
                  id="install-robvox-modal-title"
                  className="text-base font-bold text-rv-text tracking-tight text-center flex-1 truncate"
                >
                  Instalar o RobVox
                </h2>
                <button
                  type="button"
                  onClick={closeModal}
                  aria-label="Fechar"
                  data-testid="install-app-modal-close"
                  className="w-10 h-10 rounded-xl text-rv-muted hover:text-rv-text hover:bg-rv-surface flex items-center justify-center transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              {/* Dynamic Platform Body */}
              <div className="p-5 space-y-4">
                {platform === 'android' && (
                  <>
                    <p className="text-xs sm:text-sm text-rv-muted leading-relaxed">
                      Escolha como prefere instalar o RobVox no seu Android para leitura e narração offline:
                    </p>

                    <div className="space-y-3">
                      {/* Opção 1: Baixar APK (Android) */}
                      <a
                        href={APK_DOWNLOAD_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        download="app-release.apk"
                        data-testid="install-modal-android-apk-link"
                        className="w-full min-h-[52px] px-4 py-3 rounded-2xl rv-brand-cta text-sm font-semibold flex items-center justify-between gap-3 active:scale-[0.98] transition-transform cursor-pointer"
                      >
                        <span className="inline-flex items-center gap-2.5 min-w-0">
                          <Smartphone className="w-5 h-5 shrink-0" aria-hidden="true" />
                          <span className="truncate">Baixar APK (Android)</span>
                        </span>
                        <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                      </a>

                      {/* Opção 2: Instalar App Web (PWA) */}
                      {deferredPrompt ? (
                        <button
                          type="button"
                          disabled={installingPwa}
                          onClick={() => void handleTriggerPwaInstall()}
                          data-testid="install-modal-android-pwa-btn"
                          className="w-full min-h-[48px] px-4 py-3 rounded-2xl border border-rv-border bg-rv-surface hover:bg-rv-hover text-sm font-semibold text-rv-text flex items-center justify-between gap-3 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-60"
                        >
                          <span className="inline-flex items-center gap-2.5 min-w-0">
                            <Globe className="w-5 h-5 text-rv-accent shrink-0" aria-hidden="true" />
                            <span className="truncate">
                              {installingPwa ? 'Instalando...' : 'Instalar App Web (PWA)'}
                            </span>
                          </span>
                          <Download className="w-4 h-4 text-rv-muted shrink-0" aria-hidden="true" />
                        </button>
                      ) : (
                        <div
                          data-testid="install-modal-android-pwa-hint"
                          className="rounded-2xl border border-rv-border bg-rv-surface p-3.5 space-y-1.5"
                        >
                          <p className="text-xs font-semibold text-rv-text inline-flex items-center gap-2">
                            <Globe className="w-4 h-4 text-rv-accent shrink-0" aria-hidden="true" />
                            <span>Instalar App Web (PWA)</span>
                          </p>
                          <p className="text-xs text-rv-muted leading-relaxed">
                            Abra o menu do navegador (<strong>⋮</strong>) e toque em{' '}
                            <strong className="text-rv-text">&ldquo;Instalar aplicativo&rdquo;</strong> ou{' '}
                            <strong className="text-rv-text">&ldquo;Adicionar à tela inicial&rdquo;</strong>.
                          </p>
                        </div>
                      )}
                    </div>
                  </>
                )}

                {platform === 'ios' && (
                  <div data-testid="install-modal-ios-guide" className="space-y-4">
                    <p className="text-xs sm:text-sm text-rv-muted leading-relaxed">
                      Adicione o RobVox à sua Tela de Início no iPhone ou iPad para abrir em tela cheia e usar offline:
                    </p>

                    <div className="rounded-2xl border border-rv-border bg-rv-surface p-4 space-y-3">
                      <div className="flex items-start gap-3">
                        <span className="w-9 h-9 rounded-xl bg-rv-accent-soft text-rv-accent flex items-center justify-center shrink-0">
                          <Share className="w-4 h-4" aria-hidden="true" />
                        </span>
                        <p className="text-xs sm:text-sm text-rv-text leading-relaxed pt-1">
                          Toque em <strong>Compartilhar</strong> na barra do Safari e depois em{' '}
                          <strong>Adicionar à Tela de Início</strong>.
                        </p>
                      </div>
                      <div className="flex items-center gap-2.5 pt-2 border-t border-rv-border/70 text-xs text-rv-muted">
                        <PlusSquare className="w-4 h-4 text-rv-accent shrink-0" aria-hidden="true" />
                        <span>Confirme tocando em &ldquo;Adicionar&rdquo; no canto superior direito.</span>
                      </div>
                    </div>
                  </div>
                )}

                {platform === 'desktop' && (
                  <div data-testid="install-modal-desktop-guide" className="space-y-4">
                    <p className="text-xs sm:text-sm text-rv-muted leading-relaxed">
                      Instale o RobVox como aplicativo dedicado no computador para acesso rápido e leitura offline:
                    </p>

                    {deferredPrompt ? (
                      <button
                        type="button"
                        disabled={installingPwa}
                        onClick={() => void handleTriggerPwaInstall()}
                        data-testid="install-modal-desktop-pwa-btn"
                        className="w-full min-h-[50px] px-4 py-3 rounded-2xl rv-brand-cta text-sm font-semibold flex items-center justify-center gap-2.5 active:scale-[0.98] transition-transform cursor-pointer disabled:opacity-60"
                      >
                        <Monitor className="w-5 h-5 shrink-0" aria-hidden="true" />
                        <span>
                          {installingPwa ? 'Instalando...' : 'Instalar no Computador (PWA)'}
                        </span>
                      </button>
                    ) : (
                      <div
                        data-testid="install-modal-desktop-hint"
                        className="rounded-2xl border border-rv-border bg-rv-surface p-4 space-y-2"
                      >
                        <p className="text-xs font-semibold text-rv-text inline-flex items-center gap-2">
                          <Monitor className="w-4 h-4 text-rv-accent shrink-0" aria-hidden="true" />
                          <span>Instalação via navegador</span>
                        </p>
                        <p className="text-xs text-rv-muted leading-relaxed">
                          {isSafariDesktop ? (
                            <>
                              No Safari, clique no menu superior em{' '}
                              <strong className="text-rv-text">Arquivo → Adicionar ao Dock</strong>.
                            </>
                          ) : (
                            <>
                              Clique no ícone de instalação na barra de endereço ou abra o menu do navegador e selecione{' '}
                              <strong className="text-rv-text">&ldquo;Instalar RobVox&rdquo;</strong>.
                            </>
                          )}
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
