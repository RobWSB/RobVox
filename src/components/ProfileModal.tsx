/**
 * RobVox — Aplicativo de Leitura e Narração
 * Desenvolvedor: RWSB Ecossistema de Soluções Inteligentes
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 RWSB Ecossistema de Soluções Inteligentes. Todos os direitos reservados.
 */

import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Copy,
  Crown,
  ExternalLink,
  KeyRound,
  Laptop,
  LifeBuoy,
  LogOut,
  Mail,
  Pencil,
  RefreshCw,
  Settings,
  ShieldCheck,
  Smartphone,
  Tablet,
  Trash2,
  User,
} from 'lucide-react';
import { BottomSheet } from './BottomSheet';
import { RobVoxLogo } from './RobVoxLogo';
import { DEVELOPER_IDENTITY } from '../utils/appAuthorship';
import { APP_VERSION } from '../config.js';
import { PRIVACY_POLICY_ROUTE, handleSpaLinkClick } from '../utils/appRoutes';
import { AdminPinGeneratorModal } from './AdminPinGeneratorModal';
import { useAppInstall } from '../contexts/AppInstallContext';
import { useAppLicense } from '../contexts/LicenseContext';
import { useI18n } from '../contexts/I18nContext';
import {
  buildLicenseSlotsViewModel,
  getPlatformSlotLabel,
} from '../utils/licenseLogic';
import {
  checkForUnifiedAppUpdate,
  requestOpenUpdateModal,
} from '../services/updateService';

interface ProfileModalProps {
  open: boolean;
  onClose: () => void;
  onOpenSettings: () => void;
  onOpenSupport: () => void;
}

const ADMIN_VERSION_TAP_TARGET = 7;
const ADMIN_TAP_RESET_MS = 4000;

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const el = document.createElement('textarea');
      el.value = text;
      el.setAttribute('readonly', '');
      el.style.position = 'fixed';
      el.style.opacity = '0';
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
      return true;
    } catch {
      return false;
    }
  }
}

export function ProfileModal({
  open,
  onClose,
  onOpenSettings,
  onOpenSupport,
}: ProfileModalProps) {
  const { t } = useI18n();
  const {
    activePlan,
    serialNumber,
    devicePlatformSlot,
    onlineLicense,
    userRegistration,
    openMiniRegistrationModal,
    openSubscriberLoginModal,
    openPlusLimitModal,
    refreshOnlineLicenseStatus,
  } = useAppInstall();
  const {
    userId: authUserId,
    userEmail: authEmail,
    tier: licenseTier,
    plusSerialCode,
    plusDevicesSummary,
    licenseDevices,
    deviceSlotsLabel,
    loadingDevices,
    activatePlusSerial,
    refreshLicense,
    refreshMyDevices,
    registerDeviceNow,
    removeUserDevice,
    signOutAccount,
    openDeleteAccountModal,
  } = useAppLicense();

  const [copiedSerial, setCopiedSerial] = useState(false);
  const [copiedPlusCode, setCopiedPlusCode] = useState(false);
  const [refreshingSlots, setRefreshingSlots] = useState(false);
  const [refreshingLicense, setRefreshingLicense] = useState(false);
  const [licenseRefreshFeedback, setLicenseRefreshFeedback] = useState<{
    type: 'success' | 'info' | 'error';
    message: string;
  } | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [removingDeviceId, setRemovingDeviceId] = useState<string | null>(null);
  const [deviceActionFeedback, setDeviceActionFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [checkingAppUpdate, setCheckingAppUpdate] = useState(false);
  const [appUpdateFeedback, setAppUpdateFeedback] = useState<string | null>(null);

  // Revalida silenciosamente o status da licença no Supabase sempre que o Perfil for aberto
  useEffect(() => {
    if (!open) {
      setLicenseRefreshFeedback(null);
      setAppUpdateFeedback(null);
      return;
    }
    void refreshLicense();
  }, [open, refreshLicense]);

  const handleCheckAppUpdatesFromProfile = async () => {
    if (checkingAppUpdate) return;
    setCheckingAppUpdate(true);
    setAppUpdateFeedback(null);
    try {
      const result = await checkForUnifiedAppUpdate({
        force: true,
        currentVersion: APP_VERSION,
      });
      if (result.status === 'update-available' && result.update) {
        onClose();
        requestOpenUpdateModal(result.update);
        return;
      }
      if (result.status === 'offline' || result.status === 'error') {
        setAppUpdateFeedback(
          result.message ?? 'Sem conexão para verificar atualizações agora.'
        );
        return;
      }
      setAppUpdateFeedback(result.message ?? 'Você já está na versão mais recente.');
    } finally {
      setCheckingAppUpdate(false);
    }
  };

  // Plus 3-device serial activation input state (for secondary Tablet/PC/Phone)
  const [serialInput, setSerialInput] = useState('');
  const [activatingSerial, setActivatingSerial] = useState(false);
  const [serialFeedback, setSerialFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // Secret 7-tap version trigger for Server-Verified Admin Generator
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
    if (await copyTextToClipboard(serialNumber)) {
      setCopiedSerial(true);
      window.setTimeout(() => setCopiedSerial(false), 2200);
    }
  };

  const handleCopyPlusCode = async () => {
    if (!plusSerialCode) return;
    if (await copyTextToClipboard(plusSerialCode)) {
      setCopiedPlusCode(true);
      window.setTimeout(() => setCopiedPlusCode(false), 2200);
    }
  };

  const handleRefreshLicenseStatus = async () => {
    if (refreshingLicense) return;
    setRefreshingLicense(true);
    setLicenseRefreshFeedback(null);
    try {
      const [latestLicense] = await Promise.all([
        refreshLicense(),
        refreshOnlineLicenseStatus(),
        authUserId ? refreshMyDevices() : Promise.resolve([]),
      ]);

      if (
        latestLicense.source === 'cache_offline' ||
        latestLicense.source === 'cache_fallback'
      ) {
        setLicenseRefreshFeedback({
          type: 'info',
          message: 'Sem conexão com o servidor. Exibindo o último status salvo localmente.',
        });
      } else if (latestLicense.tier === 'plus') {
        setLicenseRefreshFeedback({
          type: 'success',
          message: 'Licença atualizada: Plano Plus ativo nesta conta.',
        });
      } else if (latestLicense.tier === 'basic') {
        setLicenseRefreshFeedback({
          type: 'success',
          message: 'Licença atualizada: Plano Básico ativo nesta conta.',
        });
      } else if (latestLicense.email || authEmail) {
        setLicenseRefreshFeedback({
          type: 'info',
          message: `Status sincronizado: Plano Free ativo para ${latestLicense.email ?? authEmail}.`,
        });
      } else {
        setLicenseRefreshFeedback({
          type: 'info',
          message: 'Entre com seu e-mail para consultar a licença vinculada à sua conta.',
        });
      }
    } catch {
      setLicenseRefreshFeedback({
        type: 'error',
        message: 'Não foi possível verificar o status da licença agora. Tente novamente.',
      });
    } finally {
      setRefreshingLicense(false);
    }
  };

  const handleRefreshSlots = async () => {
    setRefreshingSlots(true);
    setDeviceActionFeedback(null);
    await Promise.all([refreshOnlineLicenseStatus(), refreshLicense(), refreshMyDevices()]);
    setRefreshingSlots(false);
  };

  const handleRemoveDevice = async (rowId: string, deviceName: string) => {
    if (removingDeviceId) return;
    setRemovingDeviceId(rowId);
    setDeviceActionFeedback(null);
    try {
      await removeUserDevice(rowId);
      setDeviceActionFeedback({
        type: 'success',
        message: `Dispositivo "${deviceName}" removido com sucesso.`,
      });
    } catch (err) {
      setDeviceActionFeedback({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Não foi possível remover o dispositivo. Tente novamente.',
      });
    } finally {
      setRemovingDeviceId(null);
    }
  };

  const handleRegisterCurrentDevice = async () => {
    setRefreshingSlots(true);
    setDeviceActionFeedback(null);
    try {
      const status = await registerDeviceNow();
      if (!status.allowed && status.reason === 'device_limit_reached') {
        setDeviceActionFeedback({
          type: 'error',
          message:
            'Limite de dispositivos atingido. Remova um dispositivo antigo abaixo para liberar uma vaga.',
        });
      } else {
        setDeviceActionFeedback({
          type: 'success',
          message: 'Dispositivo atual sincronizado com sua conta.',
        });
      }
    } finally {
      setRefreshingSlots(false);
    }
  };

  const formatLastSeen = (iso: string | null) => {
    if (!iso) return 'Acesso recente';
    try {
      return new Intl.DateTimeFormat('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(iso));
    } catch {
      return 'Acesso recente';
    }
  };

  const handleActivatePlusSerial = async (e: FormEvent) => {
    e.preventDefault();
    if (activatingSerial) return;
    setSerialFeedback(null);
    setActivatingSerial(true);
    try {
      const result = await activatePlusSerial(serialInput);
      if (result.ok) {
        const countLabel = result.resumo?.label ?? '1/3 dispositivos ativos';
        setSerialInput('');
        setSerialFeedback({
          type: 'success',
          message: result.alreadyActive
            ? `Plano Plus já está ativo neste dispositivo (${countLabel}).`
            : `Plano Plus ativado neste dispositivo com sucesso! (${countLabel}).`,
        });
      } else {
        setSerialFeedback({
          type: 'error',
          message: result.error ?? 'Não foi possível validar o Código de Série Plus.',
        });
      }
    } finally {
      setActivatingSerial(false);
    }
  };

  const resolvedDisplayTier =
    licenseTier === 'plus' || activePlan === 'plus' || onlineLicense?.plan === 'plus'
      ? 'plus'
      : licenseTier === 'basic' || activePlan === 'basic' || onlineLicense?.plan === 'basic'
        ? 'basic'
        : 'free';

  const planHeading =
    resolvedDisplayTier === 'plus'
      ? `${t('planPlusName')} • Licença Perpétua (3 Dispositivos)`
      : resolvedDisplayTier === 'basic'
        ? `${t('planBasicName')} • Licença Perpétua (1 Dispositivo)`
        : authEmail
          ? 'Plano Free • Conta autenticada'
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
          <section className="rounded-3xl rv-brand-surface border border-rv-brand-accent/25 p-4 sm:p-5 space-y-4">
            <div className="flex items-center gap-3.5">
              <RobVoxLogo
                size={48}
                interactive
                ariaLabel={`Sobre o RobVox ${APP_VERSION}`}
                className="shrink-0 rounded-2xl shadow-md"
              />
              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-base font-bold text-white truncate">
                  {authEmail ?? (userRegistration ? userRegistration.fullName : 'RobVox')}
                </p>
                <p
                  data-testid="profile-plan-badge"
                  className="text-xs font-semibold text-rv-brand-accent inline-flex items-center gap-1.5"
                >
                  {resolvedDisplayTier !== 'free' ? (
                    <Crown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  ) : (
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  )}
                  <span className="truncate">{planHeading}</span>
                </p>
              </div>
            </div>

            {/* Automatic Device Identifier (`RVX-XXXX-XXXX`) + "Copiar ID" */}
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
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-xl bg-white/10 hover:bg-white/15 border border-rv-brand-accent/30 text-xs font-semibold text-white active:scale-95 transition-transform cursor-pointer whitespace-nowrap"
              >
                {copiedSerial ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                    <span data-testid="profile-serial-copied-msg">{t('serialCopiedToast')}</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 text-rv-brand-accent" aria-hidden="true" />
                    <span>Copiar ID</span>
                  </>
                )}
              </button>
            </div>

            {/* Manual License Revalidation Action */}
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => void handleRefreshLicenseStatus()}
                disabled={refreshingLicense}
                data-testid="profile-refresh-license-btn"
                className="w-full min-h-[40px] px-3.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-white inline-flex items-center justify-center gap-2 active:scale-[0.99] transition-transform disabled:opacity-60 cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 text-rv-brand-accent ${
                    refreshingLicense ? 'animate-spin' : ''
                  }`}
                  aria-hidden="true"
                />
                <span>
                  {refreshingLicense
                    ? 'Verificando licença no servidor...'
                    : 'Atualizar status da licença'}
                </span>
              </button>

              {licenseRefreshFeedback && (
                <p
                  role="status"
                  data-testid="profile-refresh-license-feedback"
                  className={`px-3 py-2 rounded-xl text-[11px] font-medium leading-snug border ${
                    licenseRefreshFeedback.type === 'success'
                      ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200'
                      : licenseRefreshFeedback.type === 'error'
                        ? 'bg-red-500/15 border-red-400/35 text-red-200'
                        : 'bg-white/10 border-white/15 text-slate-200'
                  }`}
                >
                  {licenseRefreshFeedback.message}
                </p>
              )}
            </div>
          </section>

          {/* Plus 3-Device Serial Code / Activation ID Section */}
          {resolvedDisplayTier === 'plus' && plusSerialCode ? (
            <section
              data-testid="plus-serial-owner-card"
              className="p-4 rounded-2xl bg-rv-surface border border-rv-accent/40 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <KeyRound className="w-4 h-4 text-rv-accent shrink-0" aria-hidden="true" />
                  <h3 className="text-xs font-bold text-rv-text">
                    Código de Série Plus (até 3 dispositivos)
                  </h3>
                </div>
                <span
                  data-testid="plus-devices-count-badge"
                  className="inline-flex items-center px-2.5 py-0.5 rounded-lg bg-rv-accent-soft border border-rv-accent/40 text-[11px] font-bold text-rv-accent tabular-nums"
                >
                  {plusDevicesSummary.label}
                </span>
              </div>

              <p className="text-[11px] text-rv-muted leading-relaxed">
                Copie e cole este código no seu tablet, computador ou segundo celular para ocupar
                uma das 3 vagas da sua licença Plus.
              </p>

              <div className="p-3 rounded-xl bg-rv-elevated border border-rv-border flex flex-wrap items-center justify-between gap-2.5">
                <code
                  data-testid="plus-serial-code-value"
                  className="text-sm font-mono font-bold text-rv-text tracking-wider select-text break-all"
                >
                  {plusSerialCode}
                </code>
                <button
                  type="button"
                  onClick={() => void handleCopyPlusCode()}
                  data-testid="plus-copy-serial-code-btn"
                  className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-xl rv-brand-cta text-xs font-semibold active:scale-95 transition-transform cursor-pointer whitespace-nowrap"
                >
                  {copiedPlusCode ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Código copiado</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Copiar código</span>
                    </>
                  )}
                </button>
              </div>

              {/* 3-slot visual progress bar */}
              <div className="grid grid-cols-3 gap-2 pt-0.5" aria-label={plusDevicesSummary.label}>
                {[0, 1, 2].map((slotIdx) => {
                  const occupied = slotIdx < plusDevicesSummary.activeCount;
                  return (
                    <div
                      key={slotIdx}
                      className={`px-2.5 py-1.5 rounded-xl border text-center text-[11px] font-semibold ${
                        occupied
                          ? 'bg-rv-accent-soft border-rv-accent/40 text-rv-text'
                          : 'bg-rv-elevated border-rv-border text-rv-muted'
                      }`}
                    >
                      Dispositivo {slotIdx + 1} • {occupied ? 'Ativo' : 'Livre'}
                    </div>
                  );
                })}
              </div>
            </section>
          ) : (
            <section
              data-testid="plus-serial-activate-card"
              className="p-4 rounded-2xl bg-rv-surface border border-rv-border space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-0.5">
                  <h3 className="text-xs font-bold text-rv-text flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5 text-rv-accent shrink-0" aria-hidden="true" />
                    <span>Ativar Plano Plus em outro dispositivo</span>
                  </h3>
                  <p className="text-[11px] text-rv-muted leading-snug">
                    Já possui o Plano Plus? Cole o Código de Série da sua licença para usar uma das
                    3 vagas disponíveis neste aparelho.
                  </p>
                </div>
              </div>

              <form onSubmit={(e) => void handleActivatePlusSerial(e)} className="space-y-2.5" noValidate>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={serialInput}
                    onChange={(e) => {
                      setSerialInput(e.target.value.toUpperCase());
                      if (serialFeedback) setSerialFeedback(null);
                    }}
                    placeholder="Ex.: RVX-PLS-XXXX-XXXX"
                    autoCapitalize="characters"
                    autoCorrect="off"
                    spellCheck={false}
                    aria-label="Código de Série Plus"
                    data-testid="plus-serial-input"
                    className="flex-1 min-h-[42px] px-3 rounded-xl bg-rv-elevated border border-rv-border text-xs font-mono text-rv-text placeholder:text-rv-muted focus:outline-none focus:border-rv-accent"
                  />
                  <button
                    type="submit"
                    disabled={activatingSerial || !serialInput.trim()}
                    data-testid="plus-serial-activate-btn"
                    className="min-h-[42px] px-4 rounded-xl rv-brand-cta text-xs font-semibold active:scale-95 transition-transform disabled:opacity-55 cursor-pointer whitespace-nowrap"
                  >
                    {activatingSerial ? 'Validando...' : 'Ativar Plus'}
                  </button>
                </div>

                {serialFeedback && (
                  <p
                    role={serialFeedback.type === 'error' ? 'alert' : 'status'}
                    data-testid="plus-serial-feedback"
                    className={`text-[11px] leading-relaxed px-3 py-2 rounded-xl border ${
                      serialFeedback.type === 'error'
                        ? 'bg-rv-danger-soft border-rv-danger/35 text-rv-danger'
                        : 'bg-rv-accent-soft/75 border-rv-accent/40 text-rv-text'
                    }`}
                  >
                    {serialFeedback.message}
                  </p>
                )}
              </form>
            </section>
          )}

          {/* Meus Dispositivos (public.license_devices + remove_user_device) */}
          <section
            data-testid="profile-my-devices-section"
            className="p-4 rounded-2xl bg-rv-surface border border-rv-border space-y-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-xs font-bold text-rv-text">Meus Dispositivos</h3>
                  <span
                    data-testid="profile-devices-slot-counter"
                    className="inline-flex items-center px-2 py-0.5 rounded-md bg-rv-accent-soft border border-rv-accent/35 text-[10px] font-bold text-rv-accent tabular-nums"
                  >
                    {deviceSlotsLabel}
                  </span>
                </div>
                <p className="text-[11px] text-rv-muted leading-snug">
                  {resolvedDisplayTier === 'plus'
                    ? 'Plano Plus: até 3 dispositivos simultâneos vinculados à sua conta.'
                    : resolvedDisplayTier === 'basic'
                      ? 'Plano Basic: 1 dispositivo ativo por vez. Remova um aparelho antigo para trocar de dispositivo.'
                      : 'Gerencie os dispositivos vinculados à sua licença (Basic: 1 vaga • Plus: 3 vagas).'}
                </p>
              </div>
              <button
                type="button"
                disabled={refreshingSlots || loadingDevices}
                onClick={() => void handleRefreshSlots()}
                aria-label="Atualizar meus dispositivos"
                data-testid="profile-refresh-devices-btn"
                className="min-h-[34px] min-w-[34px] rounded-xl border border-rv-border bg-rv-elevated flex items-center justify-center text-rv-muted hover:text-rv-text cursor-pointer shrink-0"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${refreshingSlots || loadingDevices ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
              </button>
            </div>

            {deviceActionFeedback && (
              <p
                role={deviceActionFeedback.type === 'error' ? 'alert' : 'status'}
                data-testid="profile-devices-feedback"
                className={`text-[11px] leading-relaxed px-3 py-2 rounded-xl border ${
                  deviceActionFeedback.type === 'error'
                    ? 'bg-rv-danger-soft border-rv-danger/35 text-rv-danger'
                    : 'bg-rv-accent-soft/75 border-rv-accent/40 text-rv-text'
                }`}
              >
                {deviceActionFeedback.message}
              </p>
            )}

            {authUserId || authEmail ? (
              loadingDevices && licenseDevices.length === 0 ? (
                <p className="text-[11px] text-rv-muted py-1">Carregando dispositivos vinculados...</p>
              ) : licenseDevices.length > 0 ? (
                <ul className="space-y-2" data-testid="profile-my-devices-list">
                  {licenseDevices.map((dev) => {
                    const lowerName = dev.device_name.toLowerCase();
                    const DeviceIcon = lowerName.includes('tablet')
                      ? Tablet
                      : lowerName.includes('android') || lowerName.includes('iphone')
                        ? Smartphone
                        : Laptop;
                    const isRemoving = removingDeviceId === dev.id;

                    return (
                      <li
                        key={dev.id}
                        data-testid={`my-device-row-${dev.id}`}
                        className="p-3 rounded-xl bg-rv-elevated border border-rv-border flex items-center justify-between gap-2.5"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-8 h-8 rounded-lg bg-rv-accent-soft border border-rv-accent/30 text-rv-accent flex items-center justify-center shrink-0">
                            <DeviceIcon className="w-4 h-4" aria-hidden="true" />
                          </span>
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-rv-text flex flex-wrap items-center gap-1.5">
                              <span className="truncate">{dev.device_name}</span>
                              {dev.is_current && (
                                <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/35 text-[10px] font-semibold text-emerald-400 whitespace-nowrap">
                                  Este aparelho
                                </span>
                              )}
                            </p>
                            <p className="text-[10px] text-rv-muted truncate">
                              Último acesso: {formatLastSeen(dev.last_seen_at)}
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={isRemoving}
                          onClick={() => void handleRemoveDevice(dev.id, dev.device_name)}
                          aria-label={`Remover dispositivo ${dev.device_name}`}
                          data-testid={`remove-device-btn-${dev.id}`}
                          className="min-h-[34px] px-2.5 rounded-lg bg-rv-danger-soft/75 border border-rv-danger/35 text-[11px] font-semibold text-rv-danger hover:bg-rv-danger-soft inline-flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-55"
                        >
                          <Trash2 className="w-3 h-3 shrink-0" aria-hidden="true" />
                          <span>{isRemoving ? 'Removendo...' : 'Remover'}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <div className="p-3 rounded-xl bg-rv-elevated border border-rv-border flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11px] text-rv-muted leading-snug flex-1 min-w-[180px]">
                    Nenhum dispositivo listado ainda. Sincronize este aparelho para vinculá-lo à sua
                    conta.
                  </p>
                  <button
                    type="button"
                    disabled={refreshingSlots}
                    onClick={() => void handleRegisterCurrentDevice()}
                    data-testid="profile-sync-current-device-btn"
                    className="min-h-[34px] px-3 rounded-lg bg-rv-surface border border-rv-border text-[11px] font-semibold text-rv-text hover:bg-rv-hover cursor-pointer shrink-0"
                  >
                    Sincronizar aparelho
                  </button>
                </div>
              )
            ) : (
              <div className="p-3 rounded-xl bg-rv-elevated border border-rv-border">
                <p className="text-[11px] text-rv-muted leading-relaxed">
                  Entre com seu e-mail e senha para visualizar e remover dispositivos antigos
                  vinculados à sua licença.
                </p>
              </div>
            )}

            {/* Resumo visual por plataforma (Celular / Tablet / Computador) */}
            <div className="grid grid-cols-3 gap-2 pt-1" data-testid="profile-linked-devices-panel">
              {slotItems.map((slot) => {
                const Icon =
                  slot.platform === 'phone'
                    ? Smartphone
                    : slot.platform === 'tablet'
                      ? Tablet
                      : Laptop;
                const badgeClass =
                  slot.status === 'active-here'
                    ? 'text-rv-accent bg-rv-accent-soft border-rv-accent/40'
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
                        slot.status === 'available' ? 'text-rv-muted' : 'text-rv-accent'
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
                <Crown className="w-4 h-4 text-rv-accent shrink-0" aria-hidden="true" />
                <span className="text-xs font-semibold text-rv-text truncate">
                  {t('profilePlansBtn')}
                </span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                onClose();
                openSubscriberLoginModal();
              }}
              data-testid="profile-subscriber-login-btn"
              className="w-full min-h-[48px] px-4 rounded-2xl bg-rv-surface border border-rv-border hover:bg-rv-hover flex items-center justify-between gap-3 text-left active:scale-[0.99] transition-transform cursor-pointer"
            >
              <span className="inline-flex items-center gap-3 min-w-0">
                <Mail className="w-4 h-4 text-rv-accent shrink-0" aria-hidden="true" />
                <span className="text-xs font-semibold text-rv-text truncate">
                  {authEmail ? `Conta: ${authEmail}` : 'Entrar ou criar conta (E-mail e senha)'}
                </span>
              </span>
            </button>

            {(authEmail || authUserId) && (
              <>
                <button
                  type="button"
                  disabled={signingOut}
                  onClick={() => {
                    setSigningOut(true);
                    void signOutAccount().finally(() => setSigningOut(false));
                  }}
                  data-testid="profile-signout-btn"
                  className="w-full min-h-[44px] px-4 rounded-2xl bg-rv-surface border border-rv-border hover:bg-rv-hover flex items-center justify-between gap-3 text-left active:scale-[0.99] transition-transform cursor-pointer disabled:opacity-60"
                >
                  <span className="inline-flex items-center gap-3 min-w-0">
                    <LogOut className="w-4 h-4 text-rv-muted shrink-0" aria-hidden="true" />
                    <span className="text-xs font-semibold text-rv-text truncate">
                      {signingOut ? 'Saindo...' : 'Sair da conta'}
                    </span>
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    openDeleteAccountModal();
                  }}
                  data-testid="profile-delete-account-btn"
                  className="w-full min-h-[44px] px-4 rounded-2xl bg-rv-danger-soft/75 border border-rv-danger/35 hover:bg-rv-danger-soft flex items-center justify-between gap-3 text-left active:scale-[0.99] transition-transform cursor-pointer"
                >
                  <span className="inline-flex items-center gap-3 min-w-0">
                    <Trash2 className="w-4 h-4 text-rv-danger shrink-0" aria-hidden="true" />
                    <span className="text-xs font-semibold text-rv-danger truncate">
                      Excluir minha conta
                    </span>
                  </span>
                </button>
              </>
            )}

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

            <div className="space-y-1.5">
              <button
                type="button"
                disabled={checkingAppUpdate}
                onClick={() => void handleCheckAppUpdatesFromProfile()}
                data-testid="profile-check-updates-btn"
                className="w-full min-h-[48px] px-4 rounded-2xl bg-rv-surface border border-rv-border hover:bg-rv-hover flex items-center justify-between gap-3 text-left active:scale-[0.99] transition-transform cursor-pointer disabled:opacity-60"
              >
                <span className="inline-flex items-center gap-3 min-w-0">
                  <RefreshCw
                    className={`w-4 h-4 text-rv-accent shrink-0 ${
                      checkingAppUpdate ? 'animate-spin' : ''
                    }`}
                    aria-hidden="true"
                  />
                  <span className="text-xs font-semibold text-rv-text truncate">
                    {checkingAppUpdate ? 'Verificando atualizações...' : 'Verificar atualizações'}
                  </span>
                </span>
                <span className="text-[11px] font-medium text-rv-muted tabular-nums shrink-0">
                  {APP_VERSION}
                </span>
              </button>
              {appUpdateFeedback && (
                <p
                  role="status"
                  data-testid="profile-check-updates-feedback"
                  className="px-3.5 py-2 rounded-xl bg-rv-elevated border border-rv-border text-[11px] text-rv-muted"
                >
                  {appUpdateFeedback}
                </p>
              )}
            </div>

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

            <a
              href={PRIVACY_POLICY_ROUTE}
              onClick={(e) => handleSpaLinkClick(e, PRIVACY_POLICY_ROUTE, onClose)}
              data-testid="profile-privacy-url-link"
              className="w-full min-h-[48px] px-4 rounded-2xl bg-rv-surface border border-rv-border hover:bg-rv-hover flex items-center justify-between gap-3 text-left active:scale-[0.99] transition-transform"
            >
              <span className="inline-flex items-center gap-3 min-w-0">
                <ShieldCheck className="w-4 h-4 text-rv-accent shrink-0" aria-hidden="true" />
                <span className="text-xs font-semibold text-rv-text truncate">
                  Política de Privacidade
                </span>
              </span>
              <ExternalLink className="w-3.5 h-3.5 text-rv-muted shrink-0" aria-hidden="true" />
            </a>
          </section>

          {/* Discreet App Version Footer (7 consecutive taps opens Admin Generator protected by PBKDF2 Owner auth) */}
          <div className="pt-2 text-center select-none space-y-0.5">
            <button
              type="button"
              onClick={handleVersionTap}
              data-testid="profile-app-version"
              className="text-[11px] font-medium text-rv-muted/75 hover:text-rv-muted px-3 py-1 rounded-lg cursor-default"
            >
              RobVox {APP_VERSION}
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
