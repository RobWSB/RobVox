import type { OfflineVoiceEngine, OfflineVoicePackId } from '../utils/offlineVoicePacks';

export interface OfflineTtsProgressEvent {
  progress: number;
  statusLabel?: string;
}

type PendingRequest = {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
  onProgress?: (ev: OfflineTtsProgressEvent) => void;
  timeoutId?: ReturnType<typeof setTimeout>;
};

let workerInstance: Worker | null = null;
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
      | { type: 'AUDIO'; requestId: string; wavBuffer: ArrayBuffer; mimeType: string }
      | { type: 'ERROR'; requestId: string; code?: string; message?: string };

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
      pending.resolve(new Blob([data.wavBuffer], { type: data.mimeType || 'audio/wav' }));
    } else if (data.type === 'ERROR') {
      const err = new Error(data.message || 'Não foi possível usar esta voz agora.');
      (err as Error & { code?: string }).code = data.code;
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
 * Downloads and persists an official offline voice pack (Piper or Kokoro) in the background worker.
 */
export async function downloadPackInWorker(
  packId: OfflineVoicePackId,
  onProgress?: (ev: OfflineTtsProgressEvent) => void
): Promise<number> {
  const worker = getOrCreateOfflineTtsWorker();
  const requestId = makeRequestId('dl');

  return new Promise<number>((resolve, reject) => {
    pendingRequests.set(requestId, {
      resolve: (val) => resolve(typeof val === 'number' ? val : 0),
      reject,
      onProgress,
    });
    worker.postMessage({
      type: 'DOWNLOAD_PACK',
      requestId,
      packId,
    });
  });
}

/**
 * Purges a downloaded pack from OPFS / Cache Storage inside the background worker.
 */
export async function removePackInWorker(packId: OfflineVoicePackId): Promise<void> {
  const worker = getOrCreateOfflineTtsWorker();
  const requestId = makeRequestId('rm');

  return new Promise<void>((resolve, reject) => {
    const timeoutId = setTimeout(() => {
      pendingRequests.delete(requestId);
      resolve();
    }, 10000);

    pendingRequests.set(requestId, {
      resolve: () => resolve(),
      reject,
      timeoutId,
    });

    worker.postMessage({
      type: 'REMOVE_PACK',
      requestId,
      packId,
    });
  });
}

/**
 * Synthesizes a single sentence to a WAV Blob in the background worker with a safety timeout.
 */
export async function synthesizeSentenceInWorker(params: {
  engine: OfflineVoiceEngine;
  modelVoiceId: string;
  text: string;
  speed?: number;
  timeoutMs?: number;
}): Promise<Blob> {
  const worker = getOrCreateOfflineTtsWorker();
  const requestId = makeRequestId('syn');
  const timeoutMs = params.timeoutMs ?? 28000;

  return new Promise<Blob>((resolve, reject) => {
    const timeoutId = setTimeout(() => {
      pendingRequests.delete(requestId);
      reject(new Error('Tempo limite excedido ao gerar a voz offline.'));
    }, timeoutMs);

    pendingRequests.set(requestId, {
      resolve: (val) => resolve(val as Blob),
      reject,
      timeoutId,
    });

    worker.postMessage({
      type: 'SYNTHESIZE',
      requestId,
      engine: params.engine,
      modelVoiceId: params.modelVoiceId,
      text: params.text,
      speed: params.speed ?? 1.0,
    });
  });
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
