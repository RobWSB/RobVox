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
import {
  clearTranslationCache,
  getCachedTranslation,
  getTranslationCacheCount,
  saveCachedTranslation,
} from '../services/storage';
import {
  clearTransformersBrowserCache,
  deleteTranslationPack,
  getAllTranslationPacks,
  getCatalogItemById,
  getInstalledModelIds,
  recordDownloadedTranslationPack,
} from '../services/translationPackManager';
import {
  buildTranslationCacheKey,
  hasInstalledModelsForPair,
  parseMyMemoryPayload,
  toQuickOnlineLangCode,
} from '../utils/offlineTranslator';
import { chunkLongSentence } from '../utils/sentenceSplitter';
import { validateTranslationEndpointUrl } from '../utils/security';
import { useAppInstall } from './AppInstallContext';
import type {
  ActiveTranslationLevel,
  LanguageCode,
  TranslationLevelPreference,
  TranslationModelPackRecord,
  UserPreferences,
} from '../types/robvox';

export type NativeTranslatorAvailability =
  | 'available'
  | 'downloadable'
  | 'downloading'
  | 'unavailable'
  | 'unsupported';

interface ChromeTranslatorInstance {
  translate: (text: string) => Promise<string>;
  destroy?: () => void;
}

interface ChromeTranslatorMonitor {
  addEventListener: (
    event: 'downloadprogress',
    cb: (ev: { loaded?: number; total?: number }) => void
  ) => void;
}

interface ChromeTranslatorStatic {
  availability?: (opts: { sourceLanguage: string; targetLanguage: string }) => Promise<string>;
  capabilities?: () => Promise<{
    languagePairAvailable?: (src: string, tgt: string) => string;
  }>;
  create: (opts: {
    sourceLanguage: string;
    targetLanguage: string;
    monitor?: (monitor: ChromeTranslatorMonitor) => void;
  }) => Promise<ChromeTranslatorInstance>;
}

export interface TranslateSentenceRequest {
  pdfHash: string;
  pageNumber?: number;
  text: string;
  sourceLang: LanguageCode;
  targetLang: LanguageCode;
  bypassCache?: boolean;
  noPersist?: boolean;
}

export type TranslationStatus = 'ok' | 'needs-engine' | 'error' | 'offline' | 'quota-reached' | 'plan-locked';

export interface TranslateSentenceResult {
  translatedText: string;
  engine: ActiveTranslationLevel;
  fromCache: boolean;
  status: TranslationStatus;
  errorReason?: string;
}

interface TranslationContextValue {
  // Priority 1: Native Browser Translator (window.Translator / self.ai.translator)
  nativeApiSupported: boolean;
  nativeAvailability: NativeTranslatorAvailability;
  nativeDownloadProgress: number | null;
  checkNativeAvailability: (
    sourceLang: LanguageCode,
    targetLang: LanguageCode
  ) => Promise<NativeTranslatorAvailability>;
  prepareNativeTranslator: (
    sourceLang: LanguageCode,
    targetLang: LanguageCode
  ) => Promise<boolean>;

  // Priority 2: Real Offline OPUS-MT (@huggingface/transformers in Web Worker)
  installedPacks: TranslationModelPackRecord[];
  installingPackId: string | null;
  packInstallProgress: number;
  hasOfflinePackForPair: (sourceLang: LanguageCode, targetLang: LanguageCode) => boolean;
  installOfflinePack: (catalogId: string) => Promise<void>;
  removeOfflinePack: (id: string) => Promise<void>;

  // Priority 3a: Practical Opt-in Quick Online Translation (OFF by default)
  quickOnlineEnabled: boolean;
  setQuickOnlineEnabled: (enabled: boolean) => void;

  // Priority 3b: Custom API with own key (OFF by default)
  level3Ready: boolean;

  // Engine readiness & stats
  isOnline: boolean;
  autoTranslateWhenOnline: boolean;
  activeLevel: ActiveTranslationLevel;
  levelPreference: TranslationLevelPreference;
  isPairReadyForTranslation: (sourceLang: LanguageCode, targetLang: LanguageCode) => boolean;
  cacheCount: number;
  refreshCacheCount: () => Promise<void>;
  clearCache: () => Promise<void>;

  // Core translation operations
  translateSentence: (req: TranslateSentenceRequest) => Promise<TranslateSentenceResult>;
  translateBatch: (
    pdfHash: string,
    items: Array<{ index: number; text: string }>,
    sourceLang: LanguageCode,
    targetLang: LanguageCode,
    onItemDone?: (
      index: number,
      translatedText: string,
      completedCount: number,
      total: number,
      status?: TranslationStatus,
      errorReason?: string
    ) => void,
    signal?: AbortSignal,
    pageNumber?: number
  ) => Promise<{ translations: Record<number, string>; status: TranslationStatus; errorReason?: string }>;
}

const TranslationContext = createContext<TranslationContextValue | null>(null);

interface TranslationProviderProps {
  preferences: UserPreferences;
  onUpdatePreferences: (patch: Partial<UserPreferences>) => void;
  onStorageChanged: () => void;
  children: ReactNode;
}

function getChromeTranslatorStatic(): ChromeTranslatorStatic | null {
  if (typeof globalThis === 'undefined') return null;
  const g = globalThis as unknown as {
    Translator?: ChromeTranslatorStatic;
    ai?: { translator?: ChromeTranslatorStatic };
    translation?: { createTranslator?: ChromeTranslatorStatic['create'] };
  };
  const api = g.Translator ?? g.ai?.translator;
  if (api && typeof api.create === 'function') {
    return api;
  }
  return null;
}

function toTranslatorLangTag(code: LanguageCode): string {
  return code === 'pt-BR' ? 'pt' : code;
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs = 10000): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
  }
}

export function TranslationProvider({
  preferences,
  onUpdatePreferences,
  onStorageChanged,
  children,
}: TranslationProviderProps) {
  const { activePlan, isOnline, consumeTranslatedPage } = useAppInstall();
  const workerRef = useRef<Worker | null>(null);
  const pendingWorkerRef = useRef<
    Map<
      string,
      {
        resolve: (value: string) => void;
        reject: (err: Error) => void;
        onProgress?: (pct: number) => void;
      }
    >
  >(new Map());
  const nativeTranslatorsRef = useRef<Map<string, ChromeTranslatorInstance>>(new Map());
  const memoryCacheRef = useRef<Map<string, TranslateSentenceResult>>(new Map());

  const [nativeAvailability, setNativeAvailability] = useState<NativeTranslatorAvailability>(() =>
    getChromeTranslatorStatic() ? 'downloadable' : 'unsupported'
  );
  const [nativeDownloadProgress, setNativeDownloadProgress] = useState<number | null>(null);
  const [installedPacks, setInstalledPacks] = useState<TranslationModelPackRecord[]>([]);
  const [installingPackId, setInstallingPackId] = useState<string | null>(null);
  const [packInstallProgress, setPackInstallProgress] = useState(0);
  const [cacheCount, setCacheCount] = useState(0);

  const nativeApiSupported = useMemo(() => Boolean(getChromeTranslatorStatic()), []);

  const installedModelIds = useMemo(
    () => getInstalledModelIds(installedPacks),
    [installedPacks]
  );

  const autoTranslateWhenOnline = preferences.autoTranslateWhenOnline !== false;
  // Paid plans (Basic / Plus) can translate automatically when online if `autoTranslateWhenOnline` is enabled
  const quickOnlineEnabled =
    Boolean(preferences.quickOnlineTranslationEnabled) ||
    (autoTranslateWhenOnline && activePlan !== 'free');
  const quickOnlineEnabledRef = useRef<boolean>(quickOnlineEnabled);
  useEffect(() => {
    quickOnlineEnabledRef.current = quickOnlineEnabled;
  }, [quickOnlineEnabled]);

  const level3Ready = useMemo(() => {
    if (!preferences.level3Enabled || !preferences.level3PrivacyAccepted) return false;
    if (!preferences.level3ApiKey.trim()) return false;
    return validateTranslationEndpointUrl(preferences.level3EndpointUrl).valid;
  }, [
    preferences.level3ApiKey,
    preferences.level3Enabled,
    preferences.level3EndpointUrl,
    preferences.level3PrivacyAccepted,
  ]);

  const hasOfflinePackForPair = useCallback(
    (sourceLang: LanguageCode, targetLang: LanguageCode) => {
      if (sourceLang === targetLang) return true;
      return hasInstalledModelsForPair(installedModelIds, sourceLang, targetLang);
    },
    [installedModelIds]
  );

  const activeLevel: ActiveTranslationLevel = useMemo(() => {
    const pref = preferences.translationLevelPreference;
    if (pref === 'custom-api' && level3Ready) return 'custom-api';
    if (pref === 'quick-online' && quickOnlineEnabled) return 'quick-online';
    if (pref === 'native' && nativeApiSupported && nativeAvailability === 'available') {
      return 'native';
    }
    if (pref === 'offline-worker') return 'offline-worker';

    // Auto priority cascade:
    // 1) Native browser translator (if readily available)
    if (nativeApiSupported && nativeAvailability === 'available') {
      return 'native';
    }
    // 2) Downloaded real offline OPUS-MT model pack
    if (installedPacks.length > 0) {
      return 'offline-worker';
    }
    // 3) Opt-in Quick Online Translation (if turned on by user)
    if (quickOnlineEnabled) {
      return 'quick-online';
    }
    // 4) Opt-in Custom API key (if configured)
    if (level3Ready) {
      return 'custom-api';
    }
    return 'offline-worker';
  }, [
    installedPacks.length,
    level3Ready,
    nativeApiSupported,
    nativeAvailability,
    preferences.translationLevelPreference,
    quickOnlineEnabled,
  ]);

  const isPairReadyForTranslation = useCallback(
    (sourceLang: LanguageCode, targetLang: LanguageCode): boolean => {
      if (sourceLang === targetLang) return true;
      if (nativeApiSupported && nativeAvailability === 'available') return true;
      if (hasOfflinePackForPair(sourceLang, targetLang)) return true;
      if (quickOnlineEnabledRef.current) return true;
      if (level3Ready) return true;
      return false;
    },
    [
      hasOfflinePackForPair,
      level3Ready,
      nativeApiSupported,
      nativeAvailability,
    ]
  );

  const setQuickOnlineEnabled = useCallback(
    (enabled: boolean) => {
      quickOnlineEnabledRef.current = enabled;
      onUpdatePreferences({
        quickOnlineTranslationEnabled: enabled,
        quickOnlinePrivacyAccepted: enabled ? true : preferences.quickOnlinePrivacyAccepted,
        translationLevelPreference:
          !enabled && preferences.translationLevelPreference === 'quick-online'
            ? 'auto'
            : preferences.translationLevelPreference,
      });
    },
    [
      onUpdatePreferences,
      preferences.quickOnlinePrivacyAccepted,
      preferences.translationLevelPreference,
    ]
  );

  const refreshCacheCount = useCallback(async () => {
    try {
      const count = await getTranslationCacheCount();
      setCacheCount(count);
    } catch {
      // Ignore IDB errors
    }
  }, []);

  // Load installed real offline OPUS-MT packs + cache count on mount
  useEffect(() => {
    let active = true;
    Promise.all([getAllTranslationPacks(), getTranslationCacheCount()])
      .then(([packs, count]) => {
        if (!active) return;
        // Filter out any legacy placeholder packs that didn't use the real Transformers.js format
        const validPacks: TranslationModelPackRecord[] = [];
        for (const pack of packs) {
          if (pack.sizeBytes >= 10 * 1024 * 1024) {
            validPacks.push(pack);
          } else {
            // Silently remove legacy dummy placeholder record from earlier build
            void deleteTranslationPack(pack.id);
          }
        }
        setInstalledPacks(validPacks);
        setCacheCount(count);
      })
      .catch(() => {
        // Ignore IDB errors
      });
    return () => {
      active = false;
    };
  }, []);

  // Priority 1: Check native browser translator availability safely
  const checkNativeAvailability = useCallback(
    async (
      sourceLang: LanguageCode,
      targetLang: LanguageCode
    ): Promise<NativeTranslatorAvailability> => {
      const api = getChromeTranslatorStatic();
      if (!api) {
        setNativeAvailability('unsupported');
        return 'unsupported';
      }
      if (sourceLang === targetLang) {
        setNativeAvailability('available');
        return 'available';
      }
      try {
        const src = toTranslatorLangTag(sourceLang);
        const tgt = toTranslatorLangTag(targetLang);
        let status = 'unavailable';
        if (typeof api.availability === 'function') {
          status = await api.availability({
            sourceLanguage: src,
            targetLanguage: tgt,
          });
        } else if (typeof api.capabilities === 'function') {
          const caps = await api.capabilities();
          status = caps?.languagePairAvailable?.(src, tgt) ?? 'unavailable';
        }
        const normalized: NativeTranslatorAvailability =
          status === 'available' || status === 'readily'
            ? 'available'
            : status === 'downloadable' || status === 'after-download'
              ? 'downloadable'
              : status === 'downloading'
                ? 'downloading'
                : 'unavailable';
        setNativeAvailability(normalized);
        return normalized;
      } catch {
        setNativeAvailability('unavailable');
        return 'unavailable';
      }
    },
    []
  );

  useEffect(() => {
    if (nativeApiSupported) {
      void checkNativeAvailability('en', 'pt-BR');
    }
  }, [checkNativeAvailability, nativeApiSupported]);

  // Triggered under user action (or automatically if already 'available')
  const prepareNativeTranslator = useCallback(
    async (sourceLang: LanguageCode, targetLang: LanguageCode): Promise<boolean> => {
      const api = getChromeTranslatorStatic();
      if (!api) {
        setNativeAvailability('unsupported');
        return false;
      }
      const pairKey = `${toTranslatorLangTag(sourceLang)}->${toTranslatorLangTag(targetLang)}`;
      const existing = nativeTranslatorsRef.current.get(pairKey);
      if (existing) {
        setNativeAvailability('available');
        return true;
      }

      try {
        setNativeAvailability('downloading');
        setNativeDownloadProgress(5);
        const instance = await api.create({
          sourceLanguage: toTranslatorLangTag(sourceLang),
          targetLanguage: toTranslatorLangTag(targetLang),
          monitor(monitor) {
            monitor.addEventListener('downloadprogress', (ev) => {
              const loaded = ev.loaded ?? 0;
              const total = ev.total ?? 1;
              const pct = total > 0 ? Math.min(100, Math.round((loaded / total) * 100)) : 50;
              setNativeDownloadProgress(pct);
            });
          },
        });
        nativeTranslatorsRef.current.set(pairKey, instance);
        setNativeDownloadProgress(100);
        setNativeAvailability('available');
        setTimeout(() => setNativeDownloadProgress(null), 600);
        return true;
      } catch {
        setNativeDownloadProgress(null);
        setNativeAvailability('unavailable');
        return false;
      }
    },
    []
  );

  // Lazily spawn the real OPUS-MT Transformers.js Web Worker
  const ensureOfflineWorker = useCallback((): Worker | null => {
    if (typeof Worker === 'undefined') return null;
    if (!workerRef.current) {
      const worker = new Worker(new URL('../workers/offlineTranslate.worker.ts', import.meta.url), {
        type: 'module',
      });
      worker.onmessage = (event: MessageEvent) => {
        const data = event.data as
          | { type: 'PROGRESS'; requestId: string; progress: number }
          | { type: 'LOADED'; requestId: string; modelIds: string[] }
          | { type: 'RESULT'; requestId: string; translatedText: string }
          | { type: 'ERROR'; requestId: string; message: string };

        const pending = pendingWorkerRef.current.get(data.requestId);
        if (!pending) return;

        if (data.type === 'PROGRESS') {
          pending.onProgress?.(data.progress);
        } else if (data.type === 'LOADED') {
          pendingWorkerRef.current.delete(data.requestId);
          pending.resolve('LOADED');
        } else if (data.type === 'RESULT') {
          pendingWorkerRef.current.delete(data.requestId);
          pending.resolve(data.translatedText);
        } else if (data.type === 'ERROR') {
          pendingWorkerRef.current.delete(data.requestId);
          pending.reject(new Error(data.message));
        }
      };
      worker.onerror = (err) => {
        for (const [reqId, pending] of pendingWorkerRef.current.entries()) {
          pendingWorkerRef.current.delete(reqId);
          pending.reject(new Error(err.message || 'Falha no motor de tradução offline.'));
        }
      };
      workerRef.current = worker;
    }
    return workerRef.current;
  }, []);

  useEffect(() => {
    return () => {
      if (workerRef.current) {
        workerRef.current.postMessage({ type: 'DISPOSE' });
        workerRef.current.terminate();
        workerRef.current = null;
      }
      for (const tr of nativeTranslatorsRef.current.values()) {
        tr.destroy?.();
      }
      nativeTranslatorsRef.current.clear();
    };
  }, []);

  // Priority 2: Real OPUS-MT translation in Web Worker (only when pack is installed)
  const translateWithOfflineOpusWorker = useCallback(
    async (text: string, sourceLang: LanguageCode, targetLang: LanguageCode): Promise<string> => {
      const worker = ensureOfflineWorker();
      if (!worker) {
        throw new Error('Tradução offline não suportada neste navegador.');
      }
      const requestId = `tr-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      return new Promise<string>((resolve, reject) => {
        const timeout = window.setTimeout(() => {
          if (pendingWorkerRef.current.has(requestId)) {
            pendingWorkerRef.current.delete(requestId);
            reject(new Error('O tradutor offline demorou demais para responder.'));
          }
        }, 45000);

        pendingWorkerRef.current.set(requestId, {
          resolve: (res) => {
            window.clearTimeout(timeout);
            resolve(res);
          },
          reject: (err) => {
            window.clearTimeout(timeout);
            reject(err);
          },
        });

        worker.postMessage({
          type: 'TRANSLATE',
          requestId,
          text,
          sourceLang,
          targetLang,
        });
      });
    },
    [ensureOfflineWorker]
  );

  // Priority 3a: Automatic / Opt-in Online Translation with strict 4s timeout (never stalls narration)
  const translateWithQuickOnline = useCallback(
    async (text: string, sourceLang: LanguageCode, targetLang: LanguageCode): Promise<string> => {
      if (!quickOnlineEnabledRef.current) {
        throw new Error('Tradução online está desativada.');
      }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        throw new Error('Sem conexão com a internet no momento.');
      }

      const src = toQuickOnlineLangCode(sourceLang);
      const tgt = targetLang === 'pt-BR' ? 'pt-BR' : toQuickOnlineLangCode(targetLang);
      const myMemoryPair = `${src}|${tgt}`;

      const chunks = text.length > 440 ? chunkLongSentence(text, 420) : [text];
      const translatedChunks: string[] = [];

      for (const chunk of chunks) {
        const mmUrl =
          `https://api.mymemory.translated.net/get?q=${encodeURIComponent(chunk)}` +
          `&langpair=${encodeURIComponent(myMemoryPair)}`;
        // Strict 4s timeout so narration never stalls on slow or unstable networks
        const res = await fetchWithTimeout(mmUrl, { method: 'GET' }, 4000);
        if (!res.ok) {
          throw new Error('Serviço de tradução temporariamente indisponível.');
        }
        const payload: unknown = await res.json();
        const parsed = parseMyMemoryPayload(payload);
        if (!parsed) {
          throw new Error(
            'Limite temporário da tradução online atingido. Continuando leitura normalmente.'
          );
        }
        translatedChunks.push(parsed);
      }

      const combined = translatedChunks.join(' ').trim();
      if (combined) return combined;

      throw new Error('Não foi possível conectar ao serviço de tradução online.');
    },
    []
  );

  // Priority 3b: Opt-in Custom HTTPS API with user's own key (OFF by default)
  const translateWithCustomApi = useCallback(
    async (text: string, sourceLang: LanguageCode, targetLang: LanguageCode): Promise<string> => {
      if (!preferences.level3Enabled || !preferences.level3PrivacyAccepted) {
        throw new Error('Serviço externo personalizado desativado.');
      }
      const urlCheck = validateTranslationEndpointUrl(preferences.level3EndpointUrl);
      if (!urlCheck.valid) {
        throw new Error(urlCheck.reason);
      }

      const apiKey = preferences.level3ApiKey.trim();
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      };
      if (preferences.level3ProviderType === 'custom-json' && apiKey) {
        headers.Authorization = `Bearer ${apiKey}`;
      }

      const body =
        preferences.level3ProviderType === 'libretranslate'
          ? JSON.stringify({
              q: text,
              source: toTranslatorLangTag(sourceLang),
              target: toTranslatorLangTag(targetLang),
              format: 'text',
              api_key: apiKey,
            })
          : JSON.stringify({
              text,
              sourceLang,
              targetLang,
            });

      const response = await fetchWithTimeout(
        urlCheck.href,
        {
          method: 'POST',
          headers,
          body,
        },
        12000
      );

      if (!response.ok) {
        throw new Error(`O serviço externo retornou erro ${response.status}.`);
      }

      const data = (await response.json()) as {
        translatedText?: string;
        translation?: string;
        text?: string;
      };
      const output = data.translatedText ?? data.translation ?? data.text;
      if (typeof output !== 'string' || !output.trim()) {
        throw new Error('Resposta inválida do serviço de tradução.');
      }
      return output.trim();
    },
    [
      preferences.level3ApiKey,
      preferences.level3Enabled,
      preferences.level3EndpointUrl,
      preferences.level3PrivacyAccepted,
      preferences.level3ProviderType,
    ]
  );

  const tryNativeTranslate = useCallback(
    async (text: string, sourceLang: LanguageCode, targetLang: LanguageCode): Promise<string | null> => {
      const api = getChromeTranslatorStatic();
      if (!api) return null;

      const pairKey = `${toTranslatorLangTag(sourceLang)}->${toTranslatorLangTag(targetLang)}`;
      let instance = nativeTranslatorsRef.current.get(pairKey);

      if (!instance) {
        const avail = await checkNativeAvailability(sourceLang, targetLang);
        if (avail === 'available') {
          try {
            instance = await api.create({
              sourceLanguage: toTranslatorLangTag(sourceLang),
              targetLanguage: toTranslatorLangTag(targetLang),
            });
            nativeTranslatorsRef.current.set(pairKey, instance);
          } catch {
            return null;
          }
        }
      }

      if (!instance) return null;
      try {
        const res = await instance.translate(text);
        return typeof res === 'string' && res.trim() ? res.trim() : null;
      } catch {
        return null;
      }
    },
    [checkNativeAvailability]
  );

  // Core sentence translation integrated with 3-Plan quotas, vault cache & offline continuity
  const translateSentence = useCallback(
    async (req: TranslateSentenceRequest): Promise<TranslateSentenceResult> => {
      const cleanSource = req.text.trim();
      if (!cleanSource || req.sourceLang === req.targetLang) {
        return {
          translatedText: cleanSource,
          engine: activeLevel,
          fromCache: true,
          status: 'ok',
        };
      }

      // 1. Commercial 3-plan gate: Free plan locks translation
      if (activePlan === 'free') {
        return {
          translatedText: cleanSource,
          engine: activeLevel,
          fromCache: false,
          status: 'plan-locked',
          errorReason: 'Tradução disponível nos planos RobVox Básico e Plus.',
        };
      }

      const cacheKey = buildTranslationCacheKey(
        req.pdfHash || 'ad-hoc',
        req.sourceLang,
        req.targetLang,
        cleanSource
      );

      // 2. Always check local vault cache first (instant offline continuity & never double-charges Basic quota!)
      if (!req.bypassCache && !req.noPersist) {
        const memHit = memoryCacheRef.current.get(cacheKey);
        if (memHit && memHit.status === 'ok') {
          return { ...memHit, fromCache: true };
        }

        try {
          const idbHit = await getCachedTranslation(cacheKey);
          if (idbHit && idbHit.translatedText.trim()) {
            const res: TranslateSentenceResult = {
              translatedText: idbHit.translatedText,
              engine: idbHit.engine,
              fromCache: true,
              status: 'ok',
            };
            memoryCacheRef.current.set(cacheKey, res);
            return res;
          }
        } catch {
          // Proceed without cache on IDB read error
        }
      }

      // 3. Basic plan monthly page quota (20 distinct translated pages/month; cached page never charged twice)
      if (activePlan === 'basic' && !req.noPersist) {
        const pageQuotaKey = `${req.pdfHash || 'doc'}:p${req.pageNumber ?? 1}:${req.targetLang}`;
        const quota = consumeTranslatedPage(pageQuotaKey);
        if (!quota.allowed) {
          return {
            translatedText: cleanSource,
            engine: activeLevel,
            fromCache: false,
            status: 'quota-reached',
            errorReason:
              'Você atingiu as 20 páginas traduzidas deste mês no plano Básico. Continuando no idioma original (ou libere tradução ilimitada no RobVox Plus).',
          };
        }
      }

      // Build ordered list of REAL engines eligible according to user preference & online status
      const pref = preferences.translationLevelPreference;
      const offlineReady = hasOfflinePackForPair(req.sourceLang, req.targetLang);
      const quickOnlineNow = quickOnlineEnabledRef.current && isOnline;
      const enginesToTry: ActiveTranslationLevel[] = [];

      if (pref === 'custom-api') {
        if (level3Ready && isOnline) enginesToTry.push('custom-api');
      } else if (pref === 'quick-online') {
        if (quickOnlineNow) enginesToTry.push('quick-online');
      } else if (pref === 'native') {
        if (nativeApiSupported) enginesToTry.push('native');
      } else if (pref === 'offline-worker') {
        if (offlineReady) enginesToTry.push('offline-worker');
      } else {
        if (nativeApiSupported && nativeAvailability === 'available') {
          enginesToTry.push('native');
        }
        if (offlineReady) {
          enginesToTry.push('offline-worker');
        }
        if (quickOnlineNow) {
          enginesToTry.push('quick-online');
        }
        if (level3Ready && isOnline) {
          enginesToTry.push('custom-api');
        }
      }

      if (enginesToTry.length === 0) {
        if (!isOnline) {
          return {
            translatedText: cleanSource,
            engine: activeLevel,
            fromCache: false,
            status: 'offline',
            errorReason: 'Sem internet • Narrando normalmente no idioma original.',
          };
        }
        return {
          translatedText: cleanSource,
          engine: activeLevel,
          fromCache: false,
          status: 'needs-engine',
          errorReason:
            'Ative a Tradução automática quando conectado nos Ajustes para traduzir este documento.',
        };
      }

      let lastError = 'Não foi possível traduzir esta frase no momento.';

      for (const engine of enginesToTry) {
        try {
          let translatedText: string | null = null;
          if (engine === 'native') {
            translatedText = await tryNativeTranslate(cleanSource, req.sourceLang, req.targetLang);
          } else if (engine === 'offline-worker') {
            translatedText = await translateWithOfflineOpusWorker(
              cleanSource,
              req.sourceLang,
              req.targetLang
            );
          } else if (engine === 'quick-online') {
            translatedText = await translateWithQuickOnline(
              cleanSource,
              req.sourceLang,
              req.targetLang
            );
          } else if (engine === 'custom-api') {
            translatedText = await translateWithCustomApi(
              cleanSource,
              req.sourceLang,
              req.targetLang
            );
          }

          if (translatedText && translatedText.trim()) {
            const finalResult: TranslateSentenceResult = {
              translatedText: translatedText.trim(),
              engine,
              fromCache: false,
              status: 'ok',
            };
            if (!req.noPersist) {
              memoryCacheRef.current.set(cacheKey, finalResult);

              try {
                await saveCachedTranslation({
                  cacheKey,
                  pdfHash: req.pdfHash || 'ad-hoc',
                  sourceLang: req.sourceLang,
                  targetLang: req.targetLang,
                  sourceText: cleanSource,
                  translatedText: finalResult.translatedText,
                  engine,
                  updatedAt: Date.now(),
                });
                setCacheCount((prev) => prev + 1);
              } catch {
                // Ignore cache write errors
              }
            }

            return finalResult;
          }
        } catch (err) {
          if (err instanceof Error && err.message) {
            lastError = err.message;
          }
        }
      }

      return {
        translatedText: cleanSource,
        engine: enginesToTry[0],
        fromCache: false,
        status: 'error',
        errorReason: lastError,
      };
    },
    [
      activeLevel,
      activePlan,
      consumeTranslatedPage,
      hasOfflinePackForPair,
      isOnline,
      level3Ready,
      nativeApiSupported,
      nativeAvailability,
      preferences.translationLevelPreference,
      quickOnlineEnabled,
      translateWithCustomApi,
      translateWithOfflineOpusWorker,
      translateWithQuickOnline,
      tryNativeTranslate,
    ]
  );

  const translateBatch = useCallback(
    async (
      pdfHash: string,
      items: Array<{ index: number; text: string }>,
      sourceLang: LanguageCode,
      targetLang: LanguageCode,
      onItemDone?: (
        index: number,
        translatedText: string,
        completedCount: number,
        total: number,
        status?: TranslationStatus,
        errorReason?: string
      ) => void,
      signal?: AbortSignal,
      pageNumber?: number
    ): Promise<{
      translations: Record<number, string>;
      status: TranslationStatus;
      errorReason?: string;
    }> => {
      const translations: Record<number, string> = {};
      const total = items.length;
      let batchStatus: TranslationStatus = 'ok';
      let lastError: string | undefined;

      for (let i = 0; i < total; i += 1) {
        if (signal?.aborted) break;
        const item = items[i];
        const res = await translateSentence({
          pdfHash,
          pageNumber,
          text: item.text,
          sourceLang,
          targetLang,
        });

        if (res.status === 'needs-engine') {
          batchStatus = 'needs-engine';
          lastError = res.errorReason;
          onItemDone?.(item.index, res.translatedText, i + 1, total, 'needs-engine', res.errorReason);
          break;
        }

        if (res.status === 'ok') {
          translations[item.index] = res.translatedText;
        } else {
          batchStatus = 'error';
          lastError = res.errorReason;
        }

        onItemDone?.(item.index, res.translatedText, i + 1, total, res.status, res.errorReason);
      }

      return { translations, status: batchStatus, errorReason: lastError };
    },
    [translateSentence]
  );

  // Download and cache real OPUS-MT ONNX model via @huggingface/transformers Worker
  const installOfflinePack = useCallback(
    async (catalogId: string) => {
      const item = getCatalogItemById(catalogId);
      if (!item) {
        throw new Error('Pacote de idioma não encontrado.');
      }

      const worker = ensureOfflineWorker();
      if (!worker) {
        throw new Error('Este navegador não suporta pacotes de tradução offline.');
      }

      setInstallingPackId(catalogId);
      setPackInstallProgress(2);

      const requestId = `load-${catalogId}-${Date.now()}`;
      try {
        await new Promise<string>((resolve, reject) => {
          pendingWorkerRef.current.set(requestId, {
            resolve,
            reject,
            onProgress: (pct) => setPackInstallProgress(pct),
          });
          worker.postMessage({
            type: 'LOAD_MODELS',
            requestId,
            modelIds: item.modelIds,
          });
        });

        setPackInstallProgress(100);
        const saved = await recordDownloadedTranslationPack(catalogId);
        setInstalledPacks((prev) => [saved, ...prev.filter((p) => p.id !== saved.id)]);
        onStorageChanged();
      } finally {
        setInstallingPackId(null);
        setPackInstallProgress(0);
      }
    },
    [ensureOfflineWorker, onStorageChanged]
  );

  const removeOfflinePack = useCallback(
    async (id: string) => {
      await deleteTranslationPack(id);
      const remaining = installedPacks.filter((p) => p.id !== id);
      setInstalledPacks(remaining);
      if (remaining.length === 0) {
        workerRef.current?.postMessage({ type: 'DISPOSE' });
        await clearTransformersBrowserCache();
      }
      onStorageChanged();
    },
    [installedPacks, onStorageChanged]
  );

  const clearCache = useCallback(async () => {
    memoryCacheRef.current.clear();
    await clearTranslationCache();
    setCacheCount(0);
    onStorageChanged();
  }, [onStorageChanged]);

  const value = useMemo<TranslationContextValue>(
    () => ({
      nativeApiSupported,
      nativeAvailability,
      nativeDownloadProgress,
      checkNativeAvailability,
      prepareNativeTranslator,
      installedPacks,
      installingPackId,
      packInstallProgress,
      hasOfflinePackForPair,
      installOfflinePack,
      removeOfflinePack,
      quickOnlineEnabled,
      setQuickOnlineEnabled,
      level3Ready,
      isOnline,
      autoTranslateWhenOnline,
      activeLevel,
      levelPreference: preferences.translationLevelPreference,
      isPairReadyForTranslation,
      cacheCount,
      refreshCacheCount,
      clearCache,
      translateSentence,
      translateBatch,
    }),
    [
      activeLevel,
      autoTranslateWhenOnline,
      cacheCount,
      checkNativeAvailability,
      clearCache,
      hasOfflinePackForPair,
      installOfflinePack,
      installedPacks,
      installingPackId,
      isOnline,
      isPairReadyForTranslation,
      level3Ready,
      nativeApiSupported,
      nativeAvailability,
      nativeDownloadProgress,
      packInstallProgress,
      preferences.translationLevelPreference,
      prepareNativeTranslator,
      quickOnlineEnabled,
      refreshCacheCount,
      removeOfflinePack,
      setQuickOnlineEnabled,
      translateBatch,
      translateSentence,
    ]
  );

  return <TranslationContext.Provider value={value}>{children}</TranslationContext.Provider>;
}

export function useTranslation(): TranslationContextValue {
  const ctx = useContext(TranslationContext);
  if (!ctx) {
    throw new Error('useTranslation deve ser usado dentro de TranslationProvider.');
  }
  return ctx;
}
