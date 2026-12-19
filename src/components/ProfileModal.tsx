/**
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 */

import { useRef, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Crown,
  KeyRound,
  Laptop,
  LifeBuoy,
  Mail,
  Pencil,
  RefreshCw,
  Settings,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Tablet,
  User,
} from 'lucide-react';
import { BottomSheet } from './BottomSheet';
import { RobVoxLogo } from './RobVoxLogo';
import { DEVELOPER_IDENTITY } from '../utils/appAuthorship';
import { AdminPinGeneratorModal } from './AdminPinGeneratorModal';
import { useAppInstall } from '../contexts/AppInstallContext';
import { useI18n } from '../contexts/I18nContext';
import { formatShortDate } from '../services/betaAccessService';
import {
  buildLicenseSlotsViewModel,
  getPlatformSlotLabel,
} from '../utils/licenseLogic';

interface ProfileModalProps {
  open: boolean;
  onClose: () => void;
  onOpenSettings: () => void;
  onOpenSupport: () => void;
}

const ROBVOX_APP_VERSION = '1.0.0';
const ADMIN_VERSION_TAP_TARGET = 7;
const ADMIN_TAP_RESET_MS = 4000;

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
    devicePlatformSlot,
    onlineLicense,
    userRegistration,
    betaAccess,
    isBetaActive,
    openMiniRegistrationModal,
    openSubscriberLoginModal,
    openPlusLimitModal,
    activateUnifiedCode,
    refreshOnlineLicenseStatus,
  } = useAppInstall();

  const [copiedSerial, setCopiedSerial] = useState(false);
  const [codeInput, setCodeInput] = useState('');
  const [activatingCode, setActivatingCode] = useState(false);
  const [codeFeedback, setCodeFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [refreshingSlots, setRefreshingSlots] = useState(false);

  // Secret 7-tap version trigger for PIN 2026 Admin Generator
  const [adminGeneratorOpen, setAdminGeneratorOpen] = useState(false);
  const versionTapCountRef = useRef(0);
  const versionTapTimerRef = useRef<number | null>(null);

  const handleVersionTap = () => {
    if (versionTapTimerRef.current !== null) {
      window.clearTimeout(versionTapTimerRef.current);
    }
    versionTapCountRef.current += 1;
    if (versionTapCountRef.current >= ADMIN_VERSION_TAP_TARGET) {
      versionTapCountRef.current = 0;
      versionTapTimerRef.current = null;
      setAdminGeneratorOpen(true);
      return;
    }
    versionTapTimerRef.current = window.setTimeout(() => {
      versionTapCountRef.current = 0;
      versionTapTimerRef.current = null;
    }, ADMIN_TAP_RESET_MS);
  };

  const handleCopySerial = async () => {
    try {
      await navigator.clipboard.writeText(serialNumber);
      setCopiedSerial(true);
      window.setTimeout(() => setCopiedSerial(false), 2200);
    } catch {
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
        // Ignore clipboard failure
      }
    }
  };

  const handleSubmitActivationCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!codeInput.trim() || activatingCode) return;
    setActivatingCode(true);
    setCodeFeedback(null);
    const res = await activateUnifiedCode(codeInput);
    setActivatingCode(false);
    if (res.ok && res.status === 'activated') {
      setCodeInput('');
      setCodeFeedback({ type: 'success', message: res.message });
    } else if (res.ok && res.status === 'confirm-required') {
      setCodeFeedback(null);
    } else {
      setCodeFeedback({ type: 'error', message: res.message });
    }
  };

  const handleRefreshSlots = async () => {
    setRefreshingSlots(true);
    await refreshOnlineLicenseStatus();
    setRefreshingSlots(false);
  };

  const locale = language === 'pt' ? 'pt-BR' : language;
  const betaExpiryStr = betaAccess?.expiresAt
    ? formatShortDate(betaAccess.expiresAt, locale)
    : '';

  const planHeading = onlineLicense
    ? onlineLicense.plan === 'plus'
      ? `${t('planPlusName')} • Licença Perpétua (3 Dispositivos)`
      : `${t('planBasicName')} • Licença Perpétua (1 Dispositivo)`
    : isBetaActive
      ? t('betaBadgeValidUntil', { date: betaExpiryStr })
      : activePlan === 'plus'
        ? `${t('planPlusName')} • Licença Perpétua (3 Dispositivos)`
        : activePlan === 'basic'
          ? `${t('planBasicName')} • Licença Perpétua (1 Dispositivo)`
          : t('profileFreeNoRegBadge');

  const slotItems = buildLicenseSlotsViewModel(
    onlineLicense?.slots,
    devicePlatformSlot,
    serialNumber
  );

  return (
    <>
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
              <RobVoxLogo
                size={48}
                interactive
                ariaLabel="Sobre o RobVox"
                className="shrink-0 rounded-2xl shadow-md"
              />
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-base font-bold text-white truncate">
                  {userRegistration ? userRegistration.fullName : 'RobVox'}
                </p>
                <p
                  data-testid="profile-plan-badge"
                  className="text-xs font-semibold text-[#38BDF8] inline-flex items-center gap-1.5"
                >
                  {isBetaActive && !onlineLicense ? (
                    <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  ) : activePlan !== 'free' ? (
                    <Crown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  ) : (
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  )}
                  <span className="truncate">{planHeading}</span>
                </p>
              </div>
            </div>

            {/* Automatic Device Serial Number (`RVX-XXXX-XXXX`) + "Copiar ID" */}
            <div className="p-3.5 rounded-2xl bg-black/35 border border-white/10 flex flex-wrap items-center justify-between gap-2.5">
              <div className="min-w-0 space-y-0.5">
                <p className="text-[11px] font-medium text-[#94A3B8]">
                  {t('serialNumberLabel')} • {getPlatformSlotLabel(devicePlatformSlot)}
                </p>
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
                    <span>Copiar ID</span>
                  </>
                )}
              </button>
            </div>
          </section>

          {/* Ativar Licença / Código (Online 3-Device License OR Offline Beta Code) */}
          <section
            data-testid="profile-activate-code-section"
            className="p-4 rounded-2xl bg-rv-surface border border-rv-border space-y-3"
          >
            <div className="space-y-0.5">
              <h3 className="text-xs font-semibold text-rv-text flex items-center gap-1.5">
                <KeyRound className="w-4 h-4 text-rv-accent shrink-0" aria-hidden="true" />
                <span>Ativar Licença / Código</span>
              </h3>
              <p className="text-[11px] text-rv-muted leading-relaxed">
                Insira sua licença online (RVX-BAS-... / RVX-PLS-...) ou código Beta offline (RVX-B15, B30, VIP, DEV).
              </p>
            </div>

            <form
              onSubmit={(e) => void handleSubmitActivationCode(e)}
              className="flex items-center gap-2"
              data-testid="profile-activate-code-form"
            >
              <input
                type="text"
                value={codeInput}
                onChange={(e) => {
                  setCodeInput(e.target.value.toUpperCase());
                  setCodeFeedback(null);
                }}
                placeholder="RVX-PLS-XXXX-XXXX"
                autoComplete="off"
                spellCheck={false}
                data-testid="profile-activate-code-input"
                className="flex-1 min-w-0 min-h-[44px] px-3.5 rounded-xl bg-rv-elevated border border-rv-border text-xs font-mono tracking-wider text-rv-text placeholder:text-rv-muted focus:border-rv-accent focus:outline-none"
              />
              <button
                type="submit"
                disabled={activatingCode || !codeInput.trim()}
                data-testid="profile-activate-code-submit"
                className="min-h-[44px] px-4 rounded-xl rv-brand-cta text-xs font-semibold active:scale-95 transition-transform cursor-pointer disabled:opacity-50 shrink-0"
              >
                {activatingCode ? 'Validando...' : 'Ativar'}
              </button>
            </form>

            {codeFeedback && (
              <p
                role={codeFeedback.type === 'error' ? 'alert' : 'status'}
                data-testid="profile-activate-code-feedback"
                className={`text-xs px-3 py-2 rounded-xl border leading-relaxed ${
                  codeFeedback.type === 'success'
                    ? 'bg-rv-accent-soft/70 text-rv-text border-rv-accent/40'
                    : 'bg-rv-danger-soft text-rv-danger border-rv-danger/30'
                }`}
              >
                {codeFeedback.message}
              </p>
            )}
          </section>

          {/* Dispositivos Vinculados à Licença (1 Celular + 1 Tablet + 1 Computador) */}
          <section
            data-testid="profile-linked-devices-panel"
            className="p-4 rounded-2xl bg-rv-surface border border-rv-border space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-xs font-semibold text-rv-text">
                  Dispositivos Vinculados à Licença
                </h3>
                <p className="text-[11px] text-rv-muted truncate">
                  {onlineLicense
                    ? `${onlineLicense.licenseKey} • Sincronização automática ativa`
                    : 'Cada licença inclui 1 Celular, 1 Tablet e 1 Computador'}
                </p>
              </div>
              {onlineLicense && (
                <button
                  type="button"
                  disabled={refreshingSlots}
                  onClick={() => void handleRefreshSlots()}
                  aria-label="Atualizar dispositivos vinculados"
                  className="min-h-[34px] min-w-[34px] rounded-xl border border-rv-border bg-rv-elevated flex items-center justify-center text-rv-muted hover:text-rv-text cursor-pointer shrink-0"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${refreshingSlots ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                </button>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2">
              {slotItems.map((slot) => {
                const Icon =
                  slot.platform === 'phone'
                    ? Smartphone
                    : slot.platform === 'tablet'
                      ? Tablet
                      : Laptop;
                const badgeClass =
                  slot.status === 'active-here'
                    ? 'text-[#38BDF8] bg-[#38BDF8]/15 border-[#38BDF8]/40'
                    : slot.status === 'linked-other'
                      ? 'text-emerald-400 bg-emerald-500/15 border-emerald-500/35'
                      : 'text-rv-muted bg-rv-elevated border-rv-border';

                return (
                  <div
                    key={slot.platform}
                    data-testid={`license-slot-${slot.platform}`}
                    data-slot-status={slot.status}
                    className="p-2.5 rounded-xl bg-rv-elevated border border-rv-border/80 flex flex-col items-center text-center gap-1.5"
                  >
                    <Icon
                      className={`w-4 h-4 ${
                        slot.status === 'available' ? 'text-rv-muted' : 'text-[#38BDF8]'
                      }`}
                      aria-hidden="true"
                    />
                    <span className="text-[11px] font-semibold text-rv-text">{slot.label}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded-md border text-[10px] font-semibold leading-tight ${badgeClass}`}
                    >
                      {slot.statusLabel}
                    </span>
                  </div>
                );
              })}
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

          {/* Discreet App Version Footer (7 consecutive taps opens Secret PIN 2026 Admin Generator) */}
          <div className="pt-2 text-center select-none space-y-0.5">
            <button
              type="button"
              onClick={handleVersionTap}
              data-testid="profile-app-version"
              className="text-[11px] font-medium text-rv-muted/75 hover:text-rv-muted px-3 py-1 rounded-lg cursor-default"
            >
              RobVox v{ROBVOX_APP_VERSION}
            </button>
            <p className="text-[10px] text-rv-muted/70">{DEVELOPER_IDENTITY}</p>
          </div>
        </div>
      </BottomSheet>

      <AdminPinGeneratorModal
        open={adminGeneratorOpen}
        onClose={() => setAdminGeneratorOpen(false)}
        currentDeviceSerial={serialNumber}
      />
    </>
  );
}
