/**
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 */

import { useEffect, useState, type FormEvent } from 'react';
import { Bug, Camera, CheckCircle2, Mail, ShieldCheck, Trash2 } from 'lucide-react';
import { BottomSheet } from './BottomSheet';
import { useI18n } from '../contexts/I18nContext';
import type { TranslationDictionary } from '../utils/i18n';
import {
  submitSupportReport,
  type SanitizedAppDiagnostics,
  type SupportIssueCategory,
} from '../services/supportService';
import { sanitizeSafeImageSrc } from '../utils/security';

interface SupportReportModalProps {
  open: boolean;
  onClose: () => void;
  screenshotDataUrl: string | null;
  diagnostics: SanitizedAppDiagnostics | null;
  onRemoveScreenshot: () => void;
}

const CATEGORIES: Array<{ id: SupportIssueCategory; labelKey: keyof TranslationDictionary }> = [
  { id: 'audio-narration', labelKey: 'supportCatAudio' },
  { id: 'voice-download', labelKey: 'supportCatVoice' },
  { id: 'reading-pdf', labelKey: 'supportCatReading' },
  { id: 'translation', labelKey: 'supportCatTranslation' },
  { id: 'camera', labelKey: 'supportCatCamera' },
  { id: 'other', labelKey: 'supportCatOther' },
];

export function SupportReportModal({
  open,
  onClose,
  screenshotDataUrl,
  diagnostics,
  onRemoveScreenshot,
}: SupportReportModalProps) {
  const { t } = useI18n();
  const [category, setCategory] = useState<SupportIssueCategory>('audio-narration');
  const [description, setDescription] = useState('');
  const [returnEmail, setReturnEmail] = useState('');
  const [includeScreenshot, setIncludeScreenshot] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [resultNotice, setResultNotice] = useState<{
    kind: 'info' | 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (!open) {
      setDescription('');
      setReturnEmail('');
      setIncludeScreenshot(true);
      setResultNotice(null);
      setSubmitting(false);
    }
  }, [open]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!diagnostics) return;
    setSubmitting(true);
    try {
      const res = await submitSupportReport({
        category,
        description,
        returnEmail: diagnostics.userIdentity ? undefined : returnEmail.trim() || undefined,
        includeScreenshot: includeScreenshot && Boolean(screenshotDataUrl),
        screenshotDataUrl: includeScreenshot ? screenshotDataUrl : null,
        diagnostics,
      });
      if (res.status === 'sent') {
        setResultNotice({ kind: 'success', text: res.message });
      } else if (res.status === 'preview-locked') {
        setResultNotice({ kind: 'info', text: t('supportChannelPreparing') });
      } else {
        setResultNotice({ kind: 'error', text: res.message });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const registeredUser = diagnostics?.userIdentity ?? null;

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={t('supportModalTitle')}
      subtitle={t('supportModalSubtitle')}
      maxWidthClass="md:max-w-lg"
      zIndexClass="z-[75]"
    >
      <form onSubmit={handleSubmit} className="space-y-4" data-testid="support-report-modal">
        {/* Category selector */}
        <div className="space-y-2">
          <span className="text-xs font-semibold text-rv-muted">{t('supportCategoryLabel')}</span>
          <div className="grid grid-cols-2 gap-2">
            {CATEGORIES.map((cat) => {
              const active = category === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setCategory(cat.id)}
                  data-testid={`support-cat-${cat.id}`}
                  className={`min-h-[40px] px-3 py-2 rounded-xl border text-xs font-semibold text-left transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#0F766E]/20 border-[#38BDF8] text-rv-text'
                      : 'bg-rv-surface border-rv-border text-rv-muted hover:text-rv-text'
                  }`}
                >
                  {t(cat.labelKey)}
                </button>
              );
            })}
          </div>
        </div>

        {/* Description textarea */}
        <label className="block space-y-1.5">
          <span className="text-xs font-semibold text-rv-muted">{t('supportDescriptionLabel')}</span>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={3}
            maxLength={600}
            required
            data-testid="support-description-input"
            placeholder={t('supportDescriptionPlaceholder')}
            className="w-full p-3 rounded-xl bg-rv-surface border border-rv-border text-sm text-rv-text placeholder:text-rv-muted focus:outline-none focus:border-[#38BDF8] resize-none"
          />
        </label>

        {/* Unregistered Free users: optional return email (no forced registration) */}
        {!registeredUser && (
          <label className="block space-y-1.5" data-testid="support-free-return-email-field">
            <span className="text-xs font-semibold text-rv-muted flex items-center gap-1.5">
              <Mail className="w-3.5 h-3.5 text-rv-accent" aria-hidden="true" />
              {t('supportOptionalEmailLabel')}
            </span>
            <input
              type="email"
              value={returnEmail}
              onChange={(e) => setReturnEmail(e.target.value)}
              placeholder={t('miniRegEmailPlaceholder')}
              maxLength={160}
              data-testid="support-return-email-input"
              className="w-full min-h-[42px] px-3.5 rounded-xl bg-rv-surface border border-rv-border text-sm text-rv-text placeholder:text-rv-muted focus:outline-none focus:border-[#38BDF8]"
            />
            {diagnostics?.serialNumber && (
              <p className="text-[11px] text-rv-muted leading-snug">
                {t('supportSerialTaggedHint', { serial: diagnostics.serialNumber })}
              </p>
            )}
          </label>
        )}

        {/* Auto-captured RAM screenshot thumbnail */}
        {screenshotDataUrl && (
          <div
            className="p-3 rounded-2xl bg-rv-surface border border-rv-border space-y-2.5"
            data-testid="support-screenshot-box"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Camera className="w-4 h-4 text-[#38BDF8]" />
                <span className="text-xs font-semibold text-rv-text">
                  {t('supportScreenshotTitle')}
                </span>
              </div>
              <button
                type="button"
                onClick={onRemoveScreenshot}
                data-testid="support-remove-screenshot"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold text-rose-400 hover:bg-rose-500/10 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {t('supportScreenshotRemove')}
              </button>
            </div>

            <div className="flex items-center gap-3">
              {sanitizeSafeImageSrc(screenshotDataUrl) && (
                <img
                  src={sanitizeSafeImageSrc(screenshotDataUrl)!}
                  alt={t('supportScreenshotTitle')}
                  className={`w-24 h-16 object-cover rounded-lg border border-rv-border transition-opacity ${
                    includeScreenshot ? 'opacity-100' : 'opacity-35'
                  }`}
                />
              )}
              <label className="flex items-start gap-2 text-xs text-rv-muted cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeScreenshot}
                  onChange={(e) => setIncludeScreenshot(e.target.checked)}
                  className="mt-0.5 accent-[#38BDF8]"
                />
                <span>{t('supportScreenshotToggle')}</span>
              </label>
            </div>
          </div>
        )}

        {/* Registered identity footer (Basic / Plus / Beta) */}
        {registeredUser && diagnostics?.serialNumber && (
          <div
            data-testid="support-registered-identity-footer"
            className="p-3 rounded-xl bg-rv-surface border border-rv-border text-[11px] text-rv-muted leading-relaxed"
          >
            {t('supportRegisteredIdentityFooter', {
              name: registeredUser.name,
              email: registeredUser.email,
              serial: diagnostics.serialNumber,
            })}
          </div>
        )}

        {/* Privacy guarantee box */}
        <div className="p-3 rounded-xl bg-[#0E1117] border border-white/10 flex items-start gap-2.5">
          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
          <p className="text-[11px] text-[#CBD5E1] leading-relaxed">
            {t('supportPrivacyNotice')}
          </p>
        </div>

        {/* Status notice */}
        {resultNotice && (
          <div
            data-testid="support-result-notice"
            className={`p-3 rounded-xl border text-xs flex items-start gap-2 ${
              resultNotice.kind === 'success'
                ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                : resultNotice.kind === 'error'
                  ? 'bg-rose-500/15 border-rose-500/35 text-rose-300'
                  : 'bg-[#38BDF8]/10 border-[#38BDF8]/35 text-[#BAE6FD]'
            }`}
          >
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{resultNotice.text}</span>
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
          <button
            type="submit"
            disabled={submitting}
            data-testid="support-submit-btn"
            className="flex-1 min-h-[46px] px-4 rounded-2xl bg-gradient-to-r from-[#0F766E] to-[#38BDF8] text-white text-sm font-semibold flex items-center justify-center gap-2 active:scale-[0.98] transition-transform disabled:opacity-60 cursor-pointer"
          >
            <Bug className="w-4 h-4" />
            {submitting ? t('supportSending') : t('supportSendBtn')}
          </button>
          <button
            type="button"
            onClick={onClose}
            data-testid="support-close-btn"
            className="min-h-[46px] px-5 rounded-2xl bg-rv-surface border border-rv-border text-sm font-semibold text-rv-text hover:bg-rv-bg cursor-pointer"
          >
            {t('commonClose')}
          </button>
        </div>
      </form>
    </BottomSheet>
  );
}
