/**
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 *
 * Verified Per-Voice Offline Pack Manager (Faber, Dora, Alex):
 * - Separate model registry & independent download/storage/verification per voice (`faber`, `dora`, `alex`).
 * - Real `fetch(..., { mode: 'cors', redirect: 'follow', signal })` checking `response.ok` and real HTTP status.
 * - Strict minimum byte validation (> 100 KB for binary voice/model files; JSON validity for config files).
 * - Persists bytes to Cache Storage (`robvox-voice-models-v1`) and re-reads/verifies persisted bytes
 *   BEFORE marking a voice as "Baixado".
 * - On app launch or tab/visibility change, re-verifies persisted bytes for every voice before reporting "Baixado".
 */

import {
  deleteVoicePack,
  getAllVoicePacks,
  saveVoicePack,
} from './storage';
import {
  downloadPackInWorker,
  removePackInWorker,
  type OfflineTtsWorkerError,
} from './offlineTtsClient';
import {
  getPlatformAdapters,
  VOICE_MODELS_CACHE_NAME,
} from './platform/webAdapters';
import {
  getAllAvailableOfflineVoices,
  MIN_VALID_VOICE_BYTES,
  ONNX_WASM_BINARY_FILE,
  ONNX_WASM_PROBE_FILE,
  formatVoiceFailureDiagnostic,
  normalizeDownloadableVoiceId,
  registerDynamicOfflineVoice,
  resolveLocalOnnxWasmBase,
  resolveOfflineVoiceSpec,
  type DownloadableVoiceId,
  type OfflineVoicePackId,
  type VoiceAssetSpec,
  type VoiceFailureStage,
} from '../utils/offlineVoicePacks';
import { hydrateOfflineVoiceSpecFromConfigJson } from '../utils/hfVoiceCatalog';
import { recordSanitizedAppError } from './supportService';
import { recordRobvoxLastError } from '../utils/supportDiagnostics';
import type { VoicePackRecord } from '../types/robvox';

export interface VoicePackDownloadProgress {
  progress: number;
  downloadedBytes: number;
  totalBytes: number;
  statusLabel: string;
}

export class VoicePackDownloadError extends Error {
  readonly userMessage: string;
  readonly technicalDetails: string;
  readonly httpStatus?: number;
  readonly stage?: VoiceFailureStage;
  readonly url?: string;
  readonly code:
    | 'OFFLINE'
    | 'STORAGE_LOW'
    | 'ABORTED'
    | 'HTTP_ERROR'
    | 'CORS_OR_NETWORK'
    | 'INVALID_FILE'
    | 'INTEGRITY'
    | 'UNKNOWN';

  constructor(params: {
    userMessage: string;
    technicalDetails: string;
    httpStatus?: number;
    stage?: VoiceFailureStage;
    url?: string;
    code:
      | 'OFFLINE'
      | 'STORAGE_LOW'
      | 'ABORTED'
      | 'HTTP_ERROR'
      | 'CORS_OR_NETWORK'
      | 'INVALID_FILE'
      | 'INTEGRITY'
      | 'UNKNOWN';
  }) {
    super(params.userMessage);
    this.name = 'VoicePackDownloadError';
    this.userMessage = params.userMessage;
    this.technicalDetails = params.technicalDetails;
    this.httpStatus = params.httpStatus;
    this.stage = params.stage;
    this.url = params.url;
    this.code = params.code;
  }
}

const activeAbortControllers = new Map<DownloadableVoiceId, AbortController>();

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
  const canonical = normalizeDownloadableVoiceId(packId);
  if (!canonical) return false;
  const controller = activeAbortControllers.get(canonical);
  if (!controller) return false;
  controller.abort();
  activeAbortControllers.delete(canonical);
  return true;
}

function getAssetsForVoice(voiceId: DownloadableVoiceId): readonly VoiceAssetSpec[] {
  const spec = resolveOfflineVoiceSpec(voiceId);
  return spec ? spec.assets : [];
}

/**
 * Verifies local ONNX runtime `.mjs` and `.wasm` assets under `./onnx/` before finalizing Piper install.
 */
async function verifyLocalOnnxWasmAvailability(signal: AbortSignal): Promise<void> {
  const href = typeof window !== 'undefined' && window.location ? window.location.href : undefined;
  const base = resolveLocalOnnxWasmBase(href);
  const files = [ONNX_WASM_PROBE_FILE, ONNX_WASM_BINARY_FILE];

  for (const fileName of files) {
    const fileUrl = `${base}${fileName}`;
    try {
      let res = await fetch(fileUrl, {
        method: 'HEAD',
        credentials: 'same-origin',
        signal,
      });
      if (res.status === 405) {
        res = await fetch(fileUrl, {
          method: 'GET',
          credentials: 'same-origin',
          signal,
        });
      }
      if (!res.ok) {
        const diag = formatVoiceFailureDiagnostic({
          stage: 'piper-wasm',
          url: fileUrl,
          httpStatus: res.status,
          detail: `Runtime ONNX local indisponível (${fileName}).`,
        });
        throw new VoicePackDownloadError({
          code: 'HTTP_ERROR',
          stage: 'piper-wasm',
          url: fileUrl,
          httpStatus: res.status,
          userMessage: diag,
          technicalDetails: diag,
        });
      }
    } catch (err) {
      if (err instanceof VoicePackDownloadError) {
        throw err;
      }
      if (signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
        throw new VoicePackDownloadError({
          code: 'ABORTED',
          stage: 'piper-wasm',
          url: fileUrl,
          userMessage: 'Download cancelado pelo usuário.',
          technicalDetails: `Aborted while checking ${fileUrl}`,
        });
      }
      const msg = err instanceof Error ? err.message : String(err);
      const diag = formatVoiceFailureDiagnostic({
        stage: 'piper-wasm',
        url: fileUrl,
        detail: `Erro ao validar runtime ONNX local (${msg})`,
      });
      throw new VoicePackDownloadError({
        code: 'CORS_OR_NETWORK',
        stage: 'piper-wasm',
        url: fileUrl,
        userMessage: diag,
        technicalDetails: diag,
      });
    }
  }
}

/**
 * Validates that a downloaded buffer genuinely matches the asset constraints:
 * - Binary voice/model assets MUST exceed 100 KB (`minValidBytes`).
 * - JSON config assets MUST parse cleanly as valid JSON (never an HTML 404/error page).
 */
function validateAssetBuffer(asset: VoiceAssetSpec, buffer: ArrayBuffer): { ok: boolean; reason?: string } {
  if (buffer.byteLength < asset.minValidBytes) {
    const kb = (buffer.byteLength / 1024).toFixed(1);
    const minKb = Math.round(asset.minValidBytes / 1024);
    return {
      ok: false,
      reason: `Arquivo inválido para ${asset.label}: tamanho recebido ${kb} KB (mínimo exigido: ${minKb} KB).`,
    };
  }

  if (asset.contentType === 'application/json') {
    try {
      const text = new TextDecoder().decode(buffer);
      JSON.parse(text);
    } catch {
      return {
        ok: false,
        reason: `Arquivo de configuração inválido (JSON corrompido) em ${asset.label}.`,
      };
    }
  } else {
    // Guard against HTML error pages disguised as 200 OK binary files
    const headBytes = new Uint8Array(buffer.slice(0, 64));
    const headText = new TextDecoder().decode(headBytes).trim().toLowerCase();
    if (headText.startsWith('<!doctype html') || headText.startsWith('<html')) {
      return {
        ok: false,
        reason: `Servidor retornou página HTML em vez de binário de voz para ${asset.label}.`,
      };
    }
  }

  return { ok: true };
}

async function fetchAndStreamAssetToCache(params: {
  asset: VoiceAssetSpec;
  signal: AbortSignal;
  onBytesDelta: (deltaBytes: number, resolvedTotalBytes?: number) => void;
}): Promise<{ urlUsed: string; byteLength: number }> {
  const storageAdapter = getPlatformAdapters().voiceModelStorage;
  const candidateUrls = [params.asset.url, ...(params.asset.fallbackUrls ?? [])];
  const attemptErrors: string[] = [];
  let lastHttpStatus: number | undefined;
  let lastFailedUrl: string = params.asset.url;
  let lastInvalidReason: string | undefined;

  for (const candidateUrl of candidateUrls) {
    if (params.signal.aborted) {
      throw new VoicePackDownloadError({
        code: 'ABORTED',
        stage: params.asset.stage,
        url: candidateUrl,
        userMessage: 'Download cancelado pelo usuário.',
        technicalDetails: `Aborted before fetching ${candidateUrl}`,
      });
    }

    // Reuse already-cached asset ONLY if its stored bytes pass strict size/format validation
    const cached = await storageAdapter.getModelAsset(candidateUrl);
    if (cached) {
      const existingBuf = await cached.arrayBuffer();
      const valid = validateAssetBuffer(params.asset, existingBuf);
      if (valid.ok) {
        params.onBytesDelta(existingBuf.byteLength, existingBuf.byteLength);
        return { urlUsed: candidateUrl, byteLength: existingBuf.byteLength };
      }
    }

    lastFailedUrl = candidateUrl;

    try {
      const response = await fetch(candidateUrl, {
        method: 'GET',
        mode: 'cors',
        redirect: 'follow',
        credentials: 'omit',
        signal: params.signal,
      });

      if (!response.ok) {
        lastHttpStatus = response.status;
        const diag = formatVoiceFailureDiagnostic({
          stage: params.asset.stage,
          url: candidateUrl,
          httpStatus: response.status,
          detail: response.statusText || `Falha ao baixar ${params.asset.label}`,
        });
        attemptErrors.push(diag);
        continue;
      }

      const contentLengthHeader = response.headers.get('Content-Length');
      const parsedTotal = contentLengthHeader ? Number.parseInt(contentLengthHeader, 10) : 0;
      const reportedTotal =
        Number.isFinite(parsedTotal) && parsedTotal > 0 ? parsedTotal : params.asset.estimatedBytes;

      let combinedBuffer: ArrayBuffer;

      if (!response.body) {
        combinedBuffer = await response.arrayBuffer();
        params.onBytesDelta(combinedBuffer.byteLength, combinedBuffer.byteLength);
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
            params.onBytesDelta(value.byteLength, reportedTotal);
          }
        }

        const combined = new Uint8Array(received);
        let offset = 0;
        for (const chunk of chunks) {
          combined.set(chunk, offset);
          offset += chunk.byteLength;
        }
        combinedBuffer = combined.buffer;
      }

      // Strict byte & content validation BEFORE persisting to Cache Storage
      const validation = validateAssetBuffer(params.asset, combinedBuffer);
      if (!validation.ok) {
        lastInvalidReason = validation.reason;
        attemptErrors.push(
          formatVoiceFailureDiagnostic({
            stage: params.asset.stage,
            url: candidateUrl,
            httpStatus: response.status,
            detail: validation.reason,
          })
        );
        continue;
      }

      await storageAdapter.saveModelAsset(candidateUrl, combinedBuffer, params.asset.contentType);
      return { urlUsed: candidateUrl, byteLength: combinedBuffer.byteLength };
    } catch (err) {
      if (params.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
        throw new VoicePackDownloadError({
          code: 'ABORTED',
          stage: params.asset.stage,
          url: candidateUrl,
          userMessage: 'Download cancelado pelo usuário.',
          technicalDetails: `AbortError during stream of ${candidateUrl}`,
        });
      }
      const msg = err instanceof Error ? err.message : String(err);
      attemptErrors.push(
        formatVoiceFailureDiagnostic({
          stage: params.asset.stage,
          url: candidateUrl,
          detail: `Erro de rede/CORS (${msg})`,
        })
      );
    }
  }

  if (lastInvalidReason && !lastHttpStatus) {
    const diag = formatVoiceFailureDiagnostic({
      stage: params.asset.stage,
      url: lastFailedUrl,
      detail: lastInvalidReason,
    });
    throw new VoicePackDownloadError({
      code: 'INVALID_FILE',
      stage: params.asset.stage,
      url: lastFailedUrl,
      userMessage: diag,
      technicalDetails: `${diag}\n${attemptErrors.join('\n')}`,
    });
  }

  if (lastHttpStatus) {
    const diag = formatVoiceFailureDiagnostic({
      stage: params.asset.stage,
      url: lastFailedUrl,
      httpStatus: lastHttpStatus,
      detail: `Falha ao baixar ${params.asset.label}. O pacote não foi marcado como baixado.`,
    });
    throw new VoicePackDownloadError({
      code: 'HTTP_ERROR',
      stage: params.asset.stage,
      url: lastFailedUrl,
      httpStatus: lastHttpStatus,
      userMessage: diag,
      technicalDetails: `${diag}\n${attemptErrors.join('\n')}`,
    });
  }

  const netDiag = formatVoiceFailureDiagnostic({
    stage: params.asset.stage,
    url: lastFailedUrl,
    detail: `Falha de rede ou CORS ao baixar ${params.asset.label}.`,
  });
  throw new VoicePackDownloadError({
    code: 'CORS_OR_NETWORK',
    stage: params.asset.stage,
    url: lastFailedUrl,
    userMessage: netDiag,
    technicalDetails: `${netDiag}\n${attemptErrors.join('\n')}`,
  });
}

async function cleanupExclusiveVoiceAssets(
  voiceId: DownloadableVoiceId,
  otherInstalledVoices: ReadonlySet<DownloadableVoiceId>
): Promise<void> {
  const storageAdapter = getPlatformAdapters().voiceModelStorage;
  const assets = getAssetsForVoice(voiceId);
  const prefixesToRemove: string[] = [];

  for (const asset of assets) {
    if (asset.exclusiveToVoice) {
      prefixesToRemove.push(asset.url);
      if (asset.fallbackUrls) {
        prefixesToRemove.push(...asset.fallbackUrls);
      }
      continue;
    }

    // Shared Kokoro ONNX/config is removed ONLY when no other Kokoro voice remains installed
    const isUsedByOther = getAllAvailableOfflineVoices().some(
      (other) =>
        other.canonicalId !== voiceId &&
        otherInstalledVoices.has(other.canonicalId) &&
        other.assets.some((a) => a.url === asset.url)
    );
    if (!isUsedByOther) {
      prefixesToRemove.push(asset.url);
      if (asset.fallbackUrls) {
        prefixesToRemove.push(...asset.fallbackUrls);
      }
    }
  }

  if (prefixesToRemove.length > 0) {
    await storageAdapter.removeModelAssetsByPrefix(prefixesToRemove);
  }
}

/**
 * Verifies that every required asset for a specific voice (`faber`, `dora`, `alex`)
 * is genuinely persisted in Cache Storage AND exceeds minimum valid byte size (> 100 KB for binaries).
 */
export async function verifyVoicePackBytesIntegrity(
  packId: OfflineVoicePackId
): Promise<{ valid: boolean; totalVerifiedBytes: number; missingLabel?: string }> {
  const canonical = normalizeDownloadableVoiceId(packId);
  if (!canonical) {
    return { valid: false, totalVerifiedBytes: 0, missingLabel: 'Pacote desconhecido' };
  }

  const storageAdapter = getPlatformAdapters().voiceModelStorage;
  const assets = getAssetsForVoice(canonical);
  if (assets.length === 0) {
    return { valid: false, totalVerifiedBytes: 0, missingLabel: 'Sem arquivos declarados' };
  }

  let totalVerifiedBytes = 0;

  for (const asset of assets) {
    const candidates = [asset.url, ...(asset.fallbackUrls ?? [])];
    let matchedValidBytes = 0;

    for (const url of candidates) {
      try {
        const cachedResp = await storageAdapter.getModelAsset(url);
        if (!cachedResp) continue;
        const buf = await cachedResp.arrayBuffer();
        const check = validateAssetBuffer(asset, buf);
        if (check.ok) {
          matchedValidBytes = buf.byteLength;
          break;
        }
      } catch {
        // Treat unreadable cache entries as invalid
      }
    }

    if (matchedValidBytes <= 0) {
      return { valid: false, totalVerifiedBytes, missingLabel: asset.label };
    }

    totalVerifiedBytes += matchedValidBytes;
  }

  if (totalVerifiedBytes <= MIN_VALID_VOICE_BYTES) {
    return {
      valid: false,
      totalVerifiedBytes,
      missingLabel: 'Tamanho total abaixo de 100 KB',
    };
  }

  return { valid: true, totalVerifiedBytes };
}

export async function verifyVoicePackIntegrity(packId: OfflineVoicePackId): Promise<boolean> {
  const check = await verifyVoicePackBytesIntegrity(packId);
  return check.valid;
}

/**
 * Loads installed official RobVox voice packs AND actively verifies that the actual binary bytes
 * (> 100 KB) of each voice (`faber`, `dora`, `alex`) are still present in Cache Storage.
 * Any record whose bytes were evicted or missing is pruned so the UI never shows a false "Baixado".
 */
export async function getInstalledOfficialVoicePacks(): Promise<VoicePackRecord[]> {
  const all = await getAllVoicePacks();
  const validRecords: VoicePackRecord[] = [];
  const invalidIdsToRemove: string[] = [];
  const seenCanonical = new Set<DownloadableVoiceId>();

  for (const pack of all) {
    // Re-register dynamic Hugging Face ONNX voice metadata from IndexedDB so offline boot works
    if (!resolveOfflineVoiceSpec(pack.id) && pack.configJson) {
      const hydrated = hydrateOfflineVoiceSpecFromConfigJson(pack.configJson);
      if (hydrated) {
        registerDynamicOfflineVoice(hydrated);
      }
    }

    const canonical = normalizeDownloadableVoiceId(pack.id);
    const spec = canonical ? resolveOfflineVoiceSpec(canonical) : null;
    if (!canonical || !spec) {
      invalidIdsToRemove.push(pack.id);
      continue;
    }

    if (seenCanonical.has(canonical)) {
      if (pack.id !== canonical) {
        invalidIdsToRemove.push(pack.id);
      }
      continue;
    }

    const integrity = await verifyVoicePackBytesIntegrity(canonical);
    if (!integrity.valid) {
      invalidIdsToRemove.push(pack.id);
      continue;
    }

    seenCanonical.add(canonical);
    const normalizedRecord: VoicePackRecord = {
      ...pack,
      id: canonical,
      name: spec.displayName,
      sizeBytes: integrity.totalVerifiedBytes,
    };

    // Migrate legacy ID record cleanly to canonical per-voice ID
    if (pack.id !== canonical) {
      invalidIdsToRemove.push(pack.id);
      await saveVoicePack(normalizedRecord).catch(() => undefined);
    }

    validRecords.push(normalizedRecord);
  }

  if (invalidIdsToRemove.length > 0) {
    await Promise.all(invalidIdsToRemove.map((id) => deleteVoicePack(id).catch(() => undefined)));
  }

  return validRecords;
}

/**
 * Downloads a single voice (`faber`, `dora`, `alex`), validates HTTP status & >100 KB binary size,
 * persists bytes to Cache Storage (`robvox-voice-models-v1`), re-verifies persisted bytes, and ONLY
 * THEN saves the VoicePackRecord metadata so it can be displayed as "Baixado".
 */
export async function installOfficialVoicePack(
  packId: OfflineVoicePackId,
  onProgress?: (ev: VoicePackDownloadProgress) => void
): Promise<VoicePackRecord> {
  const canonical = normalizeDownloadableVoiceId(packId);
  const spec = canonical ? resolveOfflineVoiceSpec(canonical) : null;

  if (!canonical || !spec) {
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
      userMessage: 'Sem conexão com a internet para baixar este pacote de voz.',
      technicalDetails: 'Pre-flight check failed: navigator.onLine === false',
    });
  }

  // 2. Pre-flight storage quota check
  const storageAdapter = getPlatformAdapters().voiceModelStorage;
  const requiredBytes = Math.round(spec.approxBytes * 1.15);
  const estimate = await storageAdapter.estimateAvailableBytes();
  if (estimate && estimate.quotaBytes > 0 && estimate.availableBytes < requiredBytes) {
    throw new VoicePackDownloadError({
      code: 'STORAGE_LOW',
      userMessage: `Espaço insuficiente no aparelho. Libere pelo menos ${formatMegabytes(requiredBytes)} e tente novamente.`,
      technicalDetails: `Storage estimate insufficient: available=${estimate.availableBytes}B, required=${requiredBytes}B, quota=${estimate.quotaBytes}B`,
    });
  }

  cancelOfficialVoicePackDownload(canonical);
  const controller = new AbortController();
  activeAbortControllers.set(canonical, controller);

  const assets = spec.assets;
  const estimatedTotalBytes = assets.reduce((sum, item) => sum + item.estimatedBytes, 0);
  let downloadedBytes = 0;
  let dynamicTotalBytes = estimatedTotalBytes;

  onProgress?.({
    progress: 1,
    downloadedBytes: 0,
    totalBytes: dynamicTotalBytes,
    statusLabel: `Iniciando download de ${spec.shortName}...`,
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
            92,
            Math.max(2, Math.round((downloadedBytes / Math.max(1, dynamicTotalBytes)) * 92))
          );
          onProgress?.({
            progress: pct,
            downloadedBytes,
            totalBytes: dynamicTotalBytes,
            statusLabel: `${spec.shortName} · ${formatVoiceDownloadProgressLabel(downloadedBytes, dynamicTotalBytes)}`,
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

    // 3. Mandatory post-write byte verification (> 100 KB) BEFORE marking as "Baixado"
    onProgress?.({
      progress: 94,
      downloadedBytes,
      totalBytes: Math.max(downloadedBytes, dynamicTotalBytes),
      statusLabel: `Validando arquivos salvos de ${spec.shortName}...`,
    });

    const integrity = await verifyVoicePackBytesIntegrity(canonical);
    if (!integrity.valid) {
      const existing = await getAllVoicePacks().catch(() => []);
      const otherSet = new Set<DownloadableVoiceId>(
        existing
          .map((p) => normalizeDownloadableVoiceId(p.id))
          .filter((id): id is DownloadableVoiceId => Boolean(id && id !== canonical))
      );
      await cleanupExclusiveVoiceAssets(canonical, otherSet);
      const fallbackAsset = spec.assets[spec.assets.length - 1];
      const diag = formatVoiceFailureDiagnostic({
        stage: fallbackAsset?.stage ?? (spec.engine === 'piper' ? 'piper-model' : 'kokoro-model'),
        url: fallbackAsset?.url,
        detail: `Os bytes salvos de ${spec.shortName} não passaram na verificação (${integrity.missingLabel || 'arquivo incompleto'}).`,
      });
      throw new VoicePackDownloadError({
        code: 'INTEGRITY',
        stage: fallbackAsset?.stage ?? (spec.engine === 'piper' ? 'piper-model' : 'kokoro-model'),
        url: fallbackAsset?.url,
        userMessage: diag,
        technicalDetails: `${diag} (cache: ${VOICE_MODELS_CACHE_NAME})`,
      });
    }

    // 4. For Piper, validate local ONNX WASM runtime under ./onnx/ before finalizing
    if (spec.engine === 'piper') {
      onProgress?.({
        progress: 96,
        downloadedBytes: integrity.totalVerifiedBytes,
        totalBytes: integrity.totalVerifiedBytes,
        statusLabel: 'Verificando runtime ONNX local (./onnx/)...',
      });
      await verifyLocalOnnxWasmAvailability(controller.signal);
    }

    // 5. Worker OPFS/cache hydration & warm-up
    onProgress?.({
      progress: 98,
      downloadedBytes: integrity.totalVerifiedBytes,
      totalBytes: integrity.totalVerifiedBytes,
      statusLabel: `Preparando ${spec.shortName} offline...`,
    });

    try {
      const configAsset = spec.assets.find((a) => a.contentType === 'application/json');
      const modelAsset = spec.assets.find((a) => a.contentType !== 'application/json');
      await downloadPackInWorker(
        canonical,
        (ev) => {
          const mappedPct = Math.min(99, Math.max(98, 98 + Math.round((ev.progress / 100) * 1)));
          onProgress?.({
            progress: mappedPct,
            downloadedBytes: integrity.totalVerifiedBytes,
            totalBytes: integrity.totalVerifiedBytes,
            statusLabel: ev.statusLabel || `Finalizando ${spec.shortName}...`,
          });
        },
        spec.engine === 'piper'
          ? {
              modelVoiceId: spec.modelVoiceId,
              modelUrl: spec.modelUrl ?? modelAsset?.url,
              configUrl: spec.configUrl ?? configAsset?.url,
              timeoutMs: 12000,
            }
          : undefined
      );
    } catch (workerRawErr) {
      const workerErr = workerRawErr as OfflineTtsWorkerError;
      if (workerErr?.httpStatus && workerErr.httpStatus >= 400) {
        const stage =
          workerErr.stage ?? (spec.engine === 'piper' ? 'piper-model' : 'kokoro-model');
        const diag = formatVoiceFailureDiagnostic({
          stage,
          url: workerErr.url,
          httpStatus: workerErr.httpStatus,
          detail: workerErr.message,
        });
        throw new VoicePackDownloadError({
          code: 'HTTP_ERROR',
          stage,
          url: workerErr.url,
          httpStatus: workerErr.httpStatus,
          userMessage: diag,
          technicalDetails: diag,
        });
      }
      // Verified binaries in `robvox-voice-models-v1` remain intact; worker loads lazily on play
    }

    // 6. Strict final local-storage re-validation immediately BEFORE recording downloaded state
    const finalCheck = await verifyVoicePackBytesIntegrity(canonical);
    if (!finalCheck.valid) {
      const fallbackAsset = spec.assets[spec.assets.length - 1];
      const diag = formatVoiceFailureDiagnostic({
        stage: fallbackAsset?.stage ?? (spec.engine === 'piper' ? 'piper-model' : 'kokoro-model'),
        url: fallbackAsset?.url,
        detail: `Validação final no armazenamento local falhou (${finalCheck.missingLabel || 'ausente'}).`,
      });
      throw new VoicePackDownloadError({
        code: 'INTEGRITY',
        stage: fallbackAsset?.stage ?? (spec.engine === 'piper' ? 'piper-model' : 'kokoro-model'),
        url: fallbackAsset?.url,
        userMessage: diag,
        technicalDetails: `${diag} (cache: ${VOICE_MODELS_CACHE_NAME})`,
      });
    }

    const configAsset = spec.assets.find((a) => a.contentType === 'application/json');
    const modelAsset = spec.assets.find((a) => a.contentType !== 'application/json');
    const record: VoicePackRecord = {
      id: canonical,
      name: spec.displayName,
      language: spec.language || 'pt-BR',
      quality: spec.engine === 'kokoro' ? 'alta' : 'media',
      format: spec.engine === 'kokoro' ? 'kokoro-web-cache' : 'piper-web-opfs',
      sampleRate: spec.engine === 'kokoro' ? 24000 : 22050,
      pitchHz: spec.engine === 'kokoro' ? 185 : 150,
      timbre: spec.engine === 'kokoro' ? 'warm' : 'clear',
      sizeBytes: finalCheck.totalVerifiedBytes,
      installedAt: Date.now(),
      modelBlob: new Blob([], { type: 'application/octet-stream' }),
      configJson: JSON.stringify({
        canonicalId: canonical,
        modelId: spec.modelId,
        modelVoiceId: spec.modelVoiceId,
        engine: spec.engine,
        repoId: spec.repoId,
        filePath: spec.filePath,
        modelUrl: spec.modelUrl ?? modelAsset?.url,
        configUrl: spec.configUrl ?? configAsset?.url,
        cacheName: VOICE_MODELS_CACHE_NAME,
        verifiedBytes: finalCheck.totalVerifiedBytes,
        savedUrls,
      }),
    };

    await saveVoicePack(record);

    onProgress?.({
      progress: 100,
      downloadedBytes: finalCheck.totalVerifiedBytes,
      totalBytes: finalCheck.totalVerifiedBytes,
      statusLabel: `${spec.shortName} baixado e validado`,
    });

    return record;
  } catch (err) {
    if (err instanceof VoicePackDownloadError) {
      if (err.code === 'ABORTED') {
        const existing = await getAllVoicePacks().catch(() => []);
        const otherSet = new Set<DownloadableVoiceId>(
          existing
            .map((p) => normalizeDownloadableVoiceId(p.id))
            .filter((id): id is DownloadableVoiceId => Boolean(id && id !== canonical))
        );
        await cleanupExclusiveVoiceAssets(canonical, otherSet);
      } else {
        recordSanitizedAppError(`VoicePack(${canonical}) ${err.code}: ${err.technicalDetails.slice(0, 120)}`);
        recordRobvoxLastError(err.userMessage || `${canonical}: ${err.technicalDetails}`);
      }
      throw err;
    }

    const rawMsg = err instanceof Error ? err.message : String(err);
    recordSanitizedAppError(`VoicePack(${canonical}) error: ${rawMsg.slice(0, 120)}`);
    recordRobvoxLastError(`download ${canonical}: ${rawMsg}`);
    throw new VoicePackDownloadError({
      code: 'UNKNOWN',
      userMessage: `Erro ao baixar ${spec.shortName}: ${rawMsg}`,
      technicalDetails: rawMsg,
    });
  } finally {
    if (activeAbortControllers.get(canonical) === controller) {
      activeAbortControllers.delete(canonical);
    }
  }
}

/**
 * Removes an installed voice (`faber`, `dora`, `alex`) from Cache Storage, worker cache, and IndexedDB.
 */
export async function removeOfficialVoicePack(packId: OfflineVoicePackId): Promise<void> {
  const canonical = normalizeDownloadableVoiceId(packId);
  if (!canonical) return;

  cancelOfficialVoicePackDownload(canonical);
  const existing = await getAllVoicePacks().catch(() => []);
  const otherSet = new Set<DownloadableVoiceId>(
    existing
      .map((p) => normalizeDownloadableVoiceId(p.id))
      .filter((id): id is DownloadableVoiceId => Boolean(id && id !== canonical))
  );

  const spec = resolveOfflineVoiceSpec(canonical);
  await cleanupExclusiveVoiceAssets(canonical, otherSet);
  try {
    await removePackInWorker(
      canonical,
      spec?.engine === 'piper' ? { modelVoiceId: spec.modelVoiceId } : undefined
    );
  } catch {
    // Still delete local metadata cleanly
  }
  await deleteVoicePack(canonical);
}
