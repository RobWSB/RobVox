/**
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 */

import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Copy, KeyRound, ShieldCheck } from 'lucide-react';
import { BottomSheet } from './BottomSheet';
import { useI18n } from '../contexts/I18nContext';
import {
  formatShortDate,
  normalizeBetaKey,
  type BetaKeyValidationStatus,
} from '../services/betaAccessService';

interface BetaActivationModalProps {
  open: boolean;
  onClose: () => void;
  serialNumber: string;
  onSubmitBetaKey: (key: string) => Promise<{
    ok: boolean;
    status: BetaKeyValidationStatus | 'registration-required';
    expiresAt?: number;
  }>;
}

export function BetaActivationModal({
  open,
  onClose,
  serialNumber,
  onSubmitBetaKey,
}: BetaActivationModalProps) {
  const { t, language } = useI18n();
  const [betaKey, setBetaKey] = useState('');
  const [copiedSerial, setCopiedSerial] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setBetaKey('');
      setErrorMsg(null);
      setSuccessMsg(null);
      setBusy(false);
      setCopiedSerial(false);
    }
  }, [open]);

  const handleCopySerial = async () => {
    try {
      await navigator.clipboard.writeText(serialNumber);
      setCopiedSerial(true);
      window.setTimeout(() => setCopiedSerial(false), 2000);
    } catch {
      // Fallback silently if clipboard restricted
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setBusy(true);

    try {
      const res = await onSubmitBetaKey(betaKey);
      if (res.status === 'registration-required') {
        // Parent context opens MiniRegistrationModal and auto-completes activation
        return;
      }
      if (!res.ok) {
        if (res.status === 'wrong-device') {
          setErrorMsg(t('betaErrorWrongDevice'));
        } else if (res.status === 'expired') {
          setErrorMsg(t('betaErrorExpired'));
        } else {
          setErrorMsg(t('betaErrorInvalid'));
        }
        return;
      }

      const locale = language === 'pt' ? 'pt-BR' : language;
      const dateStr = res.expiresAt ? formatShortDate(res.expiresAt, locale) : '';
      setSuccessMsg(t('betaActivatedSuccess', { date: dateStr }));
      window.setTimeout(() => {
        onClose();
      }, 1100);
    } finally {
      setBusy(false);
    }
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={t('betaModalTitle')}
      subtitle={t('betaModalSubtitle')}
      maxWidthClass="md:max-w-md"
      zIndexClass="z-[76]"
    >
      <form
        onSubmit={handleSubmit}
        className="space-y-4"
        data-testid="beta-activation-modal"
      >
        {/* Current device serial helper */}
        <div className="p-3.5 rounded-2xl bg-[#0E1117] border border-white/10 space-y-2">
          <p className="text-[11px] text-[#94A3B8] leading-snug">
            {t('betaSerialHint')}
          </p>
          <div className="flex items-center justify-between gap-2">
            <span
              data-testid="beta-modal-device-serial"
              className="text-sm font-mono font-bold text-[#38BDF8] tracking-wider select-text"
            >
              {serialNumber}
            </span>
            <button
              type="button"
              onClick={() => void handleCopySerial()}
              className="inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-xl bg-white/10 hover:bg-white/15 text-[11px] font-semibold text-white cursor-pointer active:scale-95 transition-transform"
            >
              {copiedSerial ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                  <span>{t('serialCopiedToast')}</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t('serialCopyBtnShort')}</span>
                </>
              )}
            </button>
          </div>
        </div>

        {errorMsg && (
          <div
            role="alert"
            data-testid="beta-activation-error"
            className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/35 text-xs text-rose-300"
          >
            {errorMsg}
          </div>
        )}

        {successMsg && (
          <div
            role="status"
            data-testid="beta-activation-success"
            className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-xs text-emerald-300 flex items-center gap-2"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{successMsg}</span>
          </div>
        )}

        <label className="block space-y-1.5">
          <span className="text-xs font-semibold text-rv-muted flex items-center gap-1.5">
            <KeyRound className="w-3.5 h-3.5 text-rv-accent" aria-hidden="true" />
            {t('betaKeyInputLabel')}
          </span>
          <input
            type="text"
            value={betaKey}
            onChange={(e) => setBetaKey(normalizeBetaKey(e.target.value))}
            placeholder="RVXB-XXXX-XXXX-XXXX-XXXX"
            maxLength={24}
            required
            autoCapitalize="characters"
            spellCheck={false}
            data-testid="beta-key-input"
            className="w-full min-h-[46px] px-3.5 rounded-xl bg-rv-surface border border-rv-border font-mono text-sm text-rv-text placeholder:text-rv-muted tracking-wider focus:outline-none focus:border-[#38BDF8]"
          />
        </label>

        <div className="p-3 rounded-xl bg-rv-surface border border-rv-border flex items-start gap-2.5">
          <ShieldCheck className="w-4 h-4 text-rv-accent shrink-0 mt-0.5" aria-hidden="true" />
          <p className="text-[11px] text-rv-muted leading-relaxed">
            {t('betaDeviceBindingNote')}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
          <button
            type="submit"
            disabled={busy || betaKey.length < 19}
            data-testid="beta-activate-submit-btn"
            className="flex-1 min-h-[46px] px-4 rounded-2xl rv-brand-cta text-sm font-semibold active:scale-[0.98] transition-transform disabled:opacity-55 cursor-pointer"
          >
            {busy ? t('betaActivatingBtn') : t('betaActivateBtn')}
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
