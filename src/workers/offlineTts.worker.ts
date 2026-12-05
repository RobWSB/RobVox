import { encodePcmFloat32ToWav } from '../utils/wavGenerator';
import {
  KOKORO_MODEL_ID,
  computeDownloadPercent,
  normalizeDownloadableVoiceId,
  sanitizeTextForOfflineSpeech,
  type DownloadableVoiceId,
  type OfflineVoiceEngine,
  type OfflineVoicePackId,
} from '../utils/offlineVoicePacks';

type WorkerRequest =
  | {
      type: 'DOWNLOAD_PACK';
      requestId: string;
      packId: OfflineVoicePackId;
    }
  | {
      type: 'REMOVE_PACK';
      requestId: string;
      packId: OfflineVoicePackId;
    }
  | {
      type: 'SYNTHESIZE';
      requestId: string;
      utteranceId: number;
      engine: OfflineVoiceEngine;
      modelVoiceId: string;
      text: string;
      speed?: number;
    }
  | {
      type: 'CANCEL_BATCH';
      minValidUtteranceId: number;
    }
  | {
      type: 'DISPOSE';
    };

interface PiperProgressInfo {
  loaded: number;
  total: number;
}

interface PiperSession {
  ready: boolean;
  init(): Promise<void>;
  predict(text: string): Promise<Blob>;
}

interface PiperModule {
  ONNX_BASE: string;
  WASM_BASE: string;
  TtsSession: new (options: {
    voiceId: string;
    wasmPaths?: {
      onnxWasm: string;
      piperData: string;
      piperWasm: string;
    };
    progress?: (p: PiperProgressInfo) => void;
  }) => PiperSession;
  download(voiceId: string, progress?: (p: PiperProgressInfo) => void): Promise<void>;
  remove(voiceId: string): Promise<void>;
}

interface KokoroInstance {
  tokenizer: (
    text: string,
    options?: { truncation?: boolean }
  ) => { input_ids: unknown };
  generate_from_ids: (
    inputIds: unknown,
    options: { voice: string; speed?: number }
  ) => Promise<{ audio: Float32Array; sampling_rate?: number }>;
}

interface KokoroModule {
  KokoroTTS: {
    from_pretrained: (
      modelId: string,
      options: {
        device: 'webgpu' | 'wasm';
        dtype: 'q8' | 'q4' | 'q4f16';
        progress_callback?: (info: {
          file?: string;
          loaded?: number;
          total?: number;
          progress?: number;
        }) => void;
      }
    ) => Promise<KokoroInstance>;
  };
}

interface PhonemizerModule {
  phonemize: (text: string, language?: string) => Promise<string[]>;
}

const PIPER_ESM_URL = 'https://cdn.jsdelivr.net/npm/@mintplex-labs/piper-tts-web@1.0.5/+esm';
const KOKORO_ESM_URL = 'https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/+esm';
const PHONEMIZER_ESM_URL = 'https://cdn.jsdelivr.net/npm/phonemizer@1.2.1/+esm';

const PIPER_VOICE_ID = 'pt_BR-faber-medium' as const;
const KOKORO_PT_VOICES = ['pf_dora', 'pm_alex'] as const;
const KOKORO_VOICES_CACHE_NAME = 'kokoro-voices';
const KOKORO_VOICE_BASE_URL = `https://huggingface.co/${KOKORO_MODEL_ID}/resolve/main/voices`;

let piperModulePromise: Promise<PiperModule> | null = null;
let kokoroModulePromise: Promise<KokoroModule> | null = null;
let piperSession: PiperSession | null = null;
let piperInitPromise: Promise<PiperSession> | null = null;
let kokoroInstance: KokoroInstance | null = null;
let kokoroInitPromise: Promise<KokoroInstance> | null = null;
let phonemizerFn: ((text: string, language?: string) => Promise<string[]>) | null = null;
let minValidUtteranceId = 0;

async function importRemoteEsm<T>(url: string): Promise<T> {
  return (await import(/* @vite-ignore */ url)) as T;
}

function loadPiperModule(): Promise<PiperModule> {
  if (!piperModulePromise) {
    piperModulePromise = importRemoteEsm<PiperModule>(PIPER_ESM_URL).catch((err) => {
      piperModulePromise = null;
      throw err;
    });
  }
  return piperModulePromise;
}

function loadKokoroModule(): Promise<KokoroModule> {
  if (!kokoroModulePromise) {
    kokoroModulePromise = importRemoteEsm<KokoroModule>(KOKORO_ESM_URL).catch((err) => {
      kokoroModulePromise = null;
      throw err;
    });
  }
  return kokoroModulePromise;
}

function classifyErrorCode(err: unknown): 'MEMORY' | 'NETWORK' | 'RUNTIME' {
  const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
  if (
    msg.includes('memory') ||
    msg.includes('oom') ||
    msg.includes('allocation') ||
    msg.includes('out of bounds')
  ) {
    return 'MEMORY';
  }
  if (
    msg.includes('fetch') ||
    msg.includes('network') ||
    msg.includes('failed to fetch') ||
    msg.includes('offline') ||
    msg.includes('http') ||
    msg.includes('404') ||
    msg.includes('503')
  ) {
    return 'NETWORK';
  }
  return 'RUNTIME';
}

function postProgress(requestId: string, progress: number, statusLabel?: string): void {
  self.postMessage({
    type: 'PROGRESS',
    requestId,
    progress: Math.max(0, Math.min(100, Math.round(progress))),
    statusLabel,
  });
}

function resolvePiperWasmPaths(piper: PiperModule): {
  onnxWasm: string;
  piperData: string;
  piperWasm: string;
} {
  return {
    onnxWasm: piper.ONNX_BASE,
    piperData: `${piper.WASM_BASE}.data`,
    piperWasm: `${piper.WASM_BASE}.wasm`,
  };
}

async function ensurePiperSession(
  onProgress?: (pct: number) => void
): Promise<PiperSession> {
  if (piperSession && piperSession.ready) {
    return piperSession;
  }
  if (piperInitPromise) {
    return piperInitPromise;
  }

  piperInitPromise = (async () => {
    const piper = await loadPiperModule();
    const wasmPaths = resolvePiperWasmPaths(piper);

    const session = new piper.TtsSession({
      voiceId: PIPER_VOICE_ID,
      wasmPaths,
      progress: (p) => {
        if (!onProgress) return;
        const pct = computeDownloadPercent(p.loaded, p.total);
        if (pct > 0) {
          onProgress(Math.min(95, pct));
        }
      },
    });
    await session.init();
    piperSession = session;
    return session;
  })().finally(() => {
    piperInitPromise = null;
  });

  return piperInitPromise;
}

async function downloadPiperPack(requestId: string): Promise<number> {
  postProgress(requestId, 3, 'Conectando...');
  const piper = await loadPiperModule();

  let lastReported = 3;
  let downloadedBytes = 45 * 1024 * 1024;

  await piper.download(PIPER_VOICE_ID, (p) => {
    if (typeof p.total === 'number' && p.total > 0) {
      downloadedBytes = Math.max(downloadedBytes, p.total);
    }
    const pct = Math.min(88, Math.max(5, computeDownloadPercent(p.loaded, p.total)));
    if (pct > lastReported) {
      lastReported = pct;
      postProgress(requestId, pct, 'Baixando...');
    }
  });

  postProgress(requestId, 92, 'Preparando voz offline...');
  await ensurePiperSession();
  postProgress(requestId, 100, 'Pronto para uso offline');
  return downloadedBytes;
}

async function removePiperPack(): Promise<void> {
  piperSession = null;
  piperInitPromise = null;
  try {
    const piper = await loadPiperModule();
    await piper.remove(PIPER_VOICE_ID);
  } catch {
    // Ignore if already absent from OPFS
  }
}

async function detectWebGpuAvailable(): Promise<boolean> {
  try {
    const gpu = (navigator as unknown as { gpu?: { requestAdapter?: () => Promise<unknown> } }).gpu;
    if (!gpu || typeof gpu.requestAdapter !== 'function') return false;
    const adapter = await gpu.requestAdapter();
    return Boolean(adapter);
  } catch {
    return false;
  }
}

async function prefetchKokoroVoiceEmbeddings(
  voicesToFetch: readonly string[] = KOKORO_PT_VOICES,
  onStep?: (done: number, total: number) => void
): Promise<number> {
  let bytes = 0;
  let cache: Cache | null = null;
  try {
    cache = await caches.open(KOKORO_VOICES_CACHE_NAME);
  } catch {
    cache = null;
  }

  for (let i = 0; i < voicesToFetch.length; i += 1) {
    const voiceKey = voicesToFetch[i];
    const url = `${KOKORO_VOICE_BASE_URL}/${voiceKey}.bin`;
    let buffer: ArrayBuffer | null = null;

    if (cache) {
      const existing = await cache.match(url);
      if (existing) {
        buffer = await existing.arrayBuffer();
      }
    }

    if (!buffer) {
      const res = await fetch(url);
      if (!res.ok) {
        throw new Error(`Falha ao baixar voz ${voiceKey} (HTTP ${res.status}).`);
      }
      buffer = await res.arrayBuffer();
      if (cache) {
        try {
          await cache.put(url, new Response(buffer.slice(0), { headers: res.headers }));
        } catch {
          // Ignore cache write quota warning
        }
      }
    }

    bytes += buffer.byteLength;
    onStep?.(i + 1, voicesToFetch.length);
  }

  return bytes;
}

async function ensureKokoroReady(
  onProgress?: (pct: number, bytesTotal?: number) => void
): Promise<{ tts: KokoroInstance; totalBytes: number }> {
  if (kokoroInstance) {
    onProgress?.(100);
    return { tts: kokoroInstance, totalBytes: 120 * 1024 * 1024 };
  }

  let measuredModelBytes = 115 * 1024 * 1024;

  if (!kokoroInitPromise) {
    kokoroInitPromise = (async () => {
      const kokoroMod = await loadKokoroModule();
      const fileTracker = new Map<string, { loaded: number; total: number }>();

      const handleProgress = (info: {
        file?: string;
        loaded?: number;
        total?: number;
        progress?: number;
      }) => {
        if (info.file && typeof info.loaded === 'number' && typeof info.total === 'number' && info.total > 0) {
          fileTracker.set(info.file, { loaded: info.loaded, total: info.total });
          let sumLoaded = 0;
          let sumTotal = 0;
          for (const item of fileTracker.values()) {
            sumLoaded += item.loaded;
            sumTotal += item.total;
          }
          if (sumTotal > 0) {
            measuredModelBytes = Math.max(measuredModelBytes, sumTotal);
            onProgress?.(Math.min(90, Math.max(4, Math.round((sumLoaded / sumTotal) * 90))), sumTotal);
          }
        } else if (typeof info.progress === 'number') {
          onProgress?.(Math.min(90, Math.max(4, Math.round(info.progress * 0.9))));
        }
      };

      const hasWebGpu = await detectWebGpuAvailable();
      const loadAttempts: Array<{ device: 'webgpu' | 'wasm'; dtype: 'q8' | 'q4' | 'q4f16' }> = hasWebGpu
        ? [
            { device: 'webgpu', dtype: 'q4f16' },
            { device: 'wasm', dtype: 'q8' },
            { device: 'wasm', dtype: 'q4' },
          ]
        : [
            { device: 'wasm', dtype: 'q8' },
            { device: 'wasm', dtype: 'q4' },
          ];

      let lastErr: unknown = null;
      for (const attempt of loadAttempts) {
        try {
          const instance = await kokoroMod.KokoroTTS.from_pretrained(KOKORO_MODEL_ID, {
            device: attempt.device,
            dtype: attempt.dtype,
            progress_callback: handleProgress,
          });
          kokoroInstance = instance;
          return instance;
        } catch (err) {
          lastErr = err;
          fileTracker.clear();
        }
      }

      throw lastErr instanceof Error
        ? lastErr
        : new Error('Não foi possível inicializar o Pacote Adicional Plus neste aparelho.');
    })().finally(() => {
      kokoroInitPromise = null;
    });
  }

  const tts = await kokoroInitPromise;
  return { tts, totalBytes: measuredModelBytes };
}

async function phonemizePortugueseForKokoro(text: string): Promise<string> {
  if (!phonemizerFn) {
    const mod = await importRemoteEsm<PhonemizerModule>(PHONEMIZER_ESM_URL);
    phonemizerFn = mod.phonemize;
  }

  const punctuationSplit = /(\s*[;:,.!?¡¿—…"«»“”(){}[\]]+\s*)+/g;
  const parts: Array<{ isPunct: boolean; value: string }> = [];
  let cursor = 0;

  for (const match of text.matchAll(punctuationSplit)) {
    const idx = match.index ?? 0;
    if (idx > cursor) {
      parts.push({ isPunct: false, value: text.slice(cursor, idx) });
    }
    if (match[0].length > 0) {
      parts.push({ isPunct: true, value: match[0] });
    }
    cursor = idx + match[0].length;
  }
  if (cursor < text.length) {
    parts.push({ isPunct: false, value: text.slice(cursor) });
  }

  const resolved = await Promise.all(
    parts.map(async (part) => {
      if (part.isPunct) return part.value;
      const trimmed = part.value.trim();
      if (!trimmed) return '';
      const ipa = await phonemizerFn!(trimmed, 'pt-br');
      return ipa.join(' ');
    })
  );

  return resolved.join('').replace(/\s+/g, ' ').trim();
}

async function downloadKokoroPack(
  requestId: string,
  canonicalVoice?: DownloadableVoiceId
): Promise<number> {
  postProgress(requestId, 2, 'Preparando download...');
  let lastPct = 2;

  const { totalBytes } = await ensureKokoroReady((pct) => {
    if (pct > lastPct) {
      lastPct = pct;
      postProgress(requestId, pct, 'Baixando...');
    }
  });

  const targetVoices =
    canonicalVoice === 'dora'
      ? ['pf_dora']
      : canonicalVoice === 'alex'
        ? ['pm_alex']
        : KOKORO_PT_VOICES;

  postProgress(
    requestId,
    92,
    canonicalVoice === 'dora'
      ? 'Preparando voz Dora...'
      : canonicalVoice === 'alex'
        ? 'Preparando voz Alex...'
        : 'Baixando vozes Dora e Alex...'
  );
  const voiceBytes = await prefetchKokoroVoiceEmbeddings(targetVoices, (done, total) => {
    const pct = 92 + Math.round((done / total) * 7);
    postProgress(requestId, Math.min(99, pct), 'Salvando para uso offline...');
  });

  postProgress(requestId, 100, 'Pronto para uso offline');
  return totalBytes + voiceBytes;
}

async function removeKokoroPack(canonicalVoice?: DownloadableVoiceId): Promise<void> {
  if (!canonicalVoice) {
    kokoroInstance = null;
    kokoroInitPromise = null;
  }

  try {
    if (typeof caches !== 'undefined') {
      if (canonicalVoice === 'dora' || canonicalVoice === 'alex') {
        const cache = await caches.open(KOKORO_VOICES_CACHE_NAME);
        const voiceKey = canonicalVoice === 'dora' ? 'pf_dora' : 'pm_alex';
        await cache.delete(`${KOKORO_VOICE_BASE_URL}/${voiceKey}.bin`);
      } else {
        await caches.delete(KOKORO_VOICES_CACHE_NAME);
        const cacheKeys = await caches.keys();
        for (const cacheName of cacheKeys) {
          if (!cacheName.toLowerCase().includes('transformers')) continue;
          const cache = await caches.open(cacheName);
          const requests = await cache.keys();
          await Promise.all(
            requests
              .filter((req) => req.url.toLowerCase().includes('kokoro'))
              .map((req) => cache.delete(req))
          );
        }
      }
    }
  } catch {
    // Ignore cache cleanup errors on restricted storage environments
  }
}

async function synthesizeSentence(
  engine: OfflineVoiceEngine,
  modelVoiceId: string,
  rawText: string,
  speed = 1.0
): Promise<ArrayBuffer> {
  const cleanText = sanitizeTextForOfflineSpeech(rawText);
  if (!cleanText) {
    throw new Error('Texto vazio para narração.');
  }

  if (engine === 'piper') {
    const session = await ensurePiperSession();
    const wavBlob = await session.predict(cleanText);
    return wavBlob.arrayBuffer();
  }

  // Kokoro Plus (pf_dora / pm_alex in Brazilian Portuguese)
  const { tts } = await ensureKokoroReady();
  const phonemes = await phonemizePortugueseForKokoro(cleanText);
  if (!phonemes) {
    throw new Error('Não foi possível preparar a pronúncia desta frase.');
  }

  const tokenized = tts.tokenizer(phonemes, { truncation: true }) as {
    input_ids: Parameters<KokoroInstance['generate_from_ids']>[0];
  };

  const safeSpeed = Math.max(0.75, Math.min(2.0, speed || 1.0));
  const rawAudio = await tts.generate_from_ids(tokenized.input_ids, {
    voice: modelVoiceId as never,
    speed: safeSpeed,
  });

  const wavBytes = encodePcmFloat32ToWav(rawAudio.audio, rawAudio.sampling_rate || 24000);
  return wavBytes.buffer;
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;
  if (!msg) return;

  if (msg.type === 'CANCEL_BATCH') {
    minValidUtteranceId = Math.max(minValidUtteranceId, msg.minValidUtteranceId);
    return;
  }

  if (msg.type === 'DOWNLOAD_PACK') {
    try {
      const canonical = normalizeDownloadableVoiceId(msg.packId);
      const sizeBytes =
        canonical === 'faber'
          ? await downloadPiperPack(msg.requestId)
          : canonical === 'dora' || canonical === 'alex'
            ? await downloadKokoroPack(msg.requestId, canonical)
            : 0;

      self.postMessage({
        type: 'PACK_DOWNLOADED',
        requestId: msg.requestId,
        packId: msg.packId,
        sizeBytes,
      });
    } catch (err) {
      self.postMessage({
        type: 'ERROR',
        requestId: msg.requestId,
        code: classifyErrorCode(err),
        message:
          err instanceof Error && err.message
            ? err.message
            : 'Não foi possível baixar o pacote de voz agora.',
      });
    }
    return;
  }

  if (msg.type === 'REMOVE_PACK') {
    try {
      const canonical = normalizeDownloadableVoiceId(msg.packId);
      if (canonical === 'faber') {
        await removePiperPack();
      } else if (canonical === 'dora' || canonical === 'alex') {
        await removeKokoroPack(canonical);
      }
      self.postMessage({
        type: 'PACK_REMOVED',
        requestId: msg.requestId,
        packId: msg.packId,
      });
    } catch (err) {
      self.postMessage({
        type: 'ERROR',
        requestId: msg.requestId,
        code: classifyErrorCode(err),
        message:
          err instanceof Error ? err.message : 'Não foi possível remover o pacote de voz.',
      });
    }
    return;
  }

  if (msg.type === 'SYNTHESIZE') {
    // Discard stale/cancelled utterance before starting expensive synthesis
    if (msg.utteranceId < minValidUtteranceId) {
      self.postMessage({
        type: 'ERROR',
        requestId: msg.requestId,
        utteranceId: msg.utteranceId,
        code: 'STALE_UTTERANCE',
        message: 'Síntese descartada por troca de frase ou pausa.',
      });
      return;
    }

    try {
      const wavBuffer = await synthesizeSentence(
        msg.engine,
        msg.modelVoiceId,
        msg.text,
        msg.speed ?? 1.0
      );

      // Re-check after async synthesis so stale audio is never posted back
      if (msg.utteranceId < minValidUtteranceId) {
        self.postMessage({
          type: 'ERROR',
          requestId: msg.requestId,
          utteranceId: msg.utteranceId,
          code: 'STALE_UTTERANCE',
          message: 'Áudio descartado por troca de frase ou pausa.',
        });
        return;
      }

      self.postMessage(
        {
          type: 'AUDIO',
          requestId: msg.requestId,
          utteranceId: msg.utteranceId,
          wavBuffer,
          mimeType: 'audio/wav',
        },
        { transfer: [wavBuffer] }
      );
    } catch (err) {
      self.postMessage({
        type: 'ERROR',
        requestId: msg.requestId,
        utteranceId: msg.utteranceId,
        code: classifyErrorCode(err),
        message:
          err instanceof Error ? err.message : 'Falha ao gerar áudio offline nesta frase.',
      });
    }
    return;
  }

  if (msg.type === 'DISPOSE') {
    piperSession = null;
    piperInitPromise = null;
    kokoroInstance = null;
    kokoroInitPromise = null;
  }
};
