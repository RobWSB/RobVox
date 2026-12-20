/**
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  Camera,
  Gauge,
  Languages,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  ShieldCheck,
  SkipBack,
  SkipForward,
  Timer,
  X,
} from 'lucide-react';
import { useAppInstall } from '../contexts/AppInstallContext';
import { useI18n } from '../contexts/I18nContext';
import { useTTS, type ActiveNarrationSession } from '../contexts/TTSContext';
import { useTranslation } from '../contexts/TranslationContext';
import { BackNavButton } from './BackNavButton';
import { useHistoryBackClose } from '../hooks/useHistoryBackClose';
import { COMMERCIAL_PLAN_MATRIX } from '../config/planConfig';
import {
  buildVolatileCameraSentences,
  CAMERA_VOLATILE_POLICY,
  cleanOcrExtractedText,
  getPrimaryTesseractLang,
  getTesseractLanguagesForUi,
  preprocessImageDataForOcr,
} from '../utils/cameraReader';
import { uiLanguageToTranslationTarget } from '../utils/i18n';
import { detectLanguageOfflineTrigrams, getLanguageShortLabel } from '../utils/languageDetector';
import { formatCountdownMmSs, type NarrationSentence } from '../utils/sentenceSplitter';
import type { BookRecord, LanguageCode } from '../types/robvox';

interface CameraReaderModalProps {
  open: boolean;
  consentAcknowledged: boolean;
  onAcknowledgeConsent: () => void;
  onClose: () => void;
}

type CameraStage = 'consent' | 'starting' | 'camera' | 'processing' | 'no-text' | 'error' | 'reading';
type CameraTextMode = 'original' | 'translated';

const SPEED_PRESETS = [0.75, 1, 1.25, 1.5, 1.75, 2, 2.5] as const;

/**
 * Ephemeral in-memory BookRecord placeholder used strictly to bind volatile narration
 * to the active RobVox voice engine (Device, Piper, or Kokoro Plus) with ZERO storage writes.
 */
function buildVolatileSessionBook(
  title: string,
  detectedLanguage: LanguageCode,
  sessionToken: string
): BookRecord {
  return {
    id: `volatile-camera-${sessionToken}`,
    pdfHash: `volatile-camera-${sessionToken}`,
    title,
    originalFileName: 'camera-ephemeral',
    fileSizeBytes: 0,
    totalPages: 1,
    currentPage: 1,
    currentSentenceIndex: 0,
    progressPercent: 0,
    coverDataUrl: null,
    folder: '',
    tags: [],
    isFavorite: false,
    hasTextLayer: true,
    detectedLanguage,
    addedAt: Date.now(),
    lastReadAt: null,
  };
}

export function CameraReaderModal({
  open,
  consentAcknowledged,
  onAcknowledgeConsent,
  onClose,
}: CameraReaderModalProps) {
  const { language, t } = useI18n();
  const tts = useTTS();
  const translation = useTranslation();
  const { activePlan, monthlyUsage, consumeCameraCapture, openPlusLimitModal } = useAppInstall();

  const [stage, setStage] = useState<CameraStage>('consent');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [sentences, setSentences] = useState<NarrationSentence[]>([]);
  const [detectedLang, setDetectedLang] = useState<LanguageCode>('pt-BR');
  const [textMode, setTextMode] = useState<CameraTextMode>('original');
  const [translatedMap, setTranslatedMap] = useState<Record<number, string>>({});
  const [translating, setTranslating] = useState(false);
  const [translationNeedsEngine, setTranslationNeedsEngine] = useState(false);
  const [sessionToken, setSessionToken] = useState<string>('0');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const ocrWorkerRef = useRef<{ terminate: () => Promise<unknown> } | null>(null);
  const translateAbortRef = useRef<AbortController | null>(null);
  const activeSentenceElRef = useRef<HTMLButtonElement | null>(null);
  const mountedRef = useRef(true);

  const targetTranslationLang = useMemo(
    () => uiLanguageToTranslationTarget(language),
    [language]
  );

  const stopCameraStream = useCallback(() => {
    const stream = streamRef.current;
    if (stream) {
      stream.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // Ignore track stop errors
        }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      try {
        videoRef.current.pause();
        videoRef.current.srcObject = null;
      } catch {
        // Ignore cleanup errors
      }
    }
  }, []);

  const terminateActiveOcrWorker = useCallback(() => {
    const worker = ocrWorkerRef.current;
    ocrWorkerRef.current = null;
    if (worker) {
      void worker.terminate().catch(() => {});
    }
  }, []);

  const wipeVolatileMemory = useCallback(() => {
    stopCameraStream();
    terminateActiveOcrWorker();
    if (translateAbortRef.current) {
      translateAbortRef.current.abort();
      translateAbortRef.current = null;
    }
    tts.stop();
    tts.bindSession(null);
    setSentences([]);
    setTranslatedMap({});
    setTextMode('original');
    setTranslating(false);
    setTranslationNeedsEngine(false);
    setCameraError(null);
  }, [stopCameraStream, terminateActiveOcrWorker, tts]);

  const startCamera = useCallback(async () => {
    stopCameraStream();
    setCameraError(null);
    setStage('starting');

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getUserMedia !== 'function'
    ) {
      setCameraError(t('cameraErrorDenied'));
      setStage('error');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      });

      if (!mountedRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      streamRef.current = stream;
      setStage('camera');
    } catch {
      if (!mountedRef.current) return;
      setCameraError(t('cameraErrorDenied'));
      setStage('error');
    }
  }, [stopCameraStream, t]);

  // Attach MediaStream once the <video> element renders in 'camera' stage
  useEffect(() => {
    if (stage !== 'camera') return;
    const video = videoRef.current;
    const stream = streamRef.current;
    if (!video || !stream) return;

    video.srcObject = stream;
    void video.play().catch(() => {
      // Autoplay handled by playsInline + muted
    });
  }, [stage]);

  // Initialize modal stage whenever opened or wipe completely on close
  useEffect(() => {
    mountedRef.current = true;
    if (!open) {
      wipeVolatileMemory();
      return;
    }

    // Pause any active library narration before launching camera reading
    if (tts.isPlaying) {
      tts.pause();
    }

    if (consentAcknowledged) {
      void startCamera();
    } else {
      setStage('consent');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Guarantee zero residue on unmount, tab close, or navigation away
  useEffect(() => {
    if (!open) return;
    const handleUnload = () => {
      stopCameraStream();
      terminateActiveOcrWorker();
    };
    window.addEventListener('pagehide', handleUnload);
    window.addEventListener('beforeunload', handleUnload);
    return () => {
      mountedRef.current = false;
      window.removeEventListener('pagehide', handleUnload);
      window.removeEventListener('beforeunload', handleUnload);
      stopCameraStream();
      terminateActiveOcrWorker();
      if (translateAbortRef.current) {
        translateAbortRef.current.abort();
        translateAbortRef.current = null;
      }
      tts.stop();
      tts.bindSession(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Bind volatile reading session to RobVox TTS engine (supports Device, Piper, Kokoro Plus & Sleep Timer)
  useEffect(() => {
    if (!open || stage !== 'reading' || sentences.length === 0) {
      return;
    }

    const activeSentences: NarrationSentence[] =
      textMode === 'translated'
        ? sentences.map((s) => ({
            ...s,
            text: translatedMap[s.sentenceIndexInPage] ?? s.text,
          }))
        : sentences;

    const effectiveLang = textMode === 'translated' ? targetTranslationLang : detectedLang;
    const volatileHash = `volatile-camera-${sessionToken}`;
    const volatileBook = buildVolatileSessionBook(
      t('cameraReadBtn'),
      effectiveLang,
      sessionToken
    );

    const session: ActiveNarrationSession = {
      book: volatileBook,
      pdfHash: volatileHash,
      documentLanguage: effectiveLang,
      dubbedTargetLanguage: targetTranslationLang,
      volatile: true,
      currentPage: 1,
      totalPages: 1,
      sentences: activeSentences,
      onRequestPageTurn: () => {
        // Single captured page — stop cleanly at the end
      },
      onPersistPosition: () => {
        // Strictly no-op: CAMERA_VOLATILE_POLICY forbids all persistence
      },
    };

    tts.bindSession(session);
    // Keep TTS in 'original' relative to activeSentences because we already supply
    // either original or translated text cleanly without writing to translation cache.
    if (tts.narrationLanguageMode !== 'original') {
      tts.setNarrationLanguageMode('original');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, stage, sentences, textMode, translatedMap, detectedLang, targetTranslationLang, sessionToken]);

  // Auto-scroll active sentence smoothly into view during narration
  useEffect(() => {
    if (stage === 'reading' && activeSentenceElRef.current) {
      activeSentenceElRef.current.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
      });
    }
  }, [stage, tts.currentSentenceIndex]);

  const handleAllowCamera = () => {
    onAcknowledgeConsent();
    void startCamera();
  };

  const handleCloseModal = () => {
    wipeVolatileMemory();
    onClose();
  };

  const handleNewPhoto = () => {
    wipeVolatileMemory();
    void startCamera();
  };

  const handleCaptureAndRead = async () => {
    const video = videoRef.current;
    if (!video || video.readyState < 2) return;

    const rawWidth = video.videoWidth || 1280;
    const rawHeight = video.videoHeight || 720;
    const maxEdge = 1600;
    const scale = Math.min(1, maxEdge / Math.max(rawWidth, rawHeight));
    const width = Math.max(1, Math.round(rawWidth * scale));
    const height = Math.max(1, Math.round(rawHeight * scale));

    // 1. Capture single frame into volatile in-memory canvas
    let canvas: HTMLCanvasElement | null = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });

    // 2. Immediately stop camera tracks right after grabbing the frame (privacy-first)
    if (ctx) {
      ctx.drawImage(video, 0, 0, width, height);
    }
    if (CAMERA_VOLATILE_POLICY.stopCameraTracksImmediatelyAfterCapture) {
      stopCameraStream();
    }

    if (!ctx) {
      canvas.width = 0;
      canvas.height = 0;
      canvas = null;
      setStage('no-text');
      return;
    }

    setStage('processing');

    try {
      // Enhance copy in RAM for cleaner text recognition on photographed book pages
      const imgData = ctx.getImageData(0, 0, width, height);
      preprocessImageDataForOcr(imgData.data);
      ctx.putImageData(imgData, 0, 0);

      // 3. Dynamically load local Tesseract.js worker (zero external photo upload)
      const Tesseract = await import('tesseract.js');
      const preferredLangs = getTesseractLanguagesForUi(language);
      const fallbackLang = getPrimaryTesseractLang(language);

      let worker: Awaited<ReturnType<typeof Tesseract.createWorker>> | null = null;
      try {
        worker = await Tesseract.createWorker(preferredLangs);
      } catch {
        worker = await Tesseract.createWorker(fallbackLang);
      }

      ocrWorkerRef.current = worker;
      const result = await worker.recognize(canvas);

      // 4. Immediately wipe canvas pixels and terminate worker
      canvas.width = 0;
      canvas.height = 0;
      canvas = null;

      await worker.terminate();
      ocrWorkerRef.current = null;

      if (!mountedRef.current) return;

      const cleaned = cleanOcrExtractedText(result?.data?.text ?? '');
      const parsedSentences = buildVolatileCameraSentences(cleaned);

      if (parsedSentences.length === 0) {
        setStage('no-text');
        return;
      }

      const quotaCheck = consumeCameraCapture();
      if (!quotaCheck.allowed) {
        wipeVolatileMemory();
        onClose();
        openPlusLimitModal('camera-reading');
        return;
      }

      const detected = detectLanguageOfflineTrigrams(cleaned).language;
      setDetectedLang(detected);
      setSentences(parsedSentences);
      setTranslatedMap({});
      setTextMode('original');
      setTranslationNeedsEngine(false);
      setSessionToken(String(Date.now()));
      setStage('reading');
    } catch {
      if (canvas) {
        canvas.width = 0;
        canvas.height = 0;
        canvas = null;
      }
      terminateActiveOcrWorker();
      if (!mountedRef.current) return;
      setStage('no-text');
    }
  };

  const runVolatileTranslation = useCallback(
    async (sourceSentences: NarrationSentence[], sourceLang: LanguageCode, targetLang: LanguageCode) => {
      if (translateAbortRef.current) {
        translateAbortRef.current.abort();
      }
      const controller = new AbortController();
      translateAbortRef.current = controller;

      setTranslating(true);
      setTranslationNeedsEngine(false);

      const nextMap: Record<number, string> = {};
      try {
        for (const item of sourceSentences) {
          if (controller.signal.aborted) return;
          const res = await translation.translateSentence({
            pdfHash: `volatile-camera-${sessionToken}`,
            text: item.text,
            sourceLang,
            targetLang,
            bypassCache: true,
            noPersist: true,
          });
          if (controller.signal.aborted) return;

          if (res.status === 'needs-engine') {
            setTranslationNeedsEngine(true);
            setTranslating(false);
            return;
          }
          if (res.status === 'ok') {
            nextMap[item.sentenceIndexInPage] = res.translatedText;
            setTranslatedMap({ ...nextMap });
          } else {
            nextMap[item.sentenceIndexInPage] = item.text;
          }
        }
      } finally {
        if (!controller.signal.aborted) {
          setTranslating(false);
        }
      }
    },
    [sessionToken, translation]
  );

  const handleSelectTextMode = (nextMode: CameraTextMode) => {
    if (nextMode === textMode) return;
    if (tts.isPlaying) {
      tts.pause();
    }
    setTextMode(nextMode);

    if (nextMode === 'translated') {
      if (detectedLang === targetTranslationLang) {
        const sameMap: Record<number, string> = {};
        for (const s of sentences) {
          sameMap[s.sentenceIndexInPage] = s.text;
        }
        setTranslatedMap(sameMap);
        setTranslationNeedsEngine(false);
        return;
      }
      if (Object.keys(translatedMap).length < sentences.length) {
        void runVolatileTranslation(sentences, detectedLang, targetTranslationLang);
      }
    }
  };

  const handleEnableQuickTranslateAndRetry = () => {
    translation.setQuickOnlineEnabled(true);
    setTranslationNeedsEngine(false);
    void runVolatileTranslation(sentences, detectedLang, targetTranslationLang);
  };

  const cycleSpeed = () => {
    const idx = SPEED_PRESETS.findIndex((s) => Math.abs(s - tts.rate) < 0.05);
    const next = SPEED_PRESETS[(idx + 1) % SPEED_PRESETS.length];
    tts.setRate(next);
  };

  const formatRate = (rate: number) =>
    `${Number.isInteger(rate) ? rate.toFixed(1) : rate.toString().replace('.', ',')}x`;

  const sleepBadgeLabel =
    tts.sleepTimerMode === 'end-of-page'
      ? t('sleepTimerEndOfPageShort')
      : tts.sleepTimerRemainingSec !== null
        ? formatCountdownMmSs(tts.sleepTimerRemainingSec)
        : null;

  useHistoryBackClose(open, handleCloseModal, 'camera-reader');

  if (!open || typeof document === 'undefined') return null;

  // Stage 1: Friendly on-demand Camera Consent Dialog
  if (stage === 'consent') {
    return createPortal(
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t('cameraConsentTitle')}
        data-testid="camera-consent-modal"
        className="fixed inset-0 z-[96] flex items-end sm:items-center justify-center bg-black/72 backdrop-blur-md pt-[env(safe-area-inset-top)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] sm:p-4"
        onClick={handleCloseModal}
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className="w-full sm:max-w-md max-h-[90dvh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-rv-elevated border border-rv-border rv-float-shadow overflow-hidden"
        >
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <BackNavButton
                  onClick={handleCloseModal}
                  ariaLabel="Voltar para a página inicial"
                  testId="camera-consent-back-btn"
                />
                <div className="w-10 h-10 rounded-xl bg-rv-accent-soft text-rv-accent flex items-center justify-center shrink-0">
                  <Camera className="w-5 h-5" aria-hidden="true" />
                </div>
              </div>
              <button
                type="button"
                onClick={handleCloseModal}
                aria-label={t('commonClose')}
                className="min-h-[40px] min-w-[40px] -mr-2 flex items-center justify-center rounded-xl text-rv-muted hover:text-rv-text hover:bg-rv-surface active:scale-95 transition-transform cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-2">
              <h2 className="text-lg font-bold tracking-tight text-rv-text">
                {t('cameraConsentTitle')}
              </h2>
              <p className="text-sm text-rv-muted leading-relaxed">
                {t('cameraConsentBody')}
              </p>
            </div>

            <div className="rounded-2xl bg-rv-surface border border-rv-border px-3.5 py-2.5 flex items-center gap-2.5 text-xs text-rv-accent font-medium">
              <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{t('cameraVolatileBadge')}</span>
            </div>

            <div className="flex items-center gap-2.5 pt-2">
              <button
                type="button"
                data-testid="camera-consent-not-now"
                onClick={handleCloseModal}
                className="min-h-[48px] px-4 rounded-2xl border border-rv-border bg-rv-surface text-sm font-semibold text-rv-text hover:bg-rv-hover active:scale-95 transition-transform cursor-pointer"
              >
                {t('cameraConsentNotNow')}
              </button>
              <button
                type="button"
                data-testid="camera-consent-allow"
                onClick={handleAllowCamera}
                className="flex-1 min-h-[48px] px-5 rounded-2xl rv-brand-cta text-sm font-semibold inline-flex items-center justify-center gap-2 active:scale-95 transition-transform cursor-pointer"
              >
                <Camera className="w-4 h-4" aria-hidden="true" />
                <span>{t('cameraConsentAllow')}</span>
              </button>
            </div>
          </div>
        </div>
      </div>,
      document.body
    );
  }

  // Full-screen volatile Camera / Processing / Error / Reading Experience
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('cameraReadBtn')}
      data-testid="camera-reader-modal"
      className="fixed inset-0 z-[96] h-[100dvh] flex flex-col bg-[#0E1117] text-[#F3F4F6] select-none overflow-hidden"
    >
      {/* Top Bar: Persistent Volatile Badge + Close / New Photo (ZERO Save/Download/Share buttons) */}
      <header className="shrink-0 z-20 flex items-center justify-between gap-2 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] py-3 pt-safe bg-[#0E1117]/90 backdrop-blur-xl border-b border-white/10">
        <div className="flex items-center gap-2 min-w-0">
          <BackNavButton
            onClick={handleCloseModal}
            variant="dark-overlay"
            ariaLabel="Voltar para a página inicial"
            testId="camera-header-back-btn"
          />
          <div
            data-testid="camera-volatile-badge"
            className="inline-flex items-center gap-2 min-w-0 px-3 py-1.5 rounded-xl bg-[#0F766E]/25 border border-[#38BDF8]/30 text-xs font-semibold text-[#38BDF8]"
          >
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">{t('cameraVolatileBadge')}</span>
          </div>
          {activePlan === 'basic' && (
            <span
              data-testid="camera-basic-quota-badge"
              className="hidden sm:inline-flex items-center px-2.5 py-1 rounded-xl bg-white/8 border border-white/15 text-[11px] font-semibold text-white/90 tabular-nums shrink-0"
            >
              {monthlyUsage.cameraUsesThisMonth}/{COMMERCIAL_PLAN_MATRIX.basic.monthlyCameraCapturesLimit ?? 10}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {stage === 'reading' && (
            <button
              type="button"
              data-testid="camera-new-photo-btn"
              onClick={handleNewPhoto}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl border border-white/15 bg-white/8 hover:bg-white/15 text-xs font-semibold text-white active:scale-95 transition-transform cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5 text-[#38BDF8]" aria-hidden="true" />
              <span>{t('cameraNewPhotoBtn')}</span>
            </button>
          )}
          <button
            type="button"
            data-testid="camera-close-btn"
            onClick={handleCloseModal}
            aria-label={t('commonClose')}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-white/15 bg-white/8 hover:bg-white/15 text-white active:scale-95 transition-transform cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* Stage: Starting camera */}
      {stage === 'starting' && (
        <div className="flex-1 flex flex-col items-center justify-center gap-3 px-6 text-center">
          <Loader2 className="w-8 h-8 text-[#38BDF8] animate-spin" aria-hidden="true" />
          <p className="text-sm font-medium text-white/85">{t('cameraStarting')}</p>
        </div>
      )}

      {/* Stage: Live Rear Camera Viewfinder */}
      {stage === 'camera' && (
        <div className="relative flex-1 overflow-hidden bg-black flex flex-col">
          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            className="absolute inset-0 w-full h-full object-cover"
          />

          {/* Subtle Page Frame Guide */}
          <div className="relative z-10 flex-1 min-h-0 flex flex-col items-center justify-center p-4 sm:p-8 px-safe pointer-events-none">
            <div className="w-full max-w-md aspect-[3/4] max-h-[54dvh] rounded-3xl border border-white/25 relative shadow-[0_0_0_9999px_rgba(14,17,23,0.42)]">
              <span className="absolute -top-0.5 -left-0.5 w-8 h-8 border-t-4 border-l-4 border-[#38BDF8] rounded-tl-3xl" />
              <span className="absolute -top-0.5 -right-0.5 w-8 h-8 border-t-4 border-r-4 border-[#38BDF8] rounded-tr-3xl" />
              <span className="absolute -bottom-0.5 -left-0.5 w-8 h-8 border-b-4 border-l-4 border-[#38BDF8] rounded-bl-3xl" />
              <span className="absolute -bottom-0.5 -right-0.5 w-8 h-8 border-b-4 border-r-4 border-[#38BDF8] rounded-br-3xl" />
            </div>
            <p className="mt-3 px-3.5 py-1.5 rounded-xl bg-black/65 backdrop-blur-md text-xs font-medium text-white/90 text-center">
              {t('cameraGuideHint')}
            </p>
          </div>

          {/* Bottom Capture Action */}
          <div className="relative z-10 px-6 px-safe pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3 flex items-center justify-center bg-gradient-to-t from-[#0E1117] via-[#0E1117]/80 to-transparent">
            <button
              type="button"
              data-testid="camera-capture-btn"
              onClick={() => void handleCaptureAndRead()}
              className="inline-flex items-center justify-center gap-2.5 min-h-[54px] px-8 rounded-2xl rv-brand-cta text-sm font-bold shadow-xl active:scale-95 transition-transform cursor-pointer"
            >
              <Camera className="w-5 h-5" aria-hidden="true" />
              <span>{t('cameraCaptureBtn')}</span>
            </button>
          </div>
        </div>
      )}

      {/* Stage: Local In-Memory Processing */}
      {stage === 'processing' && (
        <div
          data-testid="camera-processing-state"
          className="flex-1 flex flex-col items-center justify-center gap-4 px-6 text-center"
        >
          <div className="w-16 h-16 rounded-3xl bg-[#0F766E]/25 border border-[#38BDF8]/35 flex items-center justify-center">
            <Loader2 className="w-8 h-8 text-[#38BDF8] animate-spin" aria-hidden="true" />
          </div>
          <p className="text-base font-semibold text-white">{t('cameraReadingImage')}</p>
        </div>
      )}

      {/* Stage: Camera Denied / Unavailable */}
      {stage === 'error' && (
        <div
          data-testid="camera-error-state"
          className="flex-1 flex flex-col items-center justify-center gap-4 px-6 text-center max-w-md mx-auto"
        >
          <div className="w-14 h-14 rounded-2xl bg-amber-500/15 border border-amber-400/30 text-amber-300 flex items-center justify-center">
            <AlertCircle className="w-7 h-7" aria-hidden="true" />
          </div>
          <div className="space-y-1.5">
            <h3 className="text-lg font-bold text-white">{t('cameraErrorTitle')}</h3>
            <p className="text-sm text-[#A7B1C4] leading-relaxed">
              {cameraError || t('cameraErrorDenied')}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
            <button
              type="button"
              data-testid="camera-retry-btn"
              onClick={() => void startCamera()}
              className="inline-flex items-center gap-2 min-h-[46px] px-5 rounded-2xl rv-brand-cta text-sm font-semibold active:scale-95 transition-transform cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" aria-hidden="true" />
              <span>{t('cameraErrorRetry')}</span>
            </button>
            <button
              type="button"
              onClick={handleCloseModal}
              className="min-h-[46px] px-5 rounded-2xl border border-white/15 bg-white/8 hover:bg-white/15 text-sm font-semibold text-white active:scale-95 transition-transform cursor-pointer"
            >
              {t('commonClose')}
            </button>
          </div>
        </div>
      )}

      {/* Stage: No Readable Text Found */}
      {stage === 'no-text' && (
        <div
          data-testid="camera-no-text-state"
          className="flex-1 flex flex-col items-center justify-center gap-4 px-6 text-center max-w-md mx-auto"
        >
          <div className="w-14 h-14 rounded-2xl bg-[#0F766E]/25 border border-[#38BDF8]/30 text-[#38BDF8] flex items-center justify-center">
            <Camera className="w-7 h-7" aria-hidden="true" />
          </div>
          <div className="space-y-1.5">
            <h3 className="text-lg font-bold text-white">{t('cameraNoTextTitle')}</h3>
            <p className="text-sm text-[#A7B1C4] leading-relaxed">{t('cameraNoTextDesc')}</p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
            <button
              type="button"
              data-testid="camera-retake-btn"
              onClick={handleNewPhoto}
              className="inline-flex items-center gap-2 min-h-[46px] px-5 rounded-2xl rv-brand-cta text-sm font-semibold active:scale-95 transition-transform cursor-pointer"
            >
              <Camera className="w-4 h-4" aria-hidden="true" />
              <span>{t('cameraRetakeBtn')}</span>
            </button>
            <button
              type="button"
              onClick={handleCloseModal}
              className="min-h-[46px] px-5 rounded-2xl border border-white/15 bg-white/8 hover:bg-white/15 text-sm font-semibold text-white active:scale-95 transition-transform cursor-pointer"
            >
              {t('commonClose')}
            </button>
          </div>
        </div>
      )}

      {/* Stage: Volatile Narration & Text Reading Screen */}
      {stage === 'reading' && (
        <>
          {/* Original / Translated Toggle Bar */}
          <div className="shrink-0 px-4 py-2.5 bg-[#141923] border-b border-white/10">
            <div className="max-w-3xl mx-auto flex flex-wrap items-center justify-between gap-2.5">
              <div
                role="tablist"
                aria-label={t('readerTranslate')}
                className="inline-flex items-center p-1 rounded-2xl bg-[#0E1117] border border-white/10"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={textMode === 'original'}
                  data-testid="camera-mode-original"
                  onClick={() => handleSelectTextMode('original')}
                  className={`min-h-[36px] px-3.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                    textMode === 'original'
                      ? 'bg-[#0F766E] text-white'
                      : 'text-[#A7B1C4] hover:text-white'
                  }`}
                >
                  {t('cameraModeOriginal')} ({getLanguageShortLabel(detectedLang)})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={textMode === 'translated'}
                  data-testid="camera-mode-translated"
                  onClick={() => handleSelectTextMode('translated')}
                  className={`inline-flex items-center gap-1.5 min-h-[36px] px-3.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                    textMode === 'translated'
                      ? 'bg-[#0F766E] text-white'
                      : 'text-[#A7B1C4] hover:text-white'
                  }`}
                >
                  <Languages className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {t('cameraModeTranslated')} ({getLanguageShortLabel(targetTranslationLang)})
                  </span>
                </button>
              </div>

              <span className="text-xs text-[#A7B1C4] tabular-nums">
                {t('cameraSentenceCounter', {
                  current: Math.min(tts.currentSentenceIndex + 1, sentences.length),
                  total: sentences.length,
                })}
              </span>
            </div>

            {translating && (
              <div className="max-w-3xl mx-auto mt-2 px-3 py-1.5 rounded-xl bg-[#0F766E]/20 border border-[#38BDF8]/25 text-xs text-[#38BDF8] flex items-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
                <span>{t('cameraTranslatingNotice')}</span>
              </div>
            )}

            {translationNeedsEngine && textMode === 'translated' && (
              <div className="max-w-3xl mx-auto mt-2 p-3 rounded-2xl bg-[#1A2232] border border-[#38BDF8]/30 flex flex-wrap items-center justify-between gap-2.5 text-xs">
                <span className="text-[#E2E8F0] leading-snug">
                  {t('cameraTranslateNeedsEngine')}
                </span>
                <button
                  type="button"
                  onClick={handleEnableQuickTranslateAndRetry}
                  className="min-h-[36px] px-3.5 rounded-xl rv-brand-cta text-xs font-semibold cursor-pointer active:scale-95 transition-transform"
                >
                  {t('cameraEnableQuickTranslate')}
                </button>
              </div>
            )}
          </div>

          {/* Clickable Volatile Sentences List */}
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] sm:px-6 py-5">
            <div className="max-w-3xl mx-auto space-y-2.5">
              {sentences.map((item) => {
                const isActive = tts.currentSentenceIndex === item.sentenceIndexInPage;
                const displayText =
                  textMode === 'translated'
                    ? translatedMap[item.sentenceIndexInPage] ?? item.text
                    : item.text;
                return (
                  <button
                    key={item.id}
                    ref={isActive ? activeSentenceElRef : null}
                    type="button"
                    onClick={() => tts.jumpToSentence(item.sentenceIndexInPage, true)}
                    className={`w-full text-left px-4 py-3 rounded-2xl border transition-colors leading-relaxed text-base sm:text-lg cursor-pointer ${
                      isActive
                        ? 'bg-[#0F766E]/25 border-[#38BDF8]/55 text-white shadow-md'
                        : 'bg-white/[0.03] border-white/8 text-[#E2E8F0] hover:bg-white/[0.07]'
                    }`}
                  >
                    {displayText}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Bottom Volatile Narration Controls (Device / Piper / Kokoro Plus + Live Speed + Synced Sleep Timer) */}
          <footer className="shrink-0 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] py-3 pb-safe-bar bg-[#141923]/95 backdrop-blur-xl border-t border-white/10">
            <div className="max-w-3xl mx-auto flex items-center justify-between gap-2">
              <div className="hidden sm:flex flex-col min-w-0 max-w-[200px]">
                <span className="text-xs font-semibold text-white truncate">
                  {tts.activeVoiceShortLabel}
                </span>
                <span className="text-[11px] text-[#A7B1C4] truncate">
                  {tts.isPlaying ? t('playerListening') : t('playerPaused')}
                </span>
              </div>

              <div className="flex items-center justify-center gap-1.5 flex-1 sm:flex-initial">
                <button
                  type="button"
                  onClick={tts.previousSentence}
                  aria-label="Previous sentence"
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full bg-white/8 border border-white/12 text-white hover:bg-white/15 active:scale-95 transition-transform cursor-pointer"
                >
                  <SkipBack className="w-4 h-4" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  data-testid="camera-play-pause-btn"
                  onClick={tts.togglePlayPause}
                  className="inline-flex items-center justify-center gap-2 min-h-[48px] px-6 rounded-full rv-brand-cta text-sm font-bold shadow-lg active:scale-95 transition-transform cursor-pointer"
                >
                  {tts.isBuffering ? (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  ) : tts.isPlaying ? (
                    <Pause className="w-4 h-4 fill-current" aria-hidden="true" />
                  ) : (
                    <Play className="w-4 h-4 fill-current translate-x-[1px]" aria-hidden="true" />
                  )}
                  <span>{tts.isPlaying ? t('cameraPause') : t('cameraPlay')}</span>
                </button>

                <button
                  type="button"
                  onClick={tts.nextSentence}
                  aria-label="Next sentence"
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full bg-white/8 border border-white/12 text-white hover:bg-white/15 active:scale-95 transition-transform cursor-pointer"
                >
                  <SkipForward className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={cycleSpeed}
                  className="inline-flex items-center gap-1 min-h-[44px] px-3 rounded-full bg-white/8 border border-white/12 text-xs font-semibold tabular-nums text-white hover:bg-white/15 active:scale-95 transition-transform cursor-pointer"
                >
                  <Gauge className="w-3.5 h-3.5 text-[#38BDF8]" aria-hidden="true" />
                  <span>{formatRate(tts.rate)}</span>
                </button>

                {sleepBadgeLabel && (
                  <span
                    data-testid="camera-sleep-timer-badge"
                    className="inline-flex items-center gap-1 min-h-[44px] px-3 rounded-full bg-[#0F766E]/30 border border-[#38BDF8]/40 text-xs font-semibold tabular-nums text-[#38BDF8]"
                  >
                    <Timer className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{sleepBadgeLabel}</span>
                  </span>
                )}
              </div>
            </div>
          </footer>
        </>
      )}
    </div>,
    document.body
  );
}
