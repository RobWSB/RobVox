/**
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 */

import { useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Crown,
  KeyRound,
  LifeBuoy,
  Mail,
  Pencil,
  Settings,
  ShieldCheck,
  Sparkles,
  User,
} from 'lucide-react';
import { BottomSheet } from './BottomSheet';
import { RobVoxLogo } from './RobVoxLogo';
import { useAppInstall } from '../contexts/AppInstallContext';
import { useI18n } from '../contexts/I18nContext';
import { formatShortDate } from '../services/betaAccessService';

interface ProfileModalProps {
  open: boolean;
  onClose: () => void;
  onOpenSettings: () => void;
  onOpenSupport: () => void;
}

export function ProfileModal({
  open,
  onClose,
  onOpenSettings,
  onOpenSupport,
}: ProfileModalProps) {
  const { t, language } = useI18n();
  const {
    activePlan,
    serialNumber,
    userRegistration,
    betaAccess,
    isBetaActive,
    openMiniRegistrationModal,
    openBetaActivationModal,
    openSubscriberLoginModal,
    openPlusLimitModal,
  } = useAppInstall();

  const [copiedSerial, setCopiedSerial] = useState(false);

  const handleCopySerial = async () => {
    try {
      await navigator.clipboard.writeText(serialNumber);
      setCopiedSerial(true);
      window.setTimeout(() => setCopiedSerial(false), 2200);
    } catch {
      // Fallback copy via textarea for restricted browsers
      try {
        const el = document.createElement('textarea');
        el.value = serialNumber;
        el.setAttribute('readonly', '');
        el.style.position = 'fixed';
        el.style.opacity = '0';
        document.body.appendChild(el);
        el.select();
        document.execCommand('copy');
        document.body.removeChild(el);
        setCopiedSerial(true);
        window.setTimeout(() => setCopiedSerial(false), 2200);
      } catch {
        // Ignore
      }
    }
  };

  const locale = language === 'pt' ? 'pt-BR' : language;
  const betaExpiryStr = betaAccess?.expiresAt
    ? formatShortDate(betaAccess.expiresAt, locale)
    : '';

  const planHeading = isBetaActive
    ? t('betaBadgeValidUntil', { date: betaExpiryStr })
    : activePlan === 'plus'
      ? t('planPlusName')
      : activePlan === 'basic'
        ? t('planBasicName')
        : t('profileFreeNoRegBadge');

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={t('profileTitle')}
      subtitle={t('profileSubtitle')}
      maxWidthClass="md:max-w-lg"
    >
      <div className="space-y-4" data-testid="profile-modal">
        {/* Plan & Identity Hero Card */}
        <section className="rounded-3xl rv-brand-surface border border-[#38BDF8]/25 p-4 sm:p-5 space-y-4">
          <div className="flex items-center gap-3.5">
            <RobVoxLogo size={48} className="shrink-0 rounded-2xl shadow-md" />
            <div className="min-w-0 flex-1 space-y-1">
              <p className="text-base font-bold text-white truncate">
                {userRegistration ? userRegistration.fullName : 'RobVox'}
              </p>
              <p
                data-testid="profile-plan-badge"
                className="text-xs font-semibold text-[#38BDF8] inline-flex items-center gap-1.5"
              >
                {isBetaActive ? (
                  <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                ) : activePlan !== 'free' ? (
                  <Crown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                ) : (
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                )}
                <span>{planHeading}</span>
              </p>
            </div>
          </div>

          {/* Automatic Device Serial Number + 1-Tap Copy */}
          <div className="p-3.5 rounded-2xl bg-black/35 border border-white/10 flex flex-wrap items-center justify-between gap-2.5">
            <div className="min-w-0 space-y-0.5">
              <p className="text-[11px] font-medium text-[#94A3B8]">{t('serialNumberLabel')}</p>
              <p
                data-testid="profile-serial-number"
                className="text-sm font-mono font-bold text-white tracking-wider select-text"
              >
                {serialNumber}
              </p>
            </div>

            <button
              type="button"
              onClick={() => void handleCopySerial()}
              data-testid="profile-copy-serial-btn"
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-xl bg-white/10 hover:bg-white/15 border border-[#38BDF8]/30 text-xs font-semibold text-white active:scale-95 transition-transform cursor-pointer whitespace-nowrap"
            >
              {copiedSerial ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                  <span data-testid="profile-serial-copied-msg">{t('serialCopiedToast')}</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-[#38BDF8]" aria-hidden="true" />
                  <span>{t('serialCopyBtn')}</span>
                </>
              )}
            </button>
          </div>
        </section>

        {/* Registered User Data Card (shown when registered) */}
        {userRegistration && (
          <section
            data-testid="profile-registration-card"
            className="p-4 rounded-2xl bg-rv-surface border border-rv-border flex items-center justify-between gap-3"
          >
            <div className="min-w-0 space-y-1">
              <p className="text-xs font-semibold text-rv-text flex items-center gap-1.5">
                <User className="w-3.5 h-3.5 text-rv-accent" aria-hidden="true" />
                {t('profileMyRegTitle')}
              </p>
              <p className="text-xs text-rv-text truncate">{userRegistration.fullName}</p>
              <p className="text-[11px] text-rv-muted truncate">{userRegistration.email}</p>
            </div>
            <button
              type="button"
              onClick={() => openMiniRegistrationModal()}
              data-testid="profile-edit-registration-btn"
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl bg-rv-elevated border border-rv-border text-xs font-semibold text-rv-text hover:bg-rv-hover active:scale-95 transition-transform cursor-pointer shrink-0"
            >
              <Pencil className="w-3.5 h-3.5 text-rv-accent" aria-hidden="true" />
              <span>{t('profileEditRegBtn')}</span>
            </button>
          </section>
        )}

        {/* Quick Actions List */}
        <section className="space-y-2">
          {/* Plans Overview */}
          <button
            type="button"
            onClick={() => {
              onClose();
              openPlusLimitModal();
            }}
            data-testid="profile-view-plans-btn"
            className="w-full min-h-[48px] px-4 rounded-2xl bg-rv-surface border border-rv-border hover:bg-rv-hover flex items-center justify-between gap-3 text-left active:scale-[0.99] transition-transform cursor-pointer"
          >
            <span className="inline-flex items-center gap-3 min-w-0">
              <Crown className="w-4 h-4 text-[#38BDF8] shrink-0" aria-hidden="true" />
              <span className="text-xs font-semibold text-rv-text truncate">
                {t('profilePlansBtn')}
              </span>
            </span>
          </button>

          {/* Discreet Beta Tester Activation */}
          <button
            type="button"
            onClick={() => openBetaActivationModal()}
            data-testid="profile-activate-beta-btn"
            className="w-full min-h-[48px] px-4 rounded-2xl bg-rv-surface border border-rv-border hover:bg-rv-hover flex items-center justify-between gap-3 text-left active:scale-[0.99] transition-transform cursor-pointer"
          >
            <span className="inline-flex items-center gap-3 min-w-0">
              <KeyRound className="w-4 h-4 text-rv-accent shrink-0" aria-hidden="true" />
              <span className="text-xs font-semibold text-rv-text truncate">
                {t('betaOpenBtn')}
              </span>
            </span>
          </button>

          {/* Already a subscriber? Passwordless Email Access */}
          <button
            type="button"
            onClick={() => openSubscriberLoginModal()}
            data-testid="profile-subscriber-login-btn"
            className="w-full min-h-[48px] px-4 rounded-2xl bg-rv-surface border border-rv-border hover:bg-rv-hover flex items-center justify-between gap-3 text-left active:scale-[0.99] transition-transform cursor-pointer"
          >
            <span className="inline-flex items-center gap-3 min-w-0">
              <Mail className="w-4 h-4 text-rv-accent shrink-0" aria-hidden="true" />
              <span className="text-xs font-semibold text-rv-text truncate">
                {t('subscriberLoginLinkBtn')}
              </span>
            </span>
          </button>

          {/* Discreet App Settings Shortcut */}
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenSettings();
            }}
            data-testid="profile-open-settings-btn"
            className="w-full min-h-[48px] px-4 rounded-2xl bg-rv-surface border border-rv-border hover:bg-rv-hover flex items-center justify-between gap-3 text-left active:scale-[0.99] transition-transform cursor-pointer"
          >
            <span className="inline-flex items-center gap-3 min-w-0">
              <Settings className="w-4 h-4 text-rv-muted shrink-0" aria-hidden="true" />
              <span className="text-xs font-semibold text-rv-text truncate">
                {t('profileAppSettingsBtn')}
              </span>
            </span>
          </button>

          {/* Support / Report Issue */}
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenSupport();
            }}
            data-testid="profile-report-problem-btn"
            className="w-full min-h-[48px] px-4 rounded-2xl bg-rv-surface border border-rv-border hover:bg-rv-hover flex items-center justify-between gap-3 text-left active:scale-[0.99] transition-transform cursor-pointer"
          >
            <span className="inline-flex items-center gap-3 min-w-0">
              <LifeBuoy className="w-4 h-4 text-rv-muted shrink-0" aria-hidden="true" />
              <span className="text-xs font-semibold text-rv-text truncate">
                {t('settingsSupportReportBtn')}
              </span>
            </span>
          </button>
        </section>
      </div>
    </BottomSheet>
  );
}
