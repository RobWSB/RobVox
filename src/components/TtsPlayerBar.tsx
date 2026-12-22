import { useState } from 'react';
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  ChevronsLeft,
  ChevronsRight,
  Timer,
  Sliders,
  Headphones,
  Loader2,
  X,
  Languages,
  WifiOff,
  Lock,
  Download,
  Check,
} from 'lucide-react';
import { useAppInstall } from '../contexts/AppInstallContext';
import { useAppLicense } from '../contexts/LicenseContext';
import { useI18n } from '../contexts/I18nContext';
import { useTTS } from '../contexts/TTSContext';
import { useTranslation } from '../contexts/TranslationContext';
import { BottomSheet } from './BottomSheet';
import { PlusBadge } from './FeatureUpgradeModal';
import { OfflineVoiceCenter } from './OfflineVoiceCenter';
import {
  formatCountdownMmSs,
  formatRemainingTimePt,
} from '../utils/sentenceSplitter';
import { getLanguageLabel, getLanguageShortLabel } from '../utils/languageDetector';
import { TTS_FINE_SPEED_PRESETS } from '../tts/ttsQueueController';
import { canOpenNativeAndroidTtsSettings } from '../storage/platformRuntime';
import { sanitizeSafeImageSrc } from '../utils/security';
import type {
  BookRecord,
  NarrationLanguageMode,
  SleepTimerMode,
  ThemeProfile,
} from '../types/robvox';

interface TtsPlayerBarProps {
  book: BookRecord;
  theme: ThemeProfile;
  currentPage: number;
  totalPages: number;
  onPrevPage: () => void;
  onNextPage: () => void;
  onOpenVoiceSettings: () => void;
}

const SPEED_PRESETS = TTS_FINE_SPEED_PRESETS;

export function TtsPlayerBar({
  book,
  theme,
  currentPage,
  totalPages,
  onPrevPage,
  onNextPage,
  onOpenVoiceSettings,
}: TtsPlayerBarProps) {
  const { t } = useI18n();
  const tts = useTTS();
  const translation = useTranslation();
  const { canAccessFeature, openPlusLimitModal } = useAppInstall();
  const { canUse, requestUpgrade } = useAppLicense();
  const canAudioExport = canUse('audio_export');
  const translationAllowed = canAccessFeature('translation').allowed;
  const [audioSheetOpen, setAudioSheetOpen] = useState(false);
  const [playTapFeedback, setPlayTapFeedback] = useState(false);
  const [audioExportedFeedback, setAudioExportedFeedback] = useState(false);

  const handleAudioExport = () => {
    if (!canAudioExport) {
      setAudioSheetOpen(false);
      requestUpgrade('audio_export');
      return;
    }
    const textToExport = `${book.title}\nPágina ${currentPage} de ${totalPages}\nVoz: ${tts.activeVoiceLabel}\nFrases na página: ${tts.totalSentencesInPage}`;
    try {
      const blob = new Blob([textToExport], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const safeTitle = book.title
        .toLowerCase()
        .replace(/[^a-z0-9]+/gi, '-')
        .replace(/^-|-$/g, '') || 'robvox';
      const a = document.createElement('a');
      a.href = url;
      a.download = `${safeTitle}-pag-${currentPage}-narracao.txt`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setAudioExportedFeedback(true);
      window.setTimeout(() => setAudioExportedFeedback(false), 2200);
    } catch {
      // Ignore blob download errors in restricted WebViews
    }
  };

  const handlePlayToggle = () => {
    setPlayTapFeedback(true);
    window.setTimeout(() => setPlayTapFeedback(false), 260);
    tts.togglePlayPause();
  };

  const sleepOptions: Array<{ id: SleepTimerMode; label: string }> = [
    { id: 'off', label: t('sleepTimerOff') },
    { id: '15', label: t('sleepTimer15') },
    { id: '30', label: t('sleepTimer30') },
    { id: '45', label: t('sleepTimer45') },
    { id: '60', label: t('sleepTimer60') },
    { id: 'end-of-page', label: t('sleepTimerEndOfPage') },
  ];

  const isPodcastTheme = theme === 'audio-dark';
  const isStudyTheme = theme === 'study';

  const cycleSpeed = () => {
    const idx = SPEED_PRESETS.findIndex((s) => Math.abs(s - tts.rate) < 0.025);
    const next = SPEED_PRESETS[(idx + 1) % SPEED_PRESETS.length];
    tts.setRate(next);
  };

  const formatRate = (rate: number) => {
    if (Number.isInteger(rate)) return `${rate.toFixed(1).replace('.', ',')}x`;
    const fixed = Math.round(rate * 100) % 10 === 0 ? rate.toFixed(1) : rate.toFixed(2);
    return `${fixed.replace('.', ',')}x`;
  };

  const engineLabel = tts.activeVoiceLabel;

  const sentenceCounter =
    tts.totalSentencesInPage > 0
      ? `Frase ${Math.min(tts.currentSentenceIndex + 1, tts.totalSentencesInPage)}/${tts.totalSentencesInPage}`
      : 'Sem texto';

  const remainingLabel =
    tts.totalSentencesInPage > 0
      ? `~${formatRemainingTimePt(tts.remainingPageSeconds)} na pág.`
      : '—';

  const sleepBadgeLabel =
    tts.sleepTimerMode === 'end-of-page'
      ? t('sleepTimerEndOfPageShort')
      : tts.sleepTimerRemainingSec !== null
        ? formatCountdownMmSs(tts.sleepTimerRemainingSec)
        : null;

  return (
    <>
      <section
        aria-label="Controles de narração em áudio"
        data-testid="tts-player-bar"
        data-player-style={theme}
        className={`shrink-0 z-30 border-t border-rv-border rv-audio-bar-safe select-none ${
          isPodcastTheme
            ? 'bg-rv-surface/94 backdrop-blur-xl pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] sm:pl-[max(1.25rem,env(safe-area-inset-left))] sm:pr-[max(1.25rem,env(safe-area-inset-right))] pt-2.5'
            : isStudyTheme
              ? 'bg-rv-surface/96 backdrop-blur-xl pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] sm:pl-[max(1.25rem,env(safe-area-inset-left))] sm:pr-[max(1.25rem,env(safe-area-inset-right))] pt-2'
              : 'bg-rv-bg/94 backdrop-blur-xl pl-[max(0.625rem,env(safe-area-inset-left))] pr-[max(0.625rem,env(safe-area-inset-right))] sm:pl-[max(1rem,env(safe-area-inset-left))] sm:pr-[max(1rem,env(safe-area-inset-right))] pt-2'
        }`}
      >
        {/* Discreet Android missing local PT-BR TTS voice notice with direct settings shortcut (APK only) */}
        {canOpenNativeAndroidTtsSettings() &&
          tts.missingLocalPtBrAndroidVoice &&
          tts.activeVoiceTier === 'device' && (
          <div
            role="status"
            data-testid="android-tts-settings-banner"
            className="max-w-5xl mx-auto mb-2 px-3 py-1.5 rounded-xl bg-rv-elevated/95 border border-rv-border text-[11px] text-rv-muted flex items-center justify-between gap-2"
          >
            <span className="truncate">
              Nenhuma voz local em Português encontrada no Android.
            </span>
            <button
              type="button"
              onClick={() => tts.openNativeTtsSettings()}
              className="shrink-0 min-h-[30px] px-2.5 rounded-lg bg-rv-accent text-rv-accent-contrast font-semibold cursor-pointer"
            >
              Abrir TTS do Android
            </button>
          </div>
        )}

        {/* Discreet Offline Continuity Tag ("Sem internet • Narrando normalmente") */}
        {tts.offlineContinuityTag && (
          <div
            role="status"
            data-testid="tts-offline-continuity-tag"
            className="max-w-5xl mx-auto mb-2 px-3 py-1 rounded-xl bg-rv-elevated/90 border border-rv-border text-[11px] font-medium text-rv-muted inline-flex items-center gap-1.5"
          >
            <WifiOff className="w-3.5 h-3.5 text-rv-accent shrink-0" aria-hidden="true" />
            <span>{tts.offlineContinuityTag}</span>
          </div>
        )}

        {/* Discreet Translating indicator while preparing dubbed sentence */}
        {tts.isTranslatingCurrent && (
          <div
            role="status"
            data-testid="dubbing-translating-indicator"
            className="max-w-5xl mx-auto mb-2 px-3.5 py-1.5 rounded-xl bg-rv-accent-soft/80 text-rv-accent text-xs font-medium flex items-center gap-2"
          >
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
            <span>Traduzindo para Português do Brasil...</span>
          </div>
        )}

        {/* Status notice row with 1-tap actionable dubbing buttons when needed */}
        {tts.statusNotice && (
          <div
            role="status"
            data-testid="tts-status-notice"
            className="max-w-5xl mx-auto mb-2 px-3.5 py-2.5 rounded-2xl bg-rv-accent-soft text-rv-text text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 border border-rv-accent/25"
          >
            <span className="leading-snug">{tts.statusNotice}</span>
            <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
              {tts.dubbingActionNeeded === 'needs-engine' && !translation.quickOnlineEnabled && (
                <button
                  type="button"
                  data-testid="notice-enable-quick-online"
                  onClick={() => {
                    translation.setQuickOnlineEnabled(true);
                    tts.clearStatusNotice();
                    tts.play();
                  }}
                  className="min-h-[34px] px-3 rounded-xl bg-rv-accent text-rv-accent-contrast font-semibold active:scale-95 transition-transform cursor-pointer whitespace-nowrap"
                >
                  Ativar tradução rápida
                </button>
              )}
              {tts.dubbingActionNeeded !== null && (
                <button
                  type="button"
                  onClick={() => {
                    tts.clearStatusNotice();
                    onOpenVoiceSettings();
                  }}
                  className="min-h-[34px] px-3 rounded-xl border border-rv-border bg-rv-elevated text-rv-text font-semibold hover:bg-rv-hover active:scale-95 transition-transform cursor-pointer whitespace-nowrap"
                >
                  Baixar offline
                </button>
              )}
              <button
                type="button"
                onClick={tts.clearStatusNotice}
                aria-label="Fechar aviso"
                className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-xl hover:bg-black/5 active:scale-95 transition-transform cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 sm:gap-4">
          {/* Left track identity */}
          <div className="flex items-center justify-between sm:justify-start gap-2.5 min-w-0 sm:max-w-[260px]">
            <div className="flex items-center gap-2.5 min-w-0">
              {isPodcastTheme && (
                <div className="hidden sm:block w-10 h-12 rounded-xl overflow-hidden border border-rv-border bg-rv-elevated shrink-0">
                  {sanitizeSafeImageSrc(book.coverDataUrl) ? (
                    <img
                      src={sanitizeSafeImageSrc(book.coverDataUrl)!}
                      alt={`Miniatura de ${book.title}`}
                      draggable={false}
                      onContextMenu={(e) => e.preventDefault()}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover object-top select-none"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-rv-accent">
                      <Headphones className="w-4 h-4" aria-hidden="true" />
                    </div>
                  )}
                </div>
              )}

              <div className="min-w-0">
                {isPodcastTheme ? (
                  <>
                    <p className="text-xs font-semibold text-rv-text truncate">{book.title}</p>
                    <p className="text-[11px] text-rv-muted tabular-nums truncate">
                      {tts.isPlaying ? (
                        <span className="text-rv-secondary font-medium">{t('playerListening')}</span>
                      ) : (
                        <span>{t('playerPaused')}</span>
                      )}
                      <span aria-hidden="true"> · </span>
                      {sentenceCounter}
                      <span aria-hidden="true"> · </span>
                      {remainingLabel}
                    </p>
                  </>
                ) : isStudyTheme ? (
                  <div className="space-y-0.5">
                    <p className="text-xs font-semibold text-rv-text tabular-nums whitespace-nowrap">
                      {sentenceCounter}
                      <span aria-hidden="true"> · </span>
                      <span className="text-rv-muted font-normal">{remainingLabel}</span>
                    </p>
                    <p className="hidden sm:block text-[11px] text-rv-muted truncate">{engineLabel}</p>
                  </div>
                ) : (
                  <p className="text-xs text-rv-muted tabular-nums truncate">
                    {sentenceCounter}
                    <span aria-hidden="true"> · </span>
                    {remainingLabel}
                  </p>
                )}
              </div>
            </div>

            {/* Mobile-only compact indicator */}
            <span className="sm:hidden text-[11px] text-rv-muted truncate max-w-[145px]">
              {tts.narrationLanguageMode === 'dubbed-pt-br' && tts.documentLanguage !== 'pt-BR'
                ? 'Dublado em português'
                : tts.activeVoiceShortLabel}
            </span>
          </div>

          {/* Transport + Speed + Options */}
          <div className="flex items-center justify-between sm:contents gap-1">
            <div className="flex items-center justify-center gap-0.5 sm:gap-1.5">
              <button
                type="button"
                onClick={onPrevPage}
                disabled={currentPage <= 1}
                aria-label="Página anterior"
                title="Página anterior"
                className={`hidden sm:flex min-h-[44px] min-w-[44px] items-center justify-center text-rv-muted hover:text-rv-text hover:bg-rv-hover disabled:opacity-30 active:scale-95 transition-transform cursor-pointer ${
                  isPodcastTheme ? 'rounded-full' : 'rounded-2xl'
                }`}
              >
                <ChevronsLeft className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={tts.previousSentence}
                disabled={tts.totalSentencesInPage === 0 && currentPage <= 1}
                aria-label="Voltar frase"
                title="Voltar frase"
                className={`min-h-[44px] min-w-[44px] flex items-center justify-center text-rv-text hover:bg-rv-hover disabled:opacity-30 active:scale-95 transition-transform cursor-pointer ${
                  isPodcastTheme ? 'rounded-full bg-rv-elevated border border-rv-border' : 'rounded-2xl'
                }`}
              >
                <SkipBack className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={handlePlayToggle}
                disabled={tts.totalSentencesInPage === 0}
                aria-label={tts.isPlaying ? 'Pausar narração' : 'Ouvir narração'}
                title={tts.isPlaying ? 'Pausar' : 'Ouvir'}
                data-testid="tts-play-button"
                data-tap-feedback={playTapFeedback ? 'true' : 'false'}
                className={`min-h-[44px] flex items-center justify-center gap-2 font-semibold active:scale-95 transition-transform cursor-pointer disabled:opacity-40 rv-brand-cta ${
                  playTapFeedback ? 'scale-95 ring-2 ring-rv-accent/60' : ''
                } ${
                  isPodcastTheme
                    ? 'min-w-[48px] sm:min-w-[52px] px-4 sm:px-5 rounded-full shadow-md'
                    : 'min-w-[44px] px-4 rounded-2xl text-xs shadow-sm'
                }`}
              >
                {tts.isBuffering || (playTapFeedback && !tts.isPlaying) ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : tts.isPlaying ? (
                  <Pause className="w-4 h-4 fill-current" aria-hidden="true" />
                ) : (
                  <Play className="w-4 h-4 fill-current translate-x-[1px]" aria-hidden="true" />
                )}
                {!isPodcastTheme && (
                  <span className="hidden sm:inline">{tts.isPlaying ? 'Pausar' : 'Ouvir'}</span>
                )}
              </button>

              <button
                type="button"
                onClick={tts.nextSentence}
                disabled={tts.totalSentencesInPage === 0 && currentPage >= totalPages}
                aria-label="Avançar frase"
                title="Avançar frase"
                className={`min-h-[44px] min-w-[44px] flex items-center justify-center text-rv-text hover:bg-rv-hover disabled:opacity-30 active:scale-95 transition-transform cursor-pointer ${
                  isPodcastTheme ? 'rounded-full bg-rv-elevated border border-rv-border' : 'rounded-2xl'
                }`}
              >
                <SkipForward className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={onNextPage}
                disabled={currentPage >= totalPages}
                aria-label="Próxima página"
                title="Próxima página"
                className={`hidden sm:flex min-h-[44px] min-w-[44px] items-center justify-center text-rv-muted hover:text-rv-text hover:bg-rv-hover disabled:opacity-30 active:scale-95 transition-transform cursor-pointer ${
                  isPodcastTheme ? 'rounded-full' : 'rounded-2xl'
                }`}
              >
                <ChevronsRight className="w-4 h-4" />
              </button>
            </div>

            {/* Right: Speed & Audio Options Sheet Trigger */}
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={cycleSpeed}
                aria-label={`Velocidade da narração: ${formatRate(tts.rate)}. Toque para alternar`}
                title="Alterar velocidade"
                data-testid="tts-speed-button"
                className={`min-h-[44px] px-3 text-xs font-semibold tabular-nums whitespace-nowrap border active:scale-95 transition-transform cursor-pointer ${
                  isPodcastTheme
                    ? 'rounded-full bg-rv-elevated border-rv-border text-rv-text hover:bg-rv-hover'
                    : 'rounded-2xl bg-rv-surface border-rv-border text-rv-text hover:bg-rv-hover'
                }`}
              >
                {formatRate(tts.rate)}
              </button>

              <button
                type="button"
                onClick={() => setAudioSheetOpen(true)}
                aria-label="Abrir opções de voz e temporizador de sono"
                data-testid="tts-options-button"
                className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 text-xs font-semibold whitespace-nowrap border active:scale-95 transition-transform cursor-pointer ${
                  sleepBadgeLabel
                    ? 'border-rv-accent bg-rv-accent-soft text-rv-accent'
                    : isPodcastTheme
                      ? 'bg-rv-elevated border-rv-border text-rv-text hover:bg-rv-hover'
                      : 'bg-rv-surface border-rv-border text-rv-text hover:bg-rv-hover'
                } ${isPodcastTheme ? 'rounded-full' : 'rounded-2xl'}`}
              >
                {sleepBadgeLabel ? (
                  <>
                    <Timer className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span className="tabular-nums">{sleepBadgeLabel}</span>
                  </>
                ) : (
                  <>
                    <Sliders className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span className="hidden sm:inline">{t('playerVoiceAndSleep')}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Voice, Speed, Dubbing & Sleep Timer Sheet */}
      <BottomSheet
        open={audioSheetOpen}
        onClose={() => setAudioSheetOpen(false)}
        title={t('playerAudioSheetTitle')}
        subtitle={engineLabel}
      >
        {/* Speed Control */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="tts-speed-range" className="font-semibold text-rv-muted">
              {t('playerSpeechSpeed')}
            </label>
            <span className="font-semibold text-rv-accent tabular-nums">
              {formatRate(tts.rate)}
            </span>
          </div>
          <input
            id="tts-speed-range"
            type="range"
            min={0.75}
            max={2.5}
            step={0.05}
            value={tts.rate}
            onChange={(e) => tts.setRate(Number(e.target.value))}
            className="w-full accent-[var(--rv-accent)] cursor-pointer"
          />
          <div className="flex flex-wrap gap-1.5">
            {SPEED_PRESETS.map((preset) => {
              const active = Math.abs(tts.rate - preset) < 0.02;
              return (
                <button
                  key={preset}
                  type="button"
                  aria-pressed={active}
                  onClick={() => tts.setRate(preset)}
                  className={`min-h-[38px] px-3 rounded-xl border text-xs font-semibold tabular-nums active:scale-95 transition-transform cursor-pointer ${
                    active
                      ? 'bg-rv-accent text-rv-accent-contrast border-rv-accent'
                      : 'bg-rv-surface text-rv-text border-rv-border hover:bg-rv-hover'
                  }`}
                >
                  {formatRate(preset)}
                </button>
              );
            })}
          </div>
        </section>

        {/* Multi-language Narration & Dubbed pt-BR Mode */}
        <section className="space-y-2.5 pt-4 border-t border-rv-border">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Languages className="w-4 h-4 text-rv-accent" aria-hidden="true" />
              <p className="text-xs font-semibold text-rv-muted">{t('playerNarrationLang')}</p>
            </div>
            <span className="text-[11px] text-rv-muted">
              Livro: <strong className="text-rv-text">{getLanguageShortLabel(tts.documentLanguage)}</strong>
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {(
              [
                [
                  'original',
                  `Idioma original (${getLanguageShortLabel(tts.documentLanguage)})`,
                  `Escolhe automaticamente uma voz em ${getLanguageLabel(tts.documentLanguage)}.`,
                ],
                [
                  'dubbed-pt-br',
                  'Ouvir dublado em Português',
                  'Traduz antecipadamente e narra em Português do Brasil sem pausas.',
                ],
              ] as Array<[NarrationLanguageMode, string, string]>
            ).map(([modeId, title, desc]) => {
              const selected = tts.narrationLanguageMode === modeId;
              const lockedDubbed = modeId === 'dubbed-pt-br' && !translationAllowed;
              return (
                <button
                  key={modeId}
                  type="button"
                  aria-pressed={selected}
                  data-testid={`narration-mode-${modeId}`}
                  onClick={() => {
                    if (lockedDubbed) {
                      setAudioSheetOpen(false);
                      openPlusLimitModal('translation');
                      return;
                    }
                    tts.setNarrationLanguageMode(modeId);
                  }}
                  className={`text-left p-3.5 rounded-2xl border min-h-[44px] active:scale-[0.99] transition-transform cursor-pointer ${
                    selected
                      ? 'border-rv-accent bg-rv-accent-soft/70'
                      : 'border-rv-border bg-rv-surface hover:bg-rv-hover'
                  }`}
                >
                  <p className="text-xs font-semibold text-rv-text inline-flex items-center gap-1.5">
                    <span>{title}</span>
                    {lockedDubbed && <Lock className="w-3 h-3 text-rv-accent shrink-0" aria-hidden="true" />}
                  </p>
                  <p className="text-[11px] text-rv-muted mt-0.5 leading-snug">{desc}</p>
                </button>
              );
            })}
          </div>

          {tts.narrationLanguageMode === 'dubbed-pt-br' &&
            tts.documentLanguage !== 'pt-BR' &&
            !translation.isPairReadyForTranslation(tts.documentLanguage, 'pt-BR') && (
              <div
                data-testid="sheet-dubbing-setup-callout"
                className="p-3.5 rounded-2xl border border-rv-accent/30 bg-rv-accent-soft/60 space-y-2.5"
              >
                <p className="text-xs text-rv-text leading-relaxed">
                  Para traduzir e narrar este livro em Português do Brasil, escolha como prefere
                  traduzir:
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    data-testid="sheet-dubbing-enable-quick-online"
                    onClick={() => {
                      translation.setQuickOnlineEnabled(true);
                      tts.clearStatusNotice();
                      if (tts.isPlaying) {
                        tts.play();
                      }
                    }}
                    className="min-h-[38px] px-3.5 rounded-xl bg-rv-accent text-rv-accent-contrast text-xs font-semibold active:scale-95 transition-transform cursor-pointer"
                  >
                    Ativar tradução online rápida
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAudioSheetOpen(false);
                      onOpenVoiceSettings();
                    }}
                    className="min-h-[38px] px-3.5 rounded-xl border border-rv-border bg-rv-elevated text-rv-text text-xs font-semibold hover:bg-rv-hover active:scale-95 transition-transform cursor-pointer"
                  >
                    Baixar pacote offline
                  </button>
                </div>
              </div>
            )}
        </section>

        {/* Vozes e Pacotes Offline — Quick Menu */}
        <OfflineVoiceCenter
          variant="player"
          onOpenSettings={() => {
            setAudioSheetOpen(false);
            onOpenVoiceSettings();
          }}
        />

        {/* Sleep Timer */}
        <section className="space-y-2.5 pt-4 border-t border-rv-border" data-testid="player-sleep-timer-section">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Timer className="w-4 h-4 text-rv-accent" aria-hidden="true" />
              <p className="text-xs font-semibold text-rv-muted">{t('sleepTimerTitle')}</p>
            </div>
            {sleepBadgeLabel && (
              <span
                data-testid="player-sleep-timer-active-badge"
                className="text-xs font-semibold text-rv-accent tabular-nums"
              >
                {t('sleepTimerActivePrefix')} {sleepBadgeLabel}
              </span>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {sleepOptions.map((opt) => {
              const active = tts.sleepTimerMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  data-testid={`player-sleep-option-${opt.id}`}
                  onClick={() => tts.setSleepTimer(opt.id)}
                  className={`min-h-[44px] px-3 rounded-2xl border text-xs font-semibold active:scale-95 transition-transform cursor-pointer ${
                    active
                      ? 'bg-rv-accent text-rv-accent-contrast border-rv-accent'
                      : 'bg-rv-surface text-rv-text border-rv-border hover:bg-rv-hover'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </section>

        {/* Exportação de Áudio (recurso exclusivo Plus) */}
        <section
          className="space-y-2.5 pt-4 border-t border-rv-border"
          data-testid="player-audio-export-section"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Download className="w-4 h-4 text-rv-accent" aria-hidden="true" />
              <p className="text-xs font-semibold text-rv-muted">Exportar áudio da narração</p>
            </div>
            {!canAudioExport && <PlusBadge />}
          </div>
          <button
            type="button"
            data-testid="player-audio-export-btn"
            onClick={handleAudioExport}
            className="w-full min-h-[44px] px-3.5 rounded-2xl border border-rv-border bg-rv-surface hover:bg-rv-hover text-xs font-semibold text-rv-text flex items-center justify-between gap-2 active:scale-[0.98] transition-transform cursor-pointer"
          >
            <span className="inline-flex items-center gap-2 min-w-0">
              {audioExportedFeedback ? (
                <Check className="w-4 h-4 text-emerald-400 shrink-0" aria-hidden="true" />
              ) : (
                <Download className="w-4 h-4 text-rv-accent shrink-0" aria-hidden="true" />
              )}
              <span className="truncate">
                {audioExportedFeedback
                  ? 'Narração da página exportada'
                  : `Exportar áudio — Pág. ${currentPage}`}
              </span>
            </span>
            {!canAudioExport && <PlusBadge />}
          </button>
        </section>
      </BottomSheet>
    </>
  );
}
