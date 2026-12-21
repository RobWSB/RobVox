import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createSilentWavBlob } from '../utils/wavGenerator';
import {
  chunkLongSentence,
  estimateRemainingSeconds,
  type NarrationSentence,
} from '../utils/sentenceSplitter';
import {
  clearMediaSessionHandlers,
  registerMediaSessionHandlers,
  updateMediaSessionMetadata,
  updateMediaSessionPlaybackState,
} from '../services/mediaSession';
import { backgroundAudioSession } from '../services/backgroundAudioSession';
import { buildSegmentId, splitSegmentForDeviceSpeech } from '../services/textSegmenter';
import {
  handleWakeLockVisibilityChange,
  isWakeLockSupported,
  setWakeLockSource,
} from '../services/wakeLock';
import {
  VoicePackDownloadError,
  cancelOfficialVoicePackDownload,
  getInstalledOfficialVoicePacks,
  installOfficialVoicePack,
  removeOfficialVoicePack,
  verifyVoicePackBytesIntegrity,
} from '../services/voicePackManager';
import {
  cancelPendingWorkerSynthesis,
  disposeOfflineTtsWorker,
  prewarmOfflineVoiceWorker,
  synthesizeSentenceInWorker,
} from '../services/offlineTtsClient';
import { useAppInstall } from './AppInstallContext';
import { useTranslation, type TranslationStatus } from './TranslationContext';
import { getLanguageBcp47 } from '../utils/languageDetector';
import {
  isAndroidTtsAvailable,
  loadUnifiedDeviceVoicesSync,
  openAndroidTtsSettings,
  speakViaAndroidTts,
  stopUnifiedDeviceSpeech,
} from '../services/unifiedTts';
import {
  pickBestUnifiedDeviceVoice,
  type UnifiedDeviceVoice,
} from '../utils/unifiedTtsHelpers';
import {
  DEFAULT_SAFE_TTS_SLICE_MAX,
  sanitizeForSpeech,
} from '../tts/sentenceSlicer';
import {
  TtsChainedQueueController,
  enumerateAndroidVoicesWithRetry,
} from '../tts/ttsQueueController';
import { getCrossPageLookaheadIndices } from '../utils/bookPageTurn';
import { recordRobvoxLastError } from '../utils/supportDiagnostics';
import {
  computeOfflineAudioPrefetchPlan,
  getOfflineVoicePackById,
  normalizeDownloadableVoiceId,
  registerDynamicOfflineVoices,
  resolveEffectiveVoiceSelection,
  resolveFallbackVoiceAfterError,
  resolveOfflineVoiceSpec,
  resolveStrictVoicePlaybackRoute,
  type DownloadableVoiceId,
  type OfflineVoicePackId,
  type OfflineVoiceSpec,
  type VoiceFailureStage,
  type VoiceTierId,
} from '../utils/offlineVoicePacks';
import {
  DEFAULT_HF_VOICE_REPO,
  fetchHuggingFaceOnnxVoiceCatalog,
  getCuratedFallbackHfOnnxVoices,
  loadCachedHfVoiceCatalog,
  loadSavedHfVoiceRepo,
  parseHuggingFaceRepoInput,
  resolveActiveHfVoiceRepoTarget,
  saveHfVoiceRepo,
} from '../utils/hfVoiceCatalog';
import {
  getSleepTimerInitialSeconds,
  parseSleepTimerMode,
  resolveSleepTimerAfterSentence,
} from '../utils/sleepTimer';
import {
  computeNaturalPauseAfterSentence,
  normalizeTextForTts,
  type CitationReadingMode,
} from '../utils/textNormalizer';
import { buildAudioCacheKey, ttsAudioCache } from '../utils/audioCache';
import { silentVoicePackManager } from '../services/tts/voicePackManager';
import type { VoicePackSyncSnapshot } from '../services/tts/types';
import type {
  ActiveTtsEngine,
  BookRecord,
  LanguageCode,
  NarrationLanguageMode,
  SleepTimerMode,
  TtsEnginePreference,
  UserPreferences,
  VoicePackRecord,
} from '../types/robvox';

export interface ActiveNarrationSession {
  book: BookRecord;
  pdfHash: string;
  documentLanguage: LanguageCode;
  dubbedTargetLanguage?: LanguageCode;
  volatile?: boolean;
  currentPage: number;
  totalPages: number;
  sentences: NarrationSentence[];
  nextPageSentences?: NarrationSentence[];
  onRequestPageTurn: (nextPage: number, source?: 'tts-auto') => void;
  onPersistPosition: (page: number, sentenceIndex: number) => void;
  onDubbedSentenceReady?: (sentenceIndex: number, translatedText: string, pageNumber?: number) => void;
}

export type DubbingActionNeeded = 'needs-engine' | 'error' | null;

interface DubbedResolution {
  text: string;
  translated: boolean;
  status: TranslationStatus;
  errorReason?: string;
}

interface TTSContextValue {
  // Engine & voice state
  activeEngine: ActiveTtsEngine;
  activeVoiceTier: VoiceTierId;
  activeVoiceSpec: OfflineVoiceSpec | null;
  activeVoiceLabel: string;
  activeVoiceShortLabel: string;
  enginePreference: TtsEnginePreference;
  webSpeechVoices: UnifiedDeviceVoice[];
  selectedWebSpeechVoiceURI: string;
  installedVoicePacks: VoicePackRecord[];
  activeNeuralVoiceId: string;
  installingVoiceId: DownloadableVoiceId | null;
  installProgress: number;
  installDownloadedBytes: number;
  installTotalBytes: number;
  installStatusLabel: string;
  voicePackError: {
    packId: DownloadableVoiceId;
    userMessage: string;
    technicalDetails: string;
    httpStatus?: number;
    stage?: VoiceFailureStage;
    url?: string;
  } | null;
  clearVoicePackError: () => void;
  cancelVoicePackDownload: (packId: OfflineVoicePackId) => void;
  refreshInstalledVoicePacks: () => Promise<void>;
  testingVoiceTargetId: string | null;

  // Playback state
  isPlaying: boolean;
  isBuffering: boolean;
  isTranslatingCurrent: boolean;
  isTestingVoice: boolean;
  bufferedAheadCount: number;
  currentSentenceIndex: number;
  activeSegmentId: string | null;
  totalSentencesInPage: number;
  rate: number;
  sleepTimerMode: SleepTimerMode;
  sleepTimerRemainingSec: number | null;
  remainingPageSeconds: number;
  statusNotice: string | null;
  offlineContinuityTag: string | null;
  dubbingActionNeeded: DubbingActionNeeded;
  wakeLockSupported: boolean;
  wakeLockActive: boolean;

  // Session binding from Reader
  bindSession: (session: ActiveNarrationSession | null) => void;

  // Controls
  play: (startFromIndex?: number) => void;
  pause: () => void;
  togglePlayPause: () => void;
  stop: () => void;
  nextSentence: () => void;
  previousSentence: () => void;
  jumpToSentence: (index: number, autoPlay?: boolean) => void;
  setRate: (rate: number) => void;
  setEnginePreference: (pref: TtsEnginePreference) => void;
  selectWebSpeechVoice: (voiceURI: string) => void;
  selectNeuralVoice: (voiceId: string) => void;
  selectDeviceVoice: () => void;
  selectOfflineVoice: (voiceId: string) => void;
  setSleepTimer: (mode: SleepTimerMode) => void;
  clearStatusNotice: () => void;
  testVoice: (overrideTargetId?: 'device' | string) => Promise<void>;

  // Multi-language & Dubbed pt-BR narration
  narrationLanguageMode: NarrationLanguageMode;
  documentLanguage: LanguageCode;
  dubbingBufferedCount: number;
  setNarrationLanguageMode: (mode: NarrationLanguageMode) => void;
  speakSnippet: (text: string, langCode?: LanguageCode) => void;

  // Persistent Mini-Player session identity (preserved when returning to Shelf)
  sessionBook: BookRecord | null;
  sessionPage: number;
  sessionTotalPages: number;
  hasMiniPlayerSession: boolean;
  clearSession: () => void;

  // Offline voice pack management & dynamic Hugging Face ONNX catalog
  installVoicePack: (packId: OfflineVoicePackId) => Promise<void>;
  removeVoicePack: (packId: OfflineVoicePackId) => Promise<void>;
  hfVoiceCatalog: OfflineVoiceSpec[];
  hfCatalogStatus: 'idle' | 'loading' | 'ready' | 'fallback' | 'error';
  hfCatalogSource: 'huggingface-live' | 'cache' | 'curated-fallback' | null;
  hfCatalogRepo: string;
  hfCatalogNotice: string | null;
  hfCatalogError: string | null;
  refreshHfVoiceCatalog: (options?: { forceRefresh?: boolean; repoInput?: string | null }) => Promise<void>;
  setHfCatalogRepo: (repoInput: string) => Promise<boolean>;
  resetHfCatalogRepoToDefault: () => Promise<void>;

  // v2.0 Zero-Lag Pre-warming & Android TTS Diagnostics
  missingLocalPtBrAndroidVoice: boolean;
  openNativeTtsSettings: () => boolean;
  prewarmEngine: () => void;

  // Hybrid Scientific Normalizer, Boundary Sync & Silent Background Voice Sync
  activeBoundaryCharIndex: number | null;
  scientificNormalizerEnabled: boolean;
  citationMode: CitationReadingMode;
  naturalPausesEnabled: boolean;
  silentSyncState: VoicePackSyncSnapshot;
  setScientificNormalizerEnabled: (enabled: boolean) => void;
  setCitationMode: (mode: CitationReadingMode) => void;
  setNaturalPausesEnabled: (enabled: boolean) => void;
  triggerSilentVoiceSync: (wifiOnly?: boolean) => Promise<boolean>;
  dismissSilentSyncNotice: () => void;
}

const TTSContext = createContext<TTSContextValue | null>(null);

interface TTSProviderProps {
  preferences: UserPreferences;
  onUpdatePreferences: (patch: Partial<UserPreferences>) => void;
  onStorageChanged: () => void;
  children: ReactNode;
}

const PREBUFFER_LOOKAHEAD = 2; // Pre-synthesize 1-2 sentences ahead in background worker
const DUBBING_LOOKAHEAD = 3; // Pre-translate next 2-3 sentences in background
const CHROME_CANCEL_DELAY_MS = 50; // Prevents Chrome Android silent drop after speechSynthesis.cancel()
const SAFE_SPEECH_CHUNK_CHARS = 180;

export function TTSProvider({
  preferences,
  onUpdatePreferences,
  onStorageChanged,
  children,
}: TTSProviderProps) {
  const translation = useTranslation();
  const {
    activePlan,
    isOnline,
    piperVoiceAccess,
    plusVoiceAccess,
    openPlusLimitModal,
    consumeFreeNarrationPage,
    hasReachedFreeNarrationLimitNext,
    consumeOfflineNarrationPage,
  } = useAppInstall();

  // Persistent HTML5 <audio> element kept alive across the entire session
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const keepAliveUrlRef = useRef<string | null>(null);

  // Lookahead synthesis buffer (keyed by `${voiceId}:${pdfHash}:${page}:${sentenceIndex}`)
  const sentenceBufferRef = useRef<Map<string, Promise<{ blobUrl: string; blob: Blob }>>>(
    new Map()
  );
  const bufferUrlsRef = useRef<Map<string, string>>(new Map());

  // Dubbing pre-translation lookahead queues (current page + cross-page cache for instant page turns)
  const dubbedQueueRef = useRef<Map<number, Promise<DubbedResolution>>>(new Map());
  const crossPageDubbedRef = useRef<Map<string, Promise<DubbedResolution>>>(new Map());

  // Playback session refs (`playGenRef` + monotonic `utteranceIdRef` discard stale worker audio)
  const sessionRef = useRef<ActiveNarrationSession | null>(null);
  const playGenRef = useRef(0);
  const utteranceIdRef = useRef(0);
  const isPlayingRef = useRef(false);
  const currentSentenceIndexRef = useRef(0);
  const pendingAutoContinuePageRef = useRef<number | null>(null);
  const initialSleepMode = parseSleepTimerMode(preferences.sleepTimerMode);
  const sleepTimerModeRef = useRef<SleepTimerMode>(initialSleepMode);
  const sleepTimerPendingStopRef = useRef(false);
  const rateRef = useRef(preferences.ttsRate);
  const activeEngineRef = useRef<ActiveTtsEngine>('web-speech');
  const activeVoiceSpecRef = useRef<OfflineVoiceSpec | null>(null);
  const installedPackIdsRef = useRef<string[]>([]);
  const enginePreferenceRef = useRef<TtsEnginePreference>(preferences.ttsEnginePreference);
  const preferredOfflineVoiceIdRef = useRef<string>(preferences.ttsNeuralVoiceId);
  const narrationLanguageModeRef = useRef<NarrationLanguageMode>(preferences.narrationLanguageMode);
  const speechDelayTimerRef = useRef<number | null>(null);
  const speechWatchdogTimerRef = useRef<number | null>(null);
  const naturalPauseTimerRef = useRef<number | null>(null);
  const scientificNormalizerRef = useRef<boolean>(preferences.ttsScientificNormalizerEnabled !== false);
  const citationModeRef = useRef<CitationReadingMode>(preferences.ttsCitationMode ?? 'omit');
  const naturalPausesEnabledRef = useRef<boolean>(preferences.ttsNaturalPausesEnabled !== false);
  // Hold strong ref to active SpeechSynthesisUtterance to prevent Chrome/Android GC dropping onend
  const activeUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  // v2.0 Ref-isolated chained TTS queue controller (immune to React re-renders and auto-scroll)
  const queueControllerRef = useRef<TtsChainedQueueController>(new TtsChainedQueueController());
  const processQueueRef = useRef<boolean>(false);
  const prewarmedRef = useRef(false);

  // UI React states
  const [activeBoundaryCharIndex, setActiveBoundaryCharIndex] = useState<number | null>(null);
  const [silentSyncState, setSilentSyncState] = useState<VoicePackSyncSnapshot>(() =>
    silentVoicePackManager.getSnapshot()
  );
  const [webSpeechVoices, setWebSpeechVoices] = useState<UnifiedDeviceVoice[]>([]);
  const [missingLocalPtBrAndroidVoice, setMissingLocalPtBrAndroidVoice] = useState(false);
  const [installedVoicePacks, setInstalledVoicePacks] = useState<VoicePackRecord[]>([]);
  const [installingVoiceId, setInstallingVoiceId] = useState<DownloadableVoiceId | null>(null);
  const [installProgress, setInstallProgress] = useState(0);
  const [installDownloadedBytes, setInstallDownloadedBytes] = useState(0);
  const [installTotalBytes, setInstallTotalBytes] = useState(0);
  const [installStatusLabel, setInstallStatusLabel] = useState('');
  const [voicePackError, setVoicePackError] = useState<{
    packId: DownloadableVoiceId;
    userMessage: string;
    technicalDetails: string;
    httpStatus?: number;
    stage?: VoiceFailureStage;
    url?: string;
  } | null>(null);
  const [testingVoiceTargetId, setTestingVoiceTargetId] = useState<string | null>(null);
  const initialHfTarget = useMemo(
    () => resolveActiveHfVoiceRepoTarget({ savedRepoOverride: loadSavedHfVoiceRepo() }),
    []
  );
  const [hfCatalogRepo, setHfCatalogRepoState] = useState<string>(initialHfTarget.repoId);
  const [hfVoiceCatalog, setHfVoiceCatalog] = useState<OfflineVoiceSpec[]>(() => {
    const cached = loadCachedHfVoiceCatalog(initialHfTarget.repoId);
    const initialList = cached?.voices ?? (initialHfTarget.isOfficialPiperRepo ? getCuratedFallbackHfOnnxVoices() : []);
    if (initialList.length > 0) {
      registerDynamicOfflineVoices(initialList);
    }
    return initialList;
  });
  const [hfCatalogStatus, setHfCatalogStatus] = useState<'idle' | 'loading' | 'ready' | 'fallback' | 'error'>('idle');
  const [hfCatalogSource, setHfCatalogSource] = useState<'huggingface-live' | 'cache' | 'curated-fallback' | null>(null);
  const [hfCatalogNotice, setHfCatalogNotice] = useState<string | null>(null);
  const [hfCatalogError, setHfCatalogError] = useState<string | null>(null);
  const [catalogRevision, setCatalogRevision] = useState(0);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [isTranslatingCurrent, setIsTranslatingCurrent] = useState(false);
  const [isTestingVoice, setIsTestingVoice] = useState(false);
  const [bufferedAheadCount, setBufferedAheadCount] = useState(0);
  const [dubbingBufferedCount, setDubbingBufferedCount] = useState(0);
  const [documentLanguage, setDocumentLanguage] = useState<LanguageCode>('pt-BR');
  const [currentSentenceIndex, setCurrentSentenceIndex] = useState(0);
  const [activeSegmentId, setActiveSegmentId] = useState<string | null>(null);
  const [sessionSentences, setSessionSentences] = useState<NarrationSentence[]>([]);
  const [sleepTimerMode, setSleepTimerModeState] = useState<SleepTimerMode>(initialSleepMode);
  const [sleepTimerRemainingSec, setSleepTimerRemainingSec] = useState<number | null>(() =>
    getSleepTimerInitialSeconds(initialSleepMode)
  );
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [offlineContinuityTag, setOfflineContinuityTag] = useState<string | null>(null);
  const [dubbingActionNeeded, setDubbingActionNeeded] = useState<DubbingActionNeeded>(null);
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [sessionBook, setSessionBook] = useState<BookRecord | null>(null);
  const [sessionPage, setSessionPage] = useState(1);
  const [sessionTotalPages, setSessionTotalPages] = useState(1);
  const [hasMiniPlayerSession, setHasMiniPlayerSession] = useState(false);

  const wakeLockSupported = useMemo(() => isWakeLockSupported(), []);

  const installedPackIds = useMemo(
    () => installedVoicePacks.map((p) => p.id),
    [installedVoicePacks]
  );

  // Resolve effective voice tier respecting 3-plan entitlements (Free: Device only; Basic: +Piper; Plus: +Kokoro)
  const effectiveVoice = useMemo(
    () =>
      resolveEffectiveVoiceSelection({
        enginePreference: piperVoiceAccess.allowed ? preferences.ttsEnginePreference : 'web-speech',
        preferredOfflineVoiceId: preferences.ttsNeuralVoiceId,
        installedPackIds: piperVoiceAccess.allowed ? installedPackIds : [],
        allowPlusVoices: plusVoiceAccess.allowed,
      }),
    [
      catalogRevision,
      installedPackIds,
      piperVoiceAccess.allowed,
      plusVoiceAccess.allowed,
      preferences.ttsEnginePreference,
      preferences.ttsNeuralVoiceId,
    ]
  );

  const activeEngine: ActiveTtsEngine =
    effectiveVoice.tier === 'device' ? 'web-speech' : 'neural-offline';

  useEffect(() => {
    activeEngineRef.current = activeEngine;
    activeVoiceSpecRef.current = effectiveVoice.activeVoice;
    installedPackIdsRef.current = installedPackIds;
    enginePreferenceRef.current = preferences.ttsEnginePreference;
    preferredOfflineVoiceIdRef.current = preferences.ttsNeuralVoiceId;
  }, [
    activeEngine,
    effectiveVoice.activeVoice,
    installedPackIds,
    preferences.ttsEnginePreference,
    preferences.ttsNeuralVoiceId,
  ]);

  useEffect(() => {
    rateRef.current = preferences.ttsRate;
  }, [preferences.ttsRate]);

  useEffect(() => {
    sleepTimerModeRef.current = sleepTimerMode;
  }, [sleepTimerMode]);

  // Keep local Sleep Timer synced if loaded/updated from encrypted vault preferences
  useEffect(() => {
    const nextPref = parseSleepTimerMode(preferences.sleepTimerMode);
    if (nextPref !== sleepTimerModeRef.current) {
      sleepTimerModeRef.current = nextPref;
      sleepTimerPendingStopRef.current = false;
      setSleepTimerModeState(nextPref);
      setSleepTimerRemainingSec(getSleepTimerInitialSeconds(nextPref));
    }
  }, [preferences.sleepTimerMode]);

  useEffect(() => {
    narrationLanguageModeRef.current = preferences.narrationLanguageMode;
  }, [preferences.narrationLanguageMode]);

  useEffect(() => {
    scientificNormalizerRef.current = preferences.ttsScientificNormalizerEnabled !== false;
  }, [preferences.ttsScientificNormalizerEnabled]);

  useEffect(() => {
    citationModeRef.current = preferences.ttsCitationMode ?? 'omit';
  }, [preferences.ttsCitationMode]);

  useEffect(() => {
    naturalPausesEnabledRef.current = preferences.ttsNaturalPausesEnabled !== false;
  }, [preferences.ttsNaturalPausesEnabled]);

  // Create silent keep-alive WAV URL once for session
  useEffect(() => {
    const blob = createSilentWavBlob(2, 8000);
    const url = URL.createObjectURL(blob);
    keepAliveUrlRef.current = url;
    return () => {
      URL.revokeObjectURL(url);
      keepAliveUrlRef.current = null;
    };
  }, []);

  // Actively verify stored voice bytes (> 100 KB) on app open and on returning to the tab
  const refreshInstalledVoicePacks = useCallback(async () => {
    try {
      const verifiedPacks = await getInstalledOfficialVoicePacks();
      setInstalledVoicePacks(verifiedPacks);
      setCatalogRevision((prev) => prev + 1);
    } catch {
      // Ignore storage access errors
    }
  }, []);

  const refreshHfVoiceCatalog = useCallback(
    async (options?: { forceRefresh?: boolean; repoInput?: string | null }) => {
      setHfCatalogStatus('loading');
      setHfCatalogError(null);
      try {
        const res = await fetchHuggingFaceOnnxVoiceCatalog({
          forceRefresh: options?.forceRefresh,
          repoInput: options?.repoInput,
        });
        registerDynamicOfflineVoices(res.voices);
        setHfCatalogRepoState(res.repoId);
        setHfVoiceCatalog(res.voices);
        setHfCatalogSource(res.source);
        setHfCatalogNotice(res.warning ?? null);
        setHfCatalogStatus(res.source === 'curated-fallback' ? 'fallback' : 'ready');
        setCatalogRevision((prev) => prev + 1);
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Não foi possível buscar modelos ONNX neste repositório do Hugging Face.';
        setHfCatalogError(msg);
        setHfCatalogStatus('error');
      }
    },
    []
  );

  const setHfCatalogRepo = useCallback(
    async (repoInput: string): Promise<boolean> => {
      const parsed = parseHuggingFaceRepoInput(repoInput);
      if (!parsed) {
        setHfCatalogError(
          'Informe um repositório válido do Hugging Face (ex: rhasspy/piper-voices ou https://huggingface.co/usuario/repositorio).'
        );
        return false;
      }
      setHfCatalogError(null);
      setHfCatalogStatus('loading');
      try {
        const res = await fetchHuggingFaceOnnxVoiceCatalog({
          repoInput: parsed.repoId,
          forceRefresh: true,
        });
        saveHfVoiceRepo(parsed.repoId);
        registerDynamicOfflineVoices(res.voices);
        setHfCatalogRepoState(res.repoId);
        setHfVoiceCatalog(res.voices);
        setHfCatalogSource(res.source);
        setHfCatalogNotice(res.warning ?? null);
        setHfCatalogStatus(res.source === 'curated-fallback' ? 'fallback' : 'ready');
        setCatalogRevision((prev) => prev + 1);
        return true;
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Não foi possível listar modelos .onnx nesse repositório.';
        setHfCatalogError(msg);
        setHfCatalogStatus('error');
        return false;
      }
    },
    []
  );

  const resetHfCatalogRepoToDefault = useCallback(async () => {
    saveHfVoiceRepo(null);
    await refreshHfVoiceCatalog({ forceRefresh: true, repoInput: DEFAULT_HF_VOICE_REPO });
  }, [refreshHfVoiceCatalog]);

  useEffect(() => {
    void refreshInstalledVoicePacks();
    void refreshHfVoiceCatalog({ forceRefresh: false });
    const handleVisibilityRefresh = () => {
      if (document.visibilityState === 'visible') {
        void refreshInstalledVoicePacks();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityRefresh);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityRefresh);
    };
  }, [refreshHfVoiceCatalog, refreshInstalledVoicePacks]);

  // Subscribe to silent background neural voice pack sync & schedule Wi-Fi-preferred sync after boot
  useEffect(() => {
    const unsubscribe = silentVoicePackManager.subscribe((snap) => {
      setSilentSyncState(snap);
      if (snap.status === 'ready' && snap.notice) {
        void refreshInstalledVoicePacks();
        setStatusNotice(snap.notice);
      }
    });
    void silentVoicePackManager.refreshReadyStatus();
    return unsubscribe;
  }, [refreshInstalledVoicePacks]);

  useEffect(() => {
    if (!piperVoiceAccess.allowed || preferences.ttsSilentWifiSyncEnabled === false) {
      return;
    }
    return silentVoicePackManager.scheduleAfterStartup({
      delayMs: 5000,
      wifiOnly: true,
    });
  }, [piperVoiceAccess.allowed, preferences.ttsSilentWifiSyncEnabled]);

  // Load native AndroidTTS voices first when available, else Web Speech voices waiting on onvoiceschanged
  const webSpeechVoicesRef = useRef<UnifiedDeviceVoice[]>([]);

  const refreshSystemVoices = useCallback((): UnifiedDeviceVoice[] => {
    const loaded = loadUnifiedDeviceVoicesSync();
    if (loaded.length > 0) {
      webSpeechVoicesRef.current = loaded;
      setWebSpeechVoices(loaded);
      return loaded;
    }
    return webSpeechVoicesRef.current;
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const loadVoices = () => {
      refreshSystemVoices();
    };

    loadVoices();

    if (isAndroidTtsAvailable()) {
      let active = true;
      void enumerateAndroidVoicesWithRetry(loadUnifiedDeviceVoicesSync, {
        maxAttempts: 4,
        retryDelayMs: 220,
      }).then((res) => {
        if (!active) return;
        if (res.voices.length > 0) {
          webSpeechVoicesRef.current = res.voices;
          setWebSpeechVoices(res.voices);
        }
        setMissingLocalPtBrAndroidVoice(!res.hasLocalPtBr);
      });
      return () => {
        active = false;
      };
    }

    if (!('speechSynthesis' in window)) return;

    window.speechSynthesis.addEventListener?.('voiceschanged', loadVoices);
    const prevOnVoicesChanged = window.speechSynthesis.onvoiceschanged;
    window.speechSynthesis.onvoiceschanged = loadVoices;

    // Short polling fallback for browsers where voiceschanged may fire late
    let attempts = 0;
    const pollId = window.setInterval(() => {
      attempts += 1;
      const found = refreshSystemVoices();
      if (found.length > 0 || attempts >= 12) {
        window.clearInterval(pollId);
      }
    }, 150);

    return () => {
      window.clearInterval(pollId);
      window.speechSynthesis.removeEventListener?.('voiceschanged', loadVoices);
      if (window.speechSynthesis.onvoiceschanged === loadVoices) {
        window.speechSynthesis.onvoiceschanged = prevOnVoicesChanged ?? null;
      }
    };
  }, [refreshSystemVoices]);

  // Waits briefly for system voices if list is initially empty (never hangs)
  const ensureVoicesReady = useCallback(async (): Promise<UnifiedDeviceVoice[]> => {
    if (typeof window === 'undefined') return [];
    const immediate = refreshSystemVoices();
    if (isAndroidTtsAvailable()) {
      if (immediate.length > 0) {
        const hasPt = immediate.some(
          (v) => v.lang.toLowerCase().startsWith('pt') && v.localService !== false
        );
        setMissingLocalPtBrAndroidVoice(!hasPt);
        return immediate;
      }
      const retried = await enumerateAndroidVoicesWithRetry(loadUnifiedDeviceVoicesSync, {
        maxAttempts: 4,
        retryDelayMs: 180,
      });
      if (retried.voices.length > 0) {
        webSpeechVoicesRef.current = retried.voices;
        setWebSpeechVoices(retried.voices);
      }
      setMissingLocalPtBrAndroidVoice(!retried.hasLocalPtBr);
      return retried.voices;
    }
    if (immediate.length > 0) return immediate;
    if (!('speechSynthesis' in window)) return [];

    return new Promise<UnifiedDeviceVoice[]>((resolve) => {
      let done = false;
      let pollCount = 0;

      const finish = (list: UnifiedDeviceVoice[]) => {
        if (done) return;
        done = true;
        window.clearInterval(pollTimer);
        window.clearTimeout(maxTimer);
        window.speechSynthesis.removeEventListener?.('voiceschanged', onChanged);
        resolve(list);
      };

      const onChanged = () => {
        const list = refreshSystemVoices();
        if (list.length > 0) finish(list);
      };

      window.speechSynthesis.addEventListener?.('voiceschanged', onChanged);

      const pollTimer = window.setInterval(() => {
        pollCount += 1;
        const list = refreshSystemVoices();
        if (list.length > 0 || pollCount >= 6) {
          finish(list);
        }
      }, 75);

      const maxTimer = window.setTimeout(() => {
        finish(refreshSystemVoices());
      }, 500);
    });
  }, [refreshSystemVoices]);

  const selectedWebSpeechVoice = useMemo(() => {
    if (webSpeechVoices.length === 0) return null;
    return pickBestUnifiedDeviceVoice(
      webSpeechVoices,
      'pt-BR',
      preferences.ttsWebSpeechVoiceURI
    );
  }, [webSpeechVoices, preferences.ttsWebSpeechVoiceURI]);

  const selectedWebSpeechVoiceRef = useRef<UnifiedDeviceVoice | null>(null);
  useEffect(() => {
    selectedWebSpeechVoiceRef.current = selectedWebSpeechVoice;
  }, [selectedWebSpeechVoice]);

  const preferredWebSpeechURIRef = useRef<string>(preferences.ttsWebSpeechVoiceURI);
  useEffect(() => {
    preferredWebSpeechURIRef.current = preferences.ttsWebSpeechVoiceURI;
  }, [preferences.ttsWebSpeechVoiceURI]);

  const clearPendingSpeechDelay = useCallback(() => {
    if (speechDelayTimerRef.current !== null) {
      window.clearTimeout(speechDelayTimerRef.current);
      speechDelayTimerRef.current = null;
    }
    if (speechWatchdogTimerRef.current !== null) {
      window.clearTimeout(speechWatchdogTimerRef.current);
      speechWatchdogTimerRef.current = null;
    }
    if (naturalPauseTimerRef.current !== null) {
      window.clearTimeout(naturalPauseTimerRef.current);
      naturalPauseTimerRef.current = null;
    }
  }, []);

  /**
   * Normalizes text exclusively for TTS right before playback/synthesis,
   * preserving original visual document text completely untouched in the UI.
   */
  const formatTextForNaturalSpeech = useCallback(
    (rawText: string, langCode: LanguageCode = 'pt-BR'): string => {
      if (!rawText || !rawText.trim()) return '';
      if (!scientificNormalizerRef.current) return rawText;
      const bcp47 = getLanguageBcp47(langCode) || 'pt-BR';
      return normalizeTextForTts(rawText, {
        language: bcp47,
        citationMode: citationModeRef.current,
        expandStatistics: true,
        expandAbbreviations: true,
        expandScientificUnits: true,
        stripRoboticSymbols: true,
      });
    },
    []
  );

  // Clear offline WAV pre-buffer and dubbed translation lookahead queue safely
  const clearNeuralBuffer = useCallback((preserveBookHash?: string, preserveFromPage?: number) => {
    if (preserveBookHash && typeof preserveFromPage === 'number') {
      const keepPageToken = `:${preserveBookHash}:${preserveFromPage}:`;
      const keepNextToken = `:${preserveBookHash}:${preserveFromPage + 1}:`;

      for (const [key, url] of bufferUrlsRef.current.entries()) {
        if (!key.includes(keepPageToken) && !key.includes(keepNextToken)) {
          URL.revokeObjectURL(url);
          bufferUrlsRef.current.delete(key);
          sentenceBufferRef.current.delete(key);
        }
      }
      for (const key of sentenceBufferRef.current.keys()) {
        if (!key.includes(keepPageToken) && !key.includes(keepNextToken)) {
          sentenceBufferRef.current.delete(key);
        }
      }

      const keepCurrentPrefix = `${preserveBookHash}:${preserveFromPage}:`;
      const keepNextPrefix = `${preserveBookHash}:${preserveFromPage + 1}:`;
      for (const key of crossPageDubbedRef.current.keys()) {
        if (!key.startsWith(keepCurrentPrefix) && !key.startsWith(keepNextPrefix)) {
          crossPageDubbedRef.current.delete(key);
        }
      }
    } else {
      for (const url of bufferUrlsRef.current.values()) {
        URL.revokeObjectURL(url);
      }
      bufferUrlsRef.current.clear();
      sentenceBufferRef.current.clear();
      crossPageDubbedRef.current.clear();
    }

    dubbedQueueRef.current.clear();
    setBufferedAheadCount(bufferUrlsRef.current.size);
    setDubbingBufferedCount(crossPageDubbedRef.current.size);
  }, []);

  // Whenever translation readiness changes (e.g. user enables Quick Online or downloads a pack),
  // clear queued fallback items so dubbed mode immediately uses the newly available real engine!
  useEffect(() => {
    dubbedQueueRef.current.clear();
    crossPageDubbedRef.current.clear();
    setDubbingBufferedCount(0);
    if (
      translation.quickOnlineEnabled ||
      translation.installedPacks.length > 0 ||
      translation.level3Ready ||
      translation.nativeAvailability === 'available'
    ) {
      setDubbingActionNeeded(null);
    }
  }, [
    translation.installedPacks.length,
    translation.level3Ready,
    translation.nativeAvailability,
    translation.quickOnlineEnabled,
  ]);

  // Cleanup worker & object URLs on unmount
  useEffect(() => {
    return () => {
      clearPendingSpeechDelay();
      clearNeuralBuffer();
      disposeOfflineTtsWorker();
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      void setWakeLockSource('tts-playback', false);
    };
  }, [clearNeuralBuffer, clearPendingSpeechDelay]);

  // Synthesize or retrieve a single sentence WAV Blob from IndexedDB LRU audio cache or background Worker
  // Tagged with monotonic `utteranceId` so stale audio from superseded sentences is always discarded
  const fetchSentenceAudioUrl = useCallback(
    (
      bufferKey: string,
      sentenceText: string,
      voiceSpec: OfflineVoiceSpec,
      utteranceId: number
    ): Promise<{ blobUrl: string; blob: Blob }> => {
      const existing = sentenceBufferRef.current.get(bufferKey);
      if (existing) return existing;

      const normalizedSpoken = formatTextForNaturalSpeech(sentenceText, 'pt-BR') || sentenceText;
      const persistentKey = buildAudioCacheKey({
        voiceId: voiceSpec.id,
        spokenText: normalizedSpoken,
        rate: 1.0,
      });

      const promise = (async () => {
        // 1. Check bounded IndexedDB LRU audio cache for instant offline replay
        const cachedBlob = await ttsAudioCache.get(persistentKey).catch(() => null);
        if (cachedBlob) {
          const blobUrl = URL.createObjectURL(cachedBlob);
          bufferUrlsRef.current.set(bufferKey, blobUrl);
          setBufferedAheadCount(bufferUrlsRef.current.size);
          return { blobUrl, blob: cachedBlob };
        }

        const result = await synthesizeSentenceInWorker({
          engine: voiceSpec.engine,
          modelVoiceId: voiceSpec.modelVoiceId,
          modelUrl: voiceSpec.modelUrl,
          configUrl: voiceSpec.configUrl,
          text: normalizedSpoken,
          utteranceId,
          speed: 1.0,
        });

        // 2. Persist asynchronously into IndexedDB LRU audio cache
        void ttsAudioCache.set(persistentKey, voiceSpec.id, result.blob).catch(() => undefined);

        const blobUrl = URL.createObjectURL(result.blob);
        bufferUrlsRef.current.set(bufferKey, blobUrl);
        setBufferedAheadCount(bufferUrlsRef.current.size);
        return { blobUrl, blob: result.blob };
      })().catch((err) => {
        sentenceBufferRef.current.delete(bufferKey);
        throw err;
      });

      sentenceBufferRef.current.set(bufferKey, promise);
      return promise;
    },
    [formatTextForNaturalSpeech]
  );

  // Pre-translate a specific sentence on an upcoming page so page turns in Dubbed Mode are instantaneous
  const pretranslateNextPageSentence = useCallback(
    (nextPageNumber: number, sentenceIndex: number, text: string, session: ActiveNarrationSession) => {
      if (!text.trim() || session.documentLanguage === 'pt-BR') return;
      const cacheKey = `${session.pdfHash}:${nextPageNumber}:${sentenceIndex}`;
      if (crossPageDubbedRef.current.has(cacheKey)) return;

      const promise: Promise<DubbedResolution> = translation
        .translateSentence({
          pdfHash: session.pdfHash,
          pageNumber: nextPageNumber,
          text,
          sourceLang: session.documentLanguage,
          targetLang: 'pt-BR',
        })
        .then((res): DubbedResolution => {
          if (res.status === 'ok') {
            session.onDubbedSentenceReady?.(sentenceIndex, res.translatedText, nextPageNumber);
            setDubbingBufferedCount(dubbedQueueRef.current.size + crossPageDubbedRef.current.size);
            return {
              text: res.translatedText,
              translated: true,
              status: 'ok',
            };
          }
          crossPageDubbedRef.current.delete(cacheKey);
          return {
            text,
            translated: false,
            status: res.status,
            errorReason: res.errorReason,
          };
        })
        .catch((): DubbedResolution => {
          crossPageDubbedRef.current.delete(cacheKey);
          return {
            text,
            translated: false,
            status: 'error',
            errorReason: 'Não foi possível traduzir esta frase no momento.',
          };
        });

      crossPageDubbedRef.current.set(cacheKey, promise);
    },
    [translation]
  );

  // Resolve text to speak for a sentence (Original vs Dubbed pt-BR with real translation status)
  const resolveSpokenText = useCallback(
    async (
      index: number,
      session: ActiveNarrationSession,
      shouldDubToPtBr: boolean
    ): Promise<DubbedResolution> => {
      const dubbedTarget = session.dubbedTargetLanguage ?? 'pt-BR';
      const sentenceObj = session.sentences[index];
      const visualOriginalText = sentenceObj?.text ?? '';
      const spokenOriginalText = sentenceObj?.speechText ?? visualOriginalText;
      if (!shouldDubToPtBr || session.documentLanguage === dubbedTarget || !visualOriginalText) {
        return { text: spokenOriginalText, translated: false, status: 'ok' };
      }
      const originalText = visualOriginalText;

      const existing = dubbedQueueRef.current.get(index);
      if (existing) return existing;

      // Reuse pre-translated sentence from cross-page lookahead cache for zero-delay page transitions
      const crossKey = `${session.pdfHash}:${session.currentPage}:${index}`;
      const pretranslated = crossPageDubbedRef.current.get(crossKey);
      if (pretranslated) {
        dubbedQueueRef.current.set(index, pretranslated);
        return pretranslated;
      }

      const promise: Promise<DubbedResolution> = translation
        .translateSentence({
          pdfHash: session.pdfHash,
          pageNumber: session.currentPage,
          text: originalText,
          sourceLang: session.documentLanguage,
          targetLang: dubbedTarget,
          noPersist: Boolean(session.volatile),
        })
        .then((res): DubbedResolution => {
          if (res.status === 'ok') {
            session.onDubbedSentenceReady?.(index, res.translatedText, session.currentPage);
            setDubbingBufferedCount(dubbedQueueRef.current.size + crossPageDubbedRef.current.size);
            return {
              text: res.translatedText,
              translated: true,
              status: 'ok',
            };
          }
          // Do not cache failure/needs-engine in dubbedQueue so retry works immediately once enabled
          dubbedQueueRef.current.delete(index);
          return {
            text: originalText,
            translated: false,
            status: res.status,
            errorReason: res.errorReason,
          };
        })
        .catch((): DubbedResolution => {
          dubbedQueueRef.current.delete(index);
          return {
            text: originalText,
            translated: false,
            status: 'error',
            errorReason: 'Não foi possível traduzir esta frase no momento.',
          };
        });

      dubbedQueueRef.current.set(index, promise);
      return promise;
    },
    [translation]
  );

  // Pre-buffer next 1-2 sentences in background worker (including sentence 0 of NEXT page for instant book turns)
  const prebufferUpcoming = useCallback(
    (
      currentIdx: number,
      session: ActiveNarrationSession,
      voiceSpec: OfflineVoiceSpec | null,
      shouldDubToPtBr: boolean
    ) => {
      // Evict stale sentence audio buffers behind the playhead on the current page
      const currentPagePrefix = `${voiceSpec?.id ?? ''}:${session.pdfHash}:${session.currentPage}:`;
      for (const [key, url] of bufferUrlsRef.current.entries()) {
        if (key.startsWith(currentPagePrefix)) {
          const idxStr = key.slice(currentPagePrefix.length);
          const idxNum = Number.parseInt(idxStr, 10);
          if (Number.isFinite(idxNum) && idxNum < currentIdx - 1) {
            URL.revokeObjectURL(url);
            bufferUrlsRef.current.delete(key);
            sentenceBufferRef.current.delete(key);
          }
        }
      }
      for (const idx of dubbedQueueRef.current.keys()) {
        if (idx < currentIdx - 1) {
          dubbedQueueRef.current.delete(idx);
        }
      }

      const nextPageSentences = session.nextPageSentences ?? [];

      // Queue next 2-3 sentences ahead for continuous Dubbed pt-BR narration (within page + next page)
      if (
        shouldDubToPtBr &&
        session.documentLanguage !== 'pt-BR' &&
        translation.isPairReadyForTranslation(session.documentLanguage, 'pt-BR')
      ) {
        const maxDubIdx = Math.min(session.sentences.length - 1, currentIdx + DUBBING_LOOKAHEAD);
        for (let i = currentIdx + 1; i <= maxDubIdx; i += 1) {
          void resolveSpokenText(i, session, true);
        }

        if (nextPageSentences.length > 0 && session.currentPage < session.totalPages) {
          const nextIndices = getCrossPageLookaheadIndices(
            currentIdx,
            session.sentences.length,
            nextPageSentences.length,
            DUBBING_LOOKAHEAD
          );
          for (const nIdx of nextIndices) {
            const candidate = nextPageSentences[nIdx];
            if (candidate) {
              pretranslateNextPageSentence(session.currentPage + 1, nIdx, candidate.text, session);
            }
          }
        }
      }

      // Queue next 1-2 sentences of Piper/Kokoro WAV synthesis in the background worker
      if (voiceSpec) {
        const prefetchUtteranceId = utteranceIdRef.current;
        const plan = computeOfflineAudioPrefetchPlan({
          currentIndex: currentIdx,
          currentPageSentenceCount: session.sentences.length,
          nextPageSentenceCount:
            session.currentPage < session.totalPages ? nextPageSentences.length : 0,
          lookahead: PREBUFFER_LOOKAHEAD,
        });

        for (const i of plan.currentPageIndices) {
          const bufKey = `${voiceSpec.id}:${session.pdfHash}:${session.currentPage}:${i}`;
          void resolveSpokenText(i, session, shouldDubToPtBr).then((resolved) => {
            if (!resolved.text.trim()) return;
            return fetchSentenceAudioUrl(
              bufKey,
              resolved.text,
              voiceSpec,
              prefetchUtteranceId
            ).catch(() => {
              sentenceBufferRef.current.delete(bufKey);
            });
          });
        }

        if (plan.nextPageIndices.length > 0 && session.currentPage < session.totalPages) {
          const nextPageNum = session.currentPage + 1;
          for (const nIdx of plan.nextPageIndices) {
            const nextSentence = nextPageSentences[nIdx];
            if (!nextSentence) continue;
            const bufKey = `${voiceSpec.id}:${session.pdfHash}:${nextPageNum}:${nIdx}`;
            const crossKey = `${session.pdfHash}:${nextPageNum}:${nIdx}`;
            const pretranslated = shouldDubToPtBr ? crossPageDubbedRef.current.get(crossKey) : undefined;
            if (pretranslated) {
              void pretranslated.then((resolved) => {
                if (!resolved.text.trim()) return;
                return fetchSentenceAudioUrl(
                  bufKey,
                  resolved.text,
                  voiceSpec,
                  prefetchUtteranceId
                ).catch(() => {
                  sentenceBufferRef.current.delete(bufKey);
                });
              });
            } else if (!shouldDubToPtBr || session.documentLanguage === 'pt-BR') {
              void fetchSentenceAudioUrl(
                bufKey,
                nextSentence.speechText ?? nextSentence.text,
                voiceSpec,
                prefetchUtteranceId
              ).catch(() => {
                sentenceBufferRef.current.delete(bufKey);
              });
            }
          }
        }
      }
      setBufferedAheadCount(bufferUrlsRef.current.size);
    },
    [fetchSentenceAudioUrl, pretranslateNextPageSentence, resolveSpokenText, translation]
  );

  const stopKeepAliveAudio = useCallback(() => {
    backgroundAudioSession.stopKeepAlive();
    const audio = audioRef.current;
    if (!audio) return;
    audio.onended = null;
    audio.onerror = null;
    audio.pause();
  }, []);

  const startKeepAliveAudio = useCallback(() => {
    backgroundAudioSession.startKeepAlive();
    const audio = audioRef.current;
    const keepAliveUrl = keepAliveUrlRef.current;
    if (!audio || !keepAliveUrl) return;
    audio.onended = null;
    audio.onerror = null;
    if (audio.src !== keepAliveUrl) {
      audio.src = keepAliveUrl;
    }
    audio.loop = true;
    audio.playbackRate = 1;
    audio.volume = 0.01;
    void audio.play().catch(() => {
      // Autoplay restriction before gesture; ignored safely
    });
  }, []);

  const cancelSpeechOnly = useCallback(() => {
    processQueueRef.current = false;
    queueControllerRef.current.cancel();
    clearPendingSpeechDelay();
    stopUnifiedDeviceSpeech();
  }, [clearPendingSpeechDelay]);

  // Silent pre-warming when a PDF opens so Play starts immediately without Android TTS cold-start lag
  const openNativeTtsSettings = useCallback(() => openAndroidTtsSettings(), []);

  const prewarmEngine = useCallback(() => {
    if (typeof window === 'undefined') return;
    if (isAndroidTtsAvailable()) {
      try {
        window.AndroidTTS?.warmUp?.();
      } catch {
        // Ignore bridge warmup errors
      }
    }
    // Pre-warm active offline voice worker & weights silently when an installed offline pack is active
    if (effectiveVoice.tier !== 'device') {
      const activeSpec = effectiveVoice.activeVoice;
      prewarmOfflineVoiceWorker(
        effectiveVoice.tier === 'piper' ? 'piper' : 'kokoro',
        activeSpec?.engine === 'piper'
          ? {
              modelVoiceId: activeSpec.modelVoiceId,
              modelUrl: activeSpec.modelUrl,
              configUrl: activeSpec.configUrl,
            }
          : undefined
      );
    }
    if (!prewarmedRef.current) {
      prewarmedRef.current = true;
      void ensureVoicesReady();
    }
  }, [effectiveVoice.activeVoice, effectiveVoice.tier, ensureVoicesReady]);

  /**
   * Synchronously unlocks Chrome/Android speechSynthesis and persistent <audio>
   * INSIDE the user's click/tap event handler BEFORE any async translation await.
   */
  const unlockSpeechOnUserGesture = useCallback(
    (targetLangCode?: LanguageCode) => {
      startKeepAliveAudio();
      if (isAndroidTtsAvailable()) return;
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
      try {
        window.speechSynthesis.cancel();
        if (window.speechSynthesis.paused) {
          window.speechSynthesis.resume();
        }
        const silentPrimer = new SpeechSynthesisUtterance(' ');
        silentPrimer.volume = 0;
        silentPrimer.rate = 2;
        silentPrimer.lang = getLanguageBcp47(targetLangCode ?? 'pt-BR');
        window.speechSynthesis.speak(silentPrimer);
      } catch {
        // Ignore primer errors on restricted runtimes
      }
    },
    [startKeepAliveAudio]
  );

  const pauseInternal = useCallback(
    (notice?: string) => {
      playGenRef.current += 1;
      utteranceIdRef.current += 1;
      isPlayingRef.current = false;
      pendingAutoContinuePageRef.current = null;
      setIsPlaying(false);
      setIsBuffering(false);
      setIsTranslatingCurrent(false);
      cancelPendingWorkerSynthesis(utteranceIdRef.current);
      clearNeuralBuffer();
      cancelSpeechOnly();
      stopKeepAliveAudio();
      updateMediaSessionPlaybackState('paused');
      if (notice) {
        setStatusNotice(notice);
      }
    },
    [cancelSpeechOnly, clearNeuralBuffer, stopKeepAliveAudio]
  );

  // Speaks a single segment via native AndroidTTS first (listening to `android-tts-end` with safe <=280 char chained slicing),
  // or falls back to ref-isolated chained Web Speech on Desktop/Web.
  const speakChunksWithWebSpeech = useCallback(
    async (
      text: string,
      targetLang: LanguageCode,
      gen: number,
      onFirstChunkStart: () => void,
      onAllChunksFinished: () => void,
      onFatalError: (message: string) => void
    ) => {
      const targetBcp47 = getLanguageBcp47(targetLang) || 'pt-BR';

      // Primary path: Native Android device TTS with safe 250-280 char ref-isolated chained slices
      if (isAndroidTtsAvailable()) {
        const voices = await ensureVoicesReady();
        if (playGenRef.current !== gen || !isPlayingRef.current) return;

        const cleanText = sanitizeForSpeech(text);
        if (!cleanText) {
          onAllChunksFinished();
          return;
        }

        const queueStart = queueControllerRef.current.startParagraph(
          currentSentenceIndexRef.current,
          cleanText,
          DEFAULT_SAFE_TTS_SLICE_MAX
        );
        if (!queueStart.firstSlice) {
          onAllChunksFinished();
          return;
        }

        const matchedVoice = pickBestUnifiedDeviceVoice(
          voices,
          targetLang,
          targetLang === 'pt-BR' ? preferredWebSpeechURIRef.current : undefined
        );

        const queueSessionId = queueStart.sessionId;
        let startedNotified = false;
        processQueueRef.current = false;

        const dispatchAndroidSlice = (sliceText: string) => {
          if (playGenRef.current !== gen || !isPlayingRef.current) return;
          if (processQueueRef.current) return;
          processQueueRef.current = true;

          const cleanedSlice = sanitizeForSpeech(sliceText);
          if (!cleanedSlice) {
            processQueueRef.current = false;
            const step = queueControllerRef.current.advanceOnEnd(queueSessionId);
            if (!step.valid) return;
            if (step.paragraphCompleted || !step.nextSlice) {
              onAllChunksFinished();
            } else {
              dispatchAndroidSlice(step.nextSlice);
            }
            return;
          }

          speakViaAndroidTts({
            text: cleanedSlice,
            lang: targetBcp47 || 'pt-BR',
            rate: rateRef.current,
            pitch: 1.0,
            voiceName: matchedVoice?.name ?? '',
            onStart: () => {
              if (playGenRef.current !== gen || !isPlayingRef.current) return;
              if (!startedNotified) {
                startedNotified = true;
                onFirstChunkStart();
              }
            },
            onEnd: () => {
              processQueueRef.current = false;
              if (playGenRef.current !== gen || !isPlayingRef.current) return;
              const step = queueControllerRef.current.advanceOnEnd(queueSessionId);
              if (!step.valid) return;
              if (step.paragraphCompleted || !step.nextSlice) {
                onAllChunksFinished();
              } else {
                dispatchAndroidSlice(step.nextSlice);
              }
            },
            onError: (msg) => {
              processQueueRef.current = false;
              if (playGenRef.current !== gen || !isPlayingRef.current) return;
              queueControllerRef.current.cancel();
              onFatalError(msg);
            },
          });
        };

        dispatchAndroidSlice(queueStart.firstSlice);
        return;
      }

      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        onFatalError('A voz do aparelho não está disponível aqui. Baixe uma voz natural offline nos Ajustes.');
        return;
      }

      const voices = await ensureVoicesReady();
      if (playGenRef.current !== gen || !isPlayingRef.current) return;

      cancelSpeechOnly();

      const queueStart = queueControllerRef.current.startParagraph(
        currentSentenceIndexRef.current,
        sanitizeForSpeech(text),
        SAFE_SPEECH_CHUNK_CHARS
      );
      if (!queueStart.firstSlice) {
        onAllChunksFinished();
        return;
      }

      const matchedVoice = pickBestUnifiedDeviceVoice(
        voices,
        targetLang,
        targetLang === 'pt-BR' ? preferredWebSpeechURIRef.current : undefined
      );

      const queueSessionId = queueStart.sessionId;
      let startedNotified = false;
      processQueueRef.current = false;

      const speakSlice = (chunkText: string, forceSystemDefaultVoice = false) => {
        if (playGenRef.current !== gen || !isPlayingRef.current) return;
        if (processQueueRef.current) return;
        processQueueRef.current = true;

        const cleaned = sanitizeForSpeech(chunkText);
        if (!cleaned) {
          processQueueRef.current = false;
          const step = queueControllerRef.current.advanceOnEnd(queueSessionId);
          if (!step.valid) return;
          if (step.paragraphCompleted || !step.nextSlice) {
            activeUtteranceRef.current = null;
            onAllChunksFinished();
          } else {
            speakSlice(step.nextSlice, forceSystemDefaultVoice);
          }
          return;
        }

        const utterance = new SpeechSynthesisUtterance(cleaned);
        utterance.lang = targetBcp47;
        if (matchedVoice?.rawVoice && !forceSystemDefaultVoice) {
          utterance.voice = matchedVoice.rawVoice;
        }
        utterance.rate = rateRef.current;
        utterance.pitch = 1;
        activeUtteranceRef.current = utterance;

        let settled = false;
        const clearWatchdog = () => {
          if (speechWatchdogTimerRef.current !== null) {
            window.clearTimeout(speechWatchdogTimerRef.current);
            speechWatchdogTimerRef.current = null;
          }
        };

        const advanceQueue = () => {
          processQueueRef.current = false;
          if (playGenRef.current !== gen || !isPlayingRef.current) return;
          const step = queueControllerRef.current.advanceOnEnd(queueSessionId);
          if (!step.valid) return;
          if (step.paragraphCompleted || !step.nextSlice) {
            activeUtteranceRef.current = null;
            onAllChunksFinished();
          } else {
            speakSlice(step.nextSlice, forceSystemDefaultVoice);
          }
        };

        // Watchdog protects against Chrome Android silently dropping `onend` while screen is locked
        const estimatedMs = Math.max(
          9000,
          Math.round((cleaned.length * 110) / Math.max(0.75, rateRef.current)) + 6000
        );
        clearWatchdog();
        speechWatchdogTimerRef.current = window.setTimeout(() => {
          speechWatchdogTimerRef.current = null;
          if (settled || playGenRef.current !== gen || !isPlayingRef.current) return;
          if (!window.speechSynthesis.speaking) {
            settled = true;
            advanceQueue();
          }
        }, estimatedMs);

        utterance.onstart = () => {
          if (playGenRef.current !== gen || !isPlayingRef.current) return;
          setActiveBoundaryCharIndex(0);
          if (!startedNotified) {
            startedNotified = true;
            onFirstChunkStart();
          }
        };

        utterance.onboundary = (ev) => {
          if (playGenRef.current !== gen || !isPlayingRef.current) return;
          if (typeof ev.charIndex === 'number') {
            setActiveBoundaryCharIndex(ev.charIndex);
          }
        };

        utterance.onend = () => {
          if (settled) return;
          settled = true;
          clearWatchdog();
          if (activeUtteranceRef.current === utterance) {
            activeUtteranceRef.current = null;
          }
          advanceQueue();
        };

        utterance.onerror = (ev) => {
          if (settled) return;
          settled = true;
          processQueueRef.current = false;
          clearWatchdog();
          if (activeUtteranceRef.current === utterance) {
            activeUtteranceRef.current = null;
          }
          if (playGenRef.current !== gen || !isPlayingRef.current) return;
          if (ev.error === 'canceled' || ev.error === 'interrupted') return;
          if (matchedVoice && !forceSystemDefaultVoice && ev.error !== 'not-allowed') {
            clearPendingSpeechDelay();
            stopUnifiedDeviceSpeech();
            speechDelayTimerRef.current = window.setTimeout(() => {
              speechDelayTimerRef.current = null;
              speakSlice(cleaned, true);
            }, CHROME_CANCEL_DELAY_MS);
            return;
          }
          queueControllerRef.current.cancel();
          if (ev.error === 'not-allowed') {
            onFatalError('Toque novamente em Ouvir para liberar o som neste aparelho.');
            return;
          }
          onFatalError('Não foi possível narrar com a voz do aparelho. Toque em "Testar voz" nos ajustes.');
        };

        // Fluid 10ms cancel + speak dispatch to prevent dry pauses or browser queue lockups
        clearPendingSpeechDelay();
        speechDelayTimerRef.current = window.setTimeout(() => {
          speechDelayTimerRef.current = null;
          if (settled || playGenRef.current !== gen || !isPlayingRef.current) {
            processQueueRef.current = false;
            return;
          }
          try {
            window.speechSynthesis.cancel();
            if (window.speechSynthesis.paused) {
              window.speechSynthesis.resume();
            }
            window.speechSynthesis.speak(utterance);
          } catch {
            settled = true;
            processQueueRef.current = false;
            clearWatchdog();
            activeUtteranceRef.current = null;
            queueControllerRef.current.cancel();
            onFatalError('Não foi possível iniciar a voz do aparelho.');
          }
        }, 10);
      };

      speakSlice(queueStart.firstSlice, false);
    },
    [cancelSpeechOnly, clearPendingSpeechDelay, ensureVoicesReady]
  );

  // Core sentence playback dispatcher — strictly event-driven & integrated with 3-Plan quotas
  const speakSentenceAt = useCallback(
    async (index: number) => {
      const session = sessionRef.current;
      if (!session || session.sentences.length === 0) {
        pauseInternal('Esta página não possui texto disponível para narração.');
        return;
      }

      if (index < 0 || index >= session.sentences.length) {
        pauseInternal();
        return;
      }

      // 3-Plan Gate 1: Offline narration access
      if (!session.volatile && !isOnline) {
        if (activePlan === 'free') {
          pauseInternal('A narração sem internet está disponível nos planos Básico e Plus.');
          openPlusLimitModal('offline-narration');
          return;
        }
        if (activePlan === 'basic') {
          const offlineCheck = consumeOfflineNarrationPage(
            `${session.book.id}:p${session.currentPage}`
          );
          if (!offlineCheck.allowed) {
            pauseInternal(
              'Você atingiu o limite de 20 páginas narradas sem internet deste mês no plano Básico.'
            );
            openPlusLimitModal('offline-narration');
            return;
          }
        }
      }

      // 3-Plan Gate 2: Free plan 2-page narration tasting limit per PDF
      if (!session.volatile && activePlan === 'free') {
        const freeCheck = consumeFreeNarrationPage(session.book.id, session.currentPage);
        if (!freeCheck.allowed) {
          pauseInternal(
            'Amostra gratuita de 2 páginas concluída neste PDF. Conheça os planos Básico e Plus para narração contínua.'
          );
          openPlusLimitModal('narration-continuous');
          return;
        }
      }

      const gen = ++playGenRef.current;
      const utteranceId = ++utteranceIdRef.current;
      const segmentId = buildSegmentId(session.currentPage, index);

      // STRICT ENGINE PRIORITY (ENTREGA 1):
      // Free or explicit native device voice -> AndroidTTS / Web Speech.
      // Basic/Plus with downloadable voice (Faber, Dora, Alex) -> offlineTts.worker EXCLUSIVELY (block if bytes missing; NEVER fallback to native!).
      const routeDecision = resolveStrictVoicePlaybackRoute({
        activePlan,
        enginePreference: enginePreferenceRef.current,
        selectedOfflineVoiceId: preferredOfflineVoiceIdRef.current,
        verifiedInstalledVoiceIds: installedPackIdsRef.current,
        allowPlusVoices: plusVoiceAccess.allowed,
      });

      if (routeDecision.route === 'blocked-download-required') {
        pauseInternal(routeDecision.message);
        return;
      }

      currentSentenceIndexRef.current = index;
      setCurrentSentenceIndex(index);
      isPlayingRef.current = true;
      setIsPlaying(true);
      if (!session.volatile) {
        setHasMiniPlayerSession(true);
      }

      if (!session.volatile) {
        updateMediaSessionMetadata({
          title: session.book.title,
          currentPage: session.currentPage,
          totalPages: session.totalPages,
          coverDataUrl: session.book.coverDataUrl,
        });
      }
      updateMediaSessionPlaybackState('playing');

      const dubbedTarget = session.dubbedTargetLanguage ?? 'pt-BR';
      const shouldDubToPtBr =
        narrationLanguageModeRef.current === 'dubbed-pt-br' &&
        session.documentLanguage !== dubbedTarget &&
        activePlan !== 'free';

      const originalSpokenText =
        session.sentences[index].speechText ?? session.sentences[index].text;
      let textToSpeak = originalSpokenText;
      let effectiveSpeechLang: LanguageCode = session.documentLanguage;
      let needsDubbingEngine = false;

      if (shouldDubToPtBr) {
        if (translation.isPairReadyForTranslation(session.documentLanguage, dubbedTarget)) {
          prebufferUpcoming(
            index,
            session,
            routeDecision.route === 'offline-worker' ? routeDecision.voiceSpec : null,
            true
          );
        }

        setIsTranslatingCurrent(true);
        setIsBuffering(true);
        const resolved = await resolveSpokenText(index, session, true);
        if (playGenRef.current !== gen || !isPlayingRef.current) return;
        setIsTranslatingCurrent(false);
        setIsBuffering(false);

        if (resolved.status === 'ok' && resolved.translated) {
          textToSpeak = resolved.text;
          effectiveSpeechLang = dubbedTarget;
          setDubbingActionNeeded(null);
          setOfflineContinuityTag(null);
          setStatusNotice(null);
        } else if (resolved.status === 'offline') {
          // NEVER stall when offline: continue immediately in original language with discreet tag
          setOfflineContinuityTag('Sem internet • Narrando normalmente');
          setDubbingActionNeeded(null);
          textToSpeak = originalSpokenText;
          effectiveSpeechLang = session.documentLanguage;
        } else if (resolved.status === 'quota-reached') {
          setOfflineContinuityTag(null);
          setStatusNotice(
            resolved.errorReason ||
              'Limite mensal de 20 páginas traduzidas no plano Básico atingido. Continuando no idioma original.'
          );
          textToSpeak = originalSpokenText;
          effectiveSpeechLang = session.documentLanguage;
        } else if (resolved.status === 'needs-engine') {
          needsDubbingEngine = true;
          setDubbingActionNeeded('needs-engine');
          setStatusNotice(
            'Para dublar em Português, ative a Tradução automática nos Ajustes. Continuando no idioma original.'
          );
          textToSpeak = originalSpokenText;
          effectiveSpeechLang = session.documentLanguage;
        } else {
          setDubbingActionNeeded('error');
          setOfflineContinuityTag(isOnline ? null : 'Sem internet • Narrando normalmente');
          textToSpeak = originalSpokenText;
          effectiveSpeechLang = session.documentLanguage;
        }
      } else {
        setDubbingActionNeeded(null);
        setOfflineContinuityTag(isOnline ? null : 'Sem internet • Narrando normalmente');
      }

      const markSegmentActuallyStarted = () => {
        if (playGenRef.current !== gen || !isPlayingRef.current) return;
        setActiveSegmentId(segmentId);
        setCurrentSentenceIndex(index);
      };

      const handleSentenceFinished = () => {
        if (playGenRef.current !== gen || !isPlayingRef.current) return;
        const latestSession = sessionRef.current;
        if (!latestSession) return;

        const nextIdx = index + 1;
        const isLastSentenceOfPage = nextIdx >= latestSession.sentences.length;

        const sleepDecision = resolveSleepTimerAfterSentence({
          mode: sleepTimerModeRef.current,
          countdownPendingStop: sleepTimerPendingStopRef.current,
          isLastSentenceOfPage,
        });

        if (sleepDecision.shouldPause) {
          sleepTimerPendingStopRef.current = false;
          sleepTimerModeRef.current = 'off';
          setSleepTimerModeState('off');
          setSleepTimerRemainingSec(null);
          onUpdatePreferences({ sleepTimerMode: 'off' });
          if (!latestSession.volatile) {
            latestSession.onPersistPosition(
              latestSession.currentPage,
              isLastSentenceOfPage ? index : nextIdx
            );
          }
          pauseInternal(
            sleepDecision.reason === 'end-of-page'
              ? 'Temporizador concluído ao final da página.'
              : 'Temporizador de sono concluído — narração pausada.'
          );
          return;
        }

        if (!isLastSentenceOfPage) {
          if (!latestSession.volatile) {
            latestSession.onPersistPosition(latestSession.currentPage, nextIdx);
          }
          if (naturalPausesEnabledRef.current) {
            const currentSent = latestSession.sentences[index];
            const nextSent = latestSession.sentences[nextIdx];
            const isParagraphEnd =
              Boolean(currentSent?.text && /\n/.test(currentSent.text)) ||
              (typeof currentSent?.blockIndex === 'number' &&
                typeof nextSent?.blockIndex === 'number' &&
                nextSent.blockIndex !== currentSent.blockIndex);
            const pauseMs = computeNaturalPauseAfterSentence(currentSent?.text ?? '', {
              isParagraphEnd,
              isHeading: currentSent?.blockType === 'heading',
              rate: rateRef.current,
            });
            clearPendingSpeechDelay();
            naturalPauseTimerRef.current = window.setTimeout(() => {
              naturalPauseTimerRef.current = null;
              if (playGenRef.current !== gen || !isPlayingRef.current) return;
              void speakSentenceAt(nextIdx);
            }, pauseMs);
          } else {
            void speakSentenceAt(nextIdx);
          }
        } else {
          if (!latestSession.volatile) {
            latestSession.onPersistPosition(latestSession.currentPage, index);
          }

          if (latestSession.currentPage < latestSession.totalPages) {
            const nextPage = latestSession.currentPage + 1;

            // Free plan 2-page tasting check at page boundary: pause cleanly & show 3-Plan modal
            if (
              !latestSession.volatile &&
              hasReachedFreeNarrationLimitNext(latestSession.book.id, nextPage)
            ) {
              pauseInternal(
                'Amostra gratuita de 2 páginas concluída. Conheça os planos Básico e Plus para ouvir o livro completo.'
              );
              openPlusLimitModal('narration-continuous');
              return;
            }

            pendingAutoContinuePageRef.current = nextPage;
            clearNeuralBuffer(latestSession.pdfHash, nextPage);
            latestSession.onRequestPageTurn(nextPage, 'tts-auto');
          } else {
            pauseInternal('Leitura do documento concluída.');
          }
        }
      };

      const fallbackToWebSpeech = async (noticeOverride?: string) => {
        if (playGenRef.current !== gen || !isPlayingRef.current) return;
        if (noticeOverride) {
          setStatusNotice(noticeOverride);
        }
        startKeepAliveAudio();
        if (shouldDubToPtBr) {
          prebufferUpcoming(index, session, null, true);
        }
        const normalizedForDeviceSpeech =
          formatTextForNaturalSpeech(textToSpeak, effectiveSpeechLang) || textToSpeak;
        await speakChunksWithWebSpeech(
          normalizedForDeviceSpeech,
          effectiveSpeechLang,
          gen,
          markSegmentActuallyStarted,
          handleSentenceFinished,
          (errMsg) => {
            recordRobvoxLastError(`reproducao-nativa: ${errMsg}`);
            pauseInternal(needsDubbingEngine ? undefined : errMsg);
          }
        );
      };

      // EXCLUSIVE Offline Voice Worker path for Basic/Plus downloadable voices (Faber, Dora, Alex)
      // NEVER redirects to window.AndroidTTS or window.speechSynthesis!
      if (routeDecision.route === 'offline-worker') {
        const spec = routeDecision.voiceSpec;
        cancelSpeechOnly();
        setIsBuffering(true);

        // Live byte integrity verification before executing playback
        const byteCheck = await verifyVoicePackBytesIntegrity(spec.canonicalId);
        if (playGenRef.current !== gen || utteranceIdRef.current !== utteranceId || !isPlayingRef.current) {
          return;
        }
        if (!byteCheck.valid) {
          setIsBuffering(false);
          void refreshInstalledVoicePacks();
          recordRobvoxLastError(
            `reproducao-${spec.canonicalId}: pacote incompleto (${byteCheck.missingLabel || 'bytes ausentes'})`
          );
          pauseInternal(
            `Os arquivos da voz ${spec.shortName} não foram encontrados ou estão incompletos (${byteCheck.missingLabel || 'bytes ausentes'}). Baixe novamente em Ajustes > Vozes.`
          );
          return;
        }

        const bufKey = `${spec.id}:${session.pdfHash}:${session.currentPage}:${index}`;

        try {
          const { blobUrl } = await fetchSentenceAudioUrl(bufKey, textToSpeak, spec, utteranceId);
          // Discard any audio returning for an older utteranceId / paused state
          if (
            playGenRef.current !== gen ||
            utteranceIdRef.current !== utteranceId ||
            !isPlayingRef.current
          ) {
            return;
          }

          setIsBuffering(false);
          prebufferUpcoming(index, session, spec, shouldDubToPtBr);
          startKeepAliveAudio();

          await backgroundAudioSession.playSegmentBlob({
            blobUrl,
            rate: rateRef.current,
            revokePrevious: false,
            onPlaying: () => {
              if (utteranceIdRef.current !== utteranceId) return;
              markSegmentActuallyStarted();
            },
            onEnded: () => {
              if (utteranceIdRef.current !== utteranceId) return;
              handleSentenceFinished();
            },
            onError: () => {
              if (
                playGenRef.current !== gen ||
                utteranceIdRef.current !== utteranceId ||
                !isPlayingRef.current
              ) {
                return;
              }
              recordRobvoxLastError(`reproducao-${spec.canonicalId}: erro no elemento de audio`);
              const errDecision = resolveFallbackVoiceAfterError({
                failedEngine: spec.engine,
                installedPackIds: installedPackIdsRef.current,
                voiceShortName: spec.shortName,
              });
              pauseInternal(errDecision.userNotice);
            },
          });
        } catch (err) {
          if (
            playGenRef.current !== gen ||
            utteranceIdRef.current !== utteranceId ||
            !isPlayingRef.current
          ) {
            return;
          }
          const errCode = (err as Error & { code?: string })?.code;
          if (errCode === 'STALE_UTTERANCE' || errCode === 'CANCELLED') {
            return;
          }
          setIsBuffering(false);
          const rawErr = err instanceof Error ? err.message : String(err);
          recordRobvoxLastError(`reproducao-${spec.canonicalId}: ${rawErr}`);
          const errDecision = resolveFallbackVoiceAfterError({
            failedEngine: spec.engine,
            installedPackIds: installedPackIdsRef.current,
            voiceShortName: spec.shortName,
          });
          pauseInternal(errDecision.userNotice);
        }
        return;
      }

      // Native Device Voice path — ONLY reached on Free plan OR when user explicitly chose native device voice
      await fallbackToWebSpeech();
    },
    [
      activePlan,
      cancelSpeechOnly,
      clearNeuralBuffer,
      clearPendingSpeechDelay,
      consumeFreeNarrationPage,
      consumeOfflineNarrationPage,
      fetchSentenceAudioUrl,
      formatTextForNaturalSpeech,
      hasReachedFreeNarrationLimitNext,
      isOnline,
      onUpdatePreferences,
      openPlusLimitModal,
      pauseInternal,
      plusVoiceAccess.allowed,
      prebufferUpcoming,
      refreshInstalledVoicePacks,
      resolveSpokenText,
      speakChunksWithWebSpeech,
      startKeepAliveAudio,
      translation,
    ]
  );

  // Bind active Reader document/page sentences into TTSProvider
  const bindSession = useCallback(
    (nextSession: ActiveNarrationSession | null) => {
      const prevSession = sessionRef.current;
      const pageChanged =
        prevSession?.book.id !== nextSession?.book.id ||
        prevSession?.currentPage !== nextSession?.currentPage;

      sessionRef.current = nextSession;
      setSessionSentences(nextSession?.sentences ?? []);
      setDocumentLanguage(nextSession?.documentLanguage ?? 'pt-BR');

      if (!nextSession) {
        clearNeuralBuffer();
        pauseInternal();
        setSessionBook(null);
        setHasMiniPlayerSession(false);
        updateMediaSessionPlaybackState('none');
        return;
      }

      if (!nextSession.volatile) {
        setSessionBook(nextSession.book);
        setSessionPage(nextSession.currentPage);
        setSessionTotalPages(nextSession.totalPages);

        updateMediaSessionMetadata({
          title: nextSession.book.title,
          currentPage: nextSession.currentPage,
          totalPages: nextSession.totalPages,
          coverDataUrl: nextSession.book.coverDataUrl,
        });
      } else {
        setSessionBook(null);
        setHasMiniPlayerSession(false);
      }

      if (pageChanged) {
        clearNeuralBuffer(nextSession.pdfHash, nextSession.currentPage);
        const isAutoTurnTarget = pendingAutoContinuePageRef.current === nextSession.currentPage;

        if (isAutoTurnTarget) {
          if (nextSession.sentences.length > 0) {
            pendingAutoContinuePageRef.current = null;
            currentSentenceIndexRef.current = 0;
            setCurrentSentenceIndex(0);
            // Fire immediately without waiting for visual animation frames (lockscreen/background reliable)
            void speakSentenceAt(0);
            return;
          }
          // Skip blank/illustration-only intermediate page automatically during continuous narration
          if (nextSession.currentPage < nextSession.totalPages) {
            const skipToPage = nextSession.currentPage + 1;
            pendingAutoContinuePageRef.current = skipToPage;
            nextSession.onRequestPageTurn(skipToPage, 'tts-auto');
            return;
          }
          pendingAutoContinuePageRef.current = null;
          pauseInternal('Leitura do documento concluída.');
          return;
        }

        const restoredIdx =
          prevSession === null &&
          typeof nextSession.book.currentSentenceIndex === 'number' &&
          nextSession.book.currentSentenceIndex < nextSession.sentences.length
            ? Math.max(0, nextSession.book.currentSentenceIndex)
            : 0;

        currentSentenceIndexRef.current = restoredIdx;
        setCurrentSentenceIndex(restoredIdx);

        // Manual page turn (forward or backward) while narrating: immediately cancel worker batch, stop audio, clear queue, stop AndroidTTS, and read new page
        if (isPlayingRef.current) {
          utteranceIdRef.current += 1;
          cancelPendingWorkerSynthesis(utteranceIdRef.current);
          clearNeuralBuffer();
          cancelSpeechOnly();
          backgroundAudioSession.stopPlaybackAudio();
          if (audioRef.current) {
            audioRef.current.onended = null;
            audioRef.current.onerror = null;
            audioRef.current.pause();
          }
          if (nextSession.sentences.length > 0) {
            void speakSentenceAt(0);
          } else {
            pauseInternal('Esta página não possui texto disponível para narração.');
          }
        }
      } else if (
        pendingAutoContinuePageRef.current === nextSession.currentPage &&
        nextSession.sentences.length > 0
      ) {
        pendingAutoContinuePageRef.current = null;
        currentSentenceIndexRef.current = 0;
        setCurrentSentenceIndex(0);
        void speakSentenceAt(0);
      } else if (
        nextSession.sentences.length > 0 &&
        currentSentenceIndexRef.current >= nextSession.sentences.length
      ) {
        const clamped = nextSession.sentences.length - 1;
        currentSentenceIndexRef.current = clamped;
        setCurrentSentenceIndex(clamped);
      }
    },
    [cancelSpeechOnly, clearNeuralBuffer, pauseInternal, speakSentenceAt]
  );

  // Public transport controls — ALL unlock speech synchronously inside the user tap gesture!
  const play = useCallback(
    (startFromIndex?: number) => {
      const session = sessionRef.current;
      if (!session || session.sentences.length === 0) {
        setStatusNotice('Nenhum texto disponível para narração nesta página.');
        return;
      }

      // Synchronous Chrome/Android User Activation unlock BEFORE any async await
      const targetLang: LanguageCode =
        narrationLanguageModeRef.current === 'dubbed-pt-br'
          ? 'pt-BR'
          : session.documentLanguage;
      unlockSpeechOnUserGesture(targetLang);

      const target =
        typeof startFromIndex === 'number'
          ? Math.max(0, Math.min(session.sentences.length - 1, startFromIndex))
          : Math.max(0, Math.min(session.sentences.length - 1, currentSentenceIndexRef.current));
      void speakSentenceAt(target);
    },
    [speakSentenceAt, unlockSpeechOnUserGesture]
  );

  const pause = useCallback(() => {
    pauseInternal();
  }, [pauseInternal]);

  const togglePlayPause = useCallback(() => {
    if (isPlayingRef.current) {
      pauseInternal();
    } else {
      play();
    }
  }, [pauseInternal, play]);

  const stop = useCallback(() => {
    pauseInternal();
    currentSentenceIndexRef.current = 0;
    setCurrentSentenceIndex(0);
    updateMediaSessionPlaybackState('none');
  }, [pauseInternal]);

  const nextSentence = useCallback(() => {
    const session = sessionRef.current;
    if (!session || session.sentences.length === 0) return;

    const nextIdx = currentSentenceIndexRef.current + 1;
    if (nextIdx < session.sentences.length) {
      currentSentenceIndexRef.current = nextIdx;
      setCurrentSentenceIndex(nextIdx);
      session.onPersistPosition(session.currentPage, nextIdx);
      if (isPlayingRef.current) {
        unlockSpeechOnUserGesture(
          narrationLanguageModeRef.current === 'dubbed-pt-br' ? 'pt-BR' : session.documentLanguage
        );
        void speakSentenceAt(nextIdx);
      }
    } else if (session.currentPage < session.totalPages) {
      if (isPlayingRef.current) {
        pendingAutoContinuePageRef.current = session.currentPage + 1;
      }
      session.onRequestPageTurn(session.currentPage + 1, 'tts-auto');
    }
  }, [speakSentenceAt, unlockSpeechOnUserGesture]);

  const previousSentence = useCallback(() => {
    const session = sessionRef.current;
    if (!session || session.sentences.length === 0) return;

    const prevIdx = currentSentenceIndexRef.current - 1;
    if (prevIdx >= 0) {
      currentSentenceIndexRef.current = prevIdx;
      setCurrentSentenceIndex(prevIdx);
      session.onPersistPosition(session.currentPage, prevIdx);
      if (isPlayingRef.current) {
        unlockSpeechOnUserGesture(
          narrationLanguageModeRef.current === 'dubbed-pt-br' ? 'pt-BR' : session.documentLanguage
        );
        void speakSentenceAt(prevIdx);
      }
    } else if (session.currentPage > 1) {
      if (isPlayingRef.current) {
        pendingAutoContinuePageRef.current = session.currentPage - 1;
      }
      session.onRequestPageTurn(session.currentPage - 1, 'tts-auto');
    }
  }, [speakSentenceAt, unlockSpeechOnUserGesture]);

  const jumpToSentence = useCallback(
    (index: number, autoPlay = true) => {
      const session = sessionRef.current;
      if (!session || session.sentences.length === 0) return;
      const clamped = Math.max(0, Math.min(session.sentences.length - 1, index));
      currentSentenceIndexRef.current = clamped;
      setCurrentSentenceIndex(clamped);
      session.onPersistPosition(session.currentPage, clamped);
      if (autoPlay) {
        // Synchronous unlock on sentence tap BEFORE any dubbing translation await
        unlockSpeechOnUserGesture(
          narrationLanguageModeRef.current === 'dubbed-pt-br' ? 'pt-BR' : session.documentLanguage
        );
        void speakSentenceAt(clamped);
      }
    },
    [speakSentenceAt, unlockSpeechOnUserGesture]
  );

  // Live speed adjustment without restarting the page
  const setRate = useCallback(
    (nextRate: number) => {
      const clamped = Math.max(0.75, Math.min(2.5, Math.round(nextRate * 100) / 100));
      rateRef.current = clamped;
      onUpdatePreferences({ ttsRate: clamped });

      if (isPlayingRef.current) {
        if (activeEngineRef.current === 'neural-offline') {
          backgroundAudioSession.setPlaybackRate(clamped);
        } else {
          void speakSentenceAt(currentSentenceIndexRef.current);
        }
      }
    },
    [onUpdatePreferences, speakSentenceAt]
  );

  const setEnginePreference = useCallback(
    (pref: TtsEnginePreference) => {
      onUpdatePreferences({ ttsEnginePreference: pref });
      clearNeuralBuffer();
      const nextResolved = resolveEffectiveVoiceSelection({
        enginePreference: pref,
        preferredOfflineVoiceId: preferences.ttsNeuralVoiceId,
        installedPackIds: installedPackIdsRef.current,
        allowPlusVoices: plusVoiceAccess.allowed,
      });
      activeEngineRef.current = nextResolved.tier === 'device' ? 'web-speech' : 'neural-offline';
      activeVoiceSpecRef.current = nextResolved.activeVoice;

      if (isPlayingRef.current) {
        void speakSentenceAt(currentSentenceIndexRef.current);
      }
    },
    [
      clearNeuralBuffer,
      onUpdatePreferences,
      plusVoiceAccess.allowed,
      preferences.ttsNeuralVoiceId,
      speakSentenceAt,
    ]
  );

  const selectWebSpeechVoice = useCallback(
    (voiceURI: string) => {
      onUpdatePreferences({ ttsWebSpeechVoiceURI: voiceURI });
      const found = webSpeechVoices.find((v) => v.voiceURI === voiceURI) ?? null;
      selectedWebSpeechVoiceRef.current = found;
      preferredWebSpeechURIRef.current = voiceURI;
      if (isPlayingRef.current && activeEngineRef.current === 'web-speech') {
        void speakSentenceAt(currentSentenceIndexRef.current);
      }
    },
    [onUpdatePreferences, speakSentenceAt, webSpeechVoices]
  );

  const selectDeviceVoice = useCallback(() => {
    setEnginePreference('web-speech');
  }, [setEnginePreference]);

  const selectOfflineVoice = useCallback(
    (voiceId: string) => {
      const spec = resolveOfflineVoiceSpec(voiceId);
      if (!spec) return;
      if (spec.requiredPlan === 'plus' && !plusVoiceAccess.allowed) return;
      if (spec.requiredPlan === 'basic' && !piperVoiceAccess.allowed) return;

      enginePreferenceRef.current = 'neural-offline';
      preferredOfflineVoiceIdRef.current = spec.id;
      onUpdatePreferences({
        ttsEnginePreference: 'neural-offline',
        ttsNeuralVoiceId: spec.id,
      });
      utteranceIdRef.current += 1;
      cancelPendingWorkerSynthesis(utteranceIdRef.current);
      clearNeuralBuffer();
      activeEngineRef.current = 'neural-offline';
      activeVoiceSpecRef.current = spec;

      if (isPlayingRef.current) {
        setTimeout(() => {
          if (isPlayingRef.current) {
            void speakSentenceAt(currentSentenceIndexRef.current);
          }
        }, 0);
      }
    },
    [
      clearNeuralBuffer,
      onUpdatePreferences,
      piperVoiceAccess.allowed,
      plusVoiceAccess.allowed,
      speakSentenceAt,
    ]
  );

  const selectNeuralVoice = selectOfflineVoice;

  // Switch between Original Language narration and Dubbed pt-BR narration in real time
  const setNarrationLanguageMode = useCallback(
    (mode: NarrationLanguageMode) => {
      narrationLanguageModeRef.current = mode;
      onUpdatePreferences({ narrationLanguageMode: mode });
      clearNeuralBuffer();
      setDubbingActionNeeded(null);
      if (isPlayingRef.current) {
        unlockSpeechOnUserGesture(
          mode === 'dubbed-pt-br' ? 'pt-BR' : sessionRef.current?.documentLanguage ?? 'pt-BR'
        );
        void speakSentenceAt(currentSentenceIndexRef.current);
      }
    },
    [clearNeuralBuffer, onUpdatePreferences, speakSentenceAt, unlockSpeechOnUserGesture]
  );

  // Quick "Testar voz" handler supporting testing any specific voice card (device, Faber, Dora, Alex)
  const testVoice = useCallback(
    async (overrideTargetId?: 'device' | string) => {
      const sampleText =
        'Olá! A voz do RobVox está pronta para ler seus livros em português do Brasil.';
      // Pause any active playback FIRST, then synchronously unlock speechSynthesis & <audio> inside the click gesture
      pauseInternal();
      unlockSpeechOnUserGesture('pt-BR');
      setIsTestingVoice(true);

      const requestedSpec =
        overrideTargetId === 'device'
          ? null
          : overrideTargetId
            ? resolveOfflineVoiceSpec(overrideTargetId)
            : activeEngineRef.current === 'neural-offline'
              ? activeVoiceSpecRef.current
              : null;

      const isExplicitOfflineRequest =
        overrideTargetId !== undefined && overrideTargetId !== 'device' && requestedSpec !== null;

      const isAllowedForSpec =
        requestedSpec !== null &&
        (requestedSpec.engine === 'piper' ? piperVoiceAccess.allowed : plusVoiceAccess.allowed);

      const canTestOfflineSpec =
        requestedSpec !== null &&
        isAllowedForSpec &&
        (isExplicitOfflineRequest || activeEngineRef.current === 'neural-offline');

      setTestingVoiceTargetId(canTestOfflineSpec && requestedSpec ? requestedSpec.id : 'device');

      const finishTest = () => {
        setIsTestingVoice(false);
        setTestingVoiceTargetId(null);
      };

      const runDeviceVoiceTest = async (fallbackNotice?: string) => {
        const voices = await ensureVoicesReady();
        const ptVoice = pickBestUnifiedDeviceVoice(
          voices,
          'pt-BR',
          preferredWebSpeechURIRef.current
        );

        if (isAndroidTtsAvailable()) {
          cancelSpeechOnly();
          speakViaAndroidTts({
            text: sampleText,
            lang: 'pt-BR',
            rate: rateRef.current,
            pitch: 1.0,
            voiceName: ptVoice?.name ?? '',
            onStart: () => {
              setStatusNotice(
                fallbackNotice ||
                  (ptVoice
                    ? `Testando voz nativa do aparelho: ${ptVoice.name}.`
                    : 'Testando voz nativa em Português do aparelho.')
              );
            },
            onEnd: () => {
              finishTest();
            },
            onError: () => {
              finishTest();
              recordRobvoxLastError('teste-voz-android: falha ao iniciar AndroidTTS');
              setStatusNotice('Não foi possível iniciar o teste de voz neste aparelho.');
            },
          });
          window.setTimeout(finishTest, 8000);
          return;
        }

        if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
          finishTest();
          setStatusNotice(
            fallbackNotice ||
              'Este navegador não oferece voz nativa do aparelho. Baixe um pacote offline abaixo.'
          );
          return;
        }

        const runTestUtterance = (useDefaultVoice: boolean) => {
          cancelSpeechOnly();
          speechDelayTimerRef.current = window.setTimeout(() => {
            speechDelayTimerRef.current = null;
            const utterance = new SpeechSynthesisUtterance(sampleText);
            utterance.lang = 'pt-BR';
            if (ptVoice?.rawVoice && !useDefaultVoice) {
              utterance.voice = ptVoice.rawVoice;
            }
            utterance.rate = rateRef.current;
            utterance.pitch = 1;
            activeUtteranceRef.current = utterance;

            utterance.onstart = () => {
              setStatusNotice(
                fallbackNotice ||
                  (ptVoice && !useDefaultVoice
                    ? `Testando voz do aparelho: ${ptVoice.name}.`
                    : 'Testando voz padrão em Português do aparelho.')
              );
            };
            utterance.onend = () => {
              if (activeUtteranceRef.current === utterance) {
                activeUtteranceRef.current = null;
              }
              finishTest();
            };
            utterance.onerror = (ev) => {
              if (activeUtteranceRef.current === utterance) {
                activeUtteranceRef.current = null;
              }
              if (ev.error === 'canceled' || ev.error === 'interrupted') {
                finishTest();
                return;
              }
              if (ptVoice && !useDefaultVoice && ev.error !== 'not-allowed') {
                runTestUtterance(true);
                return;
              }
              finishTest();
              setStatusNotice(
                'O aparelho não reproduziu o áudio de teste. Verifique o volume de mídia.'
              );
            };

            try {
              if (window.speechSynthesis.paused) {
                window.speechSynthesis.resume();
              }
              window.speechSynthesis.speak(utterance);
              window.setTimeout(finishTest, 7000);
            } catch {
              activeUtteranceRef.current = null;
              finishTest();
              setStatusNotice('Não foi possível iniciar o teste de voz neste aparelho.');
            }
          }, CHROME_CANCEL_DELAY_MS);
        };

        runTestUtterance(false);
      };

      // STRICT ENGINE PRIORITY: downloadable voices (Faber, Dora, Alex) NEVER fall back to AndroidTTS or speechSynthesis
      if (canTestOfflineSpec && requestedSpec) {
        const verified = await verifyVoicePackBytesIntegrity(requestedSpec.packId);
        if (!verified.valid) {
          void refreshInstalledVoicePacks();
          finishTest();
          setStatusNotice(
            `Pacote de voz "${requestedSpec.shortName}" ainda não está baixado ou está incompleto. Baixe o pacote para ouvir a prévia.`
          );
          return;
        }

        const testUtteranceId = utteranceIdRef.current + 1;
        utteranceIdRef.current = testUtteranceId;
        const testKey = `test:${requestedSpec.id}:${testUtteranceId}`;
        try {
          setStatusNotice(`Preparando prévia de ${requestedSpec.displayName}...`);
          const { blobUrl } = await fetchSentenceAudioUrl(
            testKey,
            sampleText,
            requestedSpec,
            testUtteranceId
          );
          if (utteranceIdRef.current !== testUtteranceId) {
            URL.revokeObjectURL(blobUrl);
            bufferUrlsRef.current.delete(testKey);
            sentenceBufferRef.current.delete(testKey);
            finishTest();
            return;
          }
          const audio = audioRef.current;
          if (!audio) {
            throw new Error('Elemento de áudio indisponível.');
          }
          audio.loop = false;
          audio.volume = 1;
          audio.src = blobUrl;
          audio.playbackRate = rateRef.current;
          audio.onended = () => {
            finishTest();
            URL.revokeObjectURL(blobUrl);
            bufferUrlsRef.current.delete(testKey);
            sentenceBufferRef.current.delete(testKey);
          };
          audio.onerror = () => {
            URL.revokeObjectURL(blobUrl);
            bufferUrlsRef.current.delete(testKey);
            sentenceBufferRef.current.delete(testKey);
            finishTest();
            recordRobvoxLastError(`teste-${requestedSpec.canonicalId}: erro ao reproduzir audio`);
            setStatusNotice(
              `Não foi possível reproduzir o pacote offline "${requestedSpec.shortName}". Verifique o download do pacote.`
            );
          };
          setStatusNotice(`Testando ${requestedSpec.displayName}.`);
          await audio.play();
          return;
        } catch (err) {
          finishTest();
          const rawErr = err instanceof Error ? err.message : String(err);
          recordRobvoxLastError(`teste-${requestedSpec.canonicalId}: ${rawErr}`);
          setStatusNotice(
            err instanceof Error && err.message
              ? `Não foi possível testar "${requestedSpec.shortName}": ${err.message}`
              : `Não foi possível testar o pacote offline "${requestedSpec.shortName}".`
          );
          return;
        }
      }

      if (isExplicitOfflineRequest && requestedSpec) {
        finishTest();
        setStatusNotice(
          `A voz "${requestedSpec.shortName}" requer o plano compatível e o pacote baixado no aparelho.`
        );
        return;
      }

      await runDeviceVoiceTest();
    },
    [
      cancelSpeechOnly,
      ensureVoicesReady,
      fetchSentenceAudioUrl,
      pauseInternal,
      piperVoiceAccess.allowed,
      plusVoiceAccess.allowed,
      refreshInstalledVoicePacks,
      unlockSpeechOnUserGesture,
    ]
  );

  // One-shot excerpt narration for the text selection floating menu ("Ouvir trecho")
  const speakSnippet = useCallback(
    (text: string, langCode?: LanguageCode) => {
      const targetLang = langCode ?? sessionRef.current?.documentLanguage ?? 'pt-BR';
      const clean = formatTextForNaturalSpeech(text.trim().slice(0, 600), targetLang);
      if (!clean) return;
      pauseInternal();
      unlockSpeechOnUserGesture(targetLang);

      const speakSnippetDevice = () => {
        const bcp47 = getLanguageBcp47(targetLang) || 'pt-BR';

        if (isAndroidTtsAvailable()) {
          void ensureVoicesReady().then((voices) => {
            const voice = pickBestUnifiedDeviceVoice(
              voices,
              targetLang,
              targetLang === 'pt-BR' ? preferredWebSpeechURIRef.current : undefined
            );
            cancelSpeechOnly();
            speakViaAndroidTts({
              text: clean,
              lang: bcp47,
              rate: rateRef.current,
              pitch: 1.0,
              voiceName: voice?.name ?? '',
              onEnd: () => undefined,
            });
          });
          return;
        }

        if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
          setStatusNotice('A voz do aparelho não está disponível neste navegador.');
          return;
        }

        void ensureVoicesReady().then((voices) => {
          const chunks = chunkLongSentence(clean, SAFE_SPEECH_CHUNK_CHARS);
          const voice = pickBestUnifiedDeviceVoice(
            voices,
            targetLang,
            targetLang === 'pt-BR' ? preferredWebSpeechURIRef.current : undefined
          );

          cancelSpeechOnly();
          speechDelayTimerRef.current = window.setTimeout(() => {
            speechDelayTimerRef.current = null;
            const runChunk = (i: number) => {
              if (i >= chunks.length) {
                activeUtteranceRef.current = null;
                return;
              }
              const utterance = new SpeechSynthesisUtterance(chunks[i]);
              utterance.lang = bcp47;
              if (voice?.rawVoice) utterance.voice = voice.rawVoice;
              utterance.rate = rateRef.current;
              activeUtteranceRef.current = utterance;
              utterance.onend = () => runChunk(i + 1);
              if (window.speechSynthesis.paused) {
                window.speechSynthesis.resume();
              }
              window.speechSynthesis.speak(utterance);
            };
            runChunk(0);
          }, CHROME_CANCEL_DELAY_MS);
        });
      };

      const strictRoute = resolveStrictVoicePlaybackRoute({
        activePlan,
        enginePreference: enginePreferenceRef.current,
        selectedOfflineVoiceId: preferredOfflineVoiceIdRef.current,
        verifiedInstalledVoiceIds: installedPackIdsRef.current,
        allowPlusVoices: plusVoiceAccess.allowed,
      });

      if (strictRoute.route === 'blocked-download-required') {
        setStatusNotice(strictRoute.message);
        return;
      }

      if (strictRoute.route === 'offline-worker') {
        const activeSpec = strictRoute.voiceSpec;
        const snippetUtteranceId = utteranceIdRef.current + 1;
        utteranceIdRef.current = snippetUtteranceId;
        const snippetKey = `snippet:${activeSpec.id}:${snippetUtteranceId}`;

        void (async () => {
          const verified = await verifyVoicePackBytesIntegrity(activeSpec.packId);
          if (!verified.valid) {
            void refreshInstalledVoicePacks();
            setStatusNotice(
              `Baixe o pacote da voz "${activeSpec.shortName}" para reproduzir trechos com esta voz offline.`
            );
            return;
          }
          try {
            const { blobUrl } = await fetchSentenceAudioUrl(
              snippetKey,
              clean,
              activeSpec,
              snippetUtteranceId
            );
            if (utteranceIdRef.current !== snippetUtteranceId) {
              URL.revokeObjectURL(blobUrl);
              bufferUrlsRef.current.delete(snippetKey);
              sentenceBufferRef.current.delete(snippetKey);
              return;
            }
            const audio = audioRef.current;
            if (!audio) throw new Error('Audio unavailable');
            audio.loop = false;
            audio.volume = 1;
            audio.src = blobUrl;
            audio.playbackRate = rateRef.current;
            audio.onended = () => {
              URL.revokeObjectURL(blobUrl);
              bufferUrlsRef.current.delete(snippetKey);
              sentenceBufferRef.current.delete(snippetKey);
            };
            await audio.play();
          } catch {
            // STRICT RULE: never fall back to AndroidTTS or speechSynthesis for downloadable packages
            setStatusNotice(
              `Não foi possível reproduzir o trecho com a voz "${activeSpec.shortName}". Verifique o pacote baixado.`
            );
          }
        })();
        return;
      }

      speakSnippetDevice();
    },
    [
      activePlan,
      cancelSpeechOnly,
      ensureVoicesReady,
      fetchSentenceAudioUrl,
      formatTextForNaturalSpeech,
      pauseInternal,
      piperVoiceAccess.allowed,
      plusVoiceAccess.allowed,
      refreshInstalledVoicePacks,
      unlockSpeechOnUserGesture,
    ]
  );

  // Sleep Timer configuration & 1s countdown while playing (persisted & synced with Settings)
  const setSleepTimer = useCallback(
    (mode: SleepTimerMode) => {
      const safeMode = parseSleepTimerMode(mode);
      sleepTimerPendingStopRef.current = false;
      setSleepTimerModeState(safeMode);
      sleepTimerModeRef.current = safeMode;
      setSleepTimerRemainingSec(getSleepTimerInitialSeconds(safeMode));
      onUpdatePreferences({ sleepTimerMode: safeMode });
    },
    [onUpdatePreferences]
  );

  useEffect(() => {
    if (!isPlaying || sleepTimerRemainingSec === null || sleepTimerRemainingSec <= 0) return;

    const timer = window.setInterval(() => {
      setSleepTimerRemainingSec((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          // Do not cut off mid-sentence: arm smooth stop after the active sentence finishes
          sleepTimerPendingStopRef.current = true;
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [isPlaying, sleepTimerRemainingSec]);

  // Register Android Lock Screen & Bluetooth Media Session handlers
  useEffect(() => {
    registerMediaSessionHandlers({
      onPlay: () => play(),
      onPause: () => pause(),
      onPreviousTrack: () => previousSentence(),
      onNextTrack: () => nextSentence(),
      onStop: () => stop(),
    });
    return () => {
      clearMediaSessionHandlers();
    };
  }, [nextSentence, pause, play, previousSentence, stop]);

  // Manage Screen Wake Lock API + Android FLAG_KEEP_SCREEN_ON bridge; NEVER pause on visibilitychange/blur
  useEffect(() => {
    let active = true;

    const syncWakeLock = async () => {
      const shouldKeepAwake = isPlaying && preferences.keepScreenAwake;
      const acquired = await setWakeLockSource('tts-playback', shouldKeepAwake);
      if (active) setWakeLockActive(shouldKeepAwake && acquired);
    };

    void syncWakeLock();

    const handleVisibility = () => {
      if (isPlayingRef.current) {
        backgroundAudioSession.ensureKeepAliveRunningIfActive();
      }
      if (document.visibilityState === 'visible') {
        void handleWakeLockVisibilityChange().then((acquired) => {
          if (active) {
            setWakeLockActive(isPlayingRef.current && preferences.keepScreenAwake && acquired);
          }
        });
        // Re-sync visual highlight immediately on returning from lock screen / background
        const activeSess = sessionRef.current;
        if (activeSess && isPlayingRef.current) {
          setCurrentSentenceIndex(currentSentenceIndexRef.current);
          setActiveSegmentId(buildSegmentId(activeSess.currentPage, currentSentenceIndexRef.current));
        }
      } else {
        void handleWakeLockVisibilityChange().then(() => {
          if (active) setWakeLockActive(false);
        });
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      active = false;
      document.removeEventListener('visibilitychange', handleVisibility);
      void setWakeLockSource('tts-playback', false);
    };
  }, [isPlaying, preferences.keepScreenAwake]);

  const cancelVoicePackDownload = useCallback((packId: OfflineVoicePackId) => {
    const canonical = normalizeDownloadableVoiceId(packId) ?? 'faber';
    cancelOfficialVoicePackDownload(canonical);
    setInstallingVoiceId(null);
    setInstallProgress(0);
    setInstallDownloadedBytes(0);
    setInstallTotalBytes(0);
    setInstallStatusLabel('');
  }, []);

  // Offline voice pack management actions (built-in + dynamically discovered Hugging Face ONNX models)
  const installVoicePack = useCallback(
    async (packId: OfflineVoicePackId) => {
      const canonical = normalizeDownloadableVoiceId(packId) ?? 'faber';
      const targetSpec = resolveOfflineVoiceSpec(canonical);
      const needsPlus =
        canonical === 'dora' || canonical === 'alex' || targetSpec?.requiredPlan === 'plus';
      if (!needsPlus && !piperVoiceAccess.allowed) {
        openPlusLimitModal('piper-voice');
        return;
      }
      if (needsPlus && !plusVoiceAccess.allowed) {
        openPlusLimitModal('kokoro-voice');
        return;
      }
      setVoicePackError(null);
      setStatusNotice(null);
      setInstallingVoiceId(canonical);
      setInstallProgress(1);
      setInstallDownloadedBytes(0);
      setInstallTotalBytes(0);
      setInstallStatusLabel('Preparando download...');
      try {
        const saved = await installOfficialVoicePack(canonical, (ev) => {
          setInstallProgress(ev.progress);
          setInstallDownloadedBytes(ev.downloadedBytes);
          setInstallTotalBytes(ev.totalBytes);
          if (ev.statusLabel) {
            setInstallStatusLabel(ev.statusLabel);
          }
        });
        setInstalledVoicePacks((prev) => {
          const without = prev.filter((p) => p.id !== saved.id);
          return [saved, ...without];
        });
        const packDef = getOfflineVoicePackById(canonical);
        const defaultVoiceId = packDef?.voices[0]?.id ?? 'piper-pt_BR-faber-medium';
        enginePreferenceRef.current = 'neural-offline';
        preferredOfflineVoiceIdRef.current = defaultVoiceId;
        onUpdatePreferences({
          ttsNeuralVoiceId: defaultVoiceId,
          ttsEnginePreference: 'neural-offline',
        });
        onStorageChanged();
      } catch (err) {
        // Re-verify persisted bytes so failed/corrupted downloads NEVER show "Baixado"
        void refreshInstalledVoicePacks();
        if (err instanceof VoicePackDownloadError) {
          if (err.code === 'ABORTED') {
            setStatusNotice('Download cancelado.');
            return;
          }
          setVoicePackError({
            packId: canonical,
            userMessage: err.userMessage,
            technicalDetails: err.technicalDetails,
            httpStatus: err.httpStatus,
            stage: err.stage,
            url: err.url,
          });
          recordRobvoxLastError(err.userMessage || err.technicalDetails);
          setStatusNotice(err.userMessage);
        } else {
          const msg = err instanceof Error ? err.message : String(err);
          setVoicePackError({
            packId: canonical,
            userMessage:
              msg || 'Falha ao baixar o pacote de voz. Verifique sua conexão e tente novamente.',
            technicalDetails: msg,
          });
          recordRobvoxLastError(`download-${canonical}: ${msg}`);
          setStatusNotice(
            msg || 'Falha ao baixar o pacote de voz. Verifique sua conexão e tente novamente.'
          );
        }
        throw err;
      } finally {
        setInstallingVoiceId(null);
        setInstallProgress(0);
        setInstallDownloadedBytes(0);
        setInstallTotalBytes(0);
        setInstallStatusLabel('');
      }
    },
    [
      onStorageChanged,
      onUpdatePreferences,
      openPlusLimitModal,
      piperVoiceAccess.allowed,
      plusVoiceAccess.allowed,
      refreshInstalledVoicePacks,
    ]
  );

  const removeVoicePack = useCallback(
    async (packId: OfflineVoicePackId) => {
      const canonical = normalizeDownloadableVoiceId(packId) ?? 'faber';
      await removeOfficialVoicePack(canonical);
      clearNeuralBuffer();
      setInstalledVoicePacks((prev) => prev.filter((p) => p.id !== canonical));
      onStorageChanged();
    },
    [clearNeuralBuffer, onStorageChanged]
  );

  const setScientificNormalizerEnabled = useCallback(
    (enabled: boolean) => {
      scientificNormalizerRef.current = enabled;
      clearNeuralBuffer();
      onUpdatePreferences({ ttsScientificNormalizerEnabled: enabled });
    },
    [clearNeuralBuffer, onUpdatePreferences]
  );

  const setCitationMode = useCallback(
    (mode: CitationReadingMode) => {
      citationModeRef.current = mode;
      clearNeuralBuffer();
      onUpdatePreferences({ ttsCitationMode: mode });
    },
    [clearNeuralBuffer, onUpdatePreferences]
  );

  const setNaturalPausesEnabled = useCallback(
    (enabled: boolean) => {
      naturalPausesEnabledRef.current = enabled;
      onUpdatePreferences({ ttsNaturalPausesEnabled: enabled });
    },
    [onUpdatePreferences]
  );

  const triggerSilentVoiceSync = useCallback(
    (wifiOnly = true) => silentVoicePackManager.syncInBackground({ wifiOnly }),
    []
  );

  const dismissSilentSyncNotice = useCallback(() => {
    silentVoicePackManager.clearNotice();
  }, []);

  const remainingPageSeconds = useMemo(
    () => estimateRemainingSeconds(sessionSentences, currentSentenceIndex, preferences.ttsRate),
    [sessionSentences, currentSentenceIndex, preferences.ttsRate]
  );

  const value = useMemo<TTSContextValue>(
    () => ({
      activeEngine,
      activeVoiceTier: effectiveVoice.tier,
      activeVoiceSpec: effectiveVoice.activeVoice,
      activeVoiceLabel: effectiveVoice.displayLabel,
      activeVoiceShortLabel: effectiveVoice.shortLabel,
      enginePreference: preferences.ttsEnginePreference,
      webSpeechVoices,
      selectedWebSpeechVoiceURI: selectedWebSpeechVoice?.voiceURI ?? '',
      installedVoicePacks,
      activeNeuralVoiceId: effectiveVoice.activeVoice?.id ?? '',
      installingVoiceId,
      installProgress,
      installDownloadedBytes,
      installTotalBytes,
      installStatusLabel,
      voicePackError,
      clearVoicePackError: () => setVoicePackError(null),
      cancelVoicePackDownload,
      refreshInstalledVoicePacks,
      testingVoiceTargetId,
      isPlaying,
      isBuffering,
      isTranslatingCurrent,
      isTestingVoice,
      bufferedAheadCount,
      currentSentenceIndex,
      activeSegmentId,
      totalSentencesInPage: sessionSentences.length,
      rate: preferences.ttsRate,
      sleepTimerMode,
      sleepTimerRemainingSec,
      remainingPageSeconds,
      statusNotice,
      offlineContinuityTag,
      dubbingActionNeeded,
      wakeLockSupported,
      wakeLockActive,
      bindSession,
      play,
      pause,
      togglePlayPause,
      stop,
      nextSentence,
      previousSentence,
      jumpToSentence,
      setRate,
      setEnginePreference,
      selectWebSpeechVoice,
      selectNeuralVoice,
      selectDeviceVoice,
      selectOfflineVoice,
      setSleepTimer,
      clearStatusNotice: () => {
        setStatusNotice(null);
        setDubbingActionNeeded(null);
      },
      testVoice,
      narrationLanguageMode: preferences.narrationLanguageMode,
      documentLanguage,
      dubbingBufferedCount,
      setNarrationLanguageMode,
      speakSnippet,
      sessionBook,
      sessionPage,
      sessionTotalPages,
      hasMiniPlayerSession,
      clearSession: () => bindSession(null),
      installVoicePack,
      removeVoicePack,
      hfVoiceCatalog,
      hfCatalogStatus,
      hfCatalogSource,
      hfCatalogRepo,
      hfCatalogNotice,
      hfCatalogError,
      refreshHfVoiceCatalog,
      setHfCatalogRepo,
      resetHfCatalogRepoToDefault,
      missingLocalPtBrAndroidVoice,
      openNativeTtsSettings,
      prewarmEngine,
      activeBoundaryCharIndex,
      scientificNormalizerEnabled: preferences.ttsScientificNormalizerEnabled !== false,
      citationMode: preferences.ttsCitationMode ?? 'omit',
      naturalPausesEnabled: preferences.ttsNaturalPausesEnabled !== false,
      silentSyncState,
      setScientificNormalizerEnabled,
      setCitationMode,
      setNaturalPausesEnabled,
      triggerSilentVoiceSync,
      dismissSilentSyncNotice,
    }),
    [
      activeEngine,
      activeSegmentId,
      activeBoundaryCharIndex,
      effectiveVoice,
      preferences.ttsEnginePreference,
      preferences.ttsRate,
      preferences.narrationLanguageMode,
      preferences.ttsScientificNormalizerEnabled,
      preferences.ttsCitationMode,
      preferences.ttsNaturalPausesEnabled,
      silentSyncState,
      setScientificNormalizerEnabled,
      setCitationMode,
      setNaturalPausesEnabled,
      triggerSilentVoiceSync,
      dismissSilentSyncNotice,
      webSpeechVoices,
      selectedWebSpeechVoice,
      installedVoicePacks,
      installingVoiceId,
      installProgress,
      installDownloadedBytes,
      installTotalBytes,
      installStatusLabel,
      voicePackError,
      cancelVoicePackDownload,
      refreshInstalledVoicePacks,
      testingVoiceTargetId,
      isPlaying,
      isBuffering,
      isTranslatingCurrent,
      isTestingVoice,
      bufferedAheadCount,
      dubbingBufferedCount,
      documentLanguage,
      currentSentenceIndex,
      sessionSentences.length,
      sleepTimerMode,
      sleepTimerRemainingSec,
      remainingPageSeconds,
      statusNotice,
      offlineContinuityTag,
      dubbingActionNeeded,
      wakeLockSupported,
      wakeLockActive,
      sessionBook,
      sessionPage,
      sessionTotalPages,
      hasMiniPlayerSession,
      bindSession,
      play,
      pause,
      togglePlayPause,
      stop,
      nextSentence,
      previousSentence,
      jumpToSentence,
      setRate,
      setEnginePreference,
      selectWebSpeechVoice,
      selectNeuralVoice,
      selectDeviceVoice,
      selectOfflineVoice,
      setSleepTimer,
      testVoice,
      setNarrationLanguageMode,
      speakSnippet,
      installVoicePack,
      removeVoicePack,
      hfVoiceCatalog,
      hfCatalogStatus,
      hfCatalogSource,
      hfCatalogRepo,
      hfCatalogNotice,
      hfCatalogError,
      refreshHfVoiceCatalog,
      setHfCatalogRepo,
      resetHfCatalogRepoToDefault,
      missingLocalPtBrAndroidVoice,
      openNativeTtsSettings,
      prewarmEngine,
    ]
  );

  return (
    <TTSContext.Provider value={value}>
      {/* Persistent HTML5 <audio> element kept mounted across entire session for Android background playback */}
      <audio
        ref={audioRef}
        data-testid="persistent-tts-audio"
        playsInline
        preload="auto"
        aria-hidden="true"
        className="sr-only"
      />
      {children}
    </TTSContext.Provider>
  );
}

export function useTTS(): TTSContextValue {
  const ctx = useContext(TTSContext);
  if (!ctx) {
    throw new Error('useTTS deve ser usado dentro de TTSProvider.');
  }
  return ctx;
}
