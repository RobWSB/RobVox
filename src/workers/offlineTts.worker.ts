import { encodePcmFloat32ToWav } from '../utils/wavGenerator';
import {
  KOKORO_MODEL_ID,
  LOCAL_ONNX_WASM_PATH,
  MIN_VALID_VOICE_BYTES,
  ONNX_WASM_BINARY_FILE,
  ONNX_WASM_PROBE_FILE,
  PIPER_FABER_DIRECT_CONFIG_URL,
  PIPER_FABER_DIRECT_MODEL_URL,
  computeDownloadPercent,
  extractHttpStatusFromErrorText,
  extractUrlFromErrorText,
  formatVoiceFailureDiagnostic,
  normalizeDownloadableVoiceId,
  resolveLocalOnnxWasmBase,
  sanitizeTextForOfflineSpeech,
  type DownloadableVoiceId,
  type OfflineVoiceEngine,
  type OfflineVoicePackId,
  type VoiceFailureStage,
} from '../utils/offlineVoicePacks';

type WorkerRequest =
  | {
      type: 'DOWNLOAD_PACK';
      requestId: string;
      packId: OfflineVoicePackId;
      modelVoiceId?: string;
      modelUrl?: string;
      configUrl?: string;
    }
  | {
      type: 'REMOVE_PACK';
      requestId: string;
      packId: OfflineVoicePackId;
      modelVoiceId?: string;
    }
  | {
      type: 'SYNTHESIZE';
      requestId: string;
      utteranceId: number;
      engine: OfflineVoiceEngine;
      modelVoiceId: string;
      modelUrl?: string;
      configUrl?: string;
      text: string;
      speed?: number;
    }
  | {
      type: 'CANCEL_BATCH';
      minValidUtteranceId: number;
    }
  | {
      type: 'PREWARM';
      engine: OfflineVoiceEngine;
      modelVoiceId?: string;
      modelUrl?: string;
      configUrl?: string;
    }
  | {
      type: 'DISPOSE';
    };

interface PiperVoiceRuntimeConfig {
  voiceId: string;
  modelFileName: string;
  configFileName: string;
  modelUrl: string;
  configUrl: string;
}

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
  PATH_MAP?: Record<string, string>;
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
  env?: {
    backends?: {
      onnx?: {
        wasm?: {
          wasmPaths?: string | Record<string, string>;
        };
      };
    };
  };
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

class WorkerStageError extends Error {
  readonly stage: VoiceFailureStage;
  readonly url?: string;
  readonly httpStatus?: number;

  constructor(params: {
    stage: VoiceFailureStage;
    url?: string;
    httpStatus?: number;
    detail?: string;
  }) {
    super(formatVoiceFailureDiagnostic(params));
    this.name = 'WorkerStageError';
    this.stage = params.stage;
    this.url = params.url;
    this.httpStatus = params.httpStatus;
  }
}

const PIPER_ESM_URL = 'https://cdn.jsdelivr.net/npm/@mintplex-labs/piper-tts-web@1.0.5/+esm';
const KOKORO_ESM_URL = 'https://cdn.jsdelivr.net/npm/kokoro-js@1.2.1/+esm';
const PHONEMIZER_ESM_URL = 'https://cdn.jsdelivr.net/npm/phonemizer@1.2.1/+esm';

const DEFAULT_PIPER_VOICE_ID = 'pt_BR-faber-medium' as const;
const PIPER_OPFS_DIR = 'piper' as const;
const ROBVOX_VOICE_CACHE_NAME = 'robvox-voice-models-v1' as const;

const KOKORO_PT_VOICES = ['pf_dora', 'pm_alex'] as const;
const KOKORO_VOICES_CACHE_NAME = 'kokoro-voices' as const;
const KOKORO_VOICE_BASE_URL = `https://huggingface.co/${KOKORO_MODEL_ID}/resolve/main/voices`;
const KOKORO_MODEL_BASE_URL = `https://huggingface.co/${KOKORO_MODEL_ID}/resolve/main`;

let piperModulePromise: Promise<PiperModule> | null = null;
let kokoroModulePromise: Promise<KokoroModule> | null = null;
let piperSession: PiperSession | null = null;
let activePiperVoiceId: string | null = null;
let piperInitPromise: Promise<PiperSession> | null = null;
let piperInitVoiceId: string | null = null;
let kokoroInstance: KokoroInstance | null = null;
let kokoroInitPromise: Promise<KokoroInstance> | null = null;
let phonemizerFn: ((text: string, language?: string) => Promise<string[]>) | null = null;
let minValidUtteranceId = 0;

function resolvePiperVoiceConfig(params?: {
  modelVoiceId?: string;
  modelUrl?: string;
  configUrl?: string;
}): PiperVoiceRuntimeConfig {
  const voiceId = (params?.modelVoiceId || DEFAULT_PIPER_VOICE_ID).trim() || DEFAULT_PIPER_VOICE_ID;
  const isFaber = voiceId.toLowerCase() === DEFAULT_PIPER_VOICE_ID.toLowerCase();
  const modelUrl =
    params?.modelUrl?.trim() || (isFaber ? PIPER_FABER_DIRECT_MODEL_URL : PIPER_FABER_DIRECT_MODEL_URL);
  const configUrl =
    params?.configUrl?.trim() || (params?.modelUrl ? `${params.modelUrl.trim()}.json` : PIPER_FABER_DIRECT_CONFIG_URL);
  return {
    voiceId,
    modelFileName: `${voiceId}.onnx`,
    configFileName: `${voiceId}.onnx.json`,
    modelUrl,
    configUrl,
  };
}

function getLocalOnnxWasmBase(): string {
  const href = typeof self !== 'undefined' && self.location ? self.location.href : undefined;
  return resolveLocalOnnxWasmBase(href) || LOCAL_ONNX_WASM_PATH;
}

async function importRemoteEsm<T>(
  url: string,
  stage: VoiceFailureStage
): Promise<T> {
  try {
    return (await import(/* @vite-ignore */ url)) as T;
  } catch (err) {
    const rawMsg = err instanceof Error ? err.message : String(err);
    throw new WorkerStageError({
      stage,
      url: extractUrlFromErrorText(rawMsg) || url,
      httpStatus: extractHttpStatusFromErrorText(rawMsg),
      detail: `Falha ao carregar módulo (${rawMsg})`,
    });
  }
}

function loadPiperModule(): Promise<PiperModule> {
  if (!piperModulePromise) {
    piperModulePromise = importRemoteEsm<PiperModule>(PIPER_ESM_URL, 'piper-wasm').catch((err) => {
      piperModulePromise = null;
      throw err;
    });
  }
  return piperModulePromise;
}

function loadKokoroModule(): Promise<KokoroModule> {
  if (!kokoroModulePromise) {
    kokoroModulePromise = importRemoteEsm<KokoroModule>(KOKORO_ESM_URL, 'kokoro-model')
      .then((mod) => {
        // Point ONNX WASM backend to local ./onnx/ when exposed by Kokoro/Transformers env
        const localOnnxBase = getLocalOnnxWasmBase();
        if (mod?.env?.backends?.onnx?.wasm) {
          mod.env.backends.onnx.wasm.wasmPaths = localOnnxBase;
        }
        return mod;
      })
      .catch((err) => {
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

function isLikelyHtmlBuffer(buffer: ArrayBuffer): boolean {
  const head = new TextDecoder().decode(new Uint8Array(buffer.slice(0, 64))).trim().toLowerCase();
  return head.startsWith('<!doctype html') || head.startsWith('<html');
}

function isValidJsonBuffer(buffer: ArrayBuffer): boolean {
  if (buffer.byteLength < 32) return false;
  try {
    const text = new TextDecoder().decode(buffer);
    const parsed = JSON.parse(text);
    return Boolean(parsed && typeof parsed === 'object');
  } catch {
    return false;
  }
}

function isValidBinaryModelBuffer(buffer: ArrayBuffer): boolean {
  return buffer.byteLength >= MIN_VALID_VOICE_BYTES && !isLikelyHtmlBuffer(buffer);
}

/* ───────────────────────────────────────────────────────────────────────────
 * OPFS & Cache Storage helpers for Piper `pt_BR-faber-medium`
 * ─────────────────────────────────────────────────────────────────────────── */

async function readPiperOpfsFile(fileName: string): Promise<ArrayBuffer | null> {
  try {
    if (!navigator.storage || typeof navigator.storage.getDirectory !== 'function') {
      return null;
    }
    const root = await navigator.storage.getDirectory();
    const dir = await root.getDirectoryHandle(PIPER_OPFS_DIR, { create: true });
    const fileHandle = await dir.getFileHandle(fileName);
    const file = await fileHandle.getFile();
    return await file.arrayBuffer();
  } catch {
    return null;
  }
}

async function writePiperOpfsFile(fileName: string, buffer: ArrayBuffer): Promise<boolean> {
  try {
    if (!navigator.storage || typeof navigator.storage.getDirectory !== 'function') {
      return false;
    }
    const root = await navigator.storage.getDirectory();
    const dir = await root.getDirectoryHandle(PIPER_OPFS_DIR, { create: true });
    const fileHandle = await dir.getFileHandle(fileName, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(new Blob([buffer.slice(0)]));
    await writable.close();
    return true;
  } catch {
    return false;
  }
}

async function readFromVoiceCache(url: string): Promise<ArrayBuffer | null> {
  try {
    if (typeof caches === 'undefined') return null;
    const cache = await caches.open(ROBVOX_VOICE_CACHE_NAME);
    const matched = await cache.match(url);
    if (!matched) return null;
    return await matched.arrayBuffer();
  } catch {
    return null;
  }
}

async function writeToVoiceCache(
  url: string,
  buffer: ArrayBuffer,
  contentType: string
): Promise<void> {
  try {
    if (typeof caches === 'undefined') return;
    const cache = await caches.open(ROBVOX_VOICE_CACHE_NAME);
    await cache.put(
      url,
      new Response(buffer.slice(0), {
        status: 200,
        headers: {
          'Content-Type': contentType,
          'Content-Length': String(buffer.byteLength),
        },
      })
    );
  } catch {
    // Ignore Cache API quota errors if OPFS succeeded
  }
}

async function deletePiperOpfsFile(fileName: string): Promise<void> {
  try {
    if (!navigator.storage || typeof navigator.storage.getDirectory !== 'function') return;
    const root = await navigator.storage.getDirectory();
    const dir = await root.getDirectoryHandle(PIPER_OPFS_DIR, { create: false });
    await dir.removeEntry(fileName);
  } catch {
    // Ignore if already absent
  }
}

async function validatePiperOpfsFiles(
  voiceConfig: PiperVoiceRuntimeConfig
): Promise<{ valid: boolean; totalBytes: number }> {
  const [configBuf, modelBuf] = await Promise.all([
    readPiperOpfsFile(voiceConfig.configFileName),
    readPiperOpfsFile(voiceConfig.modelFileName),
  ]);
  if (!configBuf || !modelBuf) {
    return { valid: false, totalBytes: 0 };
  }
  if (!isValidJsonBuffer(configBuf) || !isValidBinaryModelBuffer(modelBuf)) {
    return { valid: false, totalBytes: 0 };
  }
  return {
    valid: true,
    totalBytes: configBuf.byteLength + modelBuf.byteLength,
  };
}

async function fetchDirectAssetWithStage(params: {
  url: string;
  stage: VoiceFailureStage;
  isJson: boolean;
  onProgress?: (loaded: number, total: number) => void;
}): Promise<ArrayBuffer> {
  let response: Response;
  try {
    response = await fetch(params.url, {
      method: 'GET',
      mode: 'cors',
      redirect: 'follow',
      credentials: 'omit',
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    throw new WorkerStageError({
      stage: params.stage,
      url: params.url,
      detail: `Erro de rede/CORS (${msg})`,
    });
  }

  if (!response.ok) {
    throw new WorkerStageError({
      stage: params.stage,
      url: params.url,
      httpStatus: response.status,
      detail: response.statusText || 'Falha HTTP ao baixar arquivo',
    });
  }

  const contentLength = Number.parseInt(response.headers.get('Content-Length') || '0', 10) || 0;
  let buffer: ArrayBuffer;

  if (!response.body || !params.onProgress) {
    buffer = await response.arrayBuffer();
    params.onProgress?.(buffer.byteLength, contentLength || buffer.byteLength);
  } else {
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let received = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value && value.byteLength > 0) {
        chunks.push(value);
        received += value.byteLength;
        params.onProgress(received, contentLength || received);
      }
    }

    const combined = new Uint8Array(received);
    let offset = 0;
    for (const chunk of chunks) {
      combined.set(chunk, offset);
      offset += chunk.byteLength;
    }
    buffer = combined.buffer;
  }

  if (params.isJson) {
    if (!isValidJsonBuffer(buffer)) {
      throw new WorkerStageError({
        stage: params.stage,
        url: params.url,
        httpStatus: response.status,
        detail: 'Arquivo de configuração JSON inválido ou corrompido.',
      });
    }
  } else if (!isValidBinaryModelBuffer(buffer)) {
    throw new WorkerStageError({
      stage: params.stage,
      url: params.url,
      httpStatus: response.status,
      detail: `Binário inválido (${Math.round(buffer.byteLength / 1024)} KB recebidos; mínimo 100 KB).`,
    });
  }

  return buffer;
}

/**
 * Direct HuggingFace hydration/fallback for any Piper ONNX voice model:
 * Hydrates OPFS `piper/{voiceId}.onnx(.json)` from verified `robvox-voice-models-v1` Cache Storage
 * if already downloaded, otherwise fetches directly from Hugging Face, validates both files,
 * and saves them to both OPFS (`piper/`) and Cache Storage.
 */
async function ensurePiperDirectFallbackFiles(
  voiceConfig: PiperVoiceRuntimeConfig,
  onProgress?: (pct: number) => void
): Promise<number> {
  // 1. Config (.onnx.json)
  let configBuf = await readFromVoiceCache(voiceConfig.configUrl);
  if (!configBuf || !isValidJsonBuffer(configBuf)) {
    configBuf = await fetchDirectAssetWithStage({
      url: voiceConfig.configUrl,
      stage: 'piper-model',
      isJson: true,
    });
    await writeToVoiceCache(voiceConfig.configUrl, configBuf, 'application/json');
  }
  await writePiperOpfsFile(voiceConfig.configFileName, configBuf);
  onProgress?.(12);

  // 2. Model (.onnx)
  let modelBuf = await readFromVoiceCache(voiceConfig.modelUrl);
  if (!modelBuf || !isValidBinaryModelBuffer(modelBuf)) {
    modelBuf = await fetchDirectAssetWithStage({
      url: voiceConfig.modelUrl,
      stage: 'piper-model',
      isJson: false,
      onProgress: (loaded, total) => {
        if (!onProgress) return;
        const pct = 12 + Math.round((computeDownloadPercent(loaded, total) / 100) * 76);
        onProgress(Math.min(88, Math.max(12, pct)));
      },
    });
    await writeToVoiceCache(voiceConfig.modelUrl, modelBuf, 'application/octet-stream');
  }
  await writePiperOpfsFile(voiceConfig.modelFileName, modelBuf);
  onProgress?.(90);

  return configBuf.byteLength + modelBuf.byteLength;
}

/* ───────────────────────────────────────────────────────────────────────────
 * Local ONNX Runtime (`./onnx/`) resolution and validation
 * ─────────────────────────────────────────────────────────────────────────── */

function resolvePiperWasmPaths(piper: PiperModule): {
  onnxWasm: string;
  piperData: string;
  piperWasm: string;
} {
  // Always point `onnxWasm` to local `./onnx/` (anchored cleanly to app root inside Worker)
  const localOnnxWasmBase = getLocalOnnxWasmBase();
  return {
    onnxWasm: localOnnxWasmBase,
    piperData: `${piper.WASM_BASE}.data`,
    piperWasm: `${piper.WASM_BASE}.wasm`,
  };
}

async function verifyLocalOnnxWasmRuntime(): Promise<string> {
  const base = getLocalOnnxWasmBase();
  const requiredFiles = [ONNX_WASM_PROBE_FILE, ONNX_WASM_BINARY_FILE];

  for (const fileName of requiredFiles) {
    const fileUrl = `${base}${fileName}`;
    try {
      let res = await fetch(fileUrl, { method: 'HEAD', credentials: 'same-origin' });
      if (res.status === 405) {
        res = await fetch(fileUrl, { method: 'GET', credentials: 'same-origin' });
      }
      if (!res.ok) {
        throw new WorkerStageError({
          stage: 'piper-wasm',
          url: fileUrl,
          httpStatus: res.status,
          detail: `Arquivo local do runtime ONNX indisponível (${fileName}).`,
        });
      }
    } catch (err) {
      if (err instanceof WorkerStageError) {
        throw err;
      }
      const msg = err instanceof Error ? err.message : String(err);
      throw new WorkerStageError({
        stage: 'piper-wasm',
        url: fileUrl,
        detail: `Erro ao acessar runtime ONNX local (${msg})`,
      });
    }
  }

  return base;
}

async function ensurePiperSession(
  voiceConfig: PiperVoiceRuntimeConfig,
  onProgress?: (pct: number) => void
): Promise<PiperSession> {
  if (piperSession && piperSession.ready && activePiperVoiceId === voiceConfig.voiceId) {
    return piperSession;
  }
  if (piperInitPromise && piperInitVoiceId === voiceConfig.voiceId) {
    return piperInitPromise;
  }

  // Switching to a different ONNX voice model cleanly resets the previous session
  if (activePiperVoiceId !== voiceConfig.voiceId) {
    piperSession = null;
    activePiperVoiceId = null;
  }

  piperInitVoiceId = voiceConfig.voiceId;
  piperInitPromise = (async () => {
    const piper = await loadPiperModule();
    const localOnnxBase = await verifyLocalOnnxWasmRuntime();
    const wasmPaths = resolvePiperWasmPaths(piper);

    // Ensure valid model files exist in OPFS before TtsSession.init() runs
    const opfsStatus = await validatePiperOpfsFiles(voiceConfig);
    if (!opfsStatus.valid) {
      await ensurePiperDirectFallbackFiles(voiceConfig, onProgress);
    }

    // Register custom voiceId into piper.PATH_MAP when exposed so custom HF repo filenames load smoothly
    if (piper.PATH_MAP && !piper.PATH_MAP[voiceConfig.voiceId]) {
      try {
        piper.PATH_MAP[voiceConfig.voiceId] = voiceConfig.modelFileName;
      } catch {
        // Ignore if PATH_MAP is frozen
      }
    }

    const session = new piper.TtsSession({
      voiceId: voiceConfig.voiceId,
      wasmPaths,
      progress: (p) => {
        if (!onProgress) return;
        const pct = computeDownloadPercent(p.loaded, p.total);
        if (pct > 0) {
          onProgress(Math.min(95, pct));
        }
      },
    });

    try {
      await session.init();
    } catch (err) {
      if (err instanceof WorkerStageError) {
        throw err;
      }
      const rawMsg = err instanceof Error ? err.message : String(err);
      const lower = rawMsg.toLowerCase();
      const extractedUrl = extractUrlFromErrorText(rawMsg);
      const extractedStatus = extractHttpStatusFromErrorText(rawMsg);

      const isModelIssue =
        lower.includes(voiceConfig.voiceId.toLowerCase()) ||
        lower.includes('.onnx') ||
        lower.includes('unexpected token') ||
        lower.includes('json');

      throw new WorkerStageError({
        stage: isModelIssue ? 'piper-model' : 'piper-wasm',
        url:
          extractedUrl ||
          (isModelIssue
            ? voiceConfig.modelUrl
            : `${localOnnxBase}${ONNX_WASM_PROBE_FILE}`),
        httpStatus: extractedStatus,
        detail: rawMsg,
      });
    }

    piperSession = session;
    activePiperVoiceId = voiceConfig.voiceId;
    return session;
  })().finally(() => {
    piperInitPromise = null;
    piperInitVoiceId = null;
  });

  return piperInitPromise;
}

async function downloadPiperPack(
  requestId: string,
  voiceConfig: PiperVoiceRuntimeConfig
): Promise<number> {
  postProgress(requestId, 3, 'Conectando...');

  let lastReported = 3;
  let downloadedBytes = 0;

  // Hydrate OPFS from verified Cache Storage or fetch directly from Hugging Face
  const preCheck = await validatePiperOpfsFiles(voiceConfig);
  if (preCheck.valid) {
    downloadedBytes = preCheck.totalBytes;
    postProgress(requestId, 86, 'Validando modelo Piper local...');
  } else {
    const [cachedConfig, cachedModel] = await Promise.all([
      readFromVoiceCache(voiceConfig.configUrl),
      readFromVoiceCache(voiceConfig.modelUrl),
    ]);

    if (
      cachedConfig &&
      cachedModel &&
      isValidJsonBuffer(cachedConfig) &&
      isValidBinaryModelBuffer(cachedModel)
    ) {
      postProgress(requestId, 60, 'Salvando modelo ONNX no armazenamento local...');
      await writePiperOpfsFile(voiceConfig.configFileName, cachedConfig);
      await writePiperOpfsFile(voiceConfig.modelFileName, cachedModel);
      downloadedBytes = cachedConfig.byteLength + cachedModel.byteLength;
    } else {
      let libDownloadValid = false;
      if (voiceConfig.voiceId === DEFAULT_PIPER_VOICE_ID) {
        try {
          const piper = await loadPiperModule();
          await piper.download(voiceConfig.voiceId, (p) => {
            if (typeof p.total === 'number' && p.total > 0) {
              downloadedBytes = Math.max(downloadedBytes, p.total);
            }
            const pct = Math.min(82, Math.max(5, computeDownloadPercent(p.loaded, p.total)));
            if (pct > lastReported) {
              lastReported = pct;
              postProgress(requestId, pct, 'Baixando...');
            }
          });
          const afterLibCheck = await validatePiperOpfsFiles(voiceConfig);
          if (afterLibCheck.valid) {
            libDownloadValid = true;
            downloadedBytes = afterLibCheck.totalBytes;
            const [opfsCfg, opfsMdl] = await Promise.all([
              readPiperOpfsFile(voiceConfig.configFileName),
              readPiperOpfsFile(voiceConfig.modelFileName),
            ]);
            if (opfsCfg) {
              await writeToVoiceCache(voiceConfig.configUrl, opfsCfg, 'application/json');
            }
            if (opfsMdl) {
              await writeToVoiceCache(voiceConfig.modelUrl, opfsMdl, 'application/octet-stream');
            }
          }
        } catch {
          libDownloadValid = false;
        }
      }

      if (!libDownloadValid) {
        postProgress(requestId, 10, `Baixando modelo ${voiceConfig.voiceId}...`);
        downloadedBytes = await ensurePiperDirectFallbackFiles(voiceConfig, (pct) => {
          if (pct > lastReported) {
            lastReported = pct;
            postProgress(requestId, pct, `Baixando ${voiceConfig.voiceId}...`);
          }
        });
      }
    }
  }

  // Final local storage verification BEFORE reporting success
  const finalOpfsCheck = await validatePiperOpfsFiles(voiceConfig);
  if (!finalOpfsCheck.valid) {
    const [cachedCfg, cachedMdl] = await Promise.all([
      readFromVoiceCache(voiceConfig.configUrl),
      readFromVoiceCache(voiceConfig.modelUrl),
    ]);
    if (
      !cachedCfg ||
      !cachedMdl ||
      !isValidJsonBuffer(cachedCfg) ||
      !isValidBinaryModelBuffer(cachedMdl)
    ) {
      throw new WorkerStageError({
        stage: 'piper-model',
        url: voiceConfig.modelUrl,
        detail: `Falha ao validar arquivos salvos do modelo ${voiceConfig.voiceId} no armazenamento local.`,
      });
    }
    downloadedBytes = cachedCfg.byteLength + cachedMdl.byteLength;
  } else {
    downloadedBytes = finalOpfsCheck.totalBytes;
  }

  // Session initializes lazily on first play/preview so downloading multiple ONNX voices stays fast & low-RAM
  postProgress(requestId, 100, 'Pronto para uso offline');
  return downloadedBytes;
}

async function removePiperPack(voiceConfig: PiperVoiceRuntimeConfig): Promise<void> {
  if (activePiperVoiceId === voiceConfig.voiceId) {
    piperSession = null;
    activePiperVoiceId = null;
  }
  if (piperInitVoiceId === voiceConfig.voiceId) {
    piperInitPromise = null;
    piperInitVoiceId = null;
  }
  await Promise.all([
    deletePiperOpfsFile(voiceConfig.modelFileName),
    deletePiperOpfsFile(voiceConfig.configFileName),
  ]);
  try {
    const piper = await loadPiperModule();
    await piper.remove(voiceConfig.voiceId);
  } catch {
    // Ignore if already absent from OPFS
  }
}

/* ───────────────────────────────────────────────────────────────────────────
 * Kokoro Plus (`pf_dora` and `pm_alex`) with stage/URL/HTTP diagnostics
 * ─────────────────────────────────────────────────────────────────────────── */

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
  let kokoroCache: Cache | null = null;
  try {
    kokoroCache = await caches.open(KOKORO_VOICES_CACHE_NAME);
  } catch {
    kokoroCache = null;
  }

  for (let i = 0; i < voicesToFetch.length; i += 1) {
    const voiceKey = voicesToFetch[i];
    const url = `${KOKORO_VOICE_BASE_URL}/${voiceKey}.bin`;
    let buffer: ArrayBuffer | null = null;

    if (kokoroCache) {
      const existing = await kokoroCache.match(url);
      if (existing) {
        const candidate = await existing.arrayBuffer();
        if (isValidBinaryModelBuffer(candidate)) {
          buffer = candidate;
        }
      }
    }

    if (!buffer) {
      const fromRobVoxCache = await readFromVoiceCache(url);
      if (fromRobVoxCache && isValidBinaryModelBuffer(fromRobVoxCache)) {
        buffer = fromRobVoxCache;
        if (kokoroCache) {
          try {
            await kokoroCache.put(
              url,
              new Response(buffer.slice(0), {
                status: 200,
                headers: { 'Content-Type': 'application/octet-stream' },
              })
            );
          } catch {
            // Ignore cache write warning
          }
        }
      }
    }

    if (!buffer) {
      buffer = await fetchDirectAssetWithStage({
        url,
        stage: 'kokoro-voice',
        isJson: false,
      });
      await writeToVoiceCache(url, buffer, 'application/octet-stream');
      if (kokoroCache) {
        try {
          await kokoroCache.put(
            url,
            new Response(buffer.slice(0), {
              status: 200,
              headers: { 'Content-Type': 'application/octet-stream' },
            })
          );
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
      let lastRequestedFile = 'onnx/model_quantized.onnx';

      const handleProgress = (info: {
        file?: string;
        loaded?: number;
        total?: number;
        progress?: number;
      }) => {
        if (info.file) {
          lastRequestedFile = info.file;
        }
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

      if (lastErr instanceof WorkerStageError) {
        throw lastErr;
      }

      const rawMsg =
        lastErr instanceof Error
          ? lastErr.message
          : 'Não foi possível inicializar o modelo Kokoro neste aparelho.';
      const extractedUrl = extractUrlFromErrorText(rawMsg);
      const fallbackUrl = `${KOKORO_MODEL_BASE_URL}/${lastRequestedFile}`;
      const httpStatus = extractHttpStatusFromErrorText(rawMsg);

      throw new WorkerStageError({
        stage: 'kokoro-model',
        url: extractedUrl || fallbackUrl,
        httpStatus,
        detail: rawMsg,
      });
    })().finally(() => {
      kokoroInitPromise = null;
    });
  }

  const tts = await kokoroInitPromise;
  return { tts, totalBytes: measuredModelBytes };
}

async function phonemizePortugueseForKokoro(text: string): Promise<string> {
  if (!phonemizerFn) {
    const mod = await importRemoteEsm<PhonemizerModule>(PHONEMIZER_ESM_URL, 'kokoro-model');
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

  const targetVoices =
    canonicalVoice === 'dora'
      ? ['pf_dora']
      : canonicalVoice === 'alex'
        ? ['pm_alex']
        : KOKORO_PT_VOICES;

  // Validate voice embedding first so missing/failing pf_dora.bin or pm_alex.bin surfaces immediately as `kokoro-voice`
  postProgress(
    requestId,
    10,
    canonicalVoice === 'dora'
      ? 'Baixando voz Dora (pf_dora)...'
      : canonicalVoice === 'alex'
        ? 'Baixando voz Alex (pm_alex)...'
        : 'Baixando vozes Dora e Alex...'
  );
  const voiceBytes = await prefetchKokoroVoiceEmbeddings(targetVoices, (done, total) => {
    const pct = 10 + Math.round((done / total) * 15);
    lastPct = Math.max(lastPct, pct);
    postProgress(requestId, pct, 'Salvando voz para uso offline...');
  });

  const { totalBytes } = await ensureKokoroReady((pct) => {
    const mapped = Math.min(98, 25 + Math.round((pct / 100) * 73));
    if (mapped > lastPct) {
      lastPct = mapped;
      postProgress(requestId, mapped, 'Carregando modelo Kokoro...');
    }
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
  speed = 1.0,
  piperUrls?: { modelUrl?: string; configUrl?: string }
): Promise<ArrayBuffer> {
  const cleanText = sanitizeTextForOfflineSpeech(rawText);
  if (!cleanText) {
    throw new Error('Texto vazio para narração.');
  }

  if (engine === 'piper') {
    const voiceConfig = resolvePiperVoiceConfig({
      modelVoiceId,
      modelUrl: piperUrls?.modelUrl,
      configUrl: piperUrls?.configUrl,
    });
    const session = await ensurePiperSession(voiceConfig);
    try {
      const wavBlob = await session.predict(cleanText);
      return await wavBlob.arrayBuffer();
    } catch (err) {
      if (err instanceof WorkerStageError) throw err;
      const rawMsg = err instanceof Error ? err.message : String(err);
      throw new WorkerStageError({
        stage: 'piper-wasm',
        url: extractUrlFromErrorText(rawMsg) || `${getLocalOnnxWasmBase()}${ONNX_WASM_BINARY_FILE}`,
        httpStatus: extractHttpStatusFromErrorText(rawMsg),
        detail: rawMsg,
      });
    }
  }

  // Kokoro Plus (pf_dora / pm_alex in Brazilian Portuguese)
  const { tts } = await ensureKokoroReady();
  await prefetchKokoroVoiceEmbeddings([modelVoiceId]);

  const phonemes = await phonemizePortugueseForKokoro(cleanText);
  if (!phonemes) {
    throw new WorkerStageError({
      stage: 'kokoro-model',
      url: PHONEMIZER_ESM_URL,
      detail: 'Não foi possível preparar a pronúncia desta frase.',
    });
  }

  const tokenized = tts.tokenizer(phonemes, { truncation: true }) as {
    input_ids: Parameters<KokoroInstance['generate_from_ids']>[0];
  };

  const safeSpeed = Math.max(0.75, Math.min(2.0, speed || 1.0));
  try {
    const rawAudio = await tts.generate_from_ids(tokenized.input_ids, {
      voice: modelVoiceId as never,
      speed: safeSpeed,
    });
    const wavBytes = encodePcmFloat32ToWav(rawAudio.audio, rawAudio.sampling_rate || 24000);
    return wavBytes.buffer;
  } catch (err) {
    if (err instanceof WorkerStageError) throw err;
    const rawMsg = err instanceof Error ? err.message : String(err);
    const isVoiceError =
      rawMsg.toLowerCase().includes(modelVoiceId.toLowerCase()) ||
      rawMsg.toLowerCase().includes('.bin') ||
      rawMsg.toLowerCase().includes('voice');
    throw new WorkerStageError({
      stage: isVoiceError ? 'kokoro-voice' : 'kokoro-model',
      url:
        extractUrlFromErrorText(rawMsg) ||
        (isVoiceError
          ? `${KOKORO_VOICE_BASE_URL}/${modelVoiceId}.bin`
          : `${KOKORO_MODEL_BASE_URL}/onnx/model_quantized.onnx`),
      httpStatus: extractHttpStatusFromErrorText(rawMsg),
      detail: rawMsg,
    });
  }
}

function postWorkerError(
  requestId: string,
  err: unknown,
  fallbackMessage: string,
  utteranceId?: number
): void {
  const stage = err instanceof WorkerStageError ? err.stage : undefined;
  const url = err instanceof WorkerStageError ? err.url : undefined;
  const httpStatus = err instanceof WorkerStageError ? err.httpStatus : undefined;
  self.postMessage({
    type: 'ERROR',
    requestId,
    ...(typeof utteranceId === 'number' ? { utteranceId } : {}),
    code: classifyErrorCode(err),
    stage,
    url,
    httpStatus,
    message: err instanceof Error && err.message ? err.message : fallbackMessage,
  });
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const msg = event.data;
  if (!msg) return;

  if (msg.type === 'CANCEL_BATCH') {
    minValidUtteranceId = Math.max(minValidUtteranceId, msg.minValidUtteranceId);
    return;
  }

  if (msg.type === 'PREWARM') {
    try {
      if (msg.engine === 'piper') {
        const voiceConfig = resolvePiperVoiceConfig({
          modelVoiceId: msg.modelVoiceId,
          modelUrl: msg.modelUrl,
          configUrl: msg.configUrl,
        });
        const opfsStatus = await validatePiperOpfsFiles(voiceConfig);
        if (opfsStatus.valid) {
          await ensurePiperSession(voiceConfig);
        }
      }
    } catch {
      // Silent best-effort prewarm; never surface background warmup errors
    }
    return;
  }

  if (msg.type === 'DOWNLOAD_PACK') {
    try {
      const canonical = normalizeDownloadableVoiceId(msg.packId);
      let sizeBytes = 0;
      if (canonical === 'dora' || canonical === 'alex') {
        sizeBytes = await downloadKokoroPack(msg.requestId, canonical);
      } else if (canonical) {
        const voiceConfig = resolvePiperVoiceConfig({
          modelVoiceId: msg.modelVoiceId,
          modelUrl: msg.modelUrl,
          configUrl: msg.configUrl,
        });
        sizeBytes = await downloadPiperPack(msg.requestId, voiceConfig);
      }

      self.postMessage({
        type: 'PACK_DOWNLOADED',
        requestId: msg.requestId,
        packId: msg.packId,
        sizeBytes,
      });
    } catch (err) {
      postWorkerError(msg.requestId, err, 'Não foi possível baixar o pacote de voz agora.');
    }
    return;
  }

  if (msg.type === 'REMOVE_PACK') {
    try {
      const canonical = normalizeDownloadableVoiceId(msg.packId);
      if (canonical === 'dora' || canonical === 'alex') {
        await removeKokoroPack(canonical);
      } else if (canonical) {
        const voiceConfig = resolvePiperVoiceConfig({
          modelVoiceId: msg.modelVoiceId,
        });
        await removePiperPack(voiceConfig);
      }
      self.postMessage({
        type: 'PACK_REMOVED',
        requestId: msg.requestId,
        packId: msg.packId,
      });
    } catch (err) {
      postWorkerError(msg.requestId, err, 'Não foi possível remover o pacote de voz.');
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
        msg.speed ?? 1.0,
        {
          modelUrl: msg.modelUrl,
          configUrl: msg.configUrl,
        }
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
      postWorkerError(
        msg.requestId,
        err,
        'Falha ao gerar áudio offline nesta frase.',
        msg.utteranceId
      );
    }
    return;
  }

  if (msg.type === 'DISPOSE') {
    piperSession = null;
    activePiperVoiceId = null;
    piperInitPromise = null;
    piperInitVoiceId = null;
    kokoroInstance = null;
    kokoroInitPromise = null;
  }
};
