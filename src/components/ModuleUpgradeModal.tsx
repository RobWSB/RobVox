import { Camera, Download, Headphones, Languages, Sparkles } from 'lucide-react';
import { BottomSheet } from './BottomSheet';
import { useI18n } from '../contexts/I18nContext';
import type { FullEditionModuleId } from '../utils/appEdition';

interface ModuleUpgradeModalProps {
  open: boolean;
  moduleId: FullEditionModuleId | null;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Friendly authorization prompt shown when a user on Basic Edition tries to use
 * an optional heavier module (Camera Reading, Offline Updated Voice, Offline Translation)
 * or requests the Full Edition upgrade. Nothing downloads until confirmed.
 */
export function ModuleUpgradeModal({
  open,
  moduleId,
  onConfirm,
  onCancel,
}: ModuleUpgradeModalProps) {
  const { t } = useI18n();

  const resolvedModule = moduleId ?? 'full-bundle';

  const moduleMeta =
    resolvedModule === 'camera'
      ? {
          Icon: Camera,
          title: t('moduleGateCameraTitle'),
          desc: t('moduleGateCameraDesc'),
          confirmLabel: t('moduleGateConfirmActivate'),
        }
      : resolvedModule === 'piper-voice'
        ? {
            Icon: Headphones,
            title: t('moduleGateVoiceTitle'),
            desc: t('moduleGateVoiceDesc'),
            confirmLabel: t('moduleGateConfirmDownload'),
          }
        : resolvedModule === 'offline-translation'
          ? {
              Icon: Languages,
              title: t('moduleGateTranslationTitle'),
              desc: t('moduleGateTranslationDesc'),
              confirmLabel: t('moduleGateConfirmDownload'),
            }
          : {
              Icon: Sparkles,
              title: t('editionInviteTitle'),
              desc: t('editionInviteBody'),
              confirmLabel: t('editionUpgradeBtn'),
            };

  const Icon = moduleMeta.Icon;

  return (
    <BottomSheet
      open={open && moduleId !== null}
      onClose={onCancel}
      title={moduleMeta.title}
      maxWidthClass="md:max-w-md"
      zIndexClass="z-[70]"
    >
      <div className="space-y-4 select-none" data-testid="module-upgrade-modal">
        <div className="rounded-2xl bg-rv-surface border border-rv-border p-4 flex items-start gap-3.5">
          <span className="w-11 h-11 rounded-2xl bg-rv-accent-soft text-rv-accent flex items-center justify-center shrink-0">
            <Icon className="w-5 h-5" aria-hidden="true" />
          </span>
          <div className="space-y-1.5 min-w-0">
            <p className="text-xs font-semibold text-rv-accent">{t('editionBasicLabel')}</p>
            <p className="text-xs sm:text-[13px] text-rv-muted leading-relaxed">
              {moduleMeta.desc}
            </p>
          </div>
        </div>

        <p className="text-[11px] text-rv-muted leading-relaxed px-1">
          {t('moduleGateReassurance')}
        </p>

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onCancel}
            data-testid="module-upgrade-cancel-btn"
            className="min-h-[44px] px-4 rounded-xl border border-rv-border bg-rv-surface hover:bg-rv-hover text-xs font-semibold text-rv-text active:scale-95 transition-transform cursor-pointer"
          >
            {t('moduleGateNotNowBtn')}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            data-testid="module-upgrade-confirm-btn"
            className="inline-flex items-center justify-center gap-2 min-h-[44px] px-5 rounded-xl rv-brand-cta text-xs font-semibold active:scale-95 transition-transform cursor-pointer"
          >
            <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{moduleMeta.confirmLabel}</span>
          </button>
        </div>
      </div>
    </BottomSheet>
  );
}
