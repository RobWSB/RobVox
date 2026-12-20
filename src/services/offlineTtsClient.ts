import type {
  OfflineVoiceEngine,
  OfflineVoicePackId,
  VoiceFailureStage,
} from '../utils/offlineVoicePacks';

export interface OfflineTtsWorkerError extends Error {
  code?: string;
  stage?: VoiceFailureStage;
  url?: string;
  httpStatus?: number;
}

export interface OfflineTtsProgressEvent {
  progress: number;
  statusLabel?: string;
}

type PendingRequest = {
  kind: 'download' | 'remove' | 'synthesize';
  utteranceId?: number;
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
  onProgress?: (ev: OfflineTtsProgressEvent) => void;
  timeoutId?: ReturnType<typeof setTimeout>;
};

let workerInstance: Worker | null = null;
let minAcceptedUtteranceId = 0;
const pendingRequests = new Map<string, PendingRequest>();

function rejectAllPending(reason: string): void {
  for (const [reqId, pending] of pendingRequests.entries()) {
    if (pending.timeoutId) clearTimeout(pending.timeoutId);
    pending.reject(new Error(reason));
    pendingRequests.delete(reqId);
  }
}

function getOrCreateOfflineTtsWorker(): Worker {
  if (workerInstance) return workerInstance;

  if (typeof Worker === 'undefined') {
    throw new Error('Seu navegador não permite executar pacotes de voz em segundo plano.');
  }

  const worker = new Worker(new URL('../workers/offlineTts.worker.ts', import.meta.url), {
    type: 'module',
  });

  worker.onmessage = (event: MessageEvent) => {
    const data = event.data as
      | { type: 'PROGRESS'; requestId: string; progress: number; statusLabel?: string }
      | { type: 'PACK_DOWNLOADED'; requestId: string; packId: OfflineVoicePackId; sizeBytes: number }
      | { type: 'PACK_REMOVED'; requestId: string; packId: OfflineVoicePackId }
      | {
          type: 'AUDIO';
          requestId: string;
          utteranceId?: number;
          wavBuffer: ArrayBuffer;
          mimeType: string;
        }
      | {
          type: 'ERROR';
          requestId: string;
          utteranceId?: number;
          code?: string;
          stage?: VoiceFailureStage;
          url?: string;
          httpStatus?: number;
          message?: string;
        };

    if (!data || !('requestId' in data)) return;
    const pending = pendingRequests.get(data.requestId);
    if (!pending) return;

    if (data.type === 'PROGRESS') {
      pending.onProgress?.({
        progress: data.progress,
        statusLabel: data.statusLabel,
      });
      return;
    }

    if (pending.timeoutId) clearTimeout(pending.timeoutId);
    pendingRequests.delete(data.requestId);

    if (data.type === 'PACK_DOWNLOADED') {
      pending.resolve(data.sizeBytes);
    } else if (data.type === 'PACK_REMOVED') {
      pending.resolve(undefined);
    } else if (data.type === 'AUDIO') {
      const returnedUtteranceId =
        typeof data.utteranceId === 'number' ? data.utteranceId : pending.utteranceId ?? 0;
      if (returnedUtteranceId < minAcceptedUtteranceId) {
        const staleErr = new Error('Áudio descartado por troca de frase ou pausa.');
        (staleErr as OfflineTtsWorkerError).code = 'STALE_UTTERANCE';
        pending.reject(staleErr);
        return;
      }
      pending.resolve({
        blob: new Blob([data.wavBuffer], { type: data.mimeType || 'audio/wav' }),
        utteranceId: returnedUtteranceId,
      });
    } else if (data.type === 'ERROR') {
      const err = new Error(
        data.message || 'Não foi possível usar esta voz agora.'
      ) as OfflineTtsWorkerError;
      err.code = data.code;
      err.stage = data.stage;
      err.url = data.url;
      err.httpStatus = data.httpStatus;
      pending.reject(err);
    }
  };

  worker.onerror = () => {
    workerInstance = null;
    rejectAllPending('Não foi possível usar esta voz agora.');
  };

  workerInstance = worker;
  return worker;
}

function makeRequestId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Cancels all pending synthesis requests in the client queue and signals the worker
 * to discard any in-flight batch whose `utteranceId < minValidUtteranceId`.
 */
export function cancelPendingWorkerSynthesis(minValidUtteranceId: number): void {
  minAcceptedUtteranceId = Math.max(minAcceptedUtteranceId, minValidUtteranceId);

  for (const [reqId, pending] of pendingRequests.entries()) {
    if (pending.kind === 'synthesize') {
      if (pending.timeoutId) clearTimeout(pending.timeoutId);
      const cancelErr = new Error('Síntese cancelada.');
      (cancelErr as Error & { code?: string }).code = 'CANCELLED';
      pending.reject(cancelErr);
      pendingRequests.delete(reqId);
    }
  }

  if (workerInstance) {
    try {
      workerInstance.postMessage({
        type: 'CANCEL_BATCH',
        minValidUtteranceId: minAcceptedUtteranceId,
      });
    } catch {
      // Ignore worker postMessage errors if already closing
    }
  }
}

export interface PiperWorkerModelOptions {
  modelVoiceId?: string;
  modelUrl?: string;
  configUrl?: string;
  timeoutMs?: number;
}

/**
 * Downloads and warms an official or Hugging Face ONNX offline voice pack in the background worker.
 */
export async function downloadPackInWorker(
  packId: OfflineVoicePackId,
  onProgress?: (ev: OfflineTtsProgressEvent) => void,
  piperOptions?: PiperWorkerModelOptions
): Promise<number> {
  const worker = getOrCreateOfflineTtsWorker();
  const requestId = makeRequestId('dl');

  return new Promise<number>((resolve, reject) => {
    const timeoutId =
      typeof piperOptions?.timeoutMs === 'number' && piperOptions.timeoutMs > 0
        ? setTimeout(() => {
            pendingRequests.delete(requestId);
            reject(new Error('Tempo limite excedido ao hidratar pacote de voz no worker.'));
          }, piperOptions.timeoutMs)
        : undefined;

    pendingRequests.set(requestId, {
      kind: 'download',
      resolve: (val) => resolve(typeof val === 'number' ? val : 0),
      reject,
      onProgress,
      timeoutId,
    });
    worker.postMessage({
      type: 'DOWNLOAD_PACK',
      requestId,
      packId,
      ...(piperOptions?.modelVoiceId ? { modelVoiceId: piperOptions.modelVoiceId } : {}),
      ...(piperOptions?.modelUrl ? { modelUrl: piperOptions.modelUrl } : {}),
      ...(piperOptions?.configUrl ? { configUrl: piperOptions.configUrl } : {}),
    });
  });
}

/**
 * Purges a downloaded voice pack from OPFS / Cache Storage inside the background worker.
 */
export async function removePackInWorker(
  packId: OfflineVoicePackId,
  piperOptions?: Pick<PiperWorkerModelOptions, 'modelVoiceId'>
): Promise<void> {
  const worker = getOrCreateOfflineTtsWorker();
  const requestId = makeRequestId('rm');

  return new Promise<void>((resolve, reject) => {
    const timeoutId = setTimeout(() => {
      pendingRequests.delete(requestId);
      resolve();
    }, 10000);

    pendingRequests.set(requestId, {
      kind: 'remove',
      resolve: () => resolve(),
      reject,
      timeoutId,
    });

    worker.postMessage({
      type: 'REMOVE_PACK',
      requestId,
      packId,
      ...(piperOptions?.modelVoiceId ? { modelVoiceId: piperOptions.modelVoiceId } : {}),
    });
  });
}

/**
 * Synthesizes a single sentence to a WAV Blob in the background worker, tagged with a monotonic `utteranceId`.
 */
export async function synthesizeSentenceInWorker(params: {
  engine: OfflineVoiceEngine;
  modelVoiceId: string;
  modelUrl?: string;
  configUrl?: string;
  text: string;
  utteranceId: number;
  speed?: number;
  timeoutMs?: number;
}): Promise<{ blob: Blob; utteranceId: number }> {
  if (params.utteranceId < minAcceptedUtteranceId) {
    const staleErr = new Error('Solicitação de áudio obsoleta descartada.');
    (staleErr as Error & { code?: string }).code = 'STALE_UTTERANCE';
    throw staleErr;
  }

  const worker = getOrCreateOfflineTtsWorker();
  const requestId = makeRequestId('syn');
  const timeoutMs = params.timeoutMs ?? 28000;

  return new Promise<{ blob: Blob; utteranceId: number }>((resolve, reject) => {
    const timeoutId = setTimeout(() => {
      pendingRequests.delete(requestId);
      reject(new Error('Tempo limite excedido ao gerar a voz offline.'));
    }, timeoutMs);

    pendingRequests.set(requestId, {
      kind: 'synthesize',
      utteranceId: params.utteranceId,
      resolve: (val) => resolve(val as { blob: Blob; utteranceId: number }),
      reject,
      timeoutId,
    });

    worker.postMessage({
      type: 'SYNTHESIZE',
      requestId,
      utteranceId: params.utteranceId,
      engine: params.engine,
      modelVoiceId: params.modelVoiceId,
      ...(params.modelUrl ? { modelUrl: params.modelUrl } : {}),
      ...(params.configUrl ? { configUrl: params.configUrl } : {}),
      text: params.text,
      speed: params.speed ?? 1.0,
    });
  });
}

/**
 * Silently spawns the offline TTS Web Worker and preloads locally installed weights
 * in the background when a PDF opens, avoiding cold-start latency on first Play tap.
 */
export function prewarmOfflineVoiceWorker(
  engine: OfflineVoiceEngine = 'piper',
  piperOptions?: PiperWorkerModelOptions
): boolean {
  if (typeof Worker === 'undefined') return false;
  try {
    const worker = getOrCreateOfflineTtsWorker();
    worker.postMessage({
      type: 'PREWARM',
      engine,
      ...(piperOptions?.modelVoiceId ? { modelVoiceId: piperOptions.modelVoiceId } : {}),
      ...(piperOptions?.modelUrl ? { modelUrl: piperOptions.modelUrl } : {}),
      ...(piperOptions?.configUrl ? { configUrl: piperOptions.configUrl } : {}),
    });
    return true;
  } catch {
    return false;
  }
}

export function disposeOfflineTtsWorker(): void {
  if (!workerInstance) return;
  try {
    workerInstance.postMessage({ type: 'DISPOSE' });
    workerInstance.terminate();
  } catch {
    // Ignore worker shutdown errors
  }
  workerInstance = null;
  rejectAllPending('Worker de voz encerrado.');
}
