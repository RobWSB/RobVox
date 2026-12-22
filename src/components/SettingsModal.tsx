/**
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 */

import { useEffect, useRef, useState } from 'react';
import {
  HardDrive,
  ShieldCheck,
  Keyboard,
  RefreshCw,
  Upload,
  Smartphone,
  Languages,
  AlertTriangle,
  DatabaseBackup,
  FileDown,
  Eraser,
  Globe,
  HelpCircle,
  FileText,
  Lock,
  Timer,
  Download,
  Sparkles,
  CheckCircle2,
  LifeBuoy,
  BatteryCharging,
  Copy,
  Check,
  Mail,
  Trash2,
} from 'lucide-react';
import { BottomSheet } from './BottomSheet';
import { LegalDocumentModal } from './LegalDocumentModal';
import { ThemeSwitcher } from './ThemeSwitcher';
import { FreePlanUsageCard } from './FreePlanUsageCard';
import { OfflineVoiceCenter } from './OfflineVoiceCenter';
import { PWAInstallButton } from './PWAInstallButton';
import { RobVoxLogo } from './RobVoxLogo';
import { useAboutModal } from '../contexts/AboutModalContext';
import { PLAN_CONFIG } from '../config/planConfig';
import { CENTRAL_APP_VERSION as APP_VERSION } from '../utils/appVersion';
import { detectPlatformEnvironment } from '../utils/platformDetect';
import { PRIVACY_POLICY_ROUTE, handleSpaLinkClick } from '../utils/appRoutes';
import { useAppInstall } from '../contexts/AppInstallContext';
import { useAppLicense } from '../contexts/LicenseContext';
import { useI18n } from '../contexts/I18nContext';
import { useTTS } from '../contexts/TTSContext';
import { useTranslation } from '../contexts/TranslationContext';
import {
  applyPendingAppUpdate,
  getAppUpdateSnapshot,
  subscribeAppUpdate,
} from '../services/pwa';
import {
  checkForUnifiedAppUpdate,
  requestOpenUpdateModal,
  type UnifiedUpdateInfo,
} from '../services/updateService';
import {
  canOpenNativeBatterySettings,
  isNativeIgnoringBatteryOptimizations,
  openNativeBatteryOptimizationSettings,
} from '../services/wakeLock';
import { OFFLINE_TRANSLATION_CATALOG } from '../services/translationPackManager';
import { APP_AUTHORSHIP } from '../utils/appAuthorship';
import { recordSecretTapTimestamp } from '../services/ownerAuth';
import {
  requiresBasicEditionModuleAuthorization,
  type AppUpdateCheckStatus,
  type FullEditionModuleId,
  type ManualUpdateBannerState,
} from '../utils/appEdition';
import { formatConsentDate, type AppConsentRecord } from '../utils/consentPolicy';
import { SUPPORTED_UI_LANGUAGES, type AppLanguagePreference } from '../utils/i18n';
import type { LegalDocumentKind } from '../utils/legalContent';
import type { OfflineVoicePackId } from '../utils/offlineVoicePacks';
import { formatBytesPt } from '../utils/libraryFilters';
import { PAGE_PAPER_CHANGE_EVENT, type PagePaperColor } from '../utils/pagePaper';
import {
  SUPPORT_EMAIL,
  buildSupportDiagnosticBlock,
  buildSupportMailtoUrl,
  detectSupportPlatform,
  extractSafeLicensePrefix,
  readRobvoxLastError,
  readSafeNetworkState,
  readStoredPagePaperForSupport,
} from '../utils/supportDiagnostics';
import {
  MAX_MAX_SIZE_MB,
  MIN_MAX_SIZE_MB,
  clampMaxSizeMb,
  validateTranslationEndpointUrl,
} from '../utils/security';
import { formatCountdownMmSs } from '../utils/sentenceSplitter';
import type {
  Level3ProviderType,
  SleepTimerMode,
  StorageSummary,
  ThemeProfile,
  TranslationLevelPreference,
  UserPreferences,
} from '../types/robvox';

export interface SelectiveCacheCounts {
  translations: number;
  translationPacks: number;
  voicePacks: number;
  glossary: number;
}

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  preferences: UserPreferences;
  storage: StorageSummary;
  booksCount: number;
  cacheCounts: SelectiveCacheCounts;
  consentRecord: AppConsentRecord | null;
  onUpdatePreferences: (patch: Partial<UserPreferences>) => void;
  onRefreshStorage: () => void;
  onRequestPersistence: () => void;
  onExportBackup: () => Promise<void>;
  onImportBackupFile: (file: File) => Promise<{ ok: boolean; message: string }>;
  onClearSelectiveCache: (
    target: 'translations' | 'translationPacks' | 'voicePacks' | 'glossary'
  ) => Promise<void>;
  onOpenTutorial: () => void;
  onAuthorizeBasicModule: (moduleId: FullEditionModuleId, onAuthorized: () => void) => void;
  onRequestFullUpgrade: () => void;
}

type SettingsTab = 'general' | 'translation' | 'storage' | 'about';

export function SettingsModal({
  open,
  onClose,
  preferences,
  storage,
  booksCount,
  cacheCounts,
  consentRecord,
  onUpdatePreferences,
  onRefreshStorage,
  onRequestPersistence,
  onExportBackup,
  onImportBackupFile,
  onClearSelectiveCache,
  onOpenTutorial,
  onAuthorizeBasicModule,
  onRequestFullUpgrade,
}: SettingsModalProps) {
  const { language, languagePreference, setLanguagePreference, t } = useI18n();
  const { openAboutModal } = useAboutModal();
  const tts = useTTS();
  const translation = useTranslation();
  const {
    isInstalled,
    activePlan,
    onlineLicense,
    ownerModeActive,
    serialNumber,
    isBetaActive,
    betaAccess,
    distributionChannel,
    openPlusLimitModal,
    openOwnerModal,
  } = useAppInstall();
  const { userId: authUserId, userEmail: authEmail, openDeleteAccountModal } = useAppLicense();
  const hideInstallPrompts =
    isInstalled ||
    distributionChannel === 'play_store' ||
    detectPlatformEnvironment().shouldHideInstallPrompts;

  const [activeTab, setActiveTab] = useState<SettingsTab>('general');
  const [openLegalKind, setOpenLegalKind] = useState<LegalDocumentKind | null>(null);
  const [copiedSerial, setCopiedSerial] = useState(false);
  const [copiedSupportEmail, setCopiedSupportEmail] = useState(false);
  const [copiedSupportDiag, setCopiedSupportDiag] = useState(false);
  const [supportPagePaper, setSupportPagePaper] = useState<PagePaperColor>(() =>
    readStoredPagePaperForSupport()
  );
  const [supportNetworkState, setSupportNetworkState] = useState<string>(() =>
    typeof window !== 'undefined' ? readSafeNetworkState(window) : 'desconhecido'
  );
  const [supportLastError, setSupportLastError] = useState<string>(() => readRobvoxLastError());
  const [translationFeedback, setTranslationFeedback] = useState<string | null>(null);
  const [backupFeedback, setBackupFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [updateBannerState, setUpdateBannerState] = useState<ManualUpdateBannerState>(() =>
    getAppUpdateSnapshot()
  );
  const [updateCheckStatus, setUpdateCheckStatus] = useState<AppUpdateCheckStatus>('idle');
  const [unifiedUpdateFound, setUnifiedUpdateFound] = useState<UnifiedUpdateInfo | null>(null);
  const [unifiedUpdateMessage, setUnifiedUpdateMessage] = useState<string | null>(null);
  const [batteryOptFeedback, setBatteryOptFeedback] = useState<string | null>(null);
  const showNativeBatteryButton = canOpenNativeBatterySettings();
  const batteryAlreadyUnrestricted = isNativeIgnoringBatteryOptimizations() === true;

  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const secretTapTimestampsRef = useRef<number[]>([]);

  const copyTextToClipboard = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      try {
        document.execCommand('copy');
      } catch {
        // ignore fallback error
      }
      document.body.removeChild(textarea);
    }
  };

  const handleCopySerial = async () => {
    if (!serialNumber) return;
    await copyTextToClipboard(serialNumber);
    setCopiedSerial(true);
    window.setTimeout(() => setCopiedSerial(false), 2200);
  };

  useEffect(() => {
    const refreshSupportSnapshot = () => {
      setSupportPagePaper(readStoredPagePaperForSupport());
      setSupportNetworkState(
        typeof window !== 'undefined' ? readSafeNetworkState(window) : 'desconhecido'
      );
      setSupportLastError(readRobvoxLastError());
    };

    refreshSupportSnapshot();
    if (typeof window === 'undefined') return;
    window.addEventListener(PAGE_PAPER_CHANGE_EVENT, refreshSupportSnapshot);
    window.addEventListener('online', refreshSupportSnapshot);
    window.addEventListener('offline', refreshSupportSnapshot);
    return () => {
      window.removeEventListener(PAGE_PAPER_CHANGE_EVENT, refreshSupportSnapshot);
      window.removeEventListener('online', refreshSupportSnapshot);
      window.removeEventListener('offline', refreshSupportSnapshot);
    };
  }, [open, tts.voicePackError, tts.statusNotice]);

  const supportPlatform = detectSupportPlatform(typeof window !== 'undefined' ? window : null);
  const supportLicensePrefix = extractSafeLicensePrefix({
    activePlan,
    licenseKey: onlineLicense?.licenseKey,
    accessCode: betaAccess?.betaKey,
  });
  const supportDiagnosticBlock = buildSupportDiagnosticBlock({
    platform: supportPlatform,
    activePlan,
    licensePrefix: supportLicensePrefix,
    selectedVoice: tts.activeVoiceLabel,
    pagePaper: supportPagePaper,
    networkState: supportNetworkState,
    lastError: supportLastError,
  });
  const supportMailtoUrl = buildSupportMailtoUrl(supportDiagnosticBlock);

  const handleCopySupportEmail = async () => {
    await copyTextToClipboard(SUPPORT_EMAIL);
    setCopiedSupportEmail(true);
    window.setTimeout(() => setCopiedSupportEmail(false), 2200);
  };

  const handleCopySupportDiagnostic = async () => {
    await copyTextToClipboard(supportDiagnosticBlock);
    setCopiedSupportDiag(true);
    window.setTimeout(() => setCopiedSupportDiag(false), 2200);
  };

  const formattedBetaExpiry = betaAccess?.expiresAt
    ? new Date(betaAccess.expiresAt).toLocaleDateString(
        language === 'pt' ? 'pt-BR' : language,
        { day: '2-digit', month: '2-digit', year: 'numeric' }
      )
    : null;

  const handleAuthorSecretTap = () => {
    if (!PLAN_CONFIG.allowLocalOwnerSetup) return;
    const result = recordSecretTapTimestamp(secretTapTimestampsRef.current, Date.now());
    secretTapTimestampsRef.current = result.nextTimestamps;
    if (result.triggered) {
      openOwnerModal();
    }
  };

  useEffect(() => {
    return subscribeAppUpdate(setUpdateBannerState);
  }, []);

  const handleCheckUpdates = async () => {
    setUpdateCheckStatus('checking');
    setUnifiedUpdateMessage(null);

    const result = await checkForUnifiedAppUpdate({
      force: true,
      currentVersion: APP_VERSION,
    });

    if (result.status === 'update-available' && result.update) {
      setUnifiedUpdateFound(result.update);
      setUpdateCheckStatus('update-available');
      requestOpenUpdateModal(result.update);
      return;
    }

    setUnifiedUpdateFound(null);
    if (result.status === 'offline' || result.status === 'error') {
      setUnifiedUpdateMessage(result.message ?? null);
      setUpdateCheckStatus('unavailable');
      return;
    }

    setUnifiedUpdateMessage(result.message ?? 'Você já está na versão mais recente.');
    setUpdateCheckStatus('up-to-date');
  };

  const handleOpenBatterySettings = () => {
    const opened = openNativeBatteryOptimizationSettings();
    setBatteryOptFeedback(
      opened
        ? 'Ajuste "Sem restrições" para manter a narração contínua com a tela bloqueada.'
        : 'Abra Configurações do Android > Aplicativos > RobVox > Bateria > Sem restrições.'
    );
  };

  const handleThemeChange = (theme: ThemeProfile) => {
    onUpdatePreferences({ theme });
  };

  const [translationError, setTranslationError] = useState<string | null>(null);

  const performInstallTranslationPack = async (catalogId: string) => {
    setTranslationFeedback(null);
    setTranslationError(null);
    try {
      await translation.installOfflinePack(catalogId);
      setTranslationFeedback('Pacote de idioma baixado e salvo no aparelho para uso offline.');
    } catch (err) {
      setTranslationError(
        err instanceof Error
          ? err.message
          : 'Não foi possível baixar o pacote de idioma. Verifique sua conexão com a internet.'
      );
    }
  };

  const handleInstallTranslationPack = async (catalogId: string) => {
    if (requiresBasicEditionModuleAuthorization(preferences.appEdition, 'offline-translation')) {
      onAuthorizeBasicModule('offline-translation', () => {
        void performInstallTranslationPack(catalogId);
      });
      return;
    }
    await performInstallTranslationPack(catalogId);
  };

  const endpointValidation = preferences.level3EndpointUrl.trim()
    ? validateTranslationEndpointUrl(preferences.level3EndpointUrl)
    : null;

  const handleExportClick = async () => {
    setBackupFeedback(null);
    await onExportBackup();
    setBackupFeedback({
      type: 'success',
      message:
        'Cópia de segurança salva com seu progresso, favoritos, glossário e preferências. Suas chaves pessoais não são incluídas.',
    });
  };

  const handleImportBackupChange = async (file: File) => {
    setBackupFeedback(null);
    const result = await onImportBackupFile(file);
    setBackupFeedback({
      type: result.ok ? 'success' : 'error',
      message: result.message,
    });
  };

  const handleSelectiveClear = async (
    target: 'translations' | 'translationPacks' | 'voicePacks' | 'glossary',
    label: string
  ) => {
    setBackupFeedback(null);
    if (target === 'translations') {
      await translation.clearCache();
    } else if (target === 'translationPacks') {
      for (const pack of translation.installedPacks) {
        await translation.removeOfflinePack(pack.id);
      }
    } else if (target === 'voicePacks') {
      for (const pack of tts.installedVoicePacks) {
        await tts.removeVoicePack(pack.id as OfflineVoicePackId);
      }
    }
    await onClearSelectiveCache(target);
    setBackupFeedback({
      type: 'success',
      message: `${label} removidos do aparelho.`,
    });
  };

  return (
    <>
    <BottomSheet
      open={open}
      onClose={onClose}
      title={t('settingsTitle')}
      subtitle={t('settingsSubtitle')}
      maxWidthClass="md:max-w-2xl"
    >
      {/* Discreet Installed Free-Plan Usage Indicator */}
      <FreePlanUsageCard variant="settings" />

      {/* Clean 4-Tab Navigation */}
      <div
        className="grid grid-cols-4 gap-1 p-1 rounded-2xl bg-rv-surface border border-rv-border"
        role="tablist"
        aria-label={t('settingsTitle')}
      >
        {(
          [
            ['general', t('settingsTabGeneral')],
            ['translation', t('settingsTabTranslation')],
            ['storage', t('settingsTabData')],
            ['about', t('settingsTabAbout')],
          ] as Array<[SettingsTab, string]>
        ).map(([tabId, label]) => (
          <button
            key={tabId}
            type="button"
            role="tab"
            aria-selected={activeTab === tabId}
            data-testid={`settings-tab-${tabId}`}
            onClick={() => setActiveTab(tabId)}
            className={`min-h-[42px] px-1.5 sm:px-2 rounded-xl text-xs font-semibold cursor-pointer active:scale-95 transition-transform truncate ${
              activeTab === tabId
                ? 'rv-brand-cta shadow-sm'
                : 'text-rv-muted hover:text-rv-text hover:bg-rv-hover/60'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* TAB 1: APARÊNCIA, IDIOMA & VOZES */}
      {activeTab === 'general' && (
        <div className="space-y-6 pt-1">
          {/* App Interface Language Selector (Automatic device language by default) */}
          <section
            data-testid="settings-language-section"
            className="p-4 rounded-2xl bg-rv-surface border border-rv-border space-y-2.5"
          >
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="space-y-0.5 min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <Globe className="w-4 h-4 text-rv-accent shrink-0" aria-hidden="true" />
                  <label
                    htmlFor="robvox-ui-language-select"
                    className="text-sm font-semibold text-rv-text"
                  >
                    {t('settingsLanguageTitle')}
                  </label>
                </div>
                <p className="text-xs text-rv-muted leading-snug">{t('settingsLanguageDesc')}</p>
              </div>
              <select
                id="robvox-ui-language-select"
                data-testid="settings-language-select"
                value={languagePreference}
                onChange={(e) => setLanguagePreference(e.target.value as AppLanguagePreference)}
                className="min-h-[42px] px-3.5 rounded-xl bg-rv-elevated border border-rv-border text-xs font-semibold text-rv-text focus:outline-none focus:ring-2 focus:ring-rv-accent/50 cursor-pointer"
              >
                <option value="auto">{t('settingsLanguageAuto')}</option>
                {SUPPORTED_UI_LANGUAGES.map((item) => (
                  <option key={item.code} value={item.code}>
                    {item.nativeLabel}
                  </option>
                ))}
              </select>
            </div>
          </section>

          {/* Visual Profiles */}
          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-rv-text">{t('settingsReadingStyle')}</h3>
            <ThemeSwitcher
              theme={preferences.theme}
              editorialSepia={preferences.editorialSepia}
              onChangeTheme={handleThemeChange}
              onToggleSepia={() =>
                onUpdatePreferences({ editorialSepia: !preferences.editorialSepia })
              }
              variant="cards"
            />
          </section>

          {/* Vozes e Pacotes Offline (Central Completa) */}
          <OfflineVoiceCenter
            variant="settings"
            appEdition={preferences.appEdition}
            onAuthorizeBasicModule={onAuthorizeBasicModule}
          />

          {/* Audio Narration Settings — Sleep Timer (Off by default, synced in real time with player) */}
          <section
            data-testid="settings-sleep-timer-section"
            className="space-y-3 pt-5 border-t border-rv-border"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Timer className="w-4 h-4 text-rv-accent shrink-0" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-rv-text">{t('audioSettingsTitle')}</h3>
              </div>
              <span
                data-testid="settings-sleep-timer-status"
                className="text-xs font-semibold text-rv-accent tabular-nums"
              >
                {tts.sleepTimerMode === 'off'
                  ? t('sleepTimerStatusOff')
                  : tts.sleepTimerMode === 'end-of-page'
                    ? `${t('sleepTimerActivePrefix')} ${t('sleepTimerEndOfPageShort')}`
                    : tts.sleepTimerRemainingSec !== null
                      ? `${t('sleepTimerActivePrefix')} ${formatCountdownMmSs(tts.sleepTimerRemainingSec)}`
                      : `${t('sleepTimerActivePrefix')} ${tts.sleepTimerMode} min`}
              </span>
            </div>

            <div className="p-4 rounded-2xl bg-rv-surface border border-rv-border space-y-3">
              <div className="space-y-0.5">
                <p className="text-sm font-semibold text-rv-text">{t('sleepTimerTitle')}</p>
                <p className="text-xs text-rv-muted leading-relaxed">{t('sleepTimerDesc')}</p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {(
                  [
                    { id: 'off', label: t('sleepTimerOff') },
                    { id: '15', label: t('sleepTimer15') },
                    { id: '30', label: t('sleepTimer30') },
                    { id: '45', label: t('sleepTimer45') },
                    { id: '60', label: t('sleepTimer60') },
                    { id: 'end-of-page', label: t('sleepTimerEndOfPage') },
                  ] as Array<{ id: SleepTimerMode; label: string }>
                ).map((opt) => {
                  const active = tts.sleepTimerMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      data-testid={`settings-sleep-option-${opt.id}`}
                      onClick={() => tts.setSleepTimer(opt.id)}
                      className={`min-h-[42px] px-3 rounded-xl border text-xs font-semibold active:scale-95 transition-transform cursor-pointer ${
                        active
                          ? 'bg-rv-accent text-rv-accent-contrast border-rv-accent'
                          : 'bg-rv-elevated text-rv-text border-rv-border hover:bg-rv-hover'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Android Background Audio / Battery Optimization Guidance & Shortcut */}
            <div
              data-testid="settings-android-battery-tip"
              className="p-4 rounded-2xl bg-rv-surface border border-rv-border space-y-3"
            >
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-rv-accent-soft text-rv-accent flex items-center justify-center shrink-0 mt-0.5">
                  <BatteryCharging className="w-4 h-4" aria-hidden="true" />
                </div>
                <div className="min-w-0 space-y-1 flex-1">
                  <p className="text-xs font-semibold text-rv-text">{t('batteryTipTitle')}</p>
                  <p className="text-xs text-rv-muted leading-relaxed">{t('batteryTipDesc')}</p>
                  {batteryAlreadyUnrestricted && (
                    <p className="text-[11px] font-semibold text-emerald-400">
                      Otimização de bateria já desativada para o RobVox neste aparelho.
                    </p>
                  )}
                </div>
              </div>

              {showNativeBatteryButton && !batteryAlreadyUnrestricted && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-rv-border/70">
                  <span className="text-[11px] text-rv-muted">
                    Atalho direto para manter o áudio contínuo com a tela bloqueada:
                  </span>
                  <button
                    type="button"
                    onClick={handleOpenBatterySettings}
                    data-testid="settings-open-battery-opt-btn"
                    className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-xl border border-rv-border bg-rv-elevated hover:bg-rv-hover text-xs font-semibold text-rv-text active:scale-95 transition-transform cursor-pointer whitespace-nowrap"
                  >
                    <BatteryCharging className="w-3.5 h-3.5 text-rv-accent shrink-0" aria-hidden="true" />
                    <span>Desativar otimização de bateria</span>
                  </button>
                </div>
              )}

              {batteryOptFeedback && (
                <p
                  role="status"
                  className="text-[11px] text-rv-muted bg-rv-elevated border border-rv-border rounded-xl px-3 py-2"
                >
                  {batteryOptFeedback}
                </p>
              )}
            </div>
          </section>

          {/* Screen & App Install */}
          <section className="space-y-3 pt-5 border-t border-rv-border">
            <div className="flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-rv-accent" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-rv-text">{t('settingsScreenSection')}</h3>
            </div>

            <div className="flex items-center justify-between gap-4 p-4 rounded-2xl bg-rv-surface border border-rv-border">
              <div className="space-y-0.5">
                <p className="text-sm font-medium text-rv-text">
                  {t('settingsKeepAwakeTitle')}
                </p>
                <p className="text-xs text-rv-muted leading-snug">
                  {t('settingsKeepAwakeDesc')}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={preferences.keepScreenAwake}
                aria-label={t('settingsKeepAwakeTitle')}
                onClick={() =>
                  onUpdatePreferences({ keepScreenAwake: !preferences.keepScreenAwake })
                }
                className={`min-h-[44px] px-4 rounded-xl border text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer active:scale-95 transition-transform ${
                  preferences.keepScreenAwake
                    ? 'bg-rv-accent text-rv-accent-contrast border-rv-accent'
                    : 'bg-rv-elevated text-rv-text border-rv-border hover:bg-rv-hover'
                }`}
              >
                {preferences.keepScreenAwake ? t('settingsKeepAwakeOn') : t('settingsKeepAwakeOff')}
              </button>
            </div>

            {!hideInstallPrompts && (
              <div
                data-testid="settings-install-shortcut"
                className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-rv-surface border border-rv-border"
              >
                <div className="space-y-0.5 min-w-0 flex-1">
                  <p className="text-sm font-medium text-rv-text">{t('settingsInstallTitle')}</p>
                  <p className="text-xs text-rv-muted leading-snug">
                    {t('settingsInstallDesc')}
                  </p>
                </div>
                <PWAInstallButton variant="settings" />
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-rv-surface border border-rv-border">
              <div className="space-y-0.5 min-w-0 flex-1">
                <p className="text-sm font-medium text-rv-text">{t('settingsTutorialTitle')}</p>
                <p className="text-xs text-rv-muted leading-snug">
                  {t('settingsTutorialDesc')}
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenTutorial}
                data-testid="settings-open-tutorial-btn"
                className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-xl border border-rv-border bg-rv-elevated hover:bg-rv-hover text-xs font-semibold text-rv-text active:scale-95 transition-transform cursor-pointer whitespace-nowrap shrink-0"
              >
                <HelpCircle className="w-4 h-4 text-rv-accent" aria-hidden="true" />
                <span>{t('settingsTutorialBtn')}</span>
              </button>
            </div>
          </section>

          {/* Versão e Atualizações (Edição Básica/Completa + Atualização sob Autorização) */}
          <section
            data-testid="settings-version-updates-section"
            className="space-y-3 pt-5 border-t border-rv-border"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <RefreshCw className="w-4 h-4 text-rv-accent shrink-0" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-rv-text">{t('editionSectionTitle')}</h3>
              </div>
              <span
                data-testid="settings-app-version-badge"
                className="text-xs font-semibold text-rv-accent tabular-nums"
              >
                {APP_VERSION}
              </span>
            </div>

            <div className="p-4 rounded-2xl bg-rv-surface border border-rv-border space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-rv-border/70">
                <div className="space-y-0.5">
                  <p className="text-[11px] font-medium text-rv-muted">{t('editionCurrentLabel')}</p>
                  <p
                    data-testid="settings-current-edition-label"
                    className="text-sm font-semibold text-rv-text inline-flex items-center gap-1.5"
                  >
                    {preferences.appEdition === 'full' && (
                      <CheckCircle2 className="w-4 h-4 text-rv-accent shrink-0" aria-hidden="true" />
                    )}
                    <span>
                      {preferences.appEdition === 'full'
                        ? t('editionFullLabel')
                        : t('editionBasicLabel')}
                    </span>
                  </p>
                </div>
                <div className="text-right space-y-0.5">
                  <p className="text-[11px] font-medium text-rv-muted">{t('editionVersionLabel')}</p>
                  <p className="text-xs font-semibold text-rv-text tabular-nums">
                    RobVox {APP_VERSION}
                  </p>
                </div>
              </div>

              {preferences.appEdition === 'light' && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-rv-border/70">
                  <p className="text-xs text-rv-muted leading-relaxed flex-1">
                    {t('editionInviteBody')}
                  </p>
                  <button
                    type="button"
                    onClick={onRequestFullUpgrade}
                    data-testid="settings-upgrade-full-edition-btn"
                    className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 rounded-xl rv-brand-cta text-xs font-semibold active:scale-95 transition-transform cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{t('editionUpgradeBtn')}</span>
                  </button>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0 flex-1 space-y-1">
                  <p
                    data-testid="settings-update-status-text"
                    className="text-xs text-rv-muted leading-snug"
                  >
                    {unifiedUpdateFound
                      ? unifiedUpdateFound.platform === 'android-apk'
                        ? `Nova versão ${unifiedUpdateFound.latestVersion} disponível para Android.`
                        : t('editionUpdateReadyMsg')
                      : unifiedUpdateMessage
                        ? unifiedUpdateMessage
                        : updateBannerState.updateAvailable || updateCheckStatus === 'update-available'
                          ? t('editionUpdateReadyMsg')
                          : updateCheckStatus === 'up-to-date'
                            ? t('editionUpToDateMsg')
                            : updateCheckStatus === 'unavailable'
                              ? t('editionUpdateOfflineMsg')
                              : t('updateBannerSubtitle')}
                  </p>
                  {unifiedUpdateFound?.releaseNotes && (
                    <p
                      data-testid="settings-github-release-notes"
                      className="text-[11px] text-rv-muted/90 leading-relaxed line-clamp-3 whitespace-pre-line"
                    >
                      {unifiedUpdateFound.releaseNotes}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {unifiedUpdateFound ? (
                    <button
                      type="button"
                      onClick={() => requestOpenUpdateModal(unifiedUpdateFound)}
                      data-testid="settings-download-apk-btn"
                      className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl rv-brand-cta text-xs font-semibold active:scale-95 transition-transform cursor-pointer whitespace-nowrap"
                    >
                      <Download className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>
                        {unifiedUpdateFound.platform === 'android-apk'
                          ? `Atualizar (${unifiedUpdateFound.latestVersion})`
                          : t('updateApplyNowBtn')}
                      </span>
                    </button>
                  ) : (
                    (updateBannerState.updateAvailable ||
                      updateCheckStatus === 'update-available') && (
                      <button
                        type="button"
                        disabled={updateBannerState.applying}
                        onClick={applyPendingAppUpdate}
                        data-testid="settings-apply-update-btn"
                        className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl rv-brand-cta text-xs font-semibold active:scale-95 transition-transform cursor-pointer disabled:opacity-50 whitespace-nowrap"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${updateBannerState.applying ? 'animate-spin' : ''}`}
                          aria-hidden="true"
                        />
                        <span>
                          {updateBannerState.applying
                            ? t('updateApplyingBtn')
                            : t('updateApplyNowBtn')}
                        </span>
                      </button>
                    )
                  )}

                  <button
                    type="button"
                    disabled={updateCheckStatus === 'checking'}
                    onClick={() => void handleCheckUpdates()}
                    data-testid="settings-check-updates-btn"
                    className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl border border-rv-border bg-rv-elevated hover:bg-rv-hover text-xs font-semibold text-rv-text active:scale-95 transition-transform cursor-pointer disabled:opacity-50 whitespace-nowrap"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 text-rv-accent ${
                        updateCheckStatus === 'checking' ? 'animate-spin' : ''
                      }`}
                      aria-hidden="true"
                    />
                    <span>
                      {updateCheckStatus === 'checking'
                        ? t('editionCheckingUpdatesBtn')
                        : t('editionCheckUpdatesBtn')}
                    </span>
                  </button>
                </div>
              </div>
            </div>

            {/* Commercial 3-Plan Card (Free, Básico Mensal, Plus Mensal) */}
            <div
              data-testid="settings-robvox-plus-card"
              className="p-4 rounded-2xl rv-brand-surface border border-rv-brand-accent/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-start gap-3 min-w-0">
                <span className="w-9 h-9 rounded-xl bg-rv-brand-accent/15 border border-rv-brand-accent/30 text-rv-brand-accent flex items-center justify-center shrink-0 mt-0.5">
                  <Sparkles className="w-4 h-4" aria-hidden="true" />
                </span>
                <div className="space-y-0.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-bold text-white">{t('plusSettingsCardTitle')}</p>
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-rv-brand-accent">
                      <Lock className="w-3 h-3" aria-hidden="true" />
                      <span>{t('plusBadgeSoon')}</span>
                    </span>
                  </div>
                  <p className="text-xs text-[#D1D5DB] leading-snug">
                    {t('plusSettingsCardDesc')}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => openPlusLimitModal()}
                data-testid="settings-open-plus-modal-btn"
                className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 rounded-xl bg-white/10 hover:bg-white/15 border border-rv-brand-accent/35 text-xs font-semibold text-white active:scale-95 transition-transform cursor-pointer whitespace-nowrap shrink-0"
              >
                <Lock className="w-3.5 h-3.5 text-rv-brand-accent" aria-hidden="true" />
                <span>{t('plusSettingsCardBtn')}</span>
              </button>
            </div>
          </section>

          {/* Bloco permanente de Suporte */}
          <section
            data-testid="settings-support-section"
            className="space-y-3 pt-5 border-t border-rv-border"
          >
            <div className="flex items-center gap-2">
              <LifeBuoy className="w-4 h-4 text-rv-accent shrink-0" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-rv-text">Suporte</h3>
            </div>
            <div className="p-4 rounded-2xl bg-rv-surface border border-rv-border space-y-3.5">
              <div className="space-y-1">
                <p
                  data-testid="support-email-address"
                  className="text-xs font-mono font-semibold text-rv-accent break-all select-all"
                >
                  {SUPPORT_EMAIL}
                </p>
                <p className="text-xs text-rv-muted leading-relaxed">
                  Conte em qual tela você estava, qual voz usava e o que falhou.
                </p>
              </div>

              <pre
                data-testid="support-diagnostic-preview"
                className="p-3 rounded-xl bg-rv-elevated border border-rv-border font-mono text-[11px] leading-relaxed text-rv-text whitespace-pre-wrap break-words select-all"
              >
                {supportDiagnosticBlock}
              </pre>

              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={supportMailtoUrl}
                  data-testid="support-send-email-btn"
                  className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 rounded-xl bg-rv-accent hover:bg-rv-accent-hover text-xs font-semibold text-rv-accent-contrast active:scale-95 transition-transform cursor-pointer whitespace-nowrap"
                >
                  <Mail className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Enviar e-mail</span>
                </a>

                <button
                  type="button"
                  onClick={() => void handleCopySupportEmail()}
                  data-testid="support-copy-email-btn"
                  className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 rounded-xl border border-rv-border bg-rv-elevated hover:bg-rv-hover text-xs font-semibold text-rv-text active:scale-95 transition-transform cursor-pointer whitespace-nowrap"
                >
                  {copiedSupportEmail ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                      <span className="text-emerald-400">Copiado</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-rv-accent shrink-0" aria-hidden="true" />
                      <span>Copiar e-mail</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => void handleCopySupportDiagnostic()}
                  data-testid="support-copy-diagnostic-btn"
                  className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3.5 rounded-xl border border-rv-border bg-rv-elevated hover:bg-rv-hover text-xs font-semibold text-rv-text active:scale-95 transition-transform cursor-pointer whitespace-nowrap"
                >
                  {copiedSupportDiag ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                      <span className="text-emerald-400">Copiado</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-rv-accent shrink-0" aria-hidden="true" />
                      <span>Copiar diagnóstico</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </section>

          {/* Keyboard Shortcuts */}
          <section className="space-y-2.5 pt-5 border-t border-rv-border">
            <div className="flex items-center gap-2">
              <Keyboard className="w-4 h-4 text-rv-accent" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-rv-text">{t('settingsShortcutsTitle')}</h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              {[
                ['Espaço', 'Ouvir ou pausar'],
                ['← / →', 'Trocar de página (ou frase ouvindo)'],
                ['+ / −', 'Ajustar velocidade'],
                ['T', 'Abrir tradução'],
                ['R', 'Alternar PDF Original / Modo Leitura'],
                ['F', 'Ativar ou sair do Modo Foco'],
              ].map(([keyLabel, desc]) => (
                <div
                  key={keyLabel}
                  className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-rv-surface border border-rv-border"
                >
                  <span className="text-rv-muted">{desc}</span>
                  <kbd className="font-mono text-[11px] font-semibold text-rv-text px-2 py-0.5 rounded-lg bg-rv-elevated border border-rv-border shrink-0">
                    {keyLabel}
                  </kbd>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: TRADUÇÃO */}
      {activeTab === 'translation' && (
        <div className="space-y-5 pt-1" data-testid="settings-translation-panel">
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Languages className="w-4 h-4 text-rv-accent" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-rv-text">Modo de tradução</h3>
              </div>
              <span className="text-xs font-medium text-rv-accent">
                {translation.activeLevel === 'native'
                  ? 'Tradutor do navegador'
                  : translation.activeLevel === 'quick-online'
                    ? 'Online rápida'
                    : translation.activeLevel === 'custom-api'
                      ? 'Serviço externo'
                      : 'Offline no aparelho'}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {(
                [
                  ['auto', 'Automático', 'Melhor disponível'],
                  ['native', 'Integrado', 'Do navegador'],
                  ['offline-worker', 'Offline', 'Pacote baixado'],
                  ['quick-online', 'Online rápida', 'Sem baixar nada'],
                  ['custom-api', 'Externo', 'Chave própria'],
                ] as Array<[TranslationLevelPreference, string, string]>
              ).map(([prefId, title, desc]) => {
                const selected = preferences.translationLevelPreference === prefId;
                const disabled =
                  (prefId === 'custom-api' && !translation.level3Ready) ||
                  (prefId === 'quick-online' && !translation.quickOnlineEnabled);
                return (
                  <button
                    key={prefId}
                    type="button"
                    disabled={disabled}
                    aria-pressed={selected}
                    onClick={() => onUpdatePreferences({ translationLevelPreference: prefId })}
                    className={`text-left p-3 rounded-2xl border min-h-[48px] cursor-pointer disabled:opacity-45 active:scale-95 transition-transform ${
                      selected
                        ? 'border-rv-accent bg-rv-accent-soft/70'
                        : 'border-rv-border bg-rv-surface hover:bg-rv-hover'
                    }`}
                  >
                    <p className="text-xs font-semibold text-rv-text">{title}</p>
                    <p className="text-[11px] text-rv-muted mt-0.5">{desc}</p>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Automatic Online Translation + Offline Continuity (ON by default) */}
          <section
            className="p-4 rounded-2xl bg-rv-surface border border-rv-border space-y-2.5"
            data-testid="auto-translate-online-section"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="space-y-0.5">
                <h4 className="text-sm font-semibold text-rv-text">
                  {t('autoTranslateOnlineTitle')}
                </h4>
                <p className="text-xs text-rv-muted leading-snug">
                  {t('autoTranslateOnlineDesc')}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={preferences.autoTranslateWhenOnline}
                aria-label={t('autoTranslateOnlineTitle')}
                data-testid="auto-translate-online-toggle"
                onClick={() =>
                  onUpdatePreferences({
                    autoTranslateWhenOnline: !preferences.autoTranslateWhenOnline,
                  })
                }
                className={`min-h-[44px] px-4 rounded-xl border text-xs font-semibold shrink-0 cursor-pointer active:scale-95 transition-transform ${
                  preferences.autoTranslateWhenOnline
                    ? 'bg-rv-accent text-rv-accent-contrast border-rv-accent'
                    : 'bg-rv-elevated text-rv-text border-rv-border hover:bg-rv-hover'
                }`}
              >
                {preferences.autoTranslateWhenOnline ? t('themeActive') : t('themeOff')}
              </button>
            </div>
          </section>

          {/* Practical Opt-in Quick Online Translation (OFF by default) */}
          <section
            className="p-4 rounded-2xl bg-rv-surface border border-rv-border space-y-3"
            data-testid="quick-online-section"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <Globe className="w-4 h-4 text-rv-accent shrink-0" aria-hidden="true" />
                  <h4 className="text-sm font-semibold text-rv-text">
                    Tradução online rápida (Opcional)
                  </h4>
                </div>
                <p className="text-xs text-rv-muted leading-snug">
                  Traduz e dubla na hora sem precisar baixar pacotes grandes nem configurar chave.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={translation.quickOnlineEnabled}
                aria-label="Ativar tradução online rápida"
                data-testid="quick-online-toggle"
                onClick={() => translation.setQuickOnlineEnabled(!translation.quickOnlineEnabled)}
                className={`min-h-[44px] px-4 rounded-xl border text-xs font-semibold shrink-0 cursor-pointer active:scale-95 transition-transform ${
                  translation.quickOnlineEnabled
                    ? 'bg-rv-accent text-rv-accent-contrast border-rv-accent'
                    : 'bg-rv-elevated text-rv-text border-rv-border hover:bg-rv-hover'
                }`}
              >
                {translation.quickOnlineEnabled ? 'Ligada' : 'Desligada'}
              </button>
            </div>
            <p className="text-[11px] text-rv-muted leading-relaxed bg-rv-elevated/80 border border-rv-border rounded-xl px-3 py-2">
              <strong>Privacidade:</strong> desligada por padrão. Enquanto desligada, nada sai do
              aparelho. Quando ligada, apenas as frases que você traduzir ou dublar passam pela
              internet.
            </p>
          </section>

          {/* Browser Built-in Translator */}
          <section className="p-4 rounded-2xl bg-rv-surface border border-rv-border space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-rv-text">
                Tradutor integrado do navegador
              </p>
              <span className="text-[11px] font-medium text-rv-muted">
                {translation.nativeApiSupported
                  ? translation.nativeAvailability === 'available'
                    ? 'Pronto para uso'
                    : translation.nativeAvailability === 'downloadable'
                      ? 'Disponível para baixar'
                      : translation.nativeAvailability === 'downloading'
                        ? 'Baixando...'
                        : 'Indisponível'
                  : 'Não disponível neste aparelho'}
              </span>
            </div>
            <p className="text-xs text-rv-muted leading-relaxed">
              Quando disponível no seu navegador, traduz diretamente no aparelho sem enviar seus
              textos para fora.
            </p>
            {translation.nativeApiSupported && (
              <button
                type="button"
                onClick={() => void translation.prepareNativeTranslator('en', 'pt-BR')}
                className="min-h-[42px] px-4 rounded-xl border border-rv-border bg-rv-elevated text-xs font-semibold text-rv-text hover:bg-rv-hover cursor-pointer active:scale-95 transition-transform"
              >
                Baixar idioma Inglês → Português
              </button>
            )}
            {translation.nativeDownloadProgress !== null && (
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] text-rv-muted tabular-nums">
                  <span>Baixando idioma</span>
                  <span>{translation.nativeDownloadProgress}%</span>
                </div>
                <div className="w-full h-2 rounded-full bg-rv-border overflow-hidden">
                  <div
                    className="h-full bg-rv-accent"
                    style={{ width: `${translation.nativeDownloadProgress}%` }}
                  />
                </div>
              </div>
            )}
          </section>

          {/* Offline Language Packs (Real OPUS-MT via Transformers.js) */}
          <section className="space-y-3 pt-4 border-t border-rv-border">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-semibold text-rv-text">
                Pacotes de tradução offline no aparelho
              </h4>
              <span className="text-[11px] text-rv-muted tabular-nums">
                {translation.installedPacks.length} instalado(s) · {translation.cacheCount} frases
                salvas
              </span>
            </div>
            <p className="text-xs text-rv-muted leading-relaxed">
              Baixe um pacote uma única vez para traduzir e dublar livros completos 100% sem
              internet, guardando tudo no seu aparelho.
            </p>

            {translationFeedback && (
              <p
                role="status"
                className="text-xs px-3.5 py-2.5 rounded-2xl bg-rv-accent-soft text-rv-text border border-rv-accent/30"
              >
                {translationFeedback}
              </p>
            )}
            {translationError && (
              <p
                role="alert"
                className="text-xs px-3.5 py-2.5 rounded-2xl bg-rv-danger-soft text-rv-danger border border-rv-danger/30"
              >
                {translationError}
              </p>
            )}

            {translation.installingPackId !== null && (
              <div className="space-y-1.5 p-3.5 rounded-2xl bg-rv-surface border border-rv-accent/30">
                <div className="flex justify-between text-xs">
                  <span className="font-medium text-rv-text">Baixando pacote offline...</span>
                  <span className="font-semibold text-rv-accent tabular-nums">
                    {translation.packInstallProgress}%
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-rv-border overflow-hidden">
                  <div
                    className="h-full bg-rv-accent transition-all"
                    style={{ width: `${translation.packInstallProgress}%` }}
                  />
                </div>
              </div>
            )}

            <div className="space-y-2">
              {OFFLINE_TRANSLATION_CATALOG.map((item) => {
                const installed = translation.installedPacks.find((p) => p.id === item.id);
                const isInstalling = translation.installingPackId === item.id;
                return (
                  <div
                    key={item.id}
                    className="p-3.5 rounded-2xl bg-rv-surface border border-rv-border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-rv-text">{item.name}</p>
                      <p className="text-[11px] text-rv-muted">
                        {installed
                          ? `Salvo no aparelho · ${formatBytesPt(installed.sizeBytes)}`
                          : `${item.description} (${item.estimatedSizeLabel})`}
                      </p>
                    </div>
                    <div className="shrink-0">
                      {installed ? (
                        <button
                          type="button"
                          onClick={() => void translation.removeOfflinePack(installed.id)}
                          className="min-h-[40px] px-3.5 rounded-xl border border-rv-border bg-rv-elevated text-xs font-medium text-rv-muted hover:text-rv-danger cursor-pointer active:scale-95 transition-transform"
                        >
                          Remover
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={translation.installingPackId !== null}
                          onClick={() => void handleInstallTranslationPack(item.id)}
                          className="min-h-[40px] px-3.5 rounded-xl bg-rv-accent text-rv-accent-contrast text-xs font-semibold cursor-pointer disabled:opacity-50 active:scale-95 transition-transform"
                        >
                          {isInstalling
                            ? `Baixando ${translation.packInstallProgress}%...`
                            : 'Baixar offline'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Optional External Translation Service (OFF by default) */}
          <section
            className="space-y-3 pt-4 border-t border-rv-border"
            data-testid="level3-optin-section"
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-semibold text-rv-text">
                  Serviço externo de tradução (Opcional)
                </h4>
                <p className="text-xs text-rv-muted mt-0.5">
                  Desativado por padrão. Enquanto desligado, nenhum texto sai do seu aparelho.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={preferences.level3Enabled}
                aria-label="Ativar serviço externo de tradução com chave própria"
                data-testid="level3-toggle"
                onClick={() => {
                  if (preferences.level3Enabled) {
                    onUpdatePreferences({
                      level3Enabled: false,
                      translationLevelPreference:
                        preferences.translationLevelPreference === 'custom-api'
                          ? 'auto'
                          : preferences.translationLevelPreference,
                    });
                  } else if (preferences.level3PrivacyAccepted) {
                    onUpdatePreferences({ level3Enabled: true });
                  }
                }}
                disabled={!preferences.level3Enabled && !preferences.level3PrivacyAccepted}
                className={`min-h-[44px] px-4 rounded-xl border text-xs font-semibold shrink-0 cursor-pointer disabled:opacity-45 active:scale-95 transition-transform ${
                  preferences.level3Enabled
                    ? 'bg-rv-accent text-rv-accent-contrast border-rv-accent'
                    : 'bg-rv-surface text-rv-text border-rv-border hover:bg-rv-hover'
                }`}
              >
                {preferences.level3Enabled ? 'Ativado' : 'Desativado'}
              </button>
            </div>

            {/* Explicit Privacy Notice & Consent Checkbox */}
            <div className="p-4 rounded-2xl bg-rv-warning-soft border border-rv-warning/30 space-y-2.5">
              <div className="flex items-start gap-2 text-rv-warning">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <p className="text-xs leading-relaxed">
                  <strong>Aviso de privacidade:</strong> ao ativar esta opção, apenas os trechos
                  que você traduzir serão enviados ao endereço seguro (HTTPS) escolhido abaixo usando
                  sua própria chave de acesso. Evite usar serviços externos com documentos sigilosos.
                </p>
              </div>

              <label className="flex items-center gap-2.5 text-xs text-rv-text cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={preferences.level3PrivacyAccepted}
                  onChange={(e) =>
                    onUpdatePreferences({
                      level3PrivacyAccepted: e.target.checked,
                      level3Enabled: e.target.checked ? preferences.level3Enabled : false,
                    })
                  }
                  className="w-4 h-4 accent-[var(--rv-accent)]"
                />
                <span>Entendi e autorizo o envio apenas quando esta opção estiver ligada.</span>
              </label>
            </div>

            {preferences.level3PrivacyAccepted && preferences.level3Enabled && (
              <div className="p-4 rounded-2xl bg-rv-surface border border-rv-border space-y-3">
                <div className="space-y-1">
                  <label
                    htmlFor="level3-provider"
                    className="text-xs font-semibold text-rv-muted block"
                  >
                    Tipo de serviço
                  </label>
                  <select
                    id="level3-provider"
                    value={preferences.level3ProviderType}
                    onChange={(e) =>
                      onUpdatePreferences({
                        level3ProviderType: e.target.value as Level3ProviderType,
                      })
                    }
                    className="w-full min-h-[44px] px-3 rounded-xl bg-rv-elevated border border-rv-border text-xs text-rv-text"
                  >
                    <option value="libretranslate">Tradutor padrão compatível</option>
                    <option value="custom-json">Servidor personalizado (com chave)</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="level3-endpoint"
                    className="text-xs font-semibold text-rv-muted block"
                  >
                    Endereço seguro do serviço (HTTPS)
                  </label>
                  <input
                    id="level3-endpoint"
                    type="url"
                    value={preferences.level3EndpointUrl}
                    onChange={(e) =>
                      onUpdatePreferences({ level3EndpointUrl: e.target.value.trim() })
                    }
                    placeholder="https://seu-servico-traducao.exemplo/translate"
                    className="w-full min-h-[44px] px-3 rounded-xl bg-rv-elevated border border-rv-border text-xs text-rv-text"
                  />
                  {endpointValidation && !endpointValidation.valid && (
                    <p className="text-[11px] text-rv-danger">{endpointValidation.reason}</p>
                  )}
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="level3-apikey"
                    className="text-xs font-semibold text-rv-muted block"
                  >
                    Sua chave pessoal (salva só neste aparelho e nunca incluída em backups)
                  </label>
                  <input
                    id="level3-apikey"
                    type="password"
                    autoComplete="off"
                    value={preferences.level3ApiKey}
                    onChange={(e) => onUpdatePreferences({ level3ApiKey: e.target.value })}
                    placeholder="Cole sua chave pessoal..."
                    className="w-full min-h-[44px] px-3 rounded-xl bg-rv-elevated border border-rv-border text-xs text-rv-text"
                  />
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 3: ARMAZENAMENTO, PERMISSÕES, CÓPIA DE SEGURANÇA E LIMPEZA */}
      {activeTab === 'storage' && (
        <div className="space-y-5 pt-1" data-testid="settings-storage-panel">
          {/* Commercial Permissions & Privacy Card */}
          <section
            data-testid="settings-permissions-card"
            className="p-4 rounded-2xl bg-rv-surface border border-rv-border space-y-3.5"
          >
            <div className="flex items-start gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-rv-accent-soft text-rv-accent">
                <Lock className="w-4 h-4" aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-sm font-semibold text-rv-text">
                  {t('settingsPermissionsTitle')}
                </h3>
                <p className="text-xs text-rv-muted leading-relaxed mt-0.5">
                  {t('settingsPermissionsDesc')}
                </p>
              </div>
            </div>

            <div className="rounded-xl bg-rv-elevated/80 border border-rv-border p-3 space-y-2 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-rv-muted">{t('settingsStorageStatusLabel')}</span>
                <span
                  data-testid="settings-protected-storage-status"
                  className="font-semibold text-rv-accent"
                >
                  {storage.persisted
                    ? t('settingsStorageProtected')
                    : t('settingsStorageStandard')}
                </span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-rv-border/70">
                <span className="text-rv-muted">{t('settingsConsentDateLabel')}</span>
                <span
                  data-testid="settings-consent-date"
                  className="font-semibold text-rv-text"
                >
                  {consentRecord?.acceptedAt
                    ? formatConsentDate(consentRecord.acceptedAt, language)
                    : t('settingsConsentNotRecorded')}
                </span>
              </div>
              <div
                data-testid="settings-camera-permission-row"
                className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-rv-border/70"
              >
                <span className="text-rv-muted">{t('settingsCameraPermissionLabel')}</span>
                <span className="font-semibold text-rv-accent">
                  {t('settingsCameraPermissionValue')}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!storage.persisted && (
                <button
                  type="button"
                  data-testid="settings-request-protection-btn"
                  onClick={onRequestPersistence}
                  className="min-h-[40px] px-3.5 rounded-xl rv-brand-cta text-xs font-semibold cursor-pointer active:scale-95 transition-transform"
                >
                  {t('settingsStorageRequestBtn')}
                </button>
              )}
              <button
                type="button"
                data-testid="settings-open-terms-btn"
                onClick={() => setOpenLegalKind('terms')}
                className="min-h-[40px] px-3.5 rounded-xl border border-rv-border bg-rv-elevated hover:bg-rv-hover text-xs font-semibold text-rv-text inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition-transform"
              >
                <FileText className="w-3.5 h-3.5 text-rv-accent" aria-hidden="true" />
                <span>{t('settingsReadTermsBtn')}</span>
              </button>
              <a
                href={PRIVACY_POLICY_ROUTE}
                data-testid="settings-open-privacy-btn"
                onClick={(e) => handleSpaLinkClick(e, PRIVACY_POLICY_ROUTE, onClose)}
                className="min-h-[40px] px-3.5 rounded-xl border border-rv-border bg-rv-elevated hover:bg-rv-hover text-xs font-semibold text-rv-text inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition-transform"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-rv-accent" aria-hidden="true" />
                <span>{t('settingsReadPrivacyBtn')}</span>
              </a>
              {(authEmail || authUserId) && (
                <button
                  type="button"
                  data-testid="settings-delete-account-btn"
                  onClick={() => {
                    onClose();
                    openDeleteAccountModal();
                  }}
                  className="min-h-[40px] px-3.5 rounded-xl border border-rv-danger/35 bg-rv-danger-soft/75 hover:bg-rv-danger-soft text-xs font-semibold text-rv-danger inline-flex items-center gap-1.5 cursor-pointer active:scale-95 transition-transform"
                >
                  <Trash2 className="w-3.5 h-3.5 text-rv-danger" aria-hidden="true" />
                  <span>Excluir minha conta</span>
                </button>
              )}
            </div>
          </section>

          {/* Device Storage Estimate */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <HardDrive className="w-4 h-4 text-rv-accent" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-rv-text">
                  {t('settingsDeviceStorageTitle')}
                </h3>
              </div>
              <button
                type="button"
                onClick={onRefreshStorage}
                aria-label={t('settingsRefreshBtn')}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-xl text-xs font-medium text-rv-muted hover:text-rv-text hover:bg-rv-hover cursor-pointer active:scale-95 transition-transform"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t('settingsRefreshBtn')}</span>
              </button>
            </div>

            <div className="p-4 rounded-2xl bg-rv-surface border border-rv-border space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                <span className="font-semibold text-rv-text tabular-nums">
                  {storage.supported
                    ? t('settingsStorageUsedLabel', { used: formatBytesPt(storage.usageBytes) })
                    : t('settingsStorageUnavailable')}
                </span>
                <span className="text-xs text-rv-muted tabular-nums">
                  {t('settingsStorageSummary', {
                    books: booksCount,
                    voices: cacheCounts.voicePacks,
                    translations: cacheCounts.translations,
                    quota: storage.supported ? formatBytesPt(storage.quotaBytes) : '—',
                  })}
                </span>
              </div>

              <div
                className="w-full h-2 rounded-full bg-rv-border overflow-hidden"
                role="progressbar"
                aria-valuenow={Math.round(storage.percentUsed)}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={t('settingsDeviceStorageTitle')}
              >
                <div
                  className="h-full rounded-full bg-rv-accent"
                  style={{
                    width: `${Math.min(100, Math.max(storage.usageBytes > 0 ? 2 : 0, storage.percentUsed))}%`,
                  }}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <p className="text-xs text-rv-muted">
                  {t('settingsFileProtectionLabel')}{' '}
                  <strong className="text-rv-text font-medium">
                    {storage.persisted
                      ? t('settingsFileProtectionPersisted')
                      : t('settingsFileProtectionDefault')}
                  </strong>
                </p>
                {!storage.persisted && (
                  <button
                    type="button"
                    onClick={onRequestPersistence}
                    className="min-h-[44px] px-3.5 rounded-xl border border-rv-border bg-rv-elevated text-xs font-medium text-rv-text hover:bg-rv-hover cursor-pointer whitespace-nowrap active:scale-95 transition-transform"
                  >
                    {t('settingsProtectLibraryBtn')}
                  </button>
                )}
              </div>
            </div>
          </section>

          {/* Export / Import Backup */}
          <section className="space-y-3 pt-4 border-t border-rv-border">
            <div className="flex items-center gap-2">
              <DatabaseBackup className="w-4 h-4 text-rv-accent" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-rv-text">{t('settingsBackupTitle')}</h3>
            </div>

            <p className="text-xs text-rv-muted leading-relaxed">{t('settingsBackupDesc')}</p>

            {backupFeedback && (
              <p
                role={backupFeedback.type === 'error' ? 'alert' : 'status'}
                className={`text-xs px-3.5 py-2.5 rounded-2xl border ${
                  backupFeedback.type === 'error'
                    ? 'bg-rv-danger-soft text-rv-danger border-rv-danger/30'
                    : 'bg-rv-accent-soft text-rv-text border-rv-accent/30'
                }`}
              >
                {backupFeedback.message}
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                data-testid="export-backup-btn"
                onClick={() => void handleExportClick()}
                className="min-h-[44px] px-4 rounded-xl bg-rv-accent hover:bg-rv-accent-hover text-rv-accent-contrast text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer active:scale-95 transition-transform"
              >
                <FileDown className="w-4 h-4" aria-hidden="true" />
                <span>{t('settingsSaveBackupBtn')}</span>
              </button>

              <input
                ref={backupInputRef}
                type="file"
                accept=".json,application/json"
                aria-label={t('settingsRestoreBackupBtn')}
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    void handleImportBackupChange(file);
                    e.target.value = '';
                  }
                }}
              />
              <button
                type="button"
                data-testid="import-backup-btn"
                onClick={() => backupInputRef.current?.click()}
                className="min-h-[44px] px-4 rounded-xl border border-rv-border bg-rv-surface hover:bg-rv-hover text-xs font-semibold text-rv-text inline-flex items-center justify-center gap-2 cursor-pointer active:scale-95 transition-transform"
              >
                <Upload className="w-4 h-4" aria-hidden="true" />
                <span>{t('settingsRestoreBackupBtn')}</span>
              </button>
            </div>
          </section>

          {/* Selective Cleanup */}
          <section className="space-y-3 pt-4 border-t border-rv-border">
            <div className="flex items-center gap-2">
              <Eraser className="w-4 h-4 text-rv-accent" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-rv-text">{t('settingsFreeSpaceTitle')}</h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {(
                [
                  [
                    'translations',
                    t('settingsTabTranslation'),
                    `${cacheCounts.translations}`,
                    cacheCounts.translations > 0,
                  ],
                  [
                    'translationPacks',
                    `${t('settingsTabTranslation')} (Offline)`,
                    `${cacheCounts.translationPacks}`,
                    cacheCounts.translationPacks > 0,
                  ],
                  [
                    'voicePacks',
                    t('settingsVoicesTitle'),
                    `${cacheCounts.voicePacks}`,
                    cacheCounts.voicePacks > 0,
                  ],
                  [
                    'glossary',
                    t('readerNotes'),
                    `${cacheCounts.glossary}`,
                    cacheCounts.glossary > 0,
                  ],
                ] as const
              ).map(([key, title, countLabel, hasItems]) => (
                <div
                  key={key}
                  className="p-3.5 rounded-2xl bg-rv-surface border border-rv-border flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-rv-text truncate">{title}</p>
                    <p className="text-[11px] text-rv-muted tabular-nums">{countLabel}</p>
                  </div>
                  <button
                    type="button"
                    disabled={!hasItems}
                    data-testid={`clear-cache-${key}`}
                    onClick={() => void handleSelectiveClear(key, title)}
                    className="min-h-[38px] px-3 rounded-xl border border-rv-border bg-rv-elevated text-xs font-medium text-rv-danger hover:bg-rv-danger-soft/60 disabled:opacity-40 cursor-pointer shrink-0 active:scale-95 transition-transform"
                  >
                    {t('settingsClearBtn')}
                  </button>
                </div>
              ))}
            </div>
          </section>

          {/* Privacy & PDF Size Limit */}
          <section className="space-y-3 pt-4 border-t border-rv-border">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-rv-accent" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-rv-text">
                {t('settingsPrivacySectionTitle')}
              </h3>
            </div>

            <div className="p-4 rounded-2xl bg-rv-surface border border-rv-border space-y-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <label htmlFor="max-pdf-size-range" className="text-sm font-medium text-rv-text">
                    {t('settingsMaxPdfSizeLabel')}
                  </label>
                  <span className="text-sm font-semibold text-rv-accent tabular-nums">
                    {preferences.maxPdfSizeMb} MB
                  </span>
                </div>
                <input
                  id="max-pdf-size-range"
                  type="range"
                  min={MIN_MAX_SIZE_MB}
                  max={MAX_MAX_SIZE_MB}
                  step={5}
                  value={preferences.maxPdfSizeMb}
                  onChange={(e) =>
                    onUpdatePreferences({
                      maxPdfSizeMb: clampMaxSizeMb(Number(e.target.value)),
                    })
                  }
                  className="w-full accent-[var(--rv-accent)] h-2 cursor-pointer"
                />
                <div className="flex justify-between text-[11px] text-rv-muted tabular-nums">
                  <span>{MIN_MAX_SIZE_MB} MB</span>
                  <span>{MAX_MAX_SIZE_MB} MB</span>
                </div>
              </div>

              <ul className="text-xs text-rv-muted space-y-1.5 pt-2 border-t border-rv-border">
                <li>
                  • Seus PDFs ficam protegidos e guardados de forma privada apenas dentro do
                  RobVox, sem compartilhamento externo.
                </li>
                <li>
                  • Cada arquivo importado é conferido automaticamente para garantir que é um PDF
                  legítimo.
                </li>
                <li>
                  • Links externos encontrados nos documentos sempre pedem sua confirmação antes de
                  abrir.
                </li>
              </ul>
            </div>
          </section>
        </div>
      )}

      {/* TAB 4: SOBRE O ROBVOX */}
      {activeTab === 'about' && (
        <div className="space-y-5 pt-1" data-testid="settings-about-panel">
          {/* Official Brand Identity & Authorship Showcase Card (#0E1117 + #0F766E -> #38BDF8) */}
          <section
            data-testid="about-authorship-card"
            className="rounded-3xl rv-brand-surface p-6 flex flex-col items-center gap-4 rv-card-shadow"
          >
            <RobVoxLogo
              size={88}
              interactive
              ariaLabel="Sobre o RobVox"
              className="rounded-[22px] shadow-2xl"
            />

            <div className="space-y-1.5 max-w-md text-center">
              <h3 className="text-2xl font-bold tracking-tight rv-brand-text-gradient">
                {t('aboutCardTitle')}
              </h3>
              <p className="text-sm text-[#D1D5DB] leading-relaxed">
                {t('aboutTagline')}
              </p>
            </div>

            <div className="w-full max-w-xs h-1.5 rounded-full rv-brand-progress opacity-90" />

            <dl className="w-full max-w-md rounded-2xl bg-black/30 border border-rv-brand-accent/20 p-4 space-y-2.5 text-left text-xs">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-0.5 pb-2 border-b border-white/10">
                <dt className="text-[#9CA3AF] font-medium">{t('aboutFieldApp')}</dt>
                <dd className="text-white font-semibold">
                  {APP_AUTHORSHIP.appName} {APP_VERSION} (
                  {preferences.appEdition === 'full'
                    ? t('editionFullLabel')
                    : t('editionBasicLabel')}
                  )
                </dd>
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-0.5 pb-2 border-b border-white/10">
                <dt className="text-[#9CA3AF] font-medium">{t('aboutFieldOwner')}</dt>
                <dd
                  data-testid="about-owner-name"
                  onClick={handleAuthorSecretTap}
                  className="text-white font-semibold select-none"
                >
                  {APP_AUTHORSHIP.author}
                </dd>
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 pb-2 border-b border-white/10">
                <dt className="text-[#9CA3AF] font-medium">{t('serialNumberLabel')}</dt>
                <dd className="flex items-center gap-2">
                  <code
                    data-testid="about-serial-number"
                    className="font-mono text-xs font-bold tracking-wider text-rv-brand-accent"
                  >
                    {serialNumber}
                  </code>
                  <button
                    type="button"
                    data-testid="about-copy-serial-btn"
                    onClick={() => void handleCopySerial()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-[11px] font-semibold text-white cursor-pointer active:scale-95 transition-transform"
                  >
                    {copiedSerial ? (
                      <>
                        <Check className="w-3 h-3 text-rv-brand-accent" aria-hidden="true" />
                        <span>{t('serialCopiedToast')}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3 text-rv-brand-accent" aria-hidden="true" />
                        <span>{t('serialCopyBtnShort')}</span>
                      </>
                    )}
                  </button>
                </dd>
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-0.5 pb-2 border-b border-white/10">
                <dt className="text-[#9CA3AF] font-medium">{t('aboutFieldProducedIn')}</dt>
                <dd className="text-white font-semibold">{t('aboutProducedDate')}</dd>
              </div>
              <div className="space-y-1 pt-0.5">
                <dt className="text-[#9CA3AF] font-medium">{t('aboutFieldNote')}</dt>
                <dd className="text-[#D1D5DB] leading-relaxed">
                  {t('aboutAuthorshipNote')}
                </dd>
              </div>
              {ownerModeActive && (
                <div
                  data-testid="owner-mode-active-indicator"
                  className="pt-2 border-t border-white/10 flex items-center justify-between gap-2"
                >
                  <span className="text-[11px] font-semibold text-rv-brand-accent">
                    Modo Proprietário ativo
                  </span>
                  <button
                    type="button"
                    data-testid="about-open-owner-panel-btn"
                    onClick={openOwnerModal}
                    className="text-[11px] font-semibold text-white/80 hover:text-white underline underline-offset-2 cursor-pointer"
                  >
                    Abrir painel
                  </button>
                </div>
              )}
            </dl>
          </section>

          {/* Core Principles */}
          <section className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {[
              [t('aboutPrinciple1Title'), t('aboutPrinciple1Desc')],
              [t('aboutPrinciple2Title'), t('aboutPrinciple2Desc')],
              [t('aboutPrinciple3Title'), t('aboutPrinciple3Desc')],
            ].map(([title, desc]) => (
              <div
                key={title}
                className="p-3.5 rounded-2xl bg-rv-surface border border-rv-border space-y-1"
              >
                <p className="text-xs font-semibold text-rv-text">{title}</p>
                <p className="text-[11px] text-rv-muted leading-relaxed">{desc}</p>
              </div>
            ))}
          </section>

          {/* Quick Tutorial Reopen inside Sobre tab */}
          <section className="p-4 rounded-2xl bg-rv-surface border border-rv-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <p className="text-sm font-semibold text-rv-text">{t('navHelp')}</p>
              <p className="text-xs text-rv-muted">{t('settingsTutorialDesc')}</p>
            </div>
            <button
              type="button"
              onClick={onOpenTutorial}
              className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 rounded-xl border border-rv-border bg-rv-elevated hover:bg-rv-hover text-xs font-semibold text-rv-text active:scale-95 transition-transform cursor-pointer whitespace-nowrap shrink-0"
            >
              <HelpCircle className="w-4 h-4 text-rv-accent" aria-hidden="true" />
              <span>{t('settingsTutorialBtn')}</span>
            </button>
          </section>

          {/* Install on Home Screen (hidden automatically once installed or inside Play Store) */}
          {!hideInstallPrompts && (
            <section className="p-4 rounded-2xl bg-rv-surface border border-rv-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <p className="text-sm font-semibold text-rv-text">{t('settingsInstallTitle')}</p>
                <p className="text-xs text-rv-muted">{t('settingsInstallDesc')}</p>
              </div>
              <PWAInstallButton variant="settings" />
            </section>
          )}
        </div>
      )}

      {/* Discreet Authorship & Version Footer at the bottom of Ajustes */}
      <footer
        data-testid="settings-authorship-footer"
        className="mt-6 pt-4 border-t border-rv-border/70 flex flex-col sm:flex-row items-center justify-between gap-2 text-center sm:text-left"
      >
        <p className="text-[11px] text-rv-muted/85">
          {t('aboutFooterSignature')} ·{' '}
          <span data-testid="settings-footer-version" className="font-semibold text-rv-text/80">
            {APP_VERSION}
          </span>
        </p>
        <button
          type="button"
          onClick={openAboutModal}
          data-testid="settings-footer-about-btn"
          className="text-[11px] font-semibold text-rv-accent hover:underline cursor-pointer touch-manipulation"
        >
          Sobre o RobVox
        </button>
      </footer>
    </BottomSheet>

    <LegalDocumentModal kind={openLegalKind} onClose={() => setOpenLegalKind(null)} />
    </>
  );
}
