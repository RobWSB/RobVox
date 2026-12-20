/**
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 */

import React, { useState } from 'react';
import { Camera, Download, Globe, Headphones, Lock, ShieldCheck, X } from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';
import { requestPersistentStorage, saveConsentRecord } from '../services/storage';
import { buildConsentRecord, type AppConsentRecord } from '../utils/consentPolicy';
import type { LegalDocumentKind } from '../utils/legalContent';
import { LegalDocumentModal } from './LegalDocumentModal';
import { RobVoxLogo } from './RobVoxLogo';
import { BackNavButton } from './BackNavButton';
import { useHistoryBackClose } from '../hooks/useHistoryBackClose';

interface PermissionsConsentModalProps {
  open: boolean;
  mode: 'onboarding' | 'install';
  onConfirmed: (record: AppConsentRecord) => void;
  onCancel?: () => void;
}

export const PermissionsConsentModal: React.FC<PermissionsConsentModalProps> = ({
  open,
  mode,
  onConfirmed,
  onCancel,
}) => {
  const { t } = useI18n();
  const [checked, setChecked] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [openLegalKind, setOpenLegalKind] = useState<LegalDocumentKind | null>(null);

  useHistoryBackClose(open && mode === 'install' && Boolean(onCancel), onCancel, 'consent-modal');

  if (!open) return null;

  const permissions = [
    {
      icon: Download,
      title: t('consentPerm1Title'),
      desc: t('consentPerm1Desc'),
    },
    {
      icon: Lock,
      title: t('consentPerm2Title'),
      desc: t('consentPerm2Desc'),
    },
    {
      icon: Headphones,
      title: t('consentPerm3Title'),
      desc: t('consentPerm3Desc'),
    },
    {
      icon: Globe,
      title: t('consentPerm4Title'),
      desc: t('consentPerm4Desc'),
    },
    {
      icon: Camera,
      title: t('consentPerm5Title'),
      desc: t('consentPerm5Desc'),
    },
  ];

  const handleConfirm = async () => {
    if (!checked || submitting) return;
    setSubmitting(true);
    try {
      const persisted = await requestPersistentStorage();
      const record = buildConsentRecord(persisted);
      await saveConsentRecord(record);
      onConfirmed(record);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <div
        data-testid="permissions-consent-modal"
        className="fixed inset-0 z-[95] flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-md pt-[env(safe-area-inset-top)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] sm:p-4"
        onClick={mode === 'install' && onCancel ? onCancel : undefined}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label={mode === 'install' ? t('consentInstallTitle') : t('consentTitle')}
          onClick={(e) => e.stopPropagation()}
          className="w-full sm:max-w-lg max-h-[90dvh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[var(--rv-surface)] border border-[var(--rv-border)] shadow-2xl overflow-hidden"
        >
          {/* Header */}
          <div className="px-4 sm:px-5 pt-4 pb-3.5 border-b border-[var(--rv-border)] flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
              {mode === 'install' && onCancel && (
                <BackNavButton
                  onClick={onCancel}
                  ariaLabel="Voltar para a página inicial"
                  testId="consent-back-btn"
                />
              )}
              <RobVoxLogo size={40} className="shrink-0 shadow-md hidden sm:block" />
              <div className="min-w-0">
                <h2 className="text-base sm:text-lg font-bold tracking-[-0.02em] text-[var(--rv-text)] leading-snug">
                  {mode === 'install' ? t('consentInstallTitle') : t('consentTitle')}
                </h2>
                <p className="mt-0.5 text-xs leading-relaxed text-[var(--rv-text-muted)]">
                  {mode === 'install' ? t('consentInstallSubtitle') : t('consentSubtitle')}
                </p>
              </div>
            </div>

            {mode === 'install' && onCancel && (
              <button
                type="button"
                onClick={onCancel}
                aria-label={t('commonClose')}
                className="flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-xl text-[var(--rv-text-muted)] hover:text-[var(--rv-text)] hover:bg-[var(--rv-surface-hover)] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Transparent permissions list */}
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y px-5 py-4 space-y-3">
            {permissions.map((perm) => {
              const Icon = perm.icon;
              return (
                <div
                  key={perm.title}
                  className="flex items-start gap-3 rounded-2xl border border-[var(--rv-border)] bg-[var(--rv-bg)]/60 p-3.5"
                >
                  <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--rv-accent-soft)] text-[var(--rv-accent)]">
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[var(--rv-text)]">{perm.title}</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-[var(--rv-text-muted)]">
                      {perm.desc}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Mandatory consent checkbox + Primary CTA */}
          <div className="shrink-0 px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] border-t border-[var(--rv-border)] bg-[var(--rv-surface)] space-y-3.5">
            <label className="flex items-start gap-3 cursor-pointer select-none">
              <input
                type="checkbox"
                data-testid="consent-checkbox"
                checked={checked}
                onChange={(e) => setChecked(e.target.checked)}
                className="mt-0.5 h-4 w-4 shrink-0 rounded border-[var(--rv-border)] accent-[#0F766E] cursor-pointer"
              />
              <span className="text-xs leading-relaxed text-[var(--rv-text-muted)]">
                {t('consentCheckboxBefore')}
                <button
                  type="button"
                  data-testid="consent-open-terms"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setOpenLegalKind('terms');
                  }}
                  className="font-semibold text-[var(--rv-accent)] underline underline-offset-2 hover:opacity-85"
                >
                  {t('consentCheckboxTerms')}
                </button>
                {t('consentCheckboxAnd')}
                <button
                  type="button"
                  data-testid="consent-open-privacy"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setOpenLegalKind('privacy');
                  }}
                  className="font-semibold text-[var(--rv-accent)] underline underline-offset-2 hover:opacity-85"
                >
                  {t('consentCheckboxPrivacy')}
                </button>
                {t('consentCheckboxAfter')}
              </span>
            </label>

            <div className="flex items-center gap-2.5">
              {mode === 'install' && onCancel && (
                <button
                  type="button"
                  onClick={onCancel}
                  className="px-4 py-3 rounded-xl border border-[var(--rv-border)] text-sm font-semibold text-[var(--rv-text-muted)] hover:text-[var(--rv-text)] hover:bg-[var(--rv-surface-hover)] transition-colors"
                >
                  {t('commonCancel')}
                </button>
              )}
              <button
                type="button"
                data-testid="consent-submit-btn"
                disabled={!checked || submitting}
                onClick={() => void handleConfirm()}
                className="flex-1 inline-flex items-center justify-center gap-2 rv-brand-gradient px-5 py-3 rounded-xl text-sm font-semibold text-white shadow-lg transition-all disabled:opacity-40 disabled:cursor-not-allowed hover:opacity-95"
              >
                <ShieldCheck className="w-4 h-4" />
                {submitting
                  ? t('consentBtnProcessing')
                  : mode === 'install'
                    ? t('consentBtnInstall')
                    : t('consentBtnContinue')}
              </button>
            </div>
          </div>
        </div>
      </div>

      <LegalDocumentModal kind={openLegalKind} onClose={() => setOpenLegalKind(null)} />
    </>
  );
};
