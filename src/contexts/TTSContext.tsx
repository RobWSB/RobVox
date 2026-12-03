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
  registerMediaSessionHandlers,
  updateMediaSessionMetadata,
  updateMediaSessionPlaybackState,
} from '../services/mediaSession';
import {
  acquireScreenWakeLock,
  isWakeLockSupported,
  releaseScreenWakeLock,
} from '../services/wakeLock';
import {
  deleteVoicePack,
  getAllVoicePacks,
  importCustomPiperOnnxPack,
  installCatalogVoicePack,
} from '../services/voicePackManager';
import { useTranslation, type TranslationStatus } from './TranslationContext';
import {
  getLanguageBcp47,
  pickBestWebSpeechVoiceForLanguage,
  sortVoicesPrioritizingPtBr,
} from '../utils/languageDetector';
import { getCrossPageLookaheadIndices } from '../utils/bookPageTurn';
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
  enginePreference: TtsEnginePreference;
  webSpeechVoices: SpeechSynthesisVoice[];
  selectedWebSpeechVoiceURI: string;
  installedVoicePacks: VoicePackRecord[];
  activeNeuralVoiceId: string;
  installingVoiceId: string | null;
  installProgress: number;

  // Playback state
  isPlaying: boolean;
  isBuffering: boolean;
  isTranslatingCurrent: boolean;
  isTestingVoice: boolean;
  bufferedAheadCount: number;
  currentSentenceIndex: number;
  totalSentencesInPage: number;
  rate: number;
  sleepTimerMode: SleepTimerMode;
  sleepTimerRemainingSec: number | null;
  remainingPageSeconds: number;
  statusNotice: string | null;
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
  setSleepTimer: (mode: SleepTimerMode) => void;
  clearStatusNotice: () => void;
  testVoice: () => Promise<void>;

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

  // Offline voice pack management
  installVoicePack: (catalogId: string) => Promise<void>;
  importPiperOnnx: (onnxFile: File, jsonFile: File | null) => Promise<void>;
  removeVoicePack: (id: string) => Promise<void>;
}

const TTSContext = createContext<TTSContextValue | null>(null);

interface TTSProviderProps {
  preferences: UserPreferences;
  onUpdatePreferences: (patch: Partial<UserPreferences>) => void;
  onStorageChanged: () => void;
  children: ReactNode;
}

const PREBUFFER_LOOKAHEAD = 3;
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

  // Persistent HTML5 <audio> element kept alive across the entire session
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const keepAliveUrlRef = useRef<string | null>(null);

  // Worker & lookahead synthesis buffer
  const workerRef = useRef<Worker | null>(null);
  const pendingSynthRef = useRef<
    Map<string, { resolve: (blob: Blob) => void; reject: (err: Error) => void }>
  >(new Map());
  const sentenceBufferRef = useRef<Map<number, Promise<{ blobUrl: string; blob: Blob }>>>(
    new Map()
  );
  const bufferUrlsRef = useRef<Map<number, string>>(new Map());
  const initializedVoiceIdRef = useRef<string | null>(null);

  // Dubbing pre-translation lookahead queues (current page + cross-page cache for instant page turns)
  const dubbedQueueRef = useRef<Map<number, Promise<DubbedResolution>>>(new Map());
  const crossPageDubbedRef = useRef<Map<string, Promise<DubbedResolution>>>(new Map());

  // Playback session refs (avoid stale closures inside audio/speech callbacks)
  const sessionRef = useRef<ActiveNarrationSession | null>(null);
  const playGenRef = useRef(0);
  const isPlayingRef = useRef(false);
  const currentSentenceIndexRef = useRef(0);
  const pendingAutoContinuePageRef = useRef<number | null>(null);
  const sleepTimerModeRef = useRef<SleepTimerMode>('off');
  const rateRef = useRef(preferences.ttsRate);
  const activeEngineRef = useRef<ActiveTtsEngine>('web-speech');
  const narrationLanguageModeRef = useRef<NarrationLanguageMode>(preferences.narrationLanguageMode);
  const speechDelayTimerRef = useRef<number | null>(null);
  // Hold strong ref to active SpeechSynthesisUtterance to prevent Chrome/Android GC dropping onend
  const activeUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null);

  // UI React states
  const [webSpeechVoices, setWebSpeechVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [installedVoicePacks, setInstalledVoicePacks] = useState<VoicePackRecord[]>([]);
  const [installingVoiceId, setInstallingVoiceId] = useState<string | null>(null);
  const [installProgress, setInstallProgress] = useState(0);

  const [isPlaying, setIsPlaying] = useState(false);
  const [isBuffering, setIsBuffering] = useState(false);
  const [isTranslatingCurrent, setIsTranslatingCurrent] = useState(false);
  const [isTestingVoice, setIsTestingVoice] = useState(false);
  const [bufferedAheadCount, setBufferedAheadCount] = useState(0);
  const [dubbingBufferedCount, setDubbingBufferedCount] = useState(0);
  const [documentLanguage, setDocumentLanguage] = useState<LanguageCode>('pt-BR');
  const [currentSentenceIndex, setCurrentSentenceIndex] = useState(0);
  const [sessionSentences, setSessionSentences] = useState<NarrationSentence[]>([]);
  const [sleepTimerMode, setSleepTimerModeState] = useState<SleepTimerMode>('off');
  const [sleepTimerRemainingSec, setSleepTimerRemainingSec] = useState<number | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [dubbingActionNeeded, setDubbingActionNeeded] = useState<DubbingActionNeeded>(null);
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [sessionBook, setSessionBook] = useState<BookRecord | null>(null);
  const [sessionPage, setSessionPage] = useState(1);
  const [sessionTotalPages, setSessionTotalPages] = useState(1);
  const [hasMiniPlayerSession, setHasMiniPlayerSession] = useState(false);

  const wakeLockSupported = useMemo(() => isWakeLockSupported(), []);

  // Resolve active engine with transparent fallback to system voice if no offline pack is installed
  const activeNeuralPack = useMemo(() => {
    if (installedVoicePacks.length === 0) return null;
    return (
      installedVoicePacks.find((p) => p.id === preferences.ttsNeuralVoiceId) ??
      installedVoicePacks[0]
    );
  }, [installedVoicePacks, preferences.ttsNeuralVoiceId]);

  const activeEngine: ActiveTtsEngine = useMemo(() => {
    if (preferences.ttsEnginePreference === 'web-speech') return 'web-speech';
    if (activeNeuralPack) return 'neural-offline';
    return 'web-speech';
  }, [preferences.ttsEnginePreference, activeNeuralPack]);

  useEffect(() => {
    activeEngineRef.current = activeEngine;
  }, [activeEngine]);

  useEffect(() => {
    rateRef.current = preferences.ttsRate;
  }, [preferences.ttsRate]);

  useEffect(() => {
    sleepTimerModeRef.current = sleepTimerMode;
  }, [sleepTimerMode]);

  useEffect(() => {
    narrationLanguageModeRef.current = preferences.narrationLanguageMode;
  }, [preferences.narrationLanguageMode]);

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

  // Load installed offline voice packs from IndexedDB
  useEffect(() => {
    let active = true;
    getAllVoicePacks()
      .then((packs) => {
        if (active) setInstalledVoicePacks(packs);
      })
      .catch(() => {
        // Ignore IDB errors
      });
    return () => {
      active = false;
    };
  }, []);

  // Load Web Speech system voices reliably: listens to voiceschanged + short polling fallback
  const webSpeechVoicesRef = useRef<SpeechSynthesisVoice[]>([]);

  const refreshSystemVoices = useCallback((): SpeechSynthesisVoice[] => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
    const raw = window.speechSynthesis.getVoices();
    if (raw.length > 0) {
      const sorted = sortVoicesPrioritizingPtBr(raw);
      webSpeechVoicesRef.current = sorted;
      setWebSpeechVoices(sorted);
      return sorted;
    }
    return webSpeechVoicesRef.current;
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

    const loadVoices = () => {
      refreshSystemVoices();
    };

    loadVoices();
    window.speechSynthesis.addEventListener?.('voiceschanged', loadVoices);
    const prevOnVoicesChanged = window.speechSynthesis.onvoiceschanged;
    window.speechSynthesis.onvoiceschanged = loadVoices;

    // Short polling fallback for Chrome Android where voiceschanged may fire late or not at all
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
  const ensureVoicesReady = useCallback(async (): Promise<SpeechSynthesisVoice[]> => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
    const immediate = refreshSystemVoices();
    if (immediate.length > 0) return immediate;

    return new Promise<SpeechSynthesisVoice[]>((resolve) => {
      let done = false;
      let pollCount = 0;

      const finish = (list: SpeechSynthesisVoice[]) => {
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
    return pickBestWebSpeechVoiceForLanguage(
      webSpeechVoices,
      'pt-BR',
      preferences.ttsWebSpeechVoiceURI
    );
  }, [webSpeechVoices, preferences.ttsWebSpeechVoiceURI]);

  const selectedWebSpeechVoiceRef = useRef<SpeechSynthesisVoice | null>(null);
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
  }, []);

  // Clear neural WAV pre-buffer and dubbed translation lookahead queue safely
  const clearNeuralBuffer = useCallback((preserveBookHash?: string, preserveFromPage?: number) => {
    for (const url of bufferUrlsRef.current.values()) {
      URL.revokeObjectURL(url);
    }
    bufferUrlsRef.current.clear();
    sentenceBufferRef.current.clear();
    dubbedQueueRef.current.clear();

    if (preserveBookHash && typeof preserveFromPage === 'number') {
      const keepCurrentPrefix = `${preserveBookHash}:${preserveFromPage}:`;
      const keepNextPrefix = `${preserveBookHash}:${preserveFromPage + 1}:`;
      for (const key of crossPageDubbedRef.current.keys()) {
        if (!key.startsWith(keepCurrentPrefix) && !key.startsWith(keepNextPrefix)) {
          crossPageDubbedRef.current.delete(key);
        }
      }
    } else {
      crossPageDubbedRef.current.clear();
    }

    setBufferedAheadCount(0);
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

  // Ensure neural Web Worker is ready with the active voice pack from IndexedDB
  const ensureNeuralWorkerReady = useCallback(async (pack: VoicePackRecord): Promise<Worker> => {
    if (!workerRef.current) {
      const worker = new Worker(new URL('../workers/neuralTts.worker.ts', import.meta.url), {
        type: 'module',
      });
      worker.onmessage = (event: MessageEvent) => {
        const data = event.data as
          | { type: 'READY'; voiceId: string }
          | { type: 'AUDIO'; requestId: string; wavBuffer: ArrayBuffer; mimeType: string }
          | { type: 'ERROR'; requestId: string; message: string };

        if (data.type === 'AUDIO') {
          const pending = pendingSynthRef.current.get(data.requestId);
          if (pending) {
            pendingSynthRef.current.delete(data.requestId);
            pending.resolve(new Blob([data.wavBuffer], { type: data.mimeType || 'audio/wav' }));
          }
        } else if (data.type === 'ERROR') {
          const pending = pendingSynthRef.current.get(data.requestId);
          if (pending) {
            pendingSynthRef.current.delete(data.requestId);
            pending.reject(new Error(data.message));
          }
        }
      };
      workerRef.current = worker;
    }

    if (initializedVoiceIdRef.current !== pack.id) {
      const modelBuffer = await pack.modelBlob.arrayBuffer();
      workerRef.current.postMessage(
        {
          type: 'INIT',
          voiceId: pack.id,
          configJson: pack.configJson,
          modelBuffer,
        },
        [modelBuffer]
      );
      initializedVoiceIdRef.current = pack.id;
    }

    return workerRef.current;
  }, []);

  // Cleanup worker & object URLs on unmount
  useEffect(() => {
    return () => {
      clearPendingSpeechDelay();
      clearNeuralBuffer();
      if (workerRef.current) {
        workerRef.current.postMessage({ type: 'DISPOSE' });
        workerRef.current.terminate();
        workerRef.current = null;
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      void releaseScreenWakeLock();
    };
  }, [clearNeuralBuffer, clearPendingSpeechDelay]);

  // Synthesize or retrieve a single sentence WAV Blob from the Worker lookahead cache
  const fetchSentenceAudioUrl = useCallback(
    (index: number, sentenceText: string, pack: VoicePackRecord): Promise<{ blobUrl: string; blob: Blob }> => {
      const existing = sentenceBufferRef.current.get(index);
      if (existing) return existing;

      const promise = (async () => {
        const worker = await ensureNeuralWorkerReady(pack);
        const requestId = `req-${index}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

        const blob = await new Promise<Blob>((resolve, reject) => {
          pendingSynthRef.current.set(requestId, { resolve, reject });
          worker.postMessage({
            type: 'SYNTHESIZE',
            requestId,
            text: sentenceText,
            rate: 1.0,
          });
        });

        const blobUrl = URL.createObjectURL(blob);
        bufferUrlsRef.current.set(index, blobUrl);
        setBufferedAheadCount(bufferUrlsRef.current.size);
        return { blobUrl, blob };
      })();

      sentenceBufferRef.current.set(index, promise);
      return promise;
    },
    [ensureNeuralWorkerReady]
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
      const originalText = session.sentences[index]?.text ?? '';
      if (!shouldDubToPtBr || session.documentLanguage === 'pt-BR' || !originalText) {
        return { text: originalText, translated: false, status: 'ok' };
      }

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
          text: originalText,
          sourceLang: session.documentLanguage,
          targetLang: 'pt-BR',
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

  // Pre-buffer next 2-3 sentences in background (including first sentences of NEXT page in Dubbed Mode)
  const prebufferUpcoming = useCallback(
    (
      currentIdx: number,
      session: ActiveNarrationSession,
      pack: VoicePackRecord | null,
      shouldDubToPtBr: boolean
    ) => {
      for (const [idx, url] of bufferUrlsRef.current.entries()) {
        if (idx < currentIdx - 1) {
          URL.revokeObjectURL(url);
          bufferUrlsRef.current.delete(idx);
          sentenceBufferRef.current.delete(idx);
        }
      }
      for (const idx of dubbedQueueRef.current.keys()) {
        if (idx < currentIdx - 1) {
          dubbedQueueRef.current.delete(idx);
        }
      }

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

        const nextPageSentences = session.nextPageSentences ?? [];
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

      if (pack) {
        const maxIdx = Math.min(session.sentences.length - 1, currentIdx + PREBUFFER_LOOKAHEAD);
        for (let i = currentIdx + 1; i <= maxIdx; i += 1) {
          void resolveSpokenText(i, session, shouldDubToPtBr).then((resolved) => {
            return fetchSentenceAudioUrl(i, resolved.text, pack).catch(() => {
              sentenceBufferRef.current.delete(i);
            });
          });
        }
      }
      setBufferedAheadCount(bufferUrlsRef.current.size);
    },
    [fetchSentenceAudioUrl, pretranslateNextPageSentence, resolveSpokenText, translation]
  );

  const stopKeepAliveAudio = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.onended = null;
    audio.onerror = null;
    audio.pause();
  }, []);

  const startKeepAliveAudio = useCallback(() => {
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
    clearPendingSpeechDelay();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore cancel errors
      }
    }
  }, [clearPendingSpeechDelay]);

  /**
   * Synchronously unlocks Chrome/Android speechSynthesis and persistent <audio>
   * INSIDE the user's click/tap event handler BEFORE any async translation await.
   */
  const unlockSpeechOnUserGesture = useCallback(
    (targetLangCode?: LanguageCode) => {
      startKeepAliveAudio();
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
      isPlayingRef.current = false;
      pendingAutoContinuePageRef.current = null;
      setIsPlaying(false);
      setIsBuffering(false);
      setIsTranslatingCurrent(false);
      cancelSpeechOnly();
      stopKeepAliveAudio();
      updateMediaSessionPlaybackState('paused');
      if (notice) {
        setStatusNotice(notice);
      }
    },
    [cancelSpeechOnly, stopKeepAliveAudio]
  );

  // Speaks a single text via Web Speech chunked into <= 180-char pieces with 50ms post-cancel delay
  const speakChunksWithWebSpeech = useCallback(
    async (
      text: string,
      targetLang: LanguageCode,
      gen: number,
      onAllChunksFinished: () => void,
      onFatalError: (message: string) => void
    ) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        onFatalError('A voz do aparelho não está disponível aqui. Baixe uma voz natural offline nos Ajustes.');
        return;
      }

      const voices = await ensureVoicesReady();
      if (playGenRef.current !== gen || !isPlayingRef.current) return;

      const chunks = chunkLongSentence(text, SAFE_SPEECH_CHUNK_CHARS);
      if (chunks.length === 0) {
        onAllChunksFinished();
        return;
      }

      const targetBcp47 = getLanguageBcp47(targetLang);
      const matchedVoice = pickBestWebSpeechVoiceForLanguage(
        voices,
        targetLang,
        targetLang === 'pt-BR' ? preferredWebSpeechURIRef.current : undefined
      );

      cancelSpeechOnly();

      const speakChunkAt = (chunkIndex: number, forceSystemDefaultVoice = false) => {
        if (playGenRef.current !== gen || !isPlayingRef.current) return;
        if (chunkIndex >= chunks.length) {
          activeUtteranceRef.current = null;
          onAllChunksFinished();
          return;
        }

        const utterance = new SpeechSynthesisUtterance(chunks[chunkIndex]);
        // Force explicit BCP-47 language (e.g. 'pt-BR' in Dubbed mode or detected doc language in Original mode)
        utterance.lang = targetBcp47;
        if (matchedVoice && !forceSystemDefaultVoice) {
          utterance.voice = matchedVoice;
        }
        utterance.rate = rateRef.current;
        utterance.pitch = 1;
        activeUtteranceRef.current = utterance;

        utterance.onend = () => {
          if (activeUtteranceRef.current === utterance) {
            activeUtteranceRef.current = null;
          }
          if (playGenRef.current !== gen || !isPlayingRef.current) return;
          speakChunkAt(chunkIndex + 1, forceSystemDefaultVoice);
        };

        utterance.onerror = (ev) => {
          if (activeUtteranceRef.current === utterance) {
            activeUtteranceRef.current = null;
          }
          if (playGenRef.current !== gen || !isPlayingRef.current) return;
          if (ev.error === 'canceled' || ev.error === 'interrupted') return;
          // If a specific voice failed (e.g. network voice while offline), retry once with OS default voice for targetBcp47
          if (matchedVoice && !forceSystemDefaultVoice && ev.error !== 'not-allowed') {
            cancelSpeechOnly();
            speechDelayTimerRef.current = window.setTimeout(() => {
              speechDelayTimerRef.current = null;
              speakChunkAt(chunkIndex, true);
            }, CHROME_CANCEL_DELAY_MS);
            return;
          }
          if (ev.error === 'not-allowed') {
            onFatalError('Toque novamente em Ouvir para liberar o som neste aparelho.');
            return;
          }
          onFatalError('Não foi possível narrar com a voz do aparelho. Toque em "Testar voz" nos ajustes.');
        };

        try {
          if (window.speechSynthesis.paused) {
            window.speechSynthesis.resume();
          }
          window.speechSynthesis.speak(utterance);
        } catch {
          activeUtteranceRef.current = null;
          onFatalError('Não foi possível iniciar a voz do aparelho.');
        }
      };

      // Classic Chrome Android fix: wait 50ms after speechSynthesis.cancel() before calling speak()
      speechDelayTimerRef.current = window.setTimeout(() => {
        speechDelayTimerRef.current = null;
        speakChunkAt(0, false);
      }, CHROME_CANCEL_DELAY_MS);
    },
    [cancelSpeechOnly, ensureVoicesReady]
  );

  // Core sentence playback dispatcher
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

      const gen = ++playGenRef.current;
      currentSentenceIndexRef.current = index;
      setCurrentSentenceIndex(index);
      isPlayingRef.current = true;
      setIsPlaying(true);
      setHasMiniPlayerSession(true);

      updateMediaSessionMetadata({
        title: session.book.title,
        currentPage: session.currentPage,
        totalPages: session.totalPages,
        coverDataUrl: session.book.coverDataUrl,
      });
      updateMediaSessionPlaybackState('playing');

      const shouldDubToPtBr =
        narrationLanguageModeRef.current === 'dubbed-pt-br' &&
        session.documentLanguage !== 'pt-BR';

      let textToSpeak = session.sentences[index].text;
      let effectiveSpeechLang: LanguageCode = session.documentLanguage;
      let needsDubbingEngine = false;

      if (shouldDubToPtBr) {
        // Kick off background lookahead for the next 2-3 sentences immediately while preparing current
        if (translation.isPairReadyForTranslation(session.documentLanguage, 'pt-BR')) {
          prebufferUpcoming(index, session, activeEngineRef.current === 'neural-offline' ? activeNeuralPack : null, true);
        }

        setIsTranslatingCurrent(true);
        setIsBuffering(true);
        const resolved = await resolveSpokenText(index, session, true);
        if (playGenRef.current !== gen || !isPlayingRef.current) return;
        setIsTranslatingCurrent(false);
        setIsBuffering(false);

        if (resolved.status === 'ok' && resolved.translated) {
          textToSpeak = resolved.text;
          effectiveSpeechLang = 'pt-BR';
          setDubbingActionNeeded(null);
          setStatusNotice(null);
        } else if (resolved.status === 'needs-engine') {
          // NEVER stall or go mute: inform user clearly with 1-tap actions and keep reading in original language
          needsDubbingEngine = true;
          setDubbingActionNeeded('needs-engine');
          setStatusNotice(
            'Para dublar em Português, ative a Tradução online rápida ou baixe o pacote offline. Continuando no idioma original.'
          );
          textToSpeak = session.sentences[index].text;
          effectiveSpeechLang = session.documentLanguage;
        } else {
          // Translation error on a sentence: never freeze queue — notify & keep reading smoothly
          setDubbingActionNeeded('error');
          setStatusNotice(
            resolved.errorReason ||
              'Não foi possível traduzir esta frase agora. Continuando a leitura sem travar.'
          );
          textToSpeak = session.sentences[index].text;
          effectiveSpeechLang = session.documentLanguage;
        }
      } else {
        setDubbingActionNeeded(null);
        setStatusNotice(null);
      }

      const handleSentenceFinished = () => {
        if (playGenRef.current !== gen || !isPlayingRef.current) return;
        const latestSession = sessionRef.current;
        if (!latestSession) return;

        const nextIdx = index + 1;
        if (nextIdx < latestSession.sentences.length) {
          latestSession.onPersistPosition(latestSession.currentPage, nextIdx);
          void speakSentenceAt(nextIdx);
        } else {
          latestSession.onPersistPosition(latestSession.currentPage, index);

          if (sleepTimerModeRef.current === 'end-of-page') {
            setSleepTimerModeState('off');
            setSleepTimerRemainingSec(null);
            pauseInternal('Temporizador concluído ao final da página.');
            return;
          }

          if (latestSession.currentPage < latestSession.totalPages) {
            const nextPage = latestSession.currentPage + 1;
            pendingAutoContinuePageRef.current = nextPage;
            // Preserve pre-translated sentences for the upcoming page so dubbing continues instantly
            clearNeuralBuffer(latestSession.pdfHash, nextPage);
            latestSession.onRequestPageTurn(nextPage, 'tts-auto');
          } else {
            pauseInternal('Leitura do documento concluída.');
          }
        }
      };

      // Motor Principal: Offline Neural Audio Worker + Persistent <audio> WAV Queue
      if (activeEngineRef.current === 'neural-offline' && activeNeuralPack) {
        cancelSpeechOnly();
        setIsBuffering(true);

        try {
          const { blobUrl } = await fetchSentenceAudioUrl(index, textToSpeak, activeNeuralPack);
          if (playGenRef.current !== gen || !isPlayingRef.current) return;

          setIsBuffering(false);
          prebufferUpcoming(index, session, activeNeuralPack, shouldDubToPtBr);

          const audio = audioRef.current;
          if (!audio) {
            pauseInternal();
            return;
          }

          audio.loop = false;
          audio.volume = 1;
          audio.src = blobUrl;
          audio.playbackRate = rateRef.current;
          audio.onended = () => handleSentenceFinished();
          audio.onerror = () => {
            if (playGenRef.current !== gen) return;
            pauseInternal('Não foi possível reproduzir o áudio offline nesta frase.');
          };

          await audio.play();
        } catch {
          if (playGenRef.current !== gen) return;
          setIsBuffering(false);
          pauseInternal('Reprodução pausada pelo navegador. Toque em Ouvir para continuar.');
        }
        return;
      }

      // Motor Secundário: System Voice (Web Speech) + Silent Keep-Alive Loop on Persistent <audio>
      startKeepAliveAudio();
      if (shouldDubToPtBr) {
        prebufferUpcoming(index, session, null, true);
      }

      await speakChunksWithWebSpeech(
        textToSpeak,
        effectiveSpeechLang,
        gen,
        handleSentenceFinished,
        (errMsg) => pauseInternal(needsDubbingEngine ? undefined : errMsg)
      );
    },
    [
      activeNeuralPack,
      cancelSpeechOnly,
      clearNeuralBuffer,
      fetchSentenceAudioUrl,
      pauseInternal,
      prebufferUpcoming,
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

      setSessionBook(nextSession.book);
      setSessionPage(nextSession.currentPage);
      setSessionTotalPages(nextSession.totalPages);

      updateMediaSessionMetadata({
        title: nextSession.book.title,
        currentPage: nextSession.currentPage,
        totalPages: nextSession.totalPages,
        coverDataUrl: nextSession.book.coverDataUrl,
      });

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

        // Manual page turn (forward or backward) while narrating: immediately stop previous page speech and read new page
        if (isPlayingRef.current) {
          cancelSpeechOnly();
          if (activeEngineRef.current === 'neural-offline' && audioRef.current) {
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
        if (activeEngineRef.current === 'neural-offline' && audioRef.current) {
          audioRef.current.playbackRate = clamped;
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
      if (isPlayingRef.current) {
        const nextEffective: ActiveTtsEngine =
          pref === 'web-speech' ? 'web-speech' : activeNeuralPack ? 'neural-offline' : 'web-speech';
        activeEngineRef.current = nextEffective;
        void speakSentenceAt(currentSentenceIndexRef.current);
      }
    },
    [activeNeuralPack, clearNeuralBuffer, onUpdatePreferences, speakSentenceAt]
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

  const selectNeuralVoice = useCallback(
    (voiceId: string) => {
      onUpdatePreferences({ ttsNeuralVoiceId: voiceId });
      clearNeuralBuffer();
      initializedVoiceIdRef.current = null;
      if (isPlayingRef.current && activeEngineRef.current === 'neural-offline') {
        setTimeout(() => {
          if (isPlayingRef.current) {
            void speakSentenceAt(currentSentenceIndexRef.current);
          }
        }, 0);
      }
    },
    [clearNeuralBuffer, onUpdatePreferences, speakSentenceAt]
  );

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

  // Quick "Testar voz" button handler so user can immediately confirm device speech works
  const testVoice = useCallback(async () => {
    const sampleText = 'Olá! A voz do RobVox está pronta para ler seus livros em português do Brasil.';
    // Pause any active playback FIRST, then synchronously unlock speechSynthesis inside the click gesture
    pauseInternal();
    unlockSpeechOnUserGesture('pt-BR');
    setIsTestingVoice(true);

    if (activeEngineRef.current === 'neural-offline' && activeNeuralPack) {
      try {
        const { blobUrl } = await fetchSentenceAudioUrl(999998, sampleText, activeNeuralPack);
        const audio = audioRef.current;
        if (audio) {
          audio.loop = false;
          audio.volume = 1;
          audio.src = blobUrl;
          audio.playbackRate = rateRef.current;
          audio.onended = () => {
            setIsTestingVoice(false);
            URL.revokeObjectURL(blobUrl);
            bufferUrlsRef.current.delete(999998);
            sentenceBufferRef.current.delete(999998);
          };
          audio.onerror = () => {
            setIsTestingVoice(false);
          };
          setStatusNotice(`Testando voz offline: ${activeNeuralPack.name}.`);
          await audio.play();
          return;
        }
      } catch {
        setIsTestingVoice(false);
        setStatusNotice('Não foi possível reproduzir o teste da voz offline.');
        return;
      }
    }

    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setIsTestingVoice(false);
      setStatusNotice('Este navegador não oferece voz nativa do aparelho. Baixe uma voz offline.');
      return;
    }

    const voices = await ensureVoicesReady();
    const ptVoice = pickBestWebSpeechVoiceForLanguage(
      voices,
      'pt-BR',
      preferredWebSpeechURIRef.current
    );

    const runTestUtterance = (useDefaultVoice: boolean) => {
      cancelSpeechOnly();
      speechDelayTimerRef.current = window.setTimeout(() => {
        speechDelayTimerRef.current = null;
        const utterance = new SpeechSynthesisUtterance(sampleText);
        utterance.lang = 'pt-BR';
        if (ptVoice && !useDefaultVoice) {
          utterance.voice = ptVoice;
        }
        utterance.rate = rateRef.current;
        utterance.pitch = 1;
        activeUtteranceRef.current = utterance;

        utterance.onstart = () => {
          setStatusNotice(
            ptVoice && !useDefaultVoice
              ? `Testando voz: ${ptVoice.name} (${ptVoice.lang}).`
              : 'Testando voz padrão em Português do aparelho.'
          );
        };
        utterance.onend = () => {
          if (activeUtteranceRef.current === utterance) {
            activeUtteranceRef.current = null;
          }
          setIsTestingVoice(false);
        };
        utterance.onerror = (ev) => {
          if (activeUtteranceRef.current === utterance) {
            activeUtteranceRef.current = null;
          }
          if (ev.error === 'canceled' || ev.error === 'interrupted') {
            setIsTestingVoice(false);
            return;
          }
          if (ptVoice && !useDefaultVoice && ev.error !== 'not-allowed') {
            runTestUtterance(true);
            return;
          }
          setIsTestingVoice(false);
          setStatusNotice(
            'O aparelho não reproduziu o áudio de teste. Verifique o volume de mídia ou baixe uma voz offline.'
          );
        };

        try {
          if (window.speechSynthesis.paused) {
            window.speechSynthesis.resume();
          }
          window.speechSynthesis.speak(utterance);
          // Safety fallback in case headless/muted browser doesn't fire onend
          window.setTimeout(() => setIsTestingVoice(false), 7000);
        } catch {
          activeUtteranceRef.current = null;
          setIsTestingVoice(false);
          setStatusNotice('Não foi possível iniciar o teste de voz neste aparelho.');
        }
      }, CHROME_CANCEL_DELAY_MS);
    };

    runTestUtterance(false);
  }, [
    activeNeuralPack,
    cancelSpeechOnly,
    ensureVoicesReady,
    fetchSentenceAudioUrl,
    pauseInternal,
    unlockSpeechOnUserGesture,
  ]);

  // One-shot excerpt narration for the text selection floating menu ("Ouvir trecho")
  const speakSnippet = useCallback(
    (text: string, langCode?: LanguageCode) => {
      const clean = text.trim().slice(0, 600);
      if (!clean) return;
      const targetLang = langCode ?? sessionRef.current?.documentLanguage ?? 'pt-BR';
      pauseInternal();
      unlockSpeechOnUserGesture(targetLang);

      if (activeEngineRef.current === 'neural-offline' && activeNeuralPack) {
        void fetchSentenceAudioUrl(999999, clean, activeNeuralPack)
          .then(({ blobUrl }) => {
            const audio = audioRef.current;
            if (!audio) return;
            audio.loop = false;
            audio.volume = 1;
            audio.src = blobUrl;
            audio.playbackRate = rateRef.current;
            audio.onended = () => {
              URL.revokeObjectURL(blobUrl);
              bufferUrlsRef.current.delete(999999);
              sentenceBufferRef.current.delete(999999);
            };
            void audio.play().catch(() => {
              // Ignore autoplay rejections
            });
          })
          .catch(() => {
            setStatusNotice('Não foi possível reproduzir o trecho selecionado.');
          });
        return;
      }

      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        setStatusNotice('A voz do aparelho não está disponível neste navegador.');
        return;
      }

      void ensureVoicesReady().then((voices) => {
        const chunks = chunkLongSentence(clean, SAFE_SPEECH_CHUNK_CHARS);
        const voice = pickBestWebSpeechVoiceForLanguage(
          voices,
          targetLang,
          targetLang === 'pt-BR' ? preferredWebSpeechURIRef.current : undefined
        );
        const bcp47 = getLanguageBcp47(targetLang);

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
            if (voice) utterance.voice = voice;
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
    },
    [
      activeNeuralPack,
      cancelSpeechOnly,
      ensureVoicesReady,
      fetchSentenceAudioUrl,
      pauseInternal,
      unlockSpeechOnUserGesture,
    ]
  );

  // Sleep Timer configuration & 1s countdown while playing
  const setSleepTimer = useCallback((mode: SleepTimerMode) => {
    setSleepTimerModeState(mode);
    sleepTimerModeRef.current = mode;
    if (mode === 'off' || mode === 'end-of-page') {
      setSleepTimerRemainingSec(null);
    } else {
      setSleepTimerRemainingSec(Number(mode) * 60);
    }
  }, []);

  useEffect(() => {
    if (!isPlaying || sleepTimerRemainingSec === null) return;

    const timer = window.setInterval(() => {
      setSleepTimerRemainingSec((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          setSleepTimerModeState('off');
          sleepTimerModeRef.current = 'off';
          pauseInternal('Temporizador de sono concluído — narração pausada.');
          return null;
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [isPlaying, sleepTimerRemainingSec, pauseInternal]);

  // Register Android Lock Screen & Bluetooth Media Session handlers
  useEffect(() => {
    return registerMediaSessionHandlers({
      onPlay: () => play(),
      onPause: () => pause(),
      onPreviousSentence: () => previousSentence(),
      onNextSentence: () => nextSentence(),
      onStop: () => stop(),
    });
  }, [nextSentence, pause, play, previousSentence, stop]);

  // Manage Screen Wake Lock API based on user setting & playback state
  useEffect(() => {
    let active = true;

    const syncWakeLock = async () => {
      if (isPlaying && preferences.keepScreenAwake) {
        const acquired = await acquireScreenWakeLock();
        if (active) setWakeLockActive(acquired);
      } else {
        await releaseScreenWakeLock();
        if (active) setWakeLockActive(false);
      }
    };

    void syncWakeLock();

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void syncWakeLock();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      active = false;
      document.removeEventListener('visibilitychange', handleVisibility);
      void releaseScreenWakeLock();
    };
  }, [isPlaying, preferences.keepScreenAwake]);

  // Offline voice pack management actions
  const installVoicePack = useCallback(
    async (catalogId: string) => {
      setInstallingVoiceId(catalogId);
      setInstallProgress(5);
      try {
        const saved = await installCatalogVoicePack(catalogId, setInstallProgress);
        setInstalledVoicePacks((prev) => {
          const without = prev.filter((p) => p.id !== saved.id);
          return [saved, ...without];
        });
        onUpdatePreferences({
          ttsNeuralVoiceId: saved.id,
          ttsEnginePreference: 'auto',
        });
        onStorageChanged();
      } finally {
        setInstallingVoiceId(null);
        setInstallProgress(0);
      }
    },
    [onStorageChanged, onUpdatePreferences]
  );

  const importPiperOnnx = useCallback(
    async (onnxFile: File, jsonFile: File | null) => {
      const saved = await importCustomPiperOnnxPack(onnxFile, jsonFile);
      setInstalledVoicePacks((prev) => [saved, ...prev]);
      onUpdatePreferences({
        ttsNeuralVoiceId: saved.id,
        ttsEnginePreference: 'auto',
      });
      onStorageChanged();
    },
    [onStorageChanged, onUpdatePreferences]
  );

  const removeVoicePack = useCallback(
    async (id: string) => {
      await deleteVoicePack(id);
      clearNeuralBuffer();
      if (initializedVoiceIdRef.current === id) {
        initializedVoiceIdRef.current = null;
      }
      setInstalledVoicePacks((prev) => prev.filter((p) => p.id !== id));
      onStorageChanged();
    },
    [clearNeuralBuffer, onStorageChanged]
  );

  const remainingPageSeconds = useMemo(
    () => estimateRemainingSeconds(sessionSentences, currentSentenceIndex, preferences.ttsRate),
    [sessionSentences, currentSentenceIndex, preferences.ttsRate]
  );

  const value = useMemo<TTSContextValue>(
    () => ({
      activeEngine,
      enginePreference: preferences.ttsEnginePreference,
      webSpeechVoices,
      selectedWebSpeechVoiceURI: selectedWebSpeechVoice?.voiceURI ?? '',
      installedVoicePacks,
      activeNeuralVoiceId: activeNeuralPack?.id ?? '',
      installingVoiceId,
      installProgress,
      isPlaying,
      isBuffering,
      isTranslatingCurrent,
      isTestingVoice,
      bufferedAheadCount,
      currentSentenceIndex,
      totalSentencesInPage: sessionSentences.length,
      rate: preferences.ttsRate,
      sleepTimerMode,
      sleepTimerRemainingSec,
      remainingPageSeconds,
      statusNotice,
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
      importPiperOnnx,
      removeVoicePack,
    }),
    [
      activeEngine,
      preferences.ttsEnginePreference,
      preferences.ttsRate,
      preferences.narrationLanguageMode,
      webSpeechVoices,
      selectedWebSpeechVoice,
      installedVoicePacks,
      activeNeuralPack,
      installingVoiceId,
      installProgress,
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
      setSleepTimer,
      testVoice,
      setNarrationLanguageMode,
      speakSnippet,
      installVoicePack,
      importPiperOnnx,
      removeVoicePack,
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
