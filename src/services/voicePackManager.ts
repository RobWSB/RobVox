/**
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 *
 * Offline Voice Pack Manager (Piper / Faber & Kokoro / Dora & Alex):
 * - Streams large `.onnx` / `.json` / `.bin` binaries directly to Cache Storage
 *   (`robvox-voice-models-v1`) via `fetch(..., { mode: 'cors', redirect: 'follow', signal })`
 *   + `response.body.getReader()` (NEVER runs AES-GCM RAM encryption on voice models).
 * - Pre-flight connectivity & storage quota checks.
 * - Real byte progress (`downloadedBytes`, `totalBytes`, `percent`) + `AbortController` cancel.
 * - Post-download cache integrity verification & structured technical diagnostics.
 */

import {
  deleteVoicePack,
  getAllVoicePacks,
  saveVoicePack,
} from './storage';
import {
  downloadPackInWorker,
  removePackInWorker,
} from './offlineTtsClient';
import {
  getPlatformAdapters,
  VOICE_MODELS_CACHE_NAME,
} from './platform/webAdapters';
import {
  KOKORO_MODEL_ID,
  KOKORO_PACK_ID,
  PIPER_PACK_ID,
  getOfflineVoicePackById,
  type OfflineVoicePackId,
} from '../utils/offlineVoicePacks';
import { recordSanitizedAppError } from './supportService';
import type { VoicePackRecord } from '../types/robvox';

const VALID_PACK_IDS = new Set<string>([PIPER_PACK_ID, KOKORO_PACK_ID]);

export interface VoicePackDownloadProgress {
  progress: number;
  downloadedBytes: number;
  totalBytes: number;
  statusLabel: string;
}

export class VoicePackDownloadError extends Error {
  readonly userMessage: string;
  readonly technicalDetails: string;
  readonly code: 'OFFLINE' | 'STORAGE_LOW' | 'ABORTED' | 'NETWORK' | 'INTEGRITY' | 'UNKNOWN';

  constructor(params: {
    userMessage: string;
    technicalDetails: string;
    code: 'OFFLINE' | 'STORAGE_LOW' | 'ABORTED' | 'NETWORK' | 'INTEGRITY' | 'UNKNOWN';
  }) {
    super(params.userMessage);
    this.name = 'VoicePackDownloadError';
    this.userMessage = params.userMessage;
    this.technicalDetails = params.technicalDetails;
    this.code = params.code;
  }
}

interface VoiceModelAssetSpec {
  label: string;
  url: string;
  fallbackUrls?: string[];
  contentType: string;
  estimatedBytes: number;
}

export const PIPER_FABER_ASSETS: readonly VoiceModelAssetSpec[] = [
  {
    label: 'Configuração Faber',
    url: 'https://huggingface.co/rhasspy/piper-voices/resolve/main/pt/pt_BR/faber/medium/pt_BR-faber-medium.onnx.json',
    contentType: 'application/json',
    estimatedBytes: 12 * 1024,
  },
  {
    label: 'Modelo de Voz Faber',
    url: 'https://huggingface.co/rhasspy/piper-voices/resolve/main/pt/pt_BR/faber/medium/pt_BR-faber-medium.onnx',
    contentType: 'application/octet-stream',
    estimatedBytes: 63 * 1024 * 1024,
  },
];

export const KOKORO_PLUS_ASSETS: readonly VoiceModelAssetSpec[] = [
  {
    label: 'Configuração Kokoro',
    url: `https://huggingface.co/${KOKORO_MODEL_ID}/resolve/main/config.json`,
    contentType: 'application/json',
    estimatedBytes: 8 * 1024,
  },
  {
    label: 'Voz Dora (PT-BR)',
    url: `https://huggingface.co/${KOKORO_MODEL_ID}/resolve/main/voices/pf_dora.bin`,
    contentType: 'application/octet-stream',
    estimatedBytes: 524 * 1024,
  },
  {
    label: 'Voz Alex (PT-BR)',
    url: `https://huggingface.co/${KOKORO_MODEL_ID}/resolve/main/voices/pm_alex.bin`,
    contentType: 'application/octet-stream',
    estimatedBytes: 524 * 1024,
  },
  {
    label: 'Modelo Expressivo Kokoro (quantizado)',
    url: `https://huggingface.co/${KOKORO_MODEL_ID}/resolve/main/onnx/model_quantized.onnx`,
    fallbackUrls: [
      `https://huggingface.co/${KOKORO_MODEL_ID}/resolve/main/onnx/model_q8f16.onnx`,
      `https://huggingface.co/${KOKORO_MODEL_ID}/resolve/main/onnx/model_q4.onnx`,
    ],
    contentType: 'application/octet-stream',
    estimatedBytes: 92 * 1024 * 1024,
  },
];

const activeAbortControllers = new Map<OfflineVoicePackId, AbortController>();

export function formatMegabytes(bytes: number): string {
  const mb = Math.max(0, bytes) / (1024 * 1024);
  return mb >= 10 ? `${Math.round(mb)} MB` : `${mb.toFixed(1)} MB`;
}

export function formatVoiceDownloadProgressLabel(
  downloadedBytes: number,
  totalBytes: number
): string {
  if (totalBytes > 0) {
    return `${formatMegabytes(downloadedBytes)} de ${formatMegabytes(totalBytes)}`;
  }
  return `${formatMegabytes(downloadedBytes)} baixados`;
}

export function cancelOfficialVoicePackDownload(packId: OfflineVoicePackId): boolean {
  const controller = activeAbortControllers.get(packId);
  if (!controller) return false;
  controller.abort();
  activeAbortControllers.delete(packId);
  return true;
}

function getAssetsForPack(packId: OfflineVoicePackId): readonly VoiceModelAssetSpec[] {
  return packId === PIPER_PACK_ID ? PIPER_FABER_ASSETS : KOKORO_PLUS_ASSETS;
}

async function fetchAndStreamAssetToCache(params: {
  asset: VoiceModelAssetSpec;
  signal: AbortSignal;
  onBytesDelta: (deltaBytes: number, resolvedTotalBytes?: number) => void;
}): Promise<{ urlUsed: string; byteLength: number }> {
  const storageAdapter = getPlatformAdapters().voiceModelStorage;
  const candidateUrls = [params.asset.url, ...(params.asset.fallbackUrls ?? [])];
  const attemptErrors: string[] = [];

  for (const candidateUrl of candidateUrls) {
    if (params.signal.aborted) {
      throw new VoicePackDownloadError({
        code: 'ABORTED',
        userMessage: 'Download cancelado pelo usuário.',
        technicalDetails: `Aborted before fetching ${candidateUrl}`,
      });
    }

    // Reuse already-cached intact asset if present
    const cached = await storageAdapter.getModelAsset(candidateUrl);
    if (cached) {
      const existingBuf = await cached.arrayBuffer();
      if (existingBuf.byteLength > 0) {
        params.onBytesDelta(existingBuf.byteLength, existingBuf.byteLength);
        return { urlUsed: candidateUrl, byteLength: existingBuf.byteLength };
      }
    }

    try {
      const response = await fetch(candidateUrl, {
        method: 'GET',
        mode: 'cors',
        redirect: 'follow',
        credentials: 'omit',
        signal: params.signal,
      });

      if (!response.ok) {
        attemptErrors.push(`HTTP ${response.status} (${response.statusText || 'erro'}) em ${candidateUrl}`);
        continue;
      }

      const contentLengthHeader = response.headers.get('Content-Length');
      const parsedTotal = contentLengthHeader ? Number.parseInt(contentLengthHeader, 10) : 0;
      const reportedTotal =
        Number.isFinite(parsedTotal) && parsedTotal > 0 ? parsedTotal : params.asset.estimatedBytes;

      if (!response.body) {
        const buffer = await response.arrayBuffer();
        params.onBytesDelta(buffer.byteLength, buffer.byteLength);
        await storageAdapter.saveModelAsset(candidateUrl, buffer, params.asset.contentType);
        return { urlUsed: candidateUrl, byteLength: buffer.byteLength };
      }

      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let received = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value && value.byteLength > 0) {
          chunks.push(value);
          received += value.byteLength;
          params.onBytesDelta(value.byteLength, reportedTotal);
        }
      }

      if (received <= 0) {
        attemptErrors.push(`Resposta vazia (0 bytes) em ${candidateUrl}`);
        continue;
      }

      const combined = new Uint8Array(received);
      let offset = 0;
      for (const chunk of chunks) {
        combined.set(chunk, offset);
        offset += chunk.byteLength;
      }

      await storageAdapter.saveModelAsset(candidateUrl, combined.buffer, params.asset.contentType);
      return { urlUsed: candidateUrl, byteLength: combined.byteLength };
    } catch (err) {
      if (params.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
        throw new VoicePackDownloadError({
          code: 'ABORTED',
          userMessage: 'Download cancelado pelo usuário.',
          technicalDetails: `AbortError during stream of ${candidateUrl}`,
        });
      }
      const msg = err instanceof Error ? err.message : String(err);
      attemptErrors.push(`${msg} em ${candidateUrl}`);
    }
  }

  throw new VoicePackDownloadError({
    code: 'NETWORK',
    userMessage:
      'Não foi possível baixar os arquivos de voz agora. Verifique sua conexão ou tente novamente em instantes.',
    technicalDetails: `Falha ao baixar ${params.asset.label}:\n${attemptErrors.join('\n')}`,
  });
}

async function cleanupPartialVoiceAssets(packId: OfflineVoicePackId): Promise<void> {
  const storageAdapter = getPlatformAdapters().voiceModelStorage;
  const prefixes =
    packId === PIPER_PACK_ID
      ? ['pt_br-faber-medium', 'piper-voices']
      : ['kokoro-82m', 'pf_dora.bin', 'pm_alex.bin'];
  await storageAdapter.removeModelAssetsByPrefix(prefixes);
}

/**
 * Loads installed official RobVox voice packs and transparently removes any
 * obsolete synthetic records from older builds.
 */
export async function getInstalledOfficialVoicePacks(): Promise<VoicePackRecord[]> {
  const all = await getAllVoicePacks();
  const valid: VoicePackRecord[] = [];
  const legacyToRemove: string[] = [];

  for (const pack of all) {
    if (VALID_PACK_IDS.has(pack.id)) {
      valid.push(pack);
    } else {
      legacyToRemove.push(pack.id);
    }
  }

  if (legacyToRemove.length > 0) {
    await Promise.all(legacyToRemove.map((id) => deleteVoicePack(id).catch(() => undefined)));
  }

  return valid;
}

/**
 * Verifies if the binary files for a downloaded voice pack are genuinely present in Cache Storage.
 */
export async function verifyVoicePackIntegrity(packId: OfflineVoicePackId): Promise<boolean> {
  const storageAdapter = getPlatformAdapters().voiceModelStorage;
  const assets = getAssetsForPack(packId);
  for (const asset of assets) {
    const candidates = [asset.url, ...(asset.fallbackUrls ?? [])];
    let found = false;
    for (const url of candidates) {
      if (await storageAdapter.hasModelAsset(url)) {
        found = true;
        break;
      }
    }
    if (!found) return false;
  }
  return true;
}

/**
 * Downloads, streams directly to `robvox-voice-models-v1`, validates integrity, and saves metadata.
 */
export async function installOfficialVoicePack(
  packId: OfflineVoicePackId,
  onProgress?: (ev: VoicePackDownloadProgress) => void
): Promise<VoicePackRecord> {
  const def = getOfflineVoicePackById(packId);
  if (!def) {
    throw new VoicePackDownloadError({
      code: 'UNKNOWN',
      userMessage: 'Pacote de voz não encontrado.',
      technicalDetails: `Unknown packId: ${packId}`,
    });
  }

  // 1. Pre-flight online check
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new VoicePackDownloadError({
      code: 'OFFLINE',
      userMessage: 'Conecte-se à internet para baixar este pacote de voz offline.',
      technicalDetails: 'Pre-flight check failed: navigator.onLine === false',
    });
  }

  // 2. Pre-flight storage quota check
  const storageAdapter = getPlatformAdapters().voiceModelStorage;
  const requiredBytes = Math.round(def.approxBytes * 1.25);
  const estimate = await storageAdapter.estimateAvailableBytes();
  if (estimate && estimate.quotaBytes > 0 && estimate.availableBytes < requiredBytes) {
    throw new VoicePackDownloadError({
      code: 'STORAGE_LOW',
      userMessage: `Espaço insuficiente no aparelho. Libere pelo menos ${formatMegabytes(requiredBytes)} e tente novamente.`,
      technicalDetails: `Storage estimate insufficient: available=${estimate.availableBytes}B, required=${requiredBytes}B, quota=${estimate.quotaBytes}B`,
    });
  }

  // Cancel any stale controller for this pack
  cancelOfficialVoicePackDownload(packId);
  const controller = new AbortController();
  activeAbortControllers.set(packId, controller);

  const assets = getAssetsForPack(packId);
  const estimatedTotalBytes = assets.reduce((sum, item) => sum + item.estimatedBytes, 0);
  let downloadedBytes = 0;
  let dynamicTotalBytes = estimatedTotalBytes;

  onProgress?.({
    progress: 2,
    downloadedBytes: 0,
    totalBytes: dynamicTotalBytes,
    statusLabel: `Preparando download (${formatMegabytes(dynamicTotalBytes)})...`,
  });

  try {
    const savedUrls: string[] = [];

    for (const asset of assets) {
      let assetTotalAdjusted = false;
      const result = await fetchAndStreamAssetToCache({
        asset,
        signal: controller.signal,
        onBytesDelta: (deltaBytes, resolvedTotal) => {
          downloadedBytes += deltaBytes;
          if (!assetTotalAdjusted && resolvedTotal && resolvedTotal > 0) {
            assetTotalAdjusted = true;
            dynamicTotalBytes = Math.max(
              downloadedBytes,
              dynamicTotalBytes - asset.estimatedBytes + resolvedTotal
            );
          }
          const pct = Math.min(
            90,
            Math.max(3, Math.round((downloadedBytes / Math.max(1, dynamicTotalBytes)) * 90))
          );
          onProgress?.({
            progress: pct,
            downloadedBytes,
            totalBytes: dynamicTotalBytes,
            statusLabel: formatVoiceDownloadProgressLabel(downloadedBytes, dynamicTotalBytes),
          });
        },
      });
      savedUrls.push(result.urlUsed);
    }

    if (controller.signal.aborted) {
      throw new VoicePackDownloadError({
        code: 'ABORTED',
        userMessage: 'Download cancelado pelo usuário.',
        technicalDetails: 'Aborted after asset stream',
      });
    }

    // 3. Post-download integrity check
    onProgress?.({
      progress: 93,
      downloadedBytes,
      totalBytes: Math.max(downloadedBytes, dynamicTotalBytes),
      statusLabel: 'Verificando integridade dos arquivos...',
    });

    const intact = await verifyVoicePackIntegrity(packId);
    if (!intact) {
      await cleanupPartialVoiceAssets(packId);
      throw new VoicePackDownloadError({
        code: 'INTEGRITY',
        userMessage: 'O download foi interrompido antes de concluir. Tente baixar novamente.',
        technicalDetails: `Integrity verification failed in cache ${VOICE_MODELS_CACHE_NAME} for ${packId}`,
      });
    }

    // 4. Best-effort worker cache warm-up so Piper/Kokoro runtime is immediately ready offline
    onProgress?.({
      progress: 96,
      downloadedBytes,
      totalBytes: Math.max(downloadedBytes, dynamicTotalBytes),
      statusLabel: 'Preparando voz para uso offline...',
    });

    try {
      await downloadPackInWorker(packId, (ev) => {
        const mappedPct = Math.min(99, Math.max(96, 96 + Math.round((ev.progress / 100) * 3)));
        onProgress?.({
          progress: mappedPct,
          downloadedBytes,
          totalBytes: Math.max(downloadedBytes, dynamicTotalBytes),
          statusLabel: ev.statusLabel || 'Finalizando preparo offline...',
        });
      });
    } catch {
      // Cached binaries in `robvox-voice-models-v1` remain intact; worker can initialize lazily on playback
    }

    const totalSizeBytes = Math.max(downloadedBytes, def.approxBytes);
    const record: VoicePackRecord = {
      id: def.id,
      name: def.title,
      language: 'pt-BR',
      quality: def.engine === 'kokoro' ? 'alta' : 'media',
      format: def.engine === 'kokoro' ? 'kokoro-web-cache' : 'piper-web-opfs',
      sampleRate: def.engine === 'kokoro' ? 24000 : 22050,
      pitchHz: def.engine === 'kokoro' ? 185 : 150,
      timbre: def.engine === 'kokoro' ? 'warm' : 'clear',
      sizeBytes: totalSizeBytes,
      installedAt: Date.now(),
      modelBlob: new Blob([], { type: 'application/octet-stream' }),
      configJson: JSON.stringify({
        engine: def.engine,
        packId: def.id,
        cacheName: VOICE_MODELS_CACHE_NAME,
        savedUrls,
        voices: def.voices.map((v) => v.id),
      }),
    };

    await saveVoicePack(record);

    onProgress?.({
      progress: 100,
      downloadedBytes: totalSizeBytes,
      totalBytes: totalSizeBytes,
      statusLabel: 'Pronto para uso offline',
    });

    return record;
  } catch (err) {
    if (err instanceof VoicePackDownloadError) {
      if (err.code === 'ABORTED') {
        await cleanupPartialVoiceAssets(packId);
      } else {
        recordSanitizedAppError(`VoicePack(${packId}) ${err.code}: ${err.technicalDetails.slice(0, 120)}`);
      }
      throw err;
    }

    const rawMsg = err instanceof Error ? err.message : String(err);
    recordSanitizedAppError(`VoicePack(${packId}) error: ${rawMsg.slice(0, 120)}`);
    throw new VoicePackDownloadError({
      code: 'UNKNOWN',
      userMessage: 'Não foi possível concluir o download deste pacote de voz agora.',
      technicalDetails: rawMsg,
    });
  } finally {
    if (activeAbortControllers.get(packId) === controller) {
      activeAbortControllers.delete(packId);
    }
  }
}

/**
 * Removes an installed offline voice pack completely from Cache Storage (`robvox-voice-models-v1`),
 * worker OPFS/caches, and IndexedDB metadata.
 */
export async function removeOfficialVoicePack(packId: OfflineVoicePackId): Promise<void> {
  cancelOfficialVoicePackDownload(packId);
  await cleanupPartialVoiceAssets(packId);
  try {
    await removePackInWorker(packId);
  } catch {
    // Still delete local metadata cleanly
  }
  await deleteVoicePack(packId);
}
