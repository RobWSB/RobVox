/**
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 */

import { useEffect, useState, type FormEvent } from 'react';
import { Info, KeyRound, Mail, ShieldCheck } from 'lucide-react';
import { BottomSheet } from './BottomSheet';
import { useI18n } from '../contexts/I18nContext';
import { getPlatformAdapters } from '../services/platform/webAdapters';

interface SubscriberLoginModalProps {
  open: boolean;
  onClose: () => void;
  defaultEmail?: string;
}

export function SubscriberLoginModal({
  open,
  onClose,
  defaultEmail = '',
}: SubscriberLoginModalProps) {
  const { t } = useI18n();
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState(defaultEmail);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setStep('email');
      setEmail(defaultEmail);
      setCode('');
      setBusy(false);
      setErrorMsg(null);
      setInfoMsg(null);
    }
  }, [open, defaultEmail]);

  const handleRequestCode = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setBusy(true);
    try {
      const adapter = getPlatformAdapters().entitlementSync;
      const res = await adapter.requestEmailVerificationCode(email);
      if (res.status === 'invalid-email') {
        setErrorMsg(t('miniRegErrorEmail'));
        return;
      }
      if (res.status === 'preparing') {
        setInfoMsg(t('subscriberLoginPreparingMsg'));
        return;
      }
      if (res.sent) {
        setStep('code');
      } else {
        setErrorMsg(t('subscriberLoginErrorGeneric'));
      }
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyCode = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setBusy(true);
    try {
      const adapter = getPlatformAdapters().entitlementSync;
      const res = await adapter.verifyEmailCode(email, code);
      if (res.status === 'invalid-code') {
        setErrorMsg(t('subscriberLoginCodeInvalid'));
        return;
      }
      if (res.status === 'preparing') {
        setInfoMsg(t('subscriberLoginPreparingMsg'));
        return;
      }
      if (res.verified) {
        onClose();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={t('subscriberLoginTitle')}
      subtitle={t('subscriberLoginSubtitle')}
      maxWidthClass="md:max-w-md"
      zIndexClass="z-[76]"
    >
      <div className="space-y-4" data-testid="subscriber-login-modal">
        {errorMsg && (
          <div
            role="alert"
            data-testid="subscriber-login-error"
            className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/35 text-xs text-rose-300"
          >
            {errorMsg}
          </div>
        )}

        {infoMsg && (
          <div
            role="status"
            data-testid="subscriber-login-preparing"
            className="p-3.5 rounded-xl bg-[#38BDF8]/10 border border-[#38BDF8]/35 text-xs text-[#BAE6FD] flex items-start gap-2.5"
          >
            <Info className="w-4 h-4 text-[#38BDF8] shrink-0 mt-0.5" aria-hidden="true" />
            <span className="leading-relaxed">{infoMsg}</span>
          </div>
        )}

        {step === 'email' ? (
          <form onSubmit={handleRequestCode} className="space-y-4" noValidate>
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-rv-muted flex items-center gap-1.5">
                <Mail className="w-3.5 h-3.5 text-rv-accent" aria-hidden="true" />
                {t('subscriberLoginEmailLabel')}
              </span>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={t('miniRegEmailPlaceholder')}
                autoComplete="email"
                required
                data-testid="subscriber-login-email-input"
                className="w-full min-h-[46px] px-3.5 rounded-xl bg-rv-surface border border-rv-border text-sm text-rv-text placeholder:text-rv-muted focus:outline-none focus:border-[#38BDF8]"
              />
            </label>

            <div className="p-3 rounded-xl bg-[#0E1117] border border-white/10 flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-[#38BDF8] shrink-0 mt-0.5" aria-hidden="true" />
              <p className="text-[11px] text-[#CBD5E1] leading-relaxed">
                {t('subscriberLoginHelperNote')}
              </p>
            </div>

            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <button
                type="submit"
                disabled={busy}
                data-testid="subscriber-login-continue-btn"
                className="flex-1 min-h-[46px] px-4 rounded-2xl rv-brand-cta text-sm font-semibold active:scale-[0.98] transition-transform disabled:opacity-60 cursor-pointer"
              >
                {t('subscriberLoginSendCodeBtn')}
              </button>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[46px] px-5 rounded-2xl bg-rv-surface border border-rv-border text-sm font-semibold text-rv-text hover:bg-rv-bg cursor-pointer"
              >
                {t('commonClose')}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleVerifyCode} className="space-y-4" noValidate>
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-rv-muted flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-rv-accent" aria-hidden="true" />
                {t('subscriberLoginCodeLabel')}
              </span>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                placeholder="000000"
                required
                className="w-full min-h-[46px] px-3.5 rounded-xl bg-rv-surface border border-rv-border text-center font-mono text-lg tracking-[0.35em] text-rv-text focus:outline-none focus:border-[#38BDF8]"
              />
            </label>
            <button
              type="submit"
              disabled={busy || code.length < 6}
              className="w-full min-h-[46px] rounded-2xl rv-brand-cta text-sm font-semibold disabled:opacity-60 cursor-pointer"
            >
              {t('subscriberLoginVerifyBtn')}
            </button>
          </form>
        )}
      </div>
    </BottomSheet>
  );
}
