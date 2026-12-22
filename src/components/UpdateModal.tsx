/**
 * RobVox — Unified Multi-Platform Update Modal (`src/components/UpdateModal.tsx`)
 *
 * Discreet, responsive modal compatible with all RobVox themes (Noturno, Editorial,
 * Estúdio) across mobile, tablet, and desktop.
 * Supports:
 * - Android APK download & install (GitHub Releases / Supabase app_versions)
 * - OTA lightweight UI update indicator + optional progress bar
 * - Web / PWA instant Service Worker reload
 * - Optional (`Lembrar depois`) vs Mandatory (`forceUpdate === true`) modes
 */

import { useEffect, useState } from 'react';
import {
  Download,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import {
  applyUnifiedAppUpdate,
  dismissOptionalUpdateVersion,
  type UnifiedUpdateInfo,
} from '../services/updateService';

interface UpdateModalProps {
  open: boolean;
  update: UnifiedUpdateInfo | null;
  onClose: () => void;
}

export function UpdateModal({ open, update, onClose }: UpdateModalProps) {
  const [applying, setApplying] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setApplying(false);
      setProgress(null);
      setFeedbackError(null);
    }
  }, [open, update?.latestVersion]);

  useEffect(() => {
    if (!open || !update || update.forceUpdate) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleRemindLater();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

  if (!open || !update) return null;

  const isPwa = update.platform === 'web-pwa';
  const isOta = Boolean(update.otaBundleUrl);
  const isForced = Boolean(update.forceUpdate);

  const handleRemindLater = () => {
    if (isForced) return;
    dismissOptionalUpdateVersion(update.latestVersion);
    onClose();
  };

  const handlePrimaryAction = async () => {
    if (applying) return;
    setApplying(true);
    setFeedbackError(null);
    try {
      const result = await applyUnifiedAppUpdate(update, {
        onProgress: (pct) => {
          setProgress(Math.max(0, Math.min(100, Math.round(pct))));
        },
      });
      if (!result.ok) {
        setFeedbackError(
          result.message || 'Não foi possível iniciar a atualização agora. Tente novamente.'
        );
        setApplying(false);
        return;
      }
      if (!isPwa && !isForced) {
        // Keep modal brief confirmation then close after opening download
        window.setTimeout(() => {
          setApplying(false);
          onClose();
        }, 700);
      }
    } catch {
      setFeedbackError('Não foi possível iniciar a atualização agora.');
      setApplying(false);
    }
  };

  const primaryLabel = applying
    ? isPwa
      ? 'Atualizando...'
      : isOta
        ? 'Instalando atualização...'
        : 'Abrindo download...'
    : isPwa || isOta
      ? 'Atualizar agora'
      : 'Baixar e Atualizar';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="rv-update-modal-title"
      data-testid="unified-update-modal"
      data-force-update={isForced ? 'true' : 'false'}
      className="fixed inset-0 z-[85] flex items-end sm:items-center justify-center p-3 sm:p-6 bg-black/65 backdrop-blur-sm pb-safe"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isForced) {
          handleRemindLater();
        }
      }}
    >
      <div className="w-full max-w-md rounded-3xl bg-rv-elevated border border-rv-border shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="px-5 pt-5 pb-4 border-b border-rv-border flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <span
              className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 border ${
                isForced
                  ? 'bg-rv-warning-soft border-rv-warning/35 text-rv-warning'
                  : 'bg-rv-accent-soft border-rv-accent/35 text-rv-accent'
              }`}
            >
              {isForced ? (
                <ShieldAlert className="w-5 h-5" aria-hidden="true" />
              ) : isPwa || isOta ? (
                <RefreshCw className="w-5 h-5" aria-hidden="true" />
              ) : (
                <Download className="w-5 h-5" aria-hidden="true" />
              )}
            </span>
            <div className="min-w-0 space-y-0.5">
              <h2
                id="rv-update-modal-title"
                className="text-base font-bold text-rv-text leading-snug"
              >
                {isForced ? 'Atualização obrigatória' : 'Nova atualização disponível'}
              </h2>
              <p className="text-xs text-rv-muted tabular-nums">
                {isPwa
                  ? `Versão atual: ${update.currentVersion}`
                  : `${update.currentVersion} → ${update.latestVersion}`}
              </p>
            </div>
          </div>

          {!isForced && (
            <button
              type="button"
              onClick={handleRemindLater}
              aria-label="Fechar aviso de atualização"
              data-testid="update-modal-close-btn"
              className="w-9 h-9 rounded-xl border border-rv-border bg-rv-surface hover:bg-rv-hover text-rv-muted hover:text-rv-text flex items-center justify-center shrink-0 cursor-pointer transition-colors"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Body */}
        <div className="px-5 py-4 space-y-3.5 max-h-[52vh] overflow-y-auto overscroll-y-contain">
          {isOta && (
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rv-accent-soft border border-rv-accent/30 text-[11px] font-semibold text-rv-accent">
              <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Atualização rápida (sem reinstalar o APK)</span>
            </div>
          )}

          <div className="p-3.5 rounded-2xl bg-rv-surface border border-rv-border space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-rv-muted">
              Novidades da versão
            </p>
            <p
              data-testid="update-modal-release-notes"
              className="text-xs text-rv-text/95 leading-relaxed whitespace-pre-line break-words"
            >
              {update.releaseNotes ||
                'Melhorias de desempenho, leitura em tela cheia e estabilidade na narração.'}
            </p>
          </div>

          {progress !== null && (
            <div className="space-y-1.5" data-testid="update-modal-progress">
              <div className="flex items-center justify-between text-[11px] font-semibold text-rv-muted tabular-nums">
                <span>Baixando atualização...</span>
                <span>{progress}%</span>
              </div>
              <div className="h-2 rounded-full bg-rv-surface border border-rv-border overflow-hidden">
                <div
                  className="h-full bg-rv-accent transition-[width] duration-200"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          {feedbackError && (
            <p
              role="alert"
              className="px-3 py-2 rounded-xl bg-rv-danger-soft border border-rv-danger/35 text-xs text-rv-danger"
            >
              {feedbackError}
            </p>
          )}
        </div>

        {/* Actions */}
        <div className="px-5 py-4 border-t border-rv-border bg-rv-surface/50 flex flex-col-reverse sm:flex-row sm:items-center justify-end gap-2.5">
          {!isForced && (
            <button
              type="button"
              onClick={handleRemindLater}
              disabled={applying}
              data-testid="update-modal-later-btn"
              className="min-h-[44px] px-4 rounded-xl border border-rv-border bg-rv-elevated hover:bg-rv-hover text-xs font-semibold text-rv-text active:scale-95 transition-transform cursor-pointer disabled:opacity-50"
            >
              Lembrar depois
            </button>
          )}

          <button
            type="button"
            onClick={() => void handlePrimaryAction()}
            disabled={applying}
            data-testid="update-modal-primary-btn"
            className="min-h-[44px] px-5 rounded-xl rv-brand-cta text-xs font-semibold inline-flex items-center justify-center gap-2 active:scale-95 transition-transform cursor-pointer disabled:opacity-60"
          >
            {isPwa || isOta ? (
              <RefreshCw
                className={`w-4 h-4 shrink-0 ${applying ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
            ) : (
              <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
            )}
            <span>{primaryLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
