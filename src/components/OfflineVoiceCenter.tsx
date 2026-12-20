import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  FolderGit2,
  Headphones,
  Loader2,
  Lock,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Trash2,
  Volume2,
  Wifi,
  X,
} from 'lucide-react';
import { useAppInstall } from '../contexts/AppInstallContext';
import { useI18n } from '../contexts/I18nContext';
import { useTTS } from '../contexts/TTSContext';
import { formatBytesPt } from '../utils/libraryFilters';
import {
  ALL_OFFLINE_VOICES,
  resolveOfflineVoiceSpec,
  type DownloadableVoiceId,
  type OfflineVoiceSpec,
} from '../utils/offlineVoicePacks';
import { DEFAULT_HF_VOICE_REPO } from '../utils/hfVoiceCatalog';
import type { AppEdition, FullEditionModuleId } from '../utils/appEdition';
import { requiresBasicEditionModuleAuthorization } from '../utils/appEdition';
import { canOpenNativeAndroidTtsSettings } from '../storage/platformRuntime';
import type { CitationReadingMode } from '../utils/textNormalizer';

interface OfflineVoiceCenterProps {
  variant: 'settings' | 'player';
  appEdition?: AppEdition;
  onAuthorizeBasicModule?: (moduleId: FullEditionModuleId, onAuthorized: () => void) => void;
  onOpenSettings?: () => void;
}

type VoiceCatalogFilter = 'all' | 'pt' | 'en' | 'es' | 'installed';

// Keep Kokoro (Dora and Alex) hidden in UI while preserving Piper ONNX voices and AndroidTTS
const BUILTIN_VISIBLE_OFFLINE_VOICES: OfflineVoiceSpec[] = ALL_OFFLINE_VOICES.filter(
  (spec) => spec.engine !== 'kokoro'
);

export function OfflineVoiceCenter({
  variant,
  appEdition = 'full',
  onAuthorizeBasicModule,
  onOpenSettings,
}: OfflineVoiceCenterProps) {
  const { t } = useI18n();
  const tts = useTTS();
  const { piperVoiceAccess, plusVoiceAccess, openPlusLimitModal } = useAppInstall();

  const [confirmPlusVoiceId, setConfirmPlusVoiceId] = useState<DownloadableVoiceId | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showTechDetails, setShowTechDetails] = useState(false);
  const [catalogFilter, setCatalogFilter] = useState<VoiceCatalogFilter>('all');
  const [showRepoEditor, setShowRepoEditor] = useState(false);
  const [repoInputValue, setRepoInputValue] = useState(tts.hfCatalogRepo);

  // Actively verify real stored bytes whenever the voice center opens
  const { refreshInstalledVoicePacks, refreshHfVoiceCatalog } = tts;
  useEffect(() => {
    void refreshInstalledVoicePacks();
    if (tts.hfCatalogStatus === 'idle') {
      void refreshHfVoiceCatalog({ forceRefresh: false });
    }
  }, [refreshHfVoiceCatalog, refreshInstalledVoicePacks, tts.hfCatalogStatus]);

  useEffect(() => {
    setRepoInputValue(tts.hfCatalogRepo);
  }, [tts.hfCatalogRepo]);

  // Combine built-in Faber + dynamically discovered Hugging Face ONNX models + any already-installed ONNX voices
  const availableOfflineVoices = useMemo<OfflineVoiceSpec[]>(() => {
    const byCanonical = new Map<string, OfflineVoiceSpec>();
    for (const spec of BUILTIN_VISIBLE_OFFLINE_VOICES) {
      byCanonical.set(spec.canonicalId, spec);
    }
    for (const spec of tts.hfVoiceCatalog) {
      if (spec.engine === 'kokoro') continue;
      if (!byCanonical.has(spec.canonicalId)) {
        byCanonical.set(spec.canonicalId, spec);
      }
    }
    for (const installed of tts.installedVoicePacks) {
      if (byCanonical.has(installed.id)) continue;
      const resolved = resolveOfflineVoiceSpec(installed.id);
      if (resolved && resolved.engine !== 'kokoro') {
        byCanonical.set(resolved.canonicalId, resolved);
      }
    }
    return Array.from(byCanonical.values());
  }, [tts.hfVoiceCatalog, tts.installedVoicePacks]);

  const installedIdSet = useMemo(
    () => new Set(tts.installedVoicePacks.map((p) => p.id)),
    [tts.installedVoicePacks]
  );

  const filteredSettingsVoices = useMemo<OfflineVoiceSpec[]>(() => {
    return availableOfflineVoices.filter((spec) => {
      if (catalogFilter === 'all') return true;
      if (catalogFilter === 'installed') return installedIdSet.has(spec.canonicalId);
      return spec.language.toLowerCase().startsWith(catalogFilter);
    });
  }, [availableOfflineVoices, catalogFilter, installedIdSet]);

  const playerVisibleVoices = useMemo<OfflineVoiceSpec[]>(() => {
    const installedFirst = availableOfflineVoices.filter((v) => installedIdSet.has(v.canonicalId));
    const remainingPt = availableOfflineVoices.filter(
      (v) => !installedIdSet.has(v.canonicalId) && v.language.toLowerCase().startsWith('pt')
    );
    const merged = [...installedFirst, ...remainingPt];
    const unique = Array.from(new Map(merged.map((v) => [v.canonicalId, v])).values());
    if (unique.length > 0) {
      return unique.slice(0, Math.max(4, installedFirst.length + 2));
    }
    return availableOfflineVoices.slice(0, 4);
  }, [availableOfflineVoices, installedIdSet]);

  const availableLanguageFilters = useMemo(() => {
    const hasPt = availableOfflineVoices.some((v) => v.language.toLowerCase().startsWith('pt'));
    const hasEn = availableOfflineVoices.some((v) => v.language.toLowerCase().startsWith('en'));
    const hasEs = availableOfflineVoices.some((v) => v.language.toLowerCase().startsWith('es'));
    const installedCount = availableOfflineVoices.filter((v) => installedIdSet.has(v.canonicalId)).length;
    const list: Array<{ id: VoiceCatalogFilter; label: string }> = [
      { id: 'all', label: `Todos (${availableOfflineVoices.length})` },
    ];
    if (hasPt) list.push({ id: 'pt', label: 'Português' });
    if (hasEn) list.push({ id: 'en', label: 'Inglês' });
    if (hasEs) list.push({ id: 'es', label: 'Espanhol' });
    if (installedCount > 0) list.push({ id: 'installed', label: `Baixadas (${installedCount})` });
    return list;
  }, [availableOfflineVoices, installedIdSet]);

  const handleApplyCustomRepo = async (event: FormEvent) => {
    event.preventDefault();
    setFeedback(null);
    setErrorMsg(null);
    const ok = await tts.setHfCatalogRepo(repoInputValue);
    if (ok) {
      setCatalogFilter('all');
      setShowRepoEditor(false);
      setFeedback(`Modelos ONNX carregados do repositório ${repoInputValue.trim()}.`);
    }
  };

  const isDeviceActive = tts.activeVoiceTier === 'device';
  const isDownloadingAny = tts.installingVoiceId !== null;

  const isVoiceAllowedByPlan = (spec: OfflineVoiceSpec): boolean =>
    spec.requiredPlan === 'plus' ? plusVoiceAccess.allowed : piperVoiceAccess.allowed;

  const getInstalledRecord = (voiceId: DownloadableVoiceId) =>
    tts.installedVoicePacks.find((p) => p.id === voiceId);

  const isVoiceActive = (spec: OfflineVoiceSpec): boolean =>
    tts.activeVoiceTier !== 'device' && tts.activeVoiceSpec?.id === spec.id;

  const handleDownloadVoice = async (spec: OfflineVoiceSpec) => {
    setErrorMsg(null);
    setFeedback(null);
    setShowTechDetails(false);
    tts.clearVoicePackError();
    setConfirmPlusVoiceId(null);
    try {
      await tts.installVoicePack(spec.canonicalId);
      setFeedback(
        `Voz ${spec.shortName} baixada, verificada e salva no aparelho para uso offline.`
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : `Não foi possível baixar o pacote da voz ${spec.shortName}. Verifique sua conexão e tente novamente.`
      );
    }
  };

  const handleRequestVoiceDownload = (spec: OfflineVoiceSpec, skipConfirm = false) => {
    setErrorMsg(null);
    setFeedback(null);
    tts.clearVoicePackError();

    if (spec.requiredPlan === 'basic' && !piperVoiceAccess.allowed) {
      openPlusLimitModal('piper-voice');
      return;
    }
    if (spec.requiredPlan === 'plus' && !plusVoiceAccess.allowed) {
      openPlusLimitModal('kokoro-voice');
      return;
    }

    if (
      spec.canonicalId === 'faber' &&
      onAuthorizeBasicModule &&
      requiresBasicEditionModuleAuthorization(appEdition, 'piper-voice')
    ) {
      onAuthorizeBasicModule('piper-voice', () => {
        void handleDownloadVoice(spec);
      });
      return;
    }

    if (spec.requiresConfirm && !skipConfirm) {
      setConfirmPlusVoiceId(spec.canonicalId);
      return;
    }

    void handleDownloadVoice(spec);
  };

  const handleRemoveVoice = async (spec: OfflineVoiceSpec) => {
    setErrorMsg(null);
    setFeedback(null);
    tts.clearVoicePackError();
    try {
      await tts.removeVoicePack(spec.canonicalId);
      setFeedback(`Pacote de voz ${spec.shortName} removido do aparelho.`);
    } catch {
      setErrorMsg('Não foi possível remover o pacote agora. Tente novamente em instantes.');
    }
  };

  const renderProgressBar = (
    packId: DownloadableVoiceId,
    percent: number,
    statusLabel: string
  ) => {
    const hasByteTotals = tts.installTotalBytes > 0 && tts.installDownloadedBytes >= 0;
    const bytesSummary = hasByteTotals
      ? `${formatBytesPt(tts.installDownloadedBytes)} / ${formatBytesPt(tts.installTotalBytes)}`
      : null;

    return (
      <div
        className="space-y-2 p-3 rounded-xl bg-rv-elevated border border-rv-accent/35"
        role="status"
        aria-live="polite"
        data-testid={`voice-download-progress-${packId}`}
      >
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 font-medium text-rv-text truncate">
            <Loader2 className="w-3.5 h-3.5 text-rv-accent animate-spin shrink-0" aria-hidden="true" />
            <span className="truncate">{statusLabel || 'Baixando...'}</span>
          </span>
          <div className="flex items-center gap-2 shrink-0">
            {bytesSummary && (
              <span className="text-[11px] text-rv-muted tabular-nums">{bytesSummary}</span>
            )}
            <span className="font-semibold text-rv-accent tabular-nums">{percent}%</span>
            <button
              type="button"
              data-testid={`cancel-voice-download-${packId}`}
              onClick={() => tts.cancelVoicePackDownload(packId)}
              className="inline-flex items-center gap-1 min-h-[28px] px-2 rounded-lg border border-rv-border bg-rv-surface text-[11px] font-semibold text-rv-muted hover:text-rv-danger hover:border-rv-danger/40 cursor-pointer active:scale-95 transition-transform"
            >
              <X className="w-3 h-3" aria-hidden="true" />
              <span>{t('commonCancel')}</span>
            </button>
          </div>
        </div>
        <div
          className="w-full h-2 rounded-full bg-rv-border overflow-hidden"
          role="progressbar"
          aria-valuenow={percent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Progresso do download da voz"
        >
          <div
            className="h-full rounded-full rv-brand-progress transition-[width] duration-200"
            style={{ width: `${Math.max(4, percent)}%` }}
          />
        </div>
      </div>
    );
  };

  const renderDownloadErrorBox = () => {
    const structuredErr = tts.voicePackError;
    const message = structuredErr?.userMessage || errorMsg;
    if (!message) return null;

    const failedSpec = structuredErr
      ? resolveOfflineVoiceSpec(structuredErr.packId)
      : null;

    return (
      <div
        role="alert"
        data-testid="voice-download-error-box"
        className="rounded-2xl bg-rv-danger-soft text-rv-danger border border-rv-danger/35 px-3.5 py-3 space-y-2.5 text-xs"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="space-y-1 flex-1 min-w-0">
            <p className="leading-relaxed font-medium break-words">{message}</p>
            <div className="space-y-0.5 text-[11px] font-mono opacity-90">
              {structuredErr?.stage ? (
                <p data-testid="voice-download-error-stage">
                  Etapa: {structuredErr.stage}
                </p>
              ) : null}
              {structuredErr?.httpStatus ? (
                <p data-testid="voice-download-error-status">
                  Status HTTP: {structuredErr.httpStatus}
                </p>
              ) : null}
              {structuredErr?.url ? (
                <p data-testid="voice-download-error-url" className="break-all">
                  URL: {structuredErr.url}
                </p>
              ) : null}
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setErrorMsg(null);
              tts.clearVoicePackError();
            }}
            aria-label={t('commonClose')}
            className="p-1 rounded-lg hover:bg-black/10 shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-rv-danger/20">
          {failedSpec && (
            <button
              type="button"
              data-testid="voice-retry-download-btn"
              disabled={isDownloadingAny}
              onClick={() => handleRequestVoiceDownload(failedSpec, true)}
              className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-xl bg-rv-danger text-white text-xs font-semibold hover:opacity-90 active:scale-95 transition-transform cursor-pointer disabled:opacity-50"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Tentar novamente</span>
            </button>
          )}

          {structuredErr?.technicalDetails && (
            <button
              type="button"
              data-testid="voice-error-tech-details-toggle"
              onClick={() => setShowTechDetails((prev) => !prev)}
              className="inline-flex items-center gap-1 text-[11px] font-semibold underline underline-offset-2 cursor-pointer"
            >
              <span>{t('voiceTechDetailsBtn')}</span>
              {showTechDetails ? (
                <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </button>
          )}
        </div>

        {showTechDetails && structuredErr?.technicalDetails && (
          <pre
            data-testid="voice-error-tech-details"
            className="p-2 rounded-xl bg-black/25 text-[10px] font-mono whitespace-pre-wrap break-all text-rv-text/90"
          >
            {structuredErr.technicalDetails}
          </pre>
        )}
      </div>
    );
  };

  const renderPlusConfirmBox = (spec: OfflineVoiceSpec) => {
    if (confirmPlusVoiceId !== spec.canonicalId) return null;
    return (
      <div
        role="dialog"
        aria-modal="false"
        aria-label={`Confirmar download da voz ${spec.shortName}`}
        data-testid={`plus-voice-confirm-dialog-${spec.canonicalId}`}
        className="p-3.5 rounded-2xl bg-rv-elevated border border-rv-accent/45 space-y-3"
      >
        <div className="flex items-start gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-rv-accent-soft text-rv-accent flex items-center justify-center shrink-0">
            <Wifi className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="min-w-0 space-y-1">
            <p className="text-xs font-semibold text-rv-text">
              Baixar voz {spec.shortName} ({spec.sizeLabel})?
            </p>
            <p className="text-xs text-rv-muted leading-relaxed">
              Esta voz exclusiva <strong className="text-rv-text">{spec.displayName}</strong> será
              baixada e verificada localmente para leitura 100% offline. Recomendamos usar{' '}
              <strong className="text-rv-text">Wi-Fi</strong> e ter espaço livre no aparelho.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            data-testid="plus-voice-confirm-cancel"
            onClick={() => setConfirmPlusVoiceId(null)}
            className="min-h-[42px] px-3.5 rounded-xl border border-rv-border bg-rv-surface text-xs font-semibold text-rv-text hover:bg-rv-hover active:scale-95 transition-transform cursor-pointer"
          >
            {t('commonCancel')}
          </button>
          <button
            type="button"
            data-testid={`plus-voice-confirm-start-${spec.canonicalId}`}
            onClick={() => void handleDownloadVoice(spec)}
            className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-xl rv-brand-cta text-xs font-semibold active:scale-95 transition-transform cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Baixar no Wi-Fi</span>
          </button>
        </div>
      </div>
    );
  };

  /* ───────────────────────────────────────────────────────────────────────────
   * COMPACT PLAYER QUICK MENU VARIANT (inside "Voz e Sono" BottomSheet)
   * ─────────────────────────────────────────────────────────────────────────── */
  if (variant === 'player') {
    return (
      <section
        className="space-y-3 pt-4 border-t border-rv-border"
        aria-label={t('settingsVoicesTitle')}
        data-testid="player-offline-voice-center"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <Headphones className="w-4 h-4 text-rv-accent shrink-0" aria-hidden="true" />
            <p className="text-xs font-semibold text-rv-muted truncate">{t('settingsVoicesTitle')}</p>
          </div>
          {onOpenSettings && (
            <button
              type="button"
              data-testid="player-manage-voices-btn"
              onClick={onOpenSettings}
              className="text-xs font-semibold text-rv-accent hover:underline min-h-[36px] px-2 cursor-pointer shrink-0"
            >
              {t('settingsManagePacks')}
            </button>
          )}
        </div>

        {feedback && (
          <p
            role="status"
            className="text-xs px-3 py-2 rounded-xl bg-rv-accent-soft text-rv-text border border-rv-accent/30"
          >
            {feedback}
          </p>
        )}
        {renderDownloadErrorBox()}

        <div className="space-y-2">
          {/* 1. Voz Padrão do Aparelho */}
          <div
            data-testid="player-voice-tier-device"
            className={`p-3 rounded-2xl border space-y-2.5 transition-colors ${
              isDeviceActive
                ? 'border-rv-accent bg-rv-accent-soft/40'
                : 'border-rv-border bg-rv-surface'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={tts.selectDeviceVoice}
                aria-pressed={isDeviceActive}
                className="min-w-0 flex-1 text-left cursor-pointer"
              >
                <p className="text-xs font-semibold text-rv-text truncate">
                  {t('voiceDeviceTitle')}
                </p>
                <p className="text-[11px] text-rv-muted leading-snug">{t('voiceDeviceBadge')}</p>
              </button>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  data-testid="player-test-device-voice"
                  disabled={tts.isTestingVoice}
                  onClick={() => void tts.testVoice('device')}
                  aria-label={t('voicePreviewBtn')}
                  className="inline-flex items-center gap-1 min-h-[38px] px-2.5 rounded-xl border border-rv-border bg-rv-elevated text-[11px] font-semibold text-rv-text hover:bg-rv-hover active:scale-95 transition-transform cursor-pointer disabled:opacity-50"
                >
                  <Volume2 className="w-3.5 h-3.5 text-rv-accent" aria-hidden="true" />
                  <span>
                    {tts.testingVoiceTargetId === 'device'
                      ? t('voiceTestingBtn')
                      : t('voicePreviewBtn')}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={tts.selectDeviceVoice}
                  aria-pressed={isDeviceActive}
                  className={`min-h-[38px] px-3 rounded-xl text-[11px] font-semibold active:scale-95 transition-transform cursor-pointer ${
                    isDeviceActive
                      ? 'rv-brand-cta'
                      : 'border border-rv-border bg-rv-elevated text-rv-text hover:bg-rv-hover'
                  }`}
                >
                  {isDeviceActive ? t('voiceActiveBtn') : t('voiceUseBtn')}
                </button>
              </div>
            </div>

            {isDeviceActive && tts.webSpeechVoices.length > 0 && (
              <select
                id="player-device-voice-select"
                aria-label="Escolher voz instalada no aparelho"
                value={tts.selectedWebSpeechVoiceURI}
                onChange={(e) => tts.selectWebSpeechVoice(e.target.value)}
                className="w-full min-h-[42px] px-3 rounded-xl bg-rv-elevated border border-rv-border text-xs text-rv-text"
              >
                {tts.webSpeechVoices.map((voice) => (
                  <option key={voice.voiceURI} value={voice.voiceURI}>
                    {voice.name} ({voice.lang}
                    {voice.localService !== false ? ' · 100% offline' : ''})
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Downloadable Offline ONNX Voices (Built-in + Hugging Face catalog) */}
          {playerVisibleVoices.map((spec) => {
            const allowed = isVoiceAllowedByPlan(spec);
            const installed = getInstalledRecord(spec.canonicalId);
            const active = allowed && isVoiceActive(spec);
            const isDownloadingThis = tts.installingVoiceId === spec.canonicalId;
            const hasErrorForThis = tts.voicePackError?.packId === spec.canonicalId;

            return (
              <div
                key={spec.canonicalId}
                data-testid={`player-voice-tier-${spec.canonicalId}`}
                className={`p-3 rounded-2xl border space-y-2.5 transition-colors ${
                  active
                    ? 'border-rv-accent bg-rv-accent-soft/40'
                    : 'border-rv-border bg-rv-surface'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                      <p className="text-xs font-semibold text-rv-text truncate">
                        {spec.displayName}
                      </p>
                      {!allowed ? (
                        <span className="text-[10px] font-semibold text-rv-accent inline-flex items-center gap-0.5">
                          <Lock className="w-3 h-3" aria-hidden="true" />
                          <span>
                            {spec.requiredPlan === 'plus'
                              ? t('plusLockedBadge')
                              : t('planBasicOrPlusBadge')}
                          </span>
                        </span>
                      ) : installed ? (
                        <span
                          data-testid={`player-voice-downloaded-badge-${spec.canonicalId}`}
                          className="inline-flex items-center gap-1 text-[10px] font-semibold text-rv-accent"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>Baixado</span>
                        </span>
                      ) : null}
                    </div>
                    <p className="text-[11px] text-rv-muted leading-snug">
                      {allowed && installed
                        ? `Offline verificado · ${formatBytesPt(installed.sizeBytes)}`
                        : `${spec.requiredPlan === 'plus' ? 'Plus' : 'Básico & Plus'} · ${spec.sizeLabel}`}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {allowed && installed ? (
                      <>
                        <button
                          type="button"
                          disabled={tts.isTestingVoice}
                          onClick={() => void tts.testVoice(spec.id)}
                          aria-label={`Ouvir prévia da voz ${spec.shortName}`}
                          className="inline-flex items-center gap-1 min-h-[38px] px-2.5 rounded-xl border border-rv-border bg-rv-elevated text-[11px] font-semibold text-rv-text hover:bg-rv-hover active:scale-95 transition-transform cursor-pointer disabled:opacity-50"
                        >
                          <Volume2 className="w-3.5 h-3.5 text-rv-accent" aria-hidden="true" />
                          <span>
                            {tts.testingVoiceTargetId === spec.id
                              ? t('voiceTestingBtn')
                              : t('voicePreviewBtn')}
                          </span>
                        </button>
                        <button
                          type="button"
                          data-testid={`player-use-voice-${spec.canonicalId}`}
                          onClick={() => tts.selectOfflineVoice(spec.id)}
                          aria-pressed={active}
                          className={`min-h-[38px] px-3 rounded-xl text-[11px] font-semibold active:scale-95 transition-transform cursor-pointer ${
                            active
                              ? 'rv-brand-cta'
                              : 'border border-rv-border bg-rv-elevated text-rv-text hover:bg-rv-hover'
                          }`}
                        >
                          {active ? t('voiceActiveBtn') : t('voiceUseBtn')}
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        data-testid={`player-download-voice-${spec.canonicalId}`}
                        disabled={allowed && isDownloadingAny}
                        onClick={() => handleRequestVoiceDownload(spec, hasErrorForThis)}
                        className={`inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl text-[11px] font-semibold active:scale-95 transition-transform cursor-pointer disabled:opacity-50 ${
                          allowed
                            ? 'rv-brand-cta'
                            : 'border border-rv-accent/45 bg-rv-accent-soft text-rv-accent hover:bg-rv-accent/20'
                        }`}
                      >
                        {allowed ? (
                          hasErrorForThis ? (
                            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                          ) : (
                            <Download className="w-3.5 h-3.5" aria-hidden="true" />
                          )
                        ) : (
                          <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                        )}
                        <span>
                          {isDownloadingThis
                            ? `${tts.installProgress}%`
                            : allowed
                              ? hasErrorForThis
                                ? 'Tentar novamente'
                                : t('voiceDownloadBtn')
                              : spec.requiredPlan === 'plus'
                                ? t('plusLockedBtn')
                                : t('planUnlockBasicBtn')}
                        </span>
                      </button>
                    )}
                  </div>
                </div>

                {allowed &&
                  isDownloadingThis &&
                  renderProgressBar(
                    spec.canonicalId,
                    tts.installProgress,
                    tts.installStatusLabel
                  )}
                {allowed && renderPlusConfirmBox(spec)}
              </div>
            );
          })}
        </div>
      </section>
    );
  }

  /* ───────────────────────────────────────────────────────────────────────────
   * FULL SETTINGS VARIANT ("Vozes e Pacotes Offline")
   * ─────────────────────────────────────────────────────────────────────────── */
  return (
    <section
      className="space-y-3.5 pt-5 border-t border-rv-border"
      aria-label={t('settingsVoicesTitle')}
      data-testid="settings-offline-voice-center"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Headphones className="w-4 h-4 text-rv-accent shrink-0" aria-hidden="true" />
          <h3 className="text-sm font-semibold text-rv-text">{t('settingsVoicesTitle')}</h3>
        </div>
        <span className="text-xs font-medium text-rv-accent truncate max-w-[220px]">
          {t('voiceActivePrefix')} {tts.activeVoiceShortLabel}
        </span>
      </div>

      <p className="text-xs text-rv-muted leading-relaxed">{t('voiceCenterSubtitle')}</p>

      {tts.statusNotice && (
        <div
          role="status"
          data-testid="voice-center-status-notice"
          className="flex items-start gap-2 text-xs px-3.5 py-2.5 rounded-2xl bg-rv-accent-soft text-rv-text border border-rv-accent/30"
        >
          <AlertCircle className="w-4 h-4 text-rv-accent shrink-0 mt-0.5" aria-hidden="true" />
          <span className="leading-relaxed">{tts.statusNotice}</span>
        </div>
      )}

      {feedback && (
        <p
          role="status"
          className="text-xs px-3.5 py-2.5 rounded-2xl bg-rv-accent-soft text-rv-text border border-rv-accent/30"
        >
          {feedback}
        </p>
      )}
      {renderDownloadErrorBox()}

      {/* Hybrid TTS Engine Mode Switcher ("Voz do Dispositivo (Rápida)" vs "Voz Neural Offline (Alta Naturalidade)") */}
      <div
        data-testid="hybrid-tts-engine-switcher"
        role="group"
        aria-label="Modo de motor de voz TTS"
        className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-1.5 rounded-2xl bg-rv-surface border border-rv-border"
      >
        <button
          type="button"
          data-testid="hybrid-tts-mode-native"
          aria-pressed={isDeviceActive}
          onClick={tts.selectDeviceVoice}
          className={`min-h-[44px] px-3 py-2 rounded-xl text-left transition-colors cursor-pointer ${
            isDeviceActive
              ? 'rv-brand-cta shadow-sm'
              : 'bg-transparent text-rv-text hover:bg-rv-hover/60'
          }`}
        >
          <span className="block text-xs font-semibold leading-snug">
            Voz do Dispositivo (Rápida)
          </span>
          <span
            className={`block text-[11px] leading-snug ${
              isDeviceActive ? 'text-white/85' : 'text-rv-muted'
            }`}
          >
            Pronta na hora · zero download
          </span>
        </button>

        <button
          type="button"
          data-testid="hybrid-tts-mode-neural"
          aria-pressed={!isDeviceActive}
          onClick={() => {
            const preferredInstalled =
              (tts.activeVoiceSpec &&
              tts.activeVoiceSpec.engine === 'piper' &&
              getInstalledRecord(tts.activeVoiceSpec.canonicalId)
                ? tts.activeVoiceSpec
                : null) ??
              availableOfflineVoices.find((v) => Boolean(getInstalledRecord(v.canonicalId))) ??
              availableOfflineVoices[0];
            if (!preferredInstalled) return;
            const isInstalled = getInstalledRecord(preferredInstalled.canonicalId);
            if (isVoiceAllowedByPlan(preferredInstalled) && isInstalled) {
              tts.selectOfflineVoice(preferredInstalled.id);
            } else {
              handleRequestVoiceDownload(preferredInstalled);
            }
          }}
          className={`min-h-[44px] px-3 py-2 rounded-xl text-left transition-colors cursor-pointer ${
            !isDeviceActive
              ? 'rv-brand-cta shadow-sm'
              : 'bg-transparent text-rv-text hover:bg-rv-hover/60'
          }`}
        >
          <span className="block text-xs font-semibold leading-snug">
            Voz Neural Offline (Alta Naturalidade)
          </span>
          <span
            className={`block text-[11px] leading-snug ${
              !isDeviceActive ? 'text-white/85' : 'text-rv-muted'
            }`}
          >
            Piper ONNX local · 100% offline
          </span>
        </button>
      </div>

      {/* Discreet Silent Background Neural Sync Status */}
      {(tts.silentSyncState.status === 'downloading' ||
        tts.silentSyncState.status === 'verifying' ||
        tts.silentSyncState.notice) && (
        <div
          role="status"
          aria-live="polite"
          data-testid="silent-voice-sync-status"
          className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl bg-rv-surface border border-rv-accent/30 text-xs"
        >
          <div className="flex items-center gap-2 min-w-0">
            {tts.silentSyncState.status === 'downloading' ||
            tts.silentSyncState.status === 'verifying' ? (
              <Loader2 className="w-3.5 h-3.5 text-rv-accent animate-spin shrink-0" aria-hidden="true" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5 text-rv-accent shrink-0" aria-hidden="true" />
            )}
            <span className="text-rv-text truncate">
              {tts.silentSyncState.notice
                ? tts.silentSyncState.notice
                : `Sincronizando voz neural offline em segundo plano (${tts.silentSyncState.progress}%)...`}
            </span>
          </div>
          {tts.silentSyncState.notice && (
            <button
              type="button"
              onClick={tts.dismissSilentSyncNotice}
              aria-label={t('commonClose')}
              className="p-1 rounded-lg text-rv-muted hover:text-rv-text cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      <div className="space-y-3">
        {/* ── CARD 1: Voz Padrão do Aparelho ── */}
        <article
          data-testid="voice-card-device"
          className={`p-4 rounded-2xl border space-y-3 transition-colors ${
            isDeviceActive
              ? 'border-rv-accent bg-rv-accent-soft/25'
              : 'border-rv-border bg-rv-surface'
          }`}
        >
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex items-center gap-2">
                <h4 className="text-sm font-semibold text-rv-text">{t('voiceDeviceTitle')}</h4>
                {isDeviceActive && (
                  <CheckCircle2 className="w-4 h-4 text-rv-accent shrink-0" aria-hidden="true" />
                )}
              </div>
              <p className="text-[11px] font-medium text-rv-accent">{t('voiceDeviceBadge')}</p>
              <p className="text-xs text-rv-muted leading-relaxed">{t('voiceDeviceDesc')}</p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                data-testid="settings-test-device-voice"
                disabled={tts.isTestingVoice}
                onClick={() => void tts.testVoice('device')}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl border border-rv-border bg-rv-elevated hover:bg-rv-hover text-xs font-semibold text-rv-text active:scale-95 transition-transform cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <Volume2 className="w-4 h-4 text-rv-accent" aria-hidden="true" />
                <span>
                  {tts.testingVoiceTargetId === 'device'
                    ? t('voiceTestingBtn')
                    : t('voicePreviewBtn')}
                </span>
              </button>

              <button
                type="button"
                data-testid="settings-use-device-voice"
                aria-pressed={isDeviceActive}
                onClick={tts.selectDeviceVoice}
                className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold active:scale-95 transition-transform cursor-pointer whitespace-nowrap ${
                  isDeviceActive
                    ? 'rv-brand-cta shadow-sm'
                    : 'border border-rv-border bg-rv-elevated text-rv-text hover:bg-rv-hover'
                }`}
              >
                {isDeviceActive ? t('voiceActiveBtn') : t('voiceUseBtn')}
              </button>
            </div>
          </div>

          {tts.webSpeechVoices.length > 0 && (
            <div className="pt-2 border-t border-rv-border/70 space-y-1.5">
              <label
                htmlFor="settings-device-voice-select"
                className="text-[11px] font-medium text-rv-muted block"
              >
                Voz instalada no sistema
              </label>
              <select
                id="settings-device-voice-select"
                value={tts.selectedWebSpeechVoiceURI}
                onChange={(e) => tts.selectWebSpeechVoice(e.target.value)}
                className="w-full min-h-[44px] px-3 rounded-xl bg-rv-elevated border border-rv-border text-xs text-rv-text"
              >
                {tts.webSpeechVoices.map((voice) => (
                  <option key={voice.voiceURI} value={voice.voiceURI}>
                    {voice.name} ({voice.lang}
                    {voice.localService !== false ? ' · 100% offline' : ''})
                  </option>
                ))}
              </select>
            </div>
          )}
          {canOpenNativeAndroidTtsSettings() && tts.missingLocalPtBrAndroidVoice && (
            <div className="pt-2 border-t border-rv-border/70 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="text-rv-muted">
                Nenhuma voz local em Português detectada no Android.
              </span>
              <button
                type="button"
                onClick={() => tts.openNativeTtsSettings()}
                className="min-h-[36px] px-3 rounded-xl border border-rv-accent/40 bg-rv-accent-soft text-rv-accent font-semibold cursor-pointer"
              >
                Abrir TTS do Android
              </button>
            </div>
          )}
        </article>

        {/* ── Catálogo Dinâmico Hugging Face (Modelos ONNX) ── */}
        <div
          data-testid="hf-onnx-catalog-toolbar"
          className="p-3.5 rounded-2xl bg-rv-surface border border-rv-border space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 space-y-0.5">
              <div className="flex items-center gap-1.5">
                <FolderGit2 className="w-4 h-4 text-rv-accent shrink-0" aria-hidden="true" />
                <h4 className="text-xs font-semibold text-rv-text">
                  Modelos ONNX do Hugging Face
                </h4>
              </div>
              <p
                data-testid="hf-catalog-repo-label"
                className="text-[11px] text-rv-muted truncate"
              >
                Repositório: <span className="font-mono text-rv-text">{tts.hfCatalogRepo}</span> ·{' '}
                {availableOfflineVoices.length}{' '}
                {availableOfflineVoices.length === 1 ? 'modelo' : 'modelos'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              <button
                type="button"
                data-testid="hf-catalog-refresh-btn"
                disabled={tts.hfCatalogStatus === 'loading'}
                onClick={() => void tts.refreshHfVoiceCatalog({ forceRefresh: true })}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl border border-rv-border bg-rv-elevated hover:bg-rv-hover text-xs font-semibold text-rv-text active:scale-95 transition-transform cursor-pointer disabled:opacity-55"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 text-rv-accent ${
                    tts.hfCatalogStatus === 'loading' ? 'animate-spin' : ''
                  }`}
                  aria-hidden="true"
                />
                <span>
                  {tts.hfCatalogStatus === 'loading' ? 'Buscando...' : 'Atualizar lista'}
                </span>
              </button>

              <button
                type="button"
                data-testid="hf-catalog-repo-toggle"
                aria-expanded={showRepoEditor}
                onClick={() => setShowRepoEditor((prev) => !prev)}
                className="inline-flex items-center gap-1 min-h-[38px] px-3 rounded-xl border border-rv-border bg-rv-elevated hover:bg-rv-hover text-xs font-semibold text-rv-text active:scale-95 transition-transform cursor-pointer"
              >
                <span>Trocar repositório</span>
                {showRepoEditor ? (
                  <ChevronUp className="w-3.5 h-3.5 text-rv-muted" aria-hidden="true" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 text-rv-muted" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          {showRepoEditor && (
            <form
              onSubmit={(e) => void handleApplyCustomRepo(e)}
              data-testid="hf-catalog-repo-form"
              className="pt-2.5 border-t border-rv-border/70 space-y-2"
            >
              <label
                htmlFor="hf-voice-repo-input"
                className="block text-[11px] font-medium text-rv-muted"
              >
                Repositório Hugging Face (ex: <span className="font-mono">rhasspy/piper-voices</span>{' '}
                ou URL completa do repositório)
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  id="hf-voice-repo-input"
                  data-testid="hf-voice-repo-input"
                  type="text"
                  value={repoInputValue}
                  onChange={(e) => setRepoInputValue(e.target.value)}
                  placeholder="usuario/repositorio-vozes-onnx"
                  className="flex-1 min-w-0 min-h-[42px] px-3 rounded-xl bg-rv-elevated border border-rv-border text-xs text-rv-text font-mono focus:outline-none focus:border-rv-accent"
                />
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="submit"
                    data-testid="hf-voice-repo-submit"
                    disabled={tts.hfCatalogStatus === 'loading' || !repoInputValue.trim()}
                    className="min-h-[42px] px-3.5 rounded-xl rv-brand-cta text-xs font-semibold active:scale-95 transition-transform cursor-pointer disabled:opacity-55 whitespace-nowrap"
                  >
                    Buscar modelos
                  </button>
                  {tts.hfCatalogRepo !== DEFAULT_HF_VOICE_REPO && (
                    <button
                      type="button"
                      data-testid="hf-voice-repo-reset"
                      onClick={() => {
                        setShowRepoEditor(false);
                        void tts.resetHfCatalogRepoToDefault();
                      }}
                      className="min-h-[42px] px-3 rounded-xl border border-rv-border bg-rv-elevated text-xs font-semibold text-rv-muted hover:text-rv-text cursor-pointer whitespace-nowrap"
                    >
                      Padrão
                    </button>
                  )}
                </div>
              </div>
            </form>
          )}

          {tts.hfCatalogError && (
            <p
              role="alert"
              data-testid="hf-catalog-error"
              className="text-xs px-3 py-2 rounded-xl bg-rv-danger-soft text-rv-danger border border-rv-danger/30"
            >
              {tts.hfCatalogError}
            </p>
          )}

          {tts.hfCatalogNotice && !tts.hfCatalogError && (
            <p
              role="status"
              data-testid="hf-catalog-notice"
              className="text-[11px] px-3 py-2 rounded-xl bg-rv-elevated text-rv-muted border border-rv-border"
            >
              {tts.hfCatalogNotice}
            </p>
          )}

          {availableLanguageFilters.length > 1 && (
            <div
              className="flex flex-wrap items-center gap-1.5 pt-1"
              role="group"
              aria-label="Filtrar modelos ONNX por idioma"
            >
              {availableLanguageFilters.map((filterItem) => {
                const selected = catalogFilter === filterItem.id;
                return (
                  <button
                    key={filterItem.id}
                    type="button"
                    data-testid={`hf-filter-${filterItem.id}`}
                    aria-pressed={selected}
                    onClick={() => setCatalogFilter(filterItem.id)}
                    className={`min-h-[34px] px-3 rounded-xl text-[11px] font-semibold transition-colors cursor-pointer ${
                      selected
                        ? 'bg-rv-accent text-rv-accent-contrast'
                        : 'bg-rv-elevated text-rv-muted border border-rv-border hover:text-rv-text hover:bg-rv-hover'
                    }`}
                  >
                    {filterItem.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* ── Downloadable Offline ONNX Voices (Built-in + Hugging Face catalog) ── */}
        {filteredSettingsVoices.length === 0 ? (
          <div className="p-4 rounded-2xl border border-rv-border bg-rv-surface text-xs text-rv-muted text-center">
            Nenhum modelo ONNX corresponde a este filtro.
          </div>
        ) : null}
        {filteredSettingsVoices.map((spec) => {
          const allowed = isVoiceAllowedByPlan(spec);
          const installed = getInstalledRecord(spec.canonicalId);
          const active = allowed && isVoiceActive(spec);
          const isDownloadingThis = tts.installingVoiceId === spec.canonicalId;
          const hasErrorForThis = tts.voicePackError?.packId === spec.canonicalId;
          const isPlus = spec.requiredPlan === 'plus';

          return (
            <article
              key={spec.canonicalId}
              data-testid={`voice-card-${spec.canonicalId}`}
              className={`p-4 rounded-2xl border space-y-3 transition-colors ${
                active
                  ? 'border-rv-accent bg-rv-accent-soft/25'
                  : 'border-rv-border bg-rv-surface'
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="text-sm font-semibold text-rv-text">{spec.displayName}</h4>
                    {isPlus ? (
                      <span
                        data-testid={`plus-voice-badge-${spec.canonicalId}`}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold rv-brand-text-gradient"
                      >
                        {allowed ? (
                          <Sparkles
                            className="w-3.5 h-3.5 text-rv-accent shrink-0"
                            aria-hidden="true"
                          />
                        ) : (
                          <Lock
                            className="w-3.5 h-3.5 text-rv-accent shrink-0"
                            aria-hidden="true"
                          />
                        )}
                        <span>{allowed ? plusVoiceAccess.badgeLabel : t('plusLockedBadge')}</span>
                      </span>
                    ) : !allowed ? (
                      <span
                        data-testid="piper-locked-badge"
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-rv-accent"
                      >
                        <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>{t('planBasicOrPlusBadge')}</span>
                      </span>
                    ) : null}

                    {allowed && installed && (
                      <span
                        data-testid={`voice-downloaded-badge-${spec.canonicalId}`}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-rv-accent"
                      >
                        <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>Baixado</span>
                      </span>
                    )}
                  </div>

                  <p className="text-[11px] font-medium text-rv-accent tabular-nums">
                    {spec.engine === 'piper' ? 'Piper ONNX' : 'Motor local Kokoro'} ·{' '}
                    {spec.language} · {spec.sizeLabel}
                    {spec.repoId ? ` · ${spec.repoId}` : ''}
                    {installed ? ` · ${formatBytesPt(installed.sizeBytes)} verificados` : ''}
                  </p>
                  <p className="text-xs text-rv-muted leading-relaxed">{spec.description}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {allowed ? (
                    installed ? (
                      <>
                        <button
                          type="button"
                          data-testid={`settings-test-voice-${spec.canonicalId}`}
                          disabled={tts.isTestingVoice}
                          onClick={() => void tts.testVoice(spec.id)}
                          className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl border border-rv-border bg-rv-elevated hover:bg-rv-hover text-xs font-semibold text-rv-text active:scale-95 transition-transform cursor-pointer disabled:opacity-50 whitespace-nowrap"
                        >
                          <Volume2 className="w-4 h-4 text-rv-accent" aria-hidden="true" />
                          <span>
                            {tts.testingVoiceTargetId === spec.id
                              ? t('voiceTestingBtn')
                              : t('voicePreviewBtn')}
                          </span>
                        </button>

                        <button
                          type="button"
                          data-testid={`settings-use-voice-${spec.canonicalId}`}
                          aria-pressed={active}
                          onClick={() => tts.selectOfflineVoice(spec.id)}
                          className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold active:scale-95 transition-transform cursor-pointer whitespace-nowrap ${
                            active
                              ? 'rv-brand-cta shadow-sm'
                              : 'border border-rv-border bg-rv-elevated text-rv-text hover:bg-rv-hover'
                          }`}
                        >
                          {active ? t('voiceActiveBtn') : t('voiceUseBtn')}
                        </button>

                        <button
                          type="button"
                          data-testid={`settings-remove-voice-${spec.canonicalId}`}
                          onClick={() => void handleRemoveVoice(spec)}
                          aria-label={t('voiceRemoveBtn')}
                          className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-xl border border-rv-border bg-rv-elevated text-xs font-medium text-rv-muted hover:text-rv-danger hover:bg-rv-danger-soft/60 active:scale-95 transition-transform cursor-pointer whitespace-nowrap"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                          <span>{t('voiceRemoveBtn')}</span>
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        data-testid={`settings-download-voice-${spec.canonicalId}`}
                        disabled={isDownloadingAny}
                        onClick={() => handleRequestVoiceDownload(spec, hasErrorForThis)}
                        className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl rv-brand-cta text-xs font-semibold active:scale-95 transition-transform cursor-pointer disabled:opacity-55 whitespace-nowrap"
                      >
                        {hasErrorForThis ? (
                          <RotateCcw className="w-4 h-4 shrink-0" aria-hidden="true" />
                        ) : (
                          <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                        )}
                        <span>
                          {isDownloadingThis
                            ? `${tts.installProgress}%...`
                            : hasErrorForThis
                              ? 'Tentar novamente'
                              : t('voiceDownloadBtn')}
                        </span>
                      </button>
                    )
                  ) : (
                    <>
                      {installed && (
                        <button
                          type="button"
                          data-testid={`settings-remove-voice-${spec.canonicalId}`}
                          onClick={() => void handleRemoveVoice(spec)}
                          aria-label={t('voiceRemoveBtn')}
                          className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-xl border border-rv-border bg-rv-elevated text-xs font-medium text-rv-muted hover:text-rv-danger hover:bg-rv-danger-soft/60 active:scale-95 transition-transform cursor-pointer whitespace-nowrap"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                          <span>{t('voiceRemoveBtn')}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        data-testid={`settings-download-voice-${spec.canonicalId}`}
                        onClick={() => handleRequestVoiceDownload(spec)}
                        className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl border border-rv-accent/45 bg-rv-accent-soft text-rv-accent hover:bg-rv-accent/20 text-xs font-semibold active:scale-95 transition-transform cursor-pointer whitespace-nowrap"
                      >
                        <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>{isPlus ? t('plusLockedBtn') : t('planUnlockBasicBtn')}</span>
                      </button>
                    </>
                  )}
                </div>
              </div>

              {allowed &&
                isDownloadingThis &&
                renderProgressBar(
                  spec.canonicalId,
                  tts.installProgress,
                  tts.installStatusLabel
                )}
              {allowed && renderPlusConfirmBox(spec)}
            </article>
          );
        })}
      </div>
      {/* Leitura Natural & Normalização Científica (Artigos, Unidades, Estatística e Pausas) */}
      <div
        data-testid="scientific-tts-settings-card"
        className="p-4 rounded-2xl bg-rv-surface border border-rv-border space-y-3.5"
      >
        <div className="space-y-0.5">
          <h4 className="text-sm font-semibold text-rv-text">
            Leitura Natural & Artigos Científicos
          </h4>
          <p className="text-xs text-rv-muted leading-relaxed">
            Melhora a pronúncia de estatísticas (p &lt; 0,05, IC 95%, DP), abreviações (et al.,
            pág., Dr.), unidades (mmHg, SpO₂, cmH₂O, R$, %) e hifenização de PDF sem alterar o texto
            visual na tela.
          </p>
        </div>

        <div className="flex items-center justify-between gap-3 pt-2 border-t border-rv-border/70">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-rv-text">Normalização científica automática</p>
            <p className="text-[11px] text-rv-muted">
              Converte símbolos, unidades e termos acadêmicos para português natural ao narrar.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            data-testid="toggle-scientific-normalizer"
            aria-checked={tts.scientificNormalizerEnabled}
            aria-label="Normalização científica automática"
            onClick={() => tts.setScientificNormalizerEnabled(!tts.scientificNormalizerEnabled)}
            className={`min-h-[38px] px-3.5 rounded-xl border text-xs font-semibold cursor-pointer shrink-0 active:scale-95 transition-transform ${
              tts.scientificNormalizerEnabled
                ? 'bg-rv-accent text-rv-accent-contrast border-rv-accent'
                : 'bg-rv-elevated text-rv-text border-rv-border hover:bg-rv-hover'
            }`}
          >
            {tts.scientificNormalizerEnabled ? 'Ativo' : 'Desativado'}
          </button>
        </div>

        {tts.scientificNormalizerEnabled && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-2 border-t border-rv-border/70">
            <label
              htmlFor="tts-citation-mode-select"
              className="text-xs font-medium text-rv-text"
            >
              Referências numéricas no texto (ex.: [1,2], [3–5])
            </label>
            <select
              id="tts-citation-mode-select"
              data-testid="tts-citation-mode-select"
              value={tts.citationMode}
              onChange={(e) => tts.setCitationMode(e.target.value as CitationReadingMode)}
              className="min-h-[38px] px-3 rounded-xl bg-rv-elevated border border-rv-border text-xs font-semibold text-rv-text cursor-pointer"
            >
              <option value="omit">Ignorar na narração (recomendado)</option>
              <option value="soften">Suavizar (&quot;referência 1 e 2&quot;)</option>
              <option value="keep">Ler exatamente como aparece</option>
            </select>
          </div>
        )}

        <div className="flex items-center justify-between gap-3 pt-2 border-t border-rv-border/70">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-rv-text">Pausas naturais de respiração</p>
            <p className="text-[11px] text-rv-muted">
              Aplica pausas suaves entre frases, finais de parágrafo e títulos.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            data-testid="toggle-natural-pauses"
            aria-checked={tts.naturalPausesEnabled}
            aria-label="Pausas naturais de respiração"
            onClick={() => tts.setNaturalPausesEnabled(!tts.naturalPausesEnabled)}
            className={`min-h-[38px] px-3.5 rounded-xl border text-xs font-semibold cursor-pointer shrink-0 active:scale-95 transition-transform ${
              tts.naturalPausesEnabled
                ? 'bg-rv-accent text-rv-accent-contrast border-rv-accent'
                : 'bg-rv-elevated text-rv-text border-rv-border hover:bg-rv-hover'
            }`}
          >
            {tts.naturalPausesEnabled ? 'Ativo' : 'Desativado'}
          </button>
        </div>
      </div>
    </section>
  );
}
