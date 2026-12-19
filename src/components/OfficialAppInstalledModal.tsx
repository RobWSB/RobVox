/**
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 */

import { useState } from 'react';
import { ExternalLink, Info, Smartphone } from 'lucide-react';
import { BottomSheet } from './BottomSheet';
import { RobVoxLogo } from './RobVoxLogo';
import { useI18n } from '../contexts/I18nContext';
import { buildOfficialAppOpenTarget } from '../services/nativeAppDetectionService';
import { sanitizeAppNavigationUrl } from '../utils/security';

interface OfficialAppInstalledModalProps {
  open: boolean;
  simulated?: boolean;
  onContinueWeb: () => void;
}

export function OfficialAppInstalledModal({
  open,
  simulated = false,
  onContinueWeb,
}: OfficialAppInstalledModalProps) {
  const { t } = useI18n();
  const [previewNotice, setPreviewNotice] = useState<string | null>(null);

  const handleOpenOfficialApp = () => {
    const target = buildOfficialAppOpenTarget();
    if (target.mode === 'simulation-preview') {
      setPreviewNotice(t('officialAppSimLaunchNote'));
      return;
    }
    const safeTargetUrl = sanitizeAppNavigationUrl(target.url);
    if (!safeTargetUrl) return;
    window.location.href = safeTargetUrl;
  };

  return (
    <BottomSheet
      open={open}
      onClose={onContinueWeb}
      title={t('officialAppModalTitle')}
      subtitle={t('officialAppModalSubtitle')}
      maxWidthClass="md:max-w-md"
      zIndexClass="z-[72]"
    >
      <div className="space-y-4" data-testid="official-app-installed-modal">
        <div className="relative overflow-hidden rounded-2xl bg-[#0E1117] border border-[#38BDF8]/30 p-4 flex items-center gap-3.5">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-10 -right-10 w-36 h-36 rounded-full opacity-25 blur-2xl"
            style={{
              background: 'radial-gradient(circle, #38BDF8 0%, #0F766E 65%, transparent 100%)',
            }}
          />
          <RobVoxLogo size={52} className="shrink-0 rounded-2xl shadow-lg relative z-10" />
          <div className="min-w-0 relative z-10 space-y-1">
            <h3 className="text-sm font-bold text-white leading-snug">
              {t('officialAppModalHeading')}
            </h3>
            <p className="text-xs text-[#CBD5E1] leading-relaxed">
              {t('officialAppModalBody')}
            </p>
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-rv-surface border border-rv-border flex items-start gap-2.5">
          <Smartphone className="w-4 h-4 text-[#38BDF8] shrink-0 mt-0.5" aria-hidden="true" />
          <p className="text-xs text-rv-muted leading-relaxed">
            {t('officialAppDuplicateIconTip')}
          </p>
        </div>

        {(previewNotice || simulated) && previewNotice && (
          <div
            role="status"
            data-testid="official-app-sim-notice"
            className="p-3 rounded-xl bg-[#38BDF8]/10 border border-[#38BDF8]/30 text-xs text-[#BAE6FD] flex items-start gap-2"
          >
            <Info className="w-4 h-4 shrink-0 mt-0.5 text-[#38BDF8]" aria-hidden="true" />
            <span>{previewNotice}</span>
          </div>
        )}

        <div className="space-y-2.5 pt-1">
          <button
            type="button"
            onClick={handleOpenOfficialApp}
            data-testid="official-app-open-btn"
            className="w-full min-h-[48px] px-4 rounded-2xl bg-gradient-to-r from-[#0F766E] to-[#38BDF8] text-white text-sm font-semibold flex items-center justify-center gap-2 shadow-md active:scale-[0.98] transition-transform cursor-pointer"
          >
            <ExternalLink className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{t('officialAppOpenCta')}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setPreviewNotice(null);
              onContinueWeb();
            }}
            data-testid="official-app-continue-web-btn"
            className="w-full min-h-[44px] px-4 rounded-2xl bg-rv-surface border border-rv-border text-sm font-semibold text-rv-text hover:bg-rv-hover active:scale-[0.98] transition-transform cursor-pointer"
          >
            {t('officialAppContinueWebBtn')}
          </button>
        </div>
      </div>
    </BottomSheet>
  );
}
