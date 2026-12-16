/**
 * RobVox v2.0 — Decoupled Extensibility Contracts for Future Cloud Neural TTS, Contextual Translation & Plus Offline Persistence
 *
 * 1. CloudNeuralTtsProvider: PT-BR neural cloud TTS saving synthesized audio by chapter/block
 *    into `nativeCacheRepo` (`Directory.Cache`), with Plus promotion to `Directory.Data`.
 * 2. ContextualParagraphTranslator: Paragraph-level contextual translation cached in IndexedDB
 *    by clean block hash, passing previous sentence tail as context, protecting units/acronyms/citations
 *    with deterministic placeholders `[[RVX_n]]`, and discarding stale responses via `AbortSignal` / `epoch`.
 */

import type { LanguageCode } from '../types/robvox';
import {
  getContextualParagraphTranslation,
  saveContextualParagraphTranslation,
} from '../storage/structuredPageDb';
import { nativeCacheRepo } from '../storage/nativeCacheRepo';

/* ───────────────────────────────────────────────────────────────────────────
 * 1. Cloud Neural PT-BR TTS Provider Contract (Chapter/Block Disk Caching + Plus Data Promotion)
 * ─────────────────────────────────────────────────────────────────────────── */

export interface CloudNeuralSynthesisRequest {
  fileHash: string;
  chapterId: string;
  blockId: string;
  speechText: string;
  voiceId: string;
  rate: number;
  signal?: AbortSignal;
}

export interface CloudNeuralSynthesisResult {
  audioUri: string;
  mimeType: string;
  sizeBytes: number;
  fromDiskCache: boolean;
  persistedInDataDir: boolean;
}

export interface CloudNeuralTtsProvider {
  readonly id: string;
  readonly displayName: string;
  readonly supportedLanguages: readonly LanguageCode[];
  synthesizeToBlob(request: CloudNeuralSynthesisRequest): Promise<Blob>;
}

/**
 * Orchestrates caching for any future `CloudNeuralTtsProvider`, saving synthesized chapter/block
 * audio directly into Layer 3 (`robvox_cache/<fileHash>/audio/`) and supporting Plus promotion
 * into persistent `Directory.Data`.
 */
export async function synthesizeAndCacheChapterAudio(params: {
  provider: CloudNeuralTtsProvider;
  request: CloudNeuralSynthesisRequest;
  promoteToPlusOfflineData?: boolean;
}): Promise<CloudNeuralSynthesisResult> {
  const { provider, request, promoteToPlusOfflineData = false } = params;
  const fileName = `ch_${request.chapterId}_${request.blockId}.ogg`;

  const persistedHit = promoteToPlusOfflineData
    ? await nativeCacheRepo.getCachedAssetUri(request.fileHash, 'audio', fileName, 'DATA')
    : null;
  if (persistedHit) {
    return {
      audioUri: persistedHit,
      mimeType: 'audio/ogg',
      sizeBytes: 0,
      fromDiskCache: true,
      persistedInDataDir: true,
    };
  }

  const cacheHit = await nativeCacheRepo.getCachedAssetUri(
    request.fileHash,
    'audio',
    fileName,
    'CACHE'
  );
  if (cacheHit) {
    if (promoteToPlusOfflineData) {
      const promoted = await nativeCacheRepo.promoteChapterAudioToPersistentData(
        request.fileHash,
        fileName
      );
      if (promoted.promoted && promoted.uri) {
        return {
          audioUri: promoted.uri,
          mimeType: 'audio/ogg',
          sizeBytes: 0,
          fromDiskCache: true,
          persistedInDataDir: true,
        };
      }
    }
    return {
      audioUri: cacheHit,
      mimeType: 'audio/ogg',
      sizeBytes: 0,
      fromDiskCache: true,
      persistedInDataDir: false,
    };
  }

  const audioBlob = await provider.synthesizeToBlob(request);
  if (request.signal?.aborted) {
    throw new DOMException('Síntese cancelada', 'AbortError');
  }

  const saved = await nativeCacheRepo.writeAssetBlob({
    fileHash: request.fileHash,
    category: 'audio',
    fileName,
    blob: audioBlob,
    directory: promoteToPlusOfflineData ? 'DATA' : 'CACHE',
  });

  return {
    audioUri: saved.uri,
    mimeType: audioBlob.type || 'audio/ogg',
    sizeBytes: saved.sizeBytes,
    fromDiskCache: false,
    persistedInDataDir: promoteToPlusOfflineData,
  };
}

/* ───────────────────────────────────────────────────────────────────────────
 * 2. Contextual Paragraph Translation Contract (Placeholders + Epoch Guard + IDB Cache)
 * ─────────────────────────────────────────────────────────────────────────── */

export interface ProtectedTextBundle {
  maskedText: string;
  tokens: string[];
}

const TECHNICAL_TOKEN_RE =
  /(?:\[\s*\d+(?:\s*[,;–—-]\s*\d+)*\s*\]|\([^)]*(?:19\d{2}|20\d{2}|et\s+al\.?|n\s*=\s*\d|p\s*[<>=≤≥])[^)]*\)|\b\d+(?:[.,]\d+)?\s*(?:mg\/dL|mg\/kg|mL\/kg|mmHg|cmH2O|cm²|m³|km²|%|kg\/m²|bpm|irpm)\b|\b(?:FNP|UTI|VNI|DPOC|AVC|SpO2|FiO2|PEEP|IMC|ECG|EEG|SUS|OMS)\b)/g;

/**
 * Replaces scientific units, clinical acronyms, and citations with deterministic placeholders
 * (`[[RVX_0]]`, `[[RVX_1]]`, ...) before sending a paragraph to a translator.
 */
export function protectTechnicalTokens(text: string): ProtectedTextBundle {
  const tokens: string[] = [];
  const maskedText = text.replace(TECHNICAL_TOKEN_RE, (match) => {
    const idx = tokens.length;
    tokens.push(match);
    return `[[RVX_${idx}]]`;
  });
  return { maskedText, tokens };
}

/**
 * Restores all `[[RVX_n]]` placeholders back to their exact original technical tokens.
 */
export function restoreTechnicalTokens(translatedMasked: string, tokens: readonly string[]): string {
  return translatedMasked.replace(/\[\[\s*RVX_(\d+)\s*\]\]/g, (full, idxStr) => {
    const idx = Number.parseInt(idxStr, 10);
    return Number.isFinite(idx) && idx >= 0 && idx < tokens.length ? tokens[idx] : full;
  });
}

export interface ContextualTranslationRequest {
  fileHash: string;
  blockHash: string;
  cleanBlockText: string;
  previousSentenceTail?: string;
  sourceLang: LanguageCode;
  targetLang: LanguageCode;
  pageEpoch: number;
  getCurrentEpoch: () => number;
  signal?: AbortSignal;
}

export interface ContextualParagraphTranslator {
  readonly id: string;
  translateWithContext(params: {
    maskedParagraph: string;
    previousContextTail?: string;
    sourceLang: LanguageCode;
    targetLang: LanguageCode;
    signal?: AbortSignal;
  }): Promise<string>;
}

/**
 * Executes contextual paragraph translation with IndexedDB cache lookup, placeholder protection,
 * and automatic discarding of stale responses if the user turned the page rapidly.
 */
export async function translateParagraphWithContextGuard(
  translator: ContextualParagraphTranslator,
  request: ContextualTranslationRequest
): Promise<{ translatedText: string; fromCache: boolean } | null> {
  const cached = await getContextualParagraphTranslation({
    fileHash: request.fileHash,
    sourceLang: request.sourceLang,
    targetLang: request.targetLang,
    blockHash: request.blockHash,
  });

  if (cached) {
    if (request.pageEpoch !== request.getCurrentEpoch() || request.signal?.aborted) {
      return null;
    }
    return { translatedText: cached, fromCache: true };
  }

  const { maskedText, tokens } = protectTechnicalTokens(request.cleanBlockText);
  const rawTranslated = await translator.translateWithContext({
    maskedParagraph: maskedText,
    previousContextTail: request.previousSentenceTail?.slice(-140),
    sourceLang: request.sourceLang,
    targetLang: request.targetLang,
    signal: request.signal,
  });

  // Discard stale late response if user already flipped pages
  if (request.pageEpoch !== request.getCurrentEpoch() || request.signal?.aborted) {
    return null;
  }

  const restored = restoreTechnicalTokens(rawTranslated, tokens).trim();
  if (!restored) return null;

  await saveContextualParagraphTranslation({
    fileHash: request.fileHash,
    sourceLang: request.sourceLang,
    targetLang: request.targetLang,
    blockHash: request.blockHash,
    translatedText: restored,
  });

  return { translatedText: restored, fromCache: false };
}
