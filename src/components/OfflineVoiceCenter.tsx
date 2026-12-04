import { useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  Headphones,
  Loader2,
  Lock,
  Sparkles,
  Trash2,
  Volume2,
  Wifi,
  AlertCircle,
  X,
} from 'lucide-react';
import { useAppInstall } from '../contexts/AppInstallContext';
import { useI18n } from '../contexts/I18nContext';
import { useTTS } from '../contexts/TTSContext';
import { formatBytesPt } from '../utils/libraryFilters';
import {
  KOKORO_ALEX_VOICE_ID,
  KOKORO_DORA_VOICE_ID,
  KOKORO_PACK_ID,
  OFFLINE_VOICE_PACKS,
  PIPER_FABER_VOICE_ID,
  PIPER_PACK_ID,
  type OfflineVoicePackId,
} from '../utils/offlineVoicePacks';
import type { AppEdition, FullEditionModuleId } from '../utils/appEdition';
import { requiresBasicEditionModuleAuthorization } from '../utils/appEdition';

interface OfflineVoiceCenterProps {
  variant: 'settings' | 'player';
  appEdition?: AppEdition;
  onAuthorizeBasicModule?: (moduleId: FullEditionModuleId, onAuthorized: () => void) => void;
  onOpenSettings?: () => void;
}

export function OfflineVoiceCenter({
  variant,
  appEdition = 'full',
  onAuthorizeBasicModule,
  onOpenSettings,
}: OfflineVoiceCenterProps) {
  const { t } = useI18n();
  const tts = useTTS();
  const { piperVoiceAccess, plusVoiceAccess, openPlusLimitModal } = useAppInstall();

  const [confirmPlusOpen, setConfirmPlusOpen] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showTechDetails, setShowTechDetails] = useState(false);

  const piperPackDef = OFFLINE_VOICE_PACKS.find((p) => p.id === PIPER_PACK_ID)!;
  const kokoroPackDef = OFFLINE_VOICE_PACKS.find((p) => p.id === KOKORO_PACK_ID)!;

  const piperInstalled = tts.installedVoicePacks.find((p) => p.id === PIPER_PACK_ID);
  const kokoroInstalled = tts.installedVoicePacks.find((p) => p.id === KOKORO_PACK_ID);

  const isDeviceActive = tts.activeVoiceTier === 'device';
  const isFaberActive =
    tts.activeVoiceTier === 'piper' && tts.activeVoiceSpec?.id === PIPER_FABER_VOICE_ID;
  const isDoraActive =
    tts.activeVoiceTier === 'kokoro' && tts.activeVoiceSpec?.id === KOKORO_DORA_VOICE_ID;
  const isAlexActive =
    tts.activeVoiceTier === 'kokoro' && tts.activeVoiceSpec?.id === KOKORO_ALEX_VOICE_ID;

  const isDownloadingAny = tts.installingVoiceId !== null;
  const isDownloadingPiper = tts.installingVoiceId === PIPER_PACK_ID;
  const isDownloadingKokoro = tts.installingVoiceId === KOKORO_PACK_ID;

  const handleDownloadPack = async (packId: OfflineVoicePackId) => {
    setErrorMsg(null);
    setFeedback(null);
    setShowTechDetails(false);
    tts.clearVoicePackError();
    setConfirmPlusOpen(false);
    try {
      await tts.installVoicePack(packId);
      setFeedback(
        packId === PIPER_PACK_ID
          ? 'Pacote Voz Atualizada (Faber) salvo no aparelho e pronto para uso offline.'
          : 'Pacote Adicional Plus salvo no aparelho com as vozes Dora e Alex prontas para uso offline.'
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Não foi possível concluir o download agora. A voz padrão continua funcionando normalmente.'
      );
    }
  };

  const handleRequestPiperDownload = () => {
    setErrorMsg(null);
    setFeedback(null);
    tts.clearVoicePackError();

    if (!piperVoiceAccess.allowed) {
      openPlusLimitModal('piper-voice');
      return;
    }

    if (
      onAuthorizeBasicModule &&
      requiresBasicEditionModuleAuthorization(appEdition, 'piper-voice')
    ) {
      onAuthorizeBasicModule('piper-voice', () => {
        void handleDownloadPack(PIPER_PACK_ID);
      });
      return;
    }
    void handleDownloadPack(PIPER_PACK_ID);
  };

  const handleRequestPlusDownload = () => {
    setErrorMsg(null);
    setFeedback(null);
    tts.clearVoicePackError();
    if (!plusVoiceAccess.allowed) {
      openPlusLimitModal('kokoro-voice');
      return;
    }
    setConfirmPlusOpen(true);
  };

  const handleRemovePack = async (packId: OfflineVoicePackId, label: string) => {
    setErrorMsg(null);
    setFeedback(null);
    tts.clearVoicePackError();
    try {
      await tts.removeVoicePack(packId);
      setFeedback(`${label} removido do aparelho.`);
    } catch {
      setErrorMsg('Não foi possível remover o pacote agora. Tente novamente em instantes.');
    }
  };

  const renderProgressBar = (packId: OfflineVoicePackId, percent: number, statusLabel: string) => (
    <div
      className="space-y-2 p-3 rounded-xl bg-rv-elevated border border-rv-accent/35"
      role="status"
      aria-live="polite"
      data-testid="voice-download-progress"
    >
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="inline-flex items-center gap-1.5 font-medium text-rv-text truncate">
          <Loader2 className="w-3.5 h-3.5 text-rv-accent animate-spin shrink-0" aria-hidden="true" />
          <span className="truncate">{statusLabel || 'Baixando...'}</span>
        </span>
        <div className="flex items-center gap-2 shrink-0">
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

  const renderDownloadErrorBox = () => {
    const structuredErr = tts.voicePackError;
    const message = structuredErr?.userMessage || errorMsg;
    if (!message) return null;

    return (
      <div
        role="alert"
        data-testid="voice-download-error-box"
        className="rounded-2xl bg-rv-danger-soft text-rv-danger border border-rv-danger/30 px-3.5 py-2.5 space-y-2 text-xs"
      >
        <div className="flex items-start justify-between gap-2">
          <p className="leading-relaxed flex-1">{message}</p>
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

        {structuredErr?.technicalDetails && (
          <div className="pt-1 border-t border-rv-danger/20 space-y-1.5">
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
            {showTechDetails && (
              <pre
                data-testid="voice-error-tech-details"
                className="p-2 rounded-xl bg-black/25 text-[10px] font-mono whitespace-pre-wrap break-all text-rv-text/90"
              >
                {structuredErr.technicalDetails}
              </pre>
            )}
          </div>
        )}
      </div>
    );
  };

  const renderPlusConfirmBox = () => {
    if (!confirmPlusOpen) return null;
    return (
      <div
        role="dialog"
        aria-modal="false"
        aria-label="Confirmar download do Pacote Adicional Plus"
        data-testid="plus-voice-confirm-dialog"
        className="p-3.5 rounded-2xl bg-rv-elevated border border-rv-accent/45 space-y-3"
      >
        <div className="flex items-start gap-2.5">
          <div className="w-9 h-9 rounded-xl bg-rv-accent-soft text-rv-accent flex items-center justify-center shrink-0">
            <Wifi className="w-4 h-4" aria-hidden="true" />
          </div>
          <div className="min-w-0 space-y-1">
            <p className="text-xs font-semibold text-rv-text">
              Baixar Pacote Adicional Plus ({kokoroPackDef.sizeLabel})?
            </p>
            <p className="text-xs text-rv-muted leading-relaxed">
              Este pacote traz as vozes expressivas <strong className="text-rv-text">Dora</strong> e{' '}
              <strong className="text-rv-text">Alex</strong> para uso sem internet. Recomendamos
              usar <strong className="text-rv-text">Wi-Fi</strong> e ter espaço e memória livres no
              aparelho. Se precisar, você pode remover o pacote a qualquer momento.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            data-testid="plus-voice-confirm-cancel"
            onClick={() => setConfirmPlusOpen(false)}
            className="min-h-[42px] px-3.5 rounded-xl border border-rv-border bg-rv-surface text-xs font-semibold text-rv-text hover:bg-rv-hover active:scale-95 transition-transform cursor-pointer"
          >
            {t('commonCancel')}
          </button>
          <button
            type="button"
            data-testid="plus-voice-confirm-start"
            onClick={() => void handleDownloadPack(KOKORO_PACK_ID)}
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
                <p className="text-[11px] text-rv-muted leading-snug">
                  {t('voiceDeviceBadge')}
                </p>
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
                    {tts.testingVoiceTargetId === 'device' ? t('voiceTestingBtn') : t('voicePreviewBtn')}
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
                    {voice.name} ({voice.lang})
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* 2. Pacote Voz Atualizada (Faber — Leve · Básico & Plus) */}
          <div
            data-testid="player-voice-tier-piper"
            className={`p-3 rounded-2xl border space-y-2.5 transition-colors ${
              piperVoiceAccess.allowed && isFaberActive
                ? 'border-rv-accent bg-rv-accent-soft/40'
                : 'border-rv-border bg-rv-surface'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                  <p className="text-xs font-semibold text-rv-text truncate">
                    Faber (Português — Leve)
                  </p>
                  {!piperVoiceAccess.allowed ? (
                    <span className="text-[10px] font-semibold text-rv-accent inline-flex items-center gap-0.5">
                      <Lock className="w-3 h-3" aria-hidden="true" />
                      <span>{t('planBasicOrPlusBadge')}</span>
                    </span>
                  ) : (
                    piperInstalled && (
                      <CheckCircle2 className="w-3.5 h-3.5 text-rv-accent shrink-0" aria-hidden="true" />
                    )
                  )}
                </div>
                <p className="text-[11px] text-rv-muted leading-snug">
                  {piperVoiceAccess.allowed && piperInstalled
                    ? `Pacote Voz Atualizada · Pronto para uso offline`
                    : `Pacote Voz Atualizada · ${piperPackDef.sizeLabel}`}
                </p>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {piperVoiceAccess.allowed && piperInstalled ? (
                  <>
                    <button
                      type="button"
                      disabled={tts.isTestingVoice}
                      onClick={() => void tts.testVoice(PIPER_FABER_VOICE_ID)}
                      aria-label="Ouvir prévia da voz Faber"
                      className="inline-flex items-center gap-1 min-h-[38px] px-2.5 rounded-xl border border-rv-border bg-rv-elevated text-[11px] font-semibold text-rv-text hover:bg-rv-hover active:scale-95 transition-transform cursor-pointer disabled:opacity-50"
                    >
                      <Volume2 className="w-3.5 h-3.5 text-rv-accent" aria-hidden="true" />
                      <span>
                        {tts.testingVoiceTargetId === PIPER_FABER_VOICE_ID
                          ? t('voiceTestingBtn')
                          : t('voicePreviewBtn')}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => tts.selectOfflineVoice(PIPER_FABER_VOICE_ID)}
                      aria-pressed={isFaberActive}
                      className={`min-h-[38px] px-3 rounded-xl text-[11px] font-semibold active:scale-95 transition-transform cursor-pointer ${
                        isFaberActive
                          ? 'rv-brand-cta'
                          : 'border border-rv-border bg-rv-elevated text-rv-text hover:bg-rv-hover'
                      }`}
                    >
                      {isFaberActive ? t('voiceActiveBtn') : t('voiceUseBtn')}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    disabled={piperVoiceAccess.allowed && isDownloadingAny}
                    onClick={handleRequestPiperDownload}
                    className={`inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl text-[11px] font-semibold active:scale-95 transition-transform cursor-pointer disabled:opacity-50 ${
                      piperVoiceAccess.allowed
                        ? 'rv-brand-cta'
                        : 'border border-rv-accent/45 bg-rv-accent-soft text-rv-accent hover:bg-rv-accent/20'
                    }`}
                  >
                    {piperVoiceAccess.allowed ? (
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    ) : (
                      <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>
                      {isDownloadingPiper
                        ? `${tts.installProgress}%`
                        : piperVoiceAccess.allowed
                          ? t('voiceDownloadBtn')
                          : t('planUnlockBasicBtn')}
                    </span>
                  </button>
                )}
              </div>
            </div>

            {isDownloadingPiper &&
              renderProgressBar(PIPER_PACK_ID, tts.installProgress, tts.installStatusLabel)}
          </div>

          {/* 3. Pacote Adicional Plus (Dora & Alex) — Locked to RobVox Plus */}
          <div
            data-testid="player-voice-tier-kokoro"
            className={`p-3 rounded-2xl border space-y-2.5 transition-colors ${
              plusVoiceAccess.allowed && (isDoraActive || isAlexActive)
                ? 'border-rv-accent bg-rv-accent-soft/40'
                : 'border-rv-border bg-rv-surface'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                  <p className="text-xs font-semibold text-rv-text">{t('voicePlusTitle')}</p>
                  <span className="text-[10px] font-semibold text-rv-accent inline-flex items-center gap-0.5">
                    {plusVoiceAccess.allowed ? (
                      <Sparkles className="w-3 h-3" aria-hidden="true" />
                    ) : (
                      <Lock className="w-3 h-3" aria-hidden="true" />
                    )}
                    <span>
                      {plusVoiceAccess.allowed ? plusVoiceAccess.badgeLabel : t('plusLockedBadge')}
                    </span>
                  </span>
                </div>
                <p className="text-[11px] text-rv-muted leading-snug">
                  {plusVoiceAccess.allowed && kokoroInstalled
                    ? 'Dora e Alex · Prontas para uso offline'
                    : `Dora & Alex · ${kokoroPackDef.sizeLabel}`}
                </p>
              </div>

              {(!kokoroInstalled || !plusVoiceAccess.allowed) && (
                <button
                  type="button"
                  data-testid="player-download-plus-btn"
                  disabled={plusVoiceAccess.allowed && isDownloadingAny}
                  onClick={handleRequestPlusDownload}
                  className={`inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-xl text-[11px] font-semibold active:scale-95 transition-transform cursor-pointer disabled:opacity-50 shrink-0 ${
                    plusVoiceAccess.allowed
                      ? 'rv-brand-cta'
                      : 'border border-rv-accent/45 bg-rv-accent-soft text-rv-accent hover:bg-rv-accent/20'
                  }`}
                >
                  {plusVoiceAccess.allowed ? (
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>
                    {isDownloadingKokoro
                      ? `${tts.installProgress}%`
                      : plusVoiceAccess.allowed
                        ? t('voiceDownloadBtn')
                        : t('plusLockedBtn')}
                  </span>
                </button>
              )}
            </div>

            {plusVoiceAccess.allowed &&
              isDownloadingKokoro &&
              renderProgressBar(KOKORO_PACK_ID, tts.installProgress, tts.installStatusLabel)}
            {plusVoiceAccess.allowed && renderPlusConfirmBox()}

            {plusVoiceAccess.allowed && kokoroInstalled && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-0.5">
                {[
                  {
                    id: KOKORO_DORA_VOICE_ID,
                    label: 'Dora (Feminina • Plus)',
                    active: isDoraActive,
                  },
                  {
                    id: KOKORO_ALEX_VOICE_ID,
                    label: 'Alex (Masculina • Plus)',
                    active: isAlexActive,
                  },
                ].map((speaker) => (
                  <div
                    key={speaker.id}
                    className={`flex items-center justify-between gap-2 p-2.5 rounded-xl border ${
                      speaker.active
                        ? 'border-rv-accent bg-rv-elevated'
                        : 'border-rv-border bg-rv-elevated/60'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => tts.selectOfflineVoice(speaker.id)}
                      aria-pressed={speaker.active}
                      className="text-left min-w-0 flex-1 cursor-pointer"
                    >
                      <p className="text-xs font-semibold text-rv-text truncate">{speaker.label}</p>
                      <p className="text-[10px] text-rv-accent font-medium">
                        {speaker.active ? t('voiceActiveBtn') : 'Toque para usar'}
                      </p>
                    </button>
                    <button
                      type="button"
                      disabled={tts.isTestingVoice}
                      onClick={() => void tts.testVoice(speaker.id)}
                      aria-label={`Ouvir prévia ${speaker.label}`}
                      className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg border border-rv-border bg-rv-surface text-rv-accent hover:bg-rv-hover active:scale-95 transition-transform cursor-pointer disabled:opacity-50"
                    >
                      <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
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

      <p className="text-xs text-rv-muted leading-relaxed">
        {t('voiceCenterSubtitle')}
      </p>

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
              <p className="text-[11px] font-medium text-rv-accent">
                {t('voiceDeviceBadge')}
              </p>
              <p className="text-xs text-rv-muted leading-relaxed">
                {t('voiceDeviceDesc')}
              </p>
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
                  {tts.testingVoiceTargetId === 'device' ? t('voiceTestingBtn') : t('voicePreviewBtn')}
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
                    {voice.name} ({voice.lang})
                  </option>
                ))}
              </select>
            </div>
          )}
        </article>

        {/* ── CARD 2: Pacote Voz Atualizada (Piper — Faber · Básico & Plus) ── */}
        <article
          data-testid="voice-card-piper"
          className={`p-4 rounded-2xl border space-y-3 transition-colors ${
            piperVoiceAccess.allowed && isFaberActive
              ? 'border-rv-accent bg-rv-accent-soft/25'
              : 'border-rv-border bg-rv-surface'
          }`}
        >
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="text-sm font-semibold text-rv-text">{t('voicePiperTitle')}</h4>
                {!piperVoiceAccess.allowed ? (
                  <span
                    data-testid="piper-locked-badge"
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-rv-accent"
                  >
                    <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{t('planBasicOrPlusBadge')}</span>
                  </span>
                ) : (
                  piperInstalled && (
                    <CheckCircle2 className="w-4 h-4 text-rv-accent shrink-0" aria-hidden="true" />
                  )
                )}
              </div>
              <p className="text-[11px] font-medium text-rv-accent tabular-nums">
                {t('voicePiperBadge')}
                {piperInstalled ? ` · ${formatBytesPt(piperInstalled.sizeBytes)}` : ''}
              </p>
              <p className="text-xs text-rv-muted leading-relaxed">{t('voicePiperDesc')}</p>
              <p className="text-xs text-rv-text font-medium pt-0.5">
                <span className="text-rv-accent">Faber (PT-BR)</span>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {piperVoiceAccess.allowed ? (
                piperInstalled ? (
                  <>
                    <button
                      type="button"
                      data-testid="settings-test-piper-voice"
                      disabled={tts.isTestingVoice}
                      onClick={() => void tts.testVoice(PIPER_FABER_VOICE_ID)}
                      className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl border border-rv-border bg-rv-elevated hover:bg-rv-hover text-xs font-semibold text-rv-text active:scale-95 transition-transform cursor-pointer disabled:opacity-50 whitespace-nowrap"
                    >
                      <Volume2 className="w-4 h-4 text-rv-accent" aria-hidden="true" />
                      <span>
                        {tts.testingVoiceTargetId === PIPER_FABER_VOICE_ID
                          ? t('voiceTestingBtn')
                          : t('voicePreviewBtn')}
                      </span>
                    </button>

                    <button
                      type="button"
                      data-testid="settings-use-piper-voice"
                      aria-pressed={isFaberActive}
                      onClick={() => tts.selectOfflineVoice(PIPER_FABER_VOICE_ID)}
                      className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold active:scale-95 transition-transform cursor-pointer whitespace-nowrap ${
                        isFaberActive
                          ? 'rv-brand-cta shadow-sm'
                          : 'border border-rv-border bg-rv-elevated text-rv-text hover:bg-rv-hover'
                      }`}
                    >
                      {isFaberActive ? t('voiceActiveBtn') : t('voiceUseBtn')}
                    </button>

                    <button
                      type="button"
                      data-testid="settings-remove-piper-pack"
                      onClick={() => void handleRemovePack(PIPER_PACK_ID, piperPackDef.title)}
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
                    data-testid="settings-download-piper-pack"
                    disabled={isDownloadingAny}
                    onClick={handleRequestPiperDownload}
                    className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl rv-brand-cta text-xs font-semibold active:scale-95 transition-transform cursor-pointer disabled:opacity-55 whitespace-nowrap"
                  >
                    <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>
                      {isDownloadingPiper ? `${tts.installProgress}%...` : t('voiceDownloadBtn')}
                    </span>
                  </button>
                )
              ) : (
                <>
                  {piperInstalled && (
                    <button
                      type="button"
                      data-testid="settings-remove-piper-pack"
                      onClick={() => void handleRemovePack(PIPER_PACK_ID, piperPackDef.title)}
                      aria-label={t('voiceRemoveBtn')}
                      className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-xl border border-rv-border bg-rv-elevated text-xs font-medium text-rv-muted hover:text-rv-danger hover:bg-rv-danger-soft/60 active:scale-95 transition-transform cursor-pointer whitespace-nowrap"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                      <span>{t('voiceRemoveBtn')}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    data-testid="settings-download-piper-pack"
                    onClick={handleRequestPiperDownload}
                    className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl border border-rv-accent/45 bg-rv-accent-soft text-rv-accent hover:bg-rv-accent/20 text-xs font-semibold active:scale-95 transition-transform cursor-pointer whitespace-nowrap"
                  >
                    <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{t('planUnlockBasicBtn')}</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {isDownloadingPiper &&
            renderProgressBar(PIPER_PACK_ID, tts.installProgress, tts.installStatusLabel)}
        </article>

        {/* ── CARD 3: Pacote Adicional Plus (Kokoro — Dora & Alex) ── */}
        <article
          data-testid="voice-card-kokoro"
          className={`p-4 rounded-2xl border space-y-3 transition-colors ${
            plusVoiceAccess.allowed && (isDoraActive || isAlexActive)
              ? 'border-rv-accent bg-rv-accent-soft/25'
              : 'border-rv-border bg-rv-surface'
          }`}
        >
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h4 className="text-sm font-semibold text-rv-text">{t('voicePlusTitle')}</h4>
                <span
                  data-testid="plus-voice-preview-badge"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold rv-brand-text-gradient"
                >
                  {plusVoiceAccess.allowed ? (
                    <Sparkles className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" aria-hidden="true" />
                  ) : (
                    <Lock className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" aria-hidden="true" />
                  )}
                  <span>
                    {plusVoiceAccess.allowed ? plusVoiceAccess.badgeLabel : t('plusLockedBadge')}
                  </span>
                </span>
                {plusVoiceAccess.allowed && kokoroInstalled && (
                  <CheckCircle2 className="w-4 h-4 text-rv-accent shrink-0" aria-hidden="true" />
                )}
              </div>
              <p className="text-[11px] font-medium text-rv-accent tabular-nums">
                {t('voicePlusBadge')}
                {plusVoiceAccess.allowed && kokoroInstalled
                  ? ` · ${formatBytesPt(kokoroInstalled.sizeBytes)}`
                  : ''}
              </p>
              <p className="text-xs text-rv-muted leading-relaxed">{t('voicePlusDesc')}</p>
              {(!kokoroInstalled || !plusVoiceAccess.allowed) && (
                <p className="text-xs text-rv-text font-medium pt-0.5">
                  <span className="text-rv-accent">Dora &amp; Alex (Plus)</span>
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {plusVoiceAccess.allowed ? (
                kokoroInstalled ? (
                  <button
                    type="button"
                    data-testid="settings-remove-kokoro-pack"
                    onClick={() => void handleRemovePack(KOKORO_PACK_ID, t('voicePlusTitle'))}
                    aria-label={t('voiceRemoveBtn')}
                    className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl border border-rv-border bg-rv-elevated text-xs font-medium text-rv-muted hover:text-rv-danger hover:bg-rv-danger-soft/60 active:scale-95 transition-transform cursor-pointer whitespace-nowrap"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                    <span>{t('voiceRemoveBtn')}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    data-testid="settings-download-kokoro-pack"
                    disabled={isDownloadingAny}
                    onClick={handleRequestPlusDownload}
                    className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl rv-brand-cta text-xs font-semibold active:scale-95 transition-transform cursor-pointer disabled:opacity-55 whitespace-nowrap"
                  >
                    <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>
                      {isDownloadingKokoro ? `${tts.installProgress}%...` : t('voiceDownloadBtn')}
                    </span>
                  </button>
                )
              ) : (
                <>
                  {kokoroInstalled && (
                    <button
                      type="button"
                      data-testid="settings-remove-kokoro-pack"
                      onClick={() => void handleRemovePack(KOKORO_PACK_ID, t('voicePlusTitle'))}
                      aria-label={t('voiceRemoveBtn')}
                      className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl border border-rv-border bg-rv-elevated text-xs font-medium text-rv-muted hover:text-rv-danger hover:bg-rv-danger-soft/60 active:scale-95 transition-transform cursor-pointer whitespace-nowrap"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                      <span>{t('voiceRemoveBtn')}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    data-testid="settings-download-kokoro-pack"
                    onClick={handleRequestPlusDownload}
                    className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl border border-rv-accent/45 bg-rv-accent-soft text-rv-accent hover:bg-rv-accent/20 text-xs font-semibold active:scale-95 transition-transform cursor-pointer whitespace-nowrap"
                  >
                    <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>{t('plusLockedBtn')}</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {plusVoiceAccess.allowed &&
            isDownloadingKokoro &&
            renderProgressBar(KOKORO_PACK_ID, tts.installProgress, tts.installStatusLabel)}
          {plusVoiceAccess.allowed && renderPlusConfirmBox()}

          {/* Speaker selector ONLY when Plus is unlocked AND downloaded */}
          {plusVoiceAccess.allowed && kokoroInstalled && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-rv-border/70">
              {kokoroPackDef.voices.map((voice) => {
                const isSelected =
                  tts.activeVoiceTier === 'kokoro' && tts.activeVoiceSpec?.id === voice.id;
                const isTestingThis = tts.testingVoiceTargetId === voice.id;
                return (
                  <div
                    key={voice.id}
                    data-testid={`voice-speaker-${voice.modelVoiceId}`}
                    className={`p-3 rounded-xl border space-y-2.5 ${
                      isSelected
                        ? 'border-rv-accent bg-rv-elevated'
                        : 'border-rv-border bg-rv-elevated/60'
                    }`}
                  >
                    <div className="space-y-0.5">
                      <p className="text-xs font-semibold text-rv-text">{voice.displayName}</p>
                      <p className="text-[11px] text-rv-muted leading-snug">{voice.description}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={tts.isTestingVoice}
                        onClick={() => void tts.testVoice(voice.id)}
                        className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 rounded-xl border border-rv-border bg-rv-surface hover:bg-rv-hover text-xs font-semibold text-rv-text active:scale-95 transition-transform cursor-pointer disabled:opacity-50"
                      >
                        <Volume2 className="w-3.5 h-3.5 text-rv-accent" aria-hidden="true" />
                        <span>{isTestingThis ? t('voiceTestingBtn') : t('voicePreviewBtn')}</span>
                      </button>
                      <button
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => tts.selectOfflineVoice(voice.id)}
                        className={`flex-1 min-h-[40px] px-3 rounded-xl text-xs font-semibold active:scale-95 transition-transform cursor-pointer ${
                          isSelected
                            ? 'rv-brand-cta'
                            : 'border border-rv-border bg-rv-surface text-rv-text hover:bg-rv-hover'
                        }`}
                      >
                        {isSelected ? t('voiceActiveBtn') : t('voiceUseBtn')}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </article>
      </div>
    </section>
  );
}
