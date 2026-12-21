/**
 * RobVox — Aplicativo de Leitura e Narração
 * Desenvolvedor: RWSB Ecossistema de Soluções Inteligentes
 *
 * Discreet single-deploy update toast (`AppUpdateToast.tsx`).
 * Detects waiting Service Worker updates published via Vercel and lets the user
 * click "Atualizar agora" without losing local library data or active reading.
 */

import { useEffect, useState } from 'react';
import { Download, RefreshCw, X } from 'lucide-react';
import {
  applyPendingAppUpdate,
  dismissPendingAppUpdate,
  getAppUpdateSnapshot,
  subscribeAppUpdate,
} from '../services/pwa';
import {
  checkRobVoxGitHubApkUpdate,
  type GitHubApkUpdateResult,
} from '../services/githubReleaseUpdater';
import { isCapacitorNativeEnvironment } from '../utils/apiConfig';
import { isUpdateBannerVisible, type ManualUpdateBannerState } from '../utils/appEdition';
import { CENTRAL_APP_VERSION } from '../utils/appVersion';

interface AppUpdateToastProps {
  suppressed?: boolean;
}

export function AppUpdateToast({ suppressed = false }: AppUpdateToastProps) {
  const [state, setState] = useState<ManualUpdateBannerState>(() => getAppUpdateSnapshot());
  const [apkUpdate, setApkUpdate] = useState<GitHubApkUpdateResult | null>(null);
  const [apkDismissed, setApkDismissed] = useState(false);

  useEffect(() => {
    return subscribeAppUpdate(setState);
  }, []);

  useEffect(() => {
    if (!isCapacitorNativeEnvironment()) return;
    if (typeof navigator !== 'undefined' && !navigator.onLine) return;

    const controller = new AbortController();
    void checkRobVoxGitHubApkUpdate({
      currentVersion: CENTRAL_APP_VERSION,
      signal: controller.signal,
    })
      .then((res) => {
        if (!controller.signal.aborted && res.hasUpdate) {
          setApkUpdate(res);
        }
      })
      .catch(() => {
        // Silent fallback on background check (offline or no GitHub release yet)
      });

    return () => controller.abort();
  }, []);

  if (suppressed) {
    return null;
  }

  const showApkToast = Boolean(apkUpdate?.hasUpdate && !apkDismissed);
  const showPwaToast = isUpdateBannerVisible(state);

  if (!showApkToast && !showPwaToast) {
    return null;
  }

  if (showApkToast && apkUpdate) {
    return (
      <aside
        role="status"
        aria-live="polite"
        aria-label="Nova atualização disponível"
        data-testid="app-github-apk-update-toast"
        className="fixed top-3 inset-x-3 md:left-[100px] md:right-6 z-50 flex justify-center pointer-events-none"
      >
        <div className="pointer-events-auto w-full max-w-xl rounded-2xl bg-rv-elevated/95 backdrop-blur-xl border border-rv-accent/35 rv-float-shadow px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-rv-accent-soft border border-rv-accent/30 text-rv-accent flex items-center justify-center shrink-0">
              <Download className="w-4 h-4" aria-hidden="true" />
            </span>
            <div className="min-w-0 space-y-0.5">
              <p className="text-xs sm:text-[13px] font-semibold text-rv-text leading-snug">
                Nova versão disponível ({apkUpdate.latestVersion})
              </p>
              <p className="text-[11px] text-rv-muted leading-snug line-clamp-2 whitespace-pre-line">
                {apkUpdate.releaseNotes
                  ? apkUpdate.releaseNotes
                  : `Atualize o RobVox (${CENTRAL_APP_VERSION} → ${apkUpdate.latestVersion}) sem perder seus PDFs, notas ou progresso.`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <a
              href={apkUpdate.downloadUrl}
              target="_blank"
              rel="noopener noreferrer"
              download={apkUpdate.assetName}
              data-testid="app-update-toast-apk-download-btn"
              className="min-h-[40px] px-4 rounded-xl rv-brand-cta text-xs font-semibold inline-flex items-center justify-center gap-1.5 active:scale-95 transition-transform cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Baixar atualização</span>
            </a>
            <button
              type="button"
              onClick={() => setApkDismissed(true)}
              aria-label="Fechar aviso de atualização"
              data-testid="app-update-toast-dismiss-btn"
              className="min-h-[40px] min-w-[40px] rounded-xl border border-rv-border bg-rv-surface hover:bg-rv-hover text-rv-muted hover:text-rv-text inline-flex items-center justify-center active:scale-95 transition-transform cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </aside>
    );
  }

  return (
    <aside
      role="status"
      aria-live="polite"
      aria-label="Nova versão disponível"
      data-testid="app-update-toast"
      className="fixed top-3 inset-x-3 md:left-[100px] md:right-6 z-50 flex justify-center pointer-events-none"
    >
      <div className="pointer-events-auto w-full max-w-xl rounded-2xl bg-rv-elevated/95 backdrop-blur-xl border border-rv-accent/35 rv-float-shadow px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <span className="w-9 h-9 rounded-xl bg-rv-accent-soft border border-rv-accent/30 text-rv-accent flex items-center justify-center shrink-0">
            <RefreshCw
              className={`w-4 h-4 ${state.applying ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
          </span>
          <div className="min-w-0">
            <p className="text-xs sm:text-[13px] font-semibold text-rv-text leading-snug">
              Nova versão disponível
            </p>
            <p className="text-[11px] text-rv-muted leading-snug">
              Atualize o RobVox ({CENTRAL_APP_VERSION}) sem perder seus PDFs, notas ou progresso.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={state.applying}
            onClick={applyPendingAppUpdate}
            data-testid="app-update-toast-apply-btn"
            className="min-h-[38px] px-3.5 rounded-xl rv-brand-cta text-xs font-semibold active:scale-95 transition-transform cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            {state.applying ? 'Atualizando...' : 'Atualizar agora'}
          </button>
          <button
            type="button"
            disabled={state.applying}
            onClick={dismissPendingAppUpdate}
            aria-label="Fechar aviso de atualização"
            data-testid="app-update-toast-dismiss-btn"
            className="min-h-[38px] min-w-[38px] rounded-xl border border-rv-border bg-rv-surface hover:bg-rv-hover text-rv-muted hover:text-rv-text inline-flex items-center justify-center active:scale-95 transition-transform cursor-pointer disabled:opacity-50"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </aside>
  );
}
