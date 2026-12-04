/**
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 */

import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Mail, ShieldCheck, User } from 'lucide-react';
import { BottomSheet } from './BottomSheet';
import { useI18n } from '../contexts/I18nContext';
import {
  extractFirstName,
  validateEmailFormat,
  type UserRegistrationRecord,
} from '../services/deviceIdentity';
import { sanitizePlainLabel } from '../utils/security';

interface MiniRegistrationModalProps {
  open: boolean;
  onClose: () => void;
  serialNumber: string;
  existingRegistration: UserRegistrationRecord | null;
  contextSubtitle?: string | null;
  onSave: (record: UserRegistrationRecord) => Promise<void>;
}

export function MiniRegistrationModal({
  open,
  onClose,
  serialNumber,
  existingRegistration,
  contextSubtitle,
  onSave,
}: MiniRegistrationModalProps) {
  const { t } = useI18n();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setFullName(existingRegistration?.fullName ?? '');
      setEmail(existingRegistration?.email ?? '');
      setErrorMsg(null);
      setSaving(false);
    }
  }, [open, existingRegistration]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const cleanedName = sanitizePlainLabel(fullName, 80);
    const cleanedEmail = email.trim().toLowerCase();

    if (cleanedName.length < 2) {
      setErrorMsg(t('miniRegErrorName'));
      return;
    }

    if (!validateEmailFormat(cleanedEmail)) {
      setErrorMsg(t('miniRegErrorEmail'));
      return;
    }

    setSaving(true);
    try {
      const now = Date.now();
      const record: UserRegistrationRecord = {
        fullName: cleanedName,
        firstName: extractFirstName(cleanedName),
        email: cleanedEmail,
        serialNumber,
        registeredAt: existingRegistration?.registeredAt ?? now,
        updatedAt: now,
      };
      await onSave(record);
    } catch {
      setErrorMsg(t('miniRegErrorSave'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={existingRegistration ? t('miniRegEditTitle') : t('miniRegTitle')}
      subtitle={contextSubtitle || t('miniRegSubtitle')}
      maxWidthClass="md:max-w-md"
      zIndexClass="z-[78]"
    >
      <form
        onSubmit={handleSubmit}
        className="space-y-4"
        data-testid="mini-registration-modal"
        noValidate
      >
        {errorMsg && (
          <div
            role="alert"
            data-testid="mini-reg-error"
            className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/35 text-xs text-rose-300"
          >
            {errorMsg}
          </div>
        )}

        <label className="block space-y-1.5">
          <span className="text-xs font-semibold text-rv-muted flex items-center gap-1.5">
            <User className="w-3.5 h-3.5 text-rv-accent" aria-hidden="true" />
            {t('miniRegNameLabel')}
          </span>
          <input
            type="text"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder={t('miniRegNamePlaceholder')}
            autoComplete="name"
            maxLength={80}
            required
            data-testid="mini-reg-name-input"
            className="w-full min-h-[44px] px-3.5 rounded-xl bg-rv-surface border border-rv-border text-sm text-rv-text placeholder:text-rv-muted focus:outline-none focus:border-[#38BDF8]"
          />
        </label>

        <label className="block space-y-1.5">
          <span className="text-xs font-semibold text-rv-muted flex items-center gap-1.5">
            <Mail className="w-3.5 h-3.5 text-rv-accent" aria-hidden="true" />
            {t('miniRegEmailLabel')}
          </span>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder={t('miniRegEmailPlaceholder')}
            autoComplete="email"
            maxLength={160}
            required
            data-testid="mini-reg-email-input"
            className="w-full min-h-[44px] px-3.5 rounded-xl bg-rv-surface border border-rv-border text-sm text-rv-text placeholder:text-rv-muted focus:outline-none focus:border-[#38BDF8]"
          />
        </label>

        <div className="p-3 rounded-xl bg-rv-surface border border-rv-border flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-rv-muted">{t('serialNumberLabel')}</span>
          <span
            data-testid="mini-reg-serial-readonly"
            className="text-xs font-mono font-semibold text-rv-text tracking-wider select-text"
          >
            {serialNumber}
          </span>
        </div>

        <div className="p-3 rounded-xl bg-[#0E1117] border border-white/10 flex items-start gap-2.5">
          <ShieldCheck className="w-4 h-4 text-[#38BDF8] shrink-0 mt-0.5" aria-hidden="true" />
          <p className="text-[11px] text-[#CBD5E1] leading-relaxed">
            {t('miniRegPrivacyNote')}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
          <button
            type="submit"
            disabled={saving}
            data-testid="mini-reg-submit-btn"
            className="flex-1 min-h-[46px] px-4 rounded-2xl rv-brand-cta text-sm font-semibold flex items-center justify-center gap-2 active:scale-[0.98] transition-transform disabled:opacity-60 cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
            <span>{saving ? t('miniRegSaving') : t('miniRegSaveBtn')}</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[46px] px-5 rounded-2xl bg-rv-surface border border-rv-border text-sm font-semibold text-rv-text hover:bg-rv-bg cursor-pointer"
          >
            {t('commonCancel')}
          </button>
        </div>
      </form>
    </BottomSheet>
  );
}
