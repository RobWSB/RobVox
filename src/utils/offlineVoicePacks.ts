/**
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 */

export type OfflineVoiceEngine = 'piper' | 'kokoro';

export type VoiceTierId = 'device' | 'piper' | 'kokoro';

/**
 * Exact diagnostic stages for offline voice download and runtime initialization failures.
 */
export type VoiceFailureStage =
  | 'piper-model'
  | 'piper-wasm'
  | 'kokoro-model'
  | 'kokoro-voice';

export type BuiltinDownloadableVoiceId = 'faber' | 'dora' | 'alex';

/**
 * Canonical per-voice downloadable package IDs.
 * Supports built-in voices (`faber`, `dora`, `alex`) AND dynamically discovered
 * Hugging Face ONNX models (`hf-...`).
 * Legacy aggregate IDs (`piper-faber-ptbr`, `kokoro-plus-ptbr`) are mapped transparently.
 */
export type DownloadableVoiceId = BuiltinDownloadableVoiceId | (string & {});

export type OfflineVoicePackId = DownloadableVoiceId | 'piper-faber-ptbr' | 'kokoro-plus-ptbr';

export const MIN_VALID_VOICE_BYTES = 100 * 1024; // 100 KB minimum real binary validation

/**
 * Local ONNX Runtime WASM directory copied to `public/onnx/` during build.
 */
export const LOCAL_ONNX_WASM_PATH = './onnx/' as const;
export const ONNX_WASM_PROBE_FILE = 'ort-wasm-simd-threaded.mjs' as const;
export const ONNX_WASM_BINARY_FILE = 'ort-wasm-simd-threaded.wasm' as const;

/**
 * Direct HuggingFace fallback URLs for Piper `pt_BR-faber-medium`.
 */
export const PIPER_FABER_DIRECT_MODEL_URL =
  'https://huggingface.co/rhasspy/piper-voices/resolve/main/pt/pt_BR/faber/medium/pt_BR-faber-medium.onnx' as const;
export const PIPER_FABER_DIRECT_CONFIG_URL =
  'https://huggingface.co/rhasspy/piper-voices/resolve/main/pt/pt_BR/faber/medium/pt_BR-faber-medium.onnx.json' as const;

export interface VoiceFailureDiagnostic {
  stage: VoiceFailureStage;
  url?: string;
  httpStatus?: number;
  detail?: string;
}

/**
 * Resolves `./onnx/` cleanly for both main thread and Web Worker contexts.
 * Inside a Worker (whose URL may be `/src/workers/...` or `/assets/...`), anchors `./onnx/`
 * against the app origin root so ONNX `.wasm` and `.mjs` files always load from `/onnx/`.
 */
export function resolveLocalOnnxWasmBase(locationHref?: string): string {
  if (!locationHref) {
    return LOCAL_ONNX_WASM_PATH;
  }
  try {
    const parsed = new URL(locationHref);
    if (parsed.origin && parsed.origin !== 'null') {
      return new URL(LOCAL_ONNX_WASM_PATH, `${parsed.origin}/`).href;
    }
  } catch {
    // Fallback to canonical relative path
  }
  return LOCAL_ONNX_WASM_PATH;
}

/**
 * Formats a clear diagnostic error message containing the failed stage, exact URL, and HTTP status.
 */
export function formatVoiceFailureDiagnostic(params: VoiceFailureDiagnostic): string {
  const statusLabel =
    typeof params.httpStatus === 'number' && params.httpStatus > 0
      ? `HTTP ${params.httpStatus}`
      : 'HTTP N/A';
  const urlPart = params.url ? ` | URL: ${params.url}` : '';
  const detailPart = params.detail ? ` — ${params.detail}` : '';
  return `[${params.stage}] (${statusLabel})${urlPart}${detailPart}`;
}

export function extractHttpStatusFromErrorText(text: string): number | undefined {
  const match = text.match(/\b(?:http\s*[:/]?\s*|status\s*(?:code)?\s*[:=]?\s*)([45]\d{2})\b/i)
    ?? text.match(/\b([45]\d{2})\b/);
  if (!match) return undefined;
  const code = Number.parseInt(match[1], 10);
  return Number.isFinite(code) && code >= 400 && code <= 599 ? code : undefined;
}

export function extractUrlFromErrorText(text: string): string | undefined {
  const match = text.match(/https?:\/\/[^\s"'<>)\]]+/i);
  return match ? match[0].replace(/[.,;:]+$/, '') : undefined;
}

export interface VoiceAssetSpec {
  id: string;
  label: string;
  stage: VoiceFailureStage;
  url: string;
  fallbackUrls?: readonly string[];
  contentType: string;
  estimatedBytes: number;
  /** Minimum valid byte size for this asset (>100KB for model/voice binaries). */
  minValidBytes: number;
  /** True when this asset is strictly unique to this voice (never shared across voices). */
  exclusiveToVoice: boolean;
}

export interface OfflineVoiceSpec {
  id: string;
  canonicalId: DownloadableVoiceId;
  packId: DownloadableVoiceId;
  legacyPackId: 'piper-faber-ptbr' | 'kokoro-plus-ptbr';
  engine: OfflineVoiceEngine;
  modelId: string;
  modelVoiceId: string;
  displayName: string;
  shortName: string;
  gender: 'female' | 'male';
  language: string;
  description: string;
  requiredPlan: 'basic' | 'plus';
  sizeLabel: string;
  approxBytes: number;
  requiresConfirm: boolean;
  source?: 'builtin' | 'huggingface';
  repoId?: string;
  filePath?: string;
  qualityLabel?: string;
  modelUrl?: string;
  configUrl?: string;
  assets: readonly VoiceAssetSpec[];
}

export interface OfflineVoicePackDefinition {
  id: DownloadableVoiceId;
  engine: OfflineVoiceEngine;
  title: string;
  subtitle: string;
  description: string;
  sizeLabel: string;
  approxBytes: number;
  requiresConfirm: boolean;
  isPlus: boolean;
  voices: OfflineVoiceSpec[];
}

export const PIPER_FABER_VOICE_ID = 'piper-pt_BR-faber-medium' as const;
export const KOKORO_DORA_VOICE_ID = 'kokoro-pf_dora' as const;
export const KOKORO_ALEX_VOICE_ID = 'kokoro-pm_alex' as const;

export const FABER_VOICE_PACK_ID: DownloadableVoiceId = 'faber';
export const DORA_VOICE_PACK_ID: DownloadableVoiceId = 'dora';
export const ALEX_VOICE_PACK_ID: DownloadableVoiceId = 'alex';

// Preserved legacy aliases for compatibility
export const PIPER_PACK_ID: DownloadableVoiceId = 'faber';
export const KOKORO_PACK_ID: OfflineVoicePackId = 'kokoro-plus-ptbr';

export const KOKORO_MODEL_ID = 'onnx-community/Kokoro-82M-v1.0-ONNX' as const;

/**
 * Separate, independently downloadable and verified voice entries:
 * - `faber`: Piper PT-BR (`pt_BR-faber-medium.onnx` + `.onnx.json`) — Basic & Plus
 * - `dora`: Kokoro PT-BR Female (`voices/pf_dora.bin` + `config.json` + Kokoro ONNX) — Plus
 * - `alex`: Kokoro PT-BR Male (`voices/pm_alex.bin` + `config.json` + Kokoro ONNX) — Plus
 *
 * Each voice has its own unique model identifier and own distinct voice binary (> 100 KB).
 * Never reuses a voice file across voices and never fakes voices with pitch/rate.
 */
export const ALL_OFFLINE_VOICES: readonly OfflineVoiceSpec[] = [
  {
    id: PIPER_FABER_VOICE_ID,
    canonicalId: 'faber',
    packId: 'faber',
    legacyPackId: 'piper-faber-ptbr',
    engine: 'piper',
    modelId: 'piper-pt_BR-faber-medium',
    modelVoiceId: 'pt_BR-faber-medium',
    displayName: 'Faber (Português — Leve)',
    shortName: 'Faber',
    gender: 'male',
    language: 'pt-BR',
    description: 'Voz masculina brasileira natural, leve e rápida para leituras longas offline.',
    requiredPlan: 'basic',
    sizeLabel: '~63 MB',
    approxBytes: 63 * 1024 * 1024,
    requiresConfirm: false,
    assets: [
      {
        id: 'faber-config',
        label: 'Configuração Faber (.onnx.json)',
        stage: 'piper-model',
        url: PIPER_FABER_DIRECT_CONFIG_URL,
        contentType: 'application/json',
        estimatedBytes: 12 * 1024,
        minValidBytes: 64,
        exclusiveToVoice: true,
      },
      {
        id: 'faber-model',
        label: 'Modelo Neural Faber (.onnx)',
        stage: 'piper-model',
        url: PIPER_FABER_DIRECT_MODEL_URL,
        contentType: 'application/octet-stream',
        estimatedBytes: 63 * 1024 * 1024,
        minValidBytes: MIN_VALID_VOICE_BYTES,
        exclusiveToVoice: true,
      },
    ],
  },
  {
    id: KOKORO_DORA_VOICE_ID,
    canonicalId: 'dora',
    packId: 'dora',
    legacyPackId: 'kokoro-plus-ptbr',
    engine: 'kokoro',
    modelId: 'kokoro-82m-pf_dora',
    modelVoiceId: 'pf_dora',
    displayName: 'Dora (Feminina • Plus)',
    shortName: 'Dora',
    gender: 'female',
    language: 'pt-BR',
    description: 'Voz feminina calorosa e expressiva em PT-BR com modelo neural próprio.',
    requiredPlan: 'plus',
    sizeLabel: '~93 MB',
    approxBytes: 93 * 1024 * 1024,
    requiresConfirm: true,
    assets: [
      {
        id: 'dora-config',
        label: 'Configuração Dora (config.json)',
        stage: 'kokoro-model',
        url: `https://huggingface.co/${KOKORO_MODEL_ID}/resolve/main/config.json`,
        contentType: 'application/json',
        estimatedBytes: 8 * 1024,
        minValidBytes: 64,
        exclusiveToVoice: false,
      },
      {
        id: 'dora-embedding',
        label: 'Perfil Acústico Dora (pf_dora.bin)',
        stage: 'kokoro-voice',
        url: `https://huggingface.co/${KOKORO_MODEL_ID}/resolve/main/voices/pf_dora.bin`,
        contentType: 'application/octet-stream',
        estimatedBytes: 524 * 1024,
        minValidBytes: MIN_VALID_VOICE_BYTES,
        exclusiveToVoice: true,
      },
      {
        id: 'dora-onnx',
        label: 'Motor Neural Expressivo (.onnx)',
        stage: 'kokoro-model',
        url: `https://huggingface.co/${KOKORO_MODEL_ID}/resolve/main/onnx/model_quantized.onnx`,
        fallbackUrls: [
          `https://huggingface.co/${KOKORO_MODEL_ID}/resolve/main/onnx/model_q8f16.onnx`,
          `https://huggingface.co/${KOKORO_MODEL_ID}/resolve/main/onnx/model_q4.onnx`,
        ],
        contentType: 'application/octet-stream',
        estimatedBytes: 92 * 1024 * 1024,
        minValidBytes: MIN_VALID_VOICE_BYTES,
        exclusiveToVoice: false,
      },
    ],
  },
  {
    id: KOKORO_ALEX_VOICE_ID,
    canonicalId: 'alex',
    packId: 'alex',
    legacyPackId: 'kokoro-plus-ptbr',
    engine: 'kokoro',
    modelId: 'kokoro-82m-pm_alex',
    modelVoiceId: 'pm_alex',
    displayName: 'Alex (Masculina • Plus)',
    shortName: 'Alex',
    gender: 'male',
    language: 'pt-BR',
    description: 'Voz masculina firme e natural em PT-BR com modelo neural próprio.',
    requiredPlan: 'plus',
    sizeLabel: '~93 MB',
    approxBytes: 93 * 1024 * 1024,
    requiresConfirm: true,
    assets: [
      {
        id: 'alex-config',
        label: 'Configuração Alex (config.json)',
        stage: 'kokoro-model',
        url: `https://huggingface.co/${KOKORO_MODEL_ID}/resolve/main/config.json`,
        contentType: 'application/json',
        estimatedBytes: 8 * 1024,
        minValidBytes: 64,
        exclusiveToVoice: false,
      },
      {
        id: 'alex-embedding',
        label: 'Perfil Acústico Alex (pm_alex.bin)',
        stage: 'kokoro-voice',
        url: `https://huggingface.co/${KOKORO_MODEL_ID}/resolve/main/voices/pm_alex.bin`,
        contentType: 'application/octet-stream',
        estimatedBytes: 524 * 1024,
        minValidBytes: MIN_VALID_VOICE_BYTES,
        exclusiveToVoice: true,
      },
      {
        id: 'alex-onnx',
        label: 'Motor Neural Expressivo (.onnx)',
        stage: 'kokoro-model',
        url: `https://huggingface.co/${KOKORO_MODEL_ID}/resolve/main/onnx/model_quantized.onnx`,
        fallbackUrls: [
          `https://huggingface.co/${KOKORO_MODEL_ID}/resolve/main/onnx/model_q8f16.onnx`,
          `https://huggingface.co/${KOKORO_MODEL_ID}/resolve/main/onnx/model_q4.onnx`,
        ],
        contentType: 'application/octet-stream',
        estimatedBytes: 92 * 1024 * 1024,
        minValidBytes: MIN_VALID_VOICE_BYTES,
        exclusiveToVoice: false,
      },
    ],
  },
] as const;

export const OFFLINE_VOICE_PACKS: readonly OfflineVoicePackDefinition[] = ALL_OFFLINE_VOICES.map(
  (voice) => ({
    id: voice.canonicalId,
    engine: voice.engine,
    title: voice.displayName,
    subtitle:
      voice.engine === 'piper' ? 'Narração Offline Leve' : 'Voz Expressiva Plus (Offline)',
    description: voice.description,
    sizeLabel: voice.sizeLabel,
    approxBytes: voice.approxBytes,
    requiresConfirm: voice.requiresConfirm,
    isPlus: voice.requiredPlan === 'plus',
    voices: [voice],
  })
);

/* ───────────────────────────────────────────────────────────────────────────
 * Dynamic Hugging Face ONNX voice registry (keeps static ALL_OFFLINE_VOICES intact)
 * ─────────────────────────────────────────────────────────────────────────── */

const dynamicOfflineVoiceMap = new Map<string, OfflineVoiceSpec>();

export function registerDynamicOfflineVoices(
  voices: ReadonlyArray<OfflineVoiceSpec>,
  options?: { replace?: boolean }
): void {
  if (options?.replace) {
    dynamicOfflineVoiceMap.clear();
  }
  for (const voice of voices) {
    if (!voice || !voice.canonicalId) continue;
    // Never overwrite built-in canonical IDs (`faber`, `dora`, `alex`)
    if (ALL_OFFLINE_VOICES.some((b) => b.canonicalId === voice.canonicalId)) {
      continue;
    }
    dynamicOfflineVoiceMap.set(voice.canonicalId, voice);
  }
}

export function registerDynamicOfflineVoice(voice: OfflineVoiceSpec): void {
  registerDynamicOfflineVoices([voice]);
}

export function getDynamicOfflineVoices(): OfflineVoiceSpec[] {
  return Array.from(dynamicOfflineVoiceMap.values());
}

export function getAllAvailableOfflineVoices(): OfflineVoiceSpec[] {
  return [...ALL_OFFLINE_VOICES, ...dynamicOfflineVoiceMap.values()];
}

export function normalizeDownloadableVoiceId(
  rawId: string | null | undefined
): DownloadableVoiceId | null {
  if (!rawId) return null;
  const trimmed = rawId.trim();
  const lower = trimmed.toLowerCase();
  if (
    lower === 'faber' ||
    lower === 'piper-faber-ptbr' ||
    lower === 'piper-pt_br-faber-medium' ||
    lower === 'pt_br-faber-medium'
  ) {
    return 'faber';
  }
  if (lower === 'dora' || lower === 'kokoro-pf_dora' || lower === 'pf_dora') {
    return 'dora';
  }
  if (lower === 'alex' || lower === 'kokoro-pm_alex' || lower === 'pm_alex') {
    return 'alex';
  }

  for (const voice of dynamicOfflineVoiceMap.values()) {
    if (
      voice.canonicalId.toLowerCase() === lower ||
      voice.id.toLowerCase() === lower ||
      voice.modelVoiceId.toLowerCase() === lower ||
      voice.modelId.toLowerCase() === lower
    ) {
      return voice.canonicalId;
    }
  }

  // Preserve dynamic `hf-...` IDs even if checked before catalog hydration finishes
  if (lower.startsWith('piper-hf-')) {
    return trimmed.slice('piper-hf-'.length);
  }
  if (lower.startsWith('hf-')) {
    return trimmed;
  }

  return null;
}

export function getOfflineVoicePackById(
  packId: string
): OfflineVoicePackDefinition | undefined {
  const canonical = normalizeDownloadableVoiceId(packId);
  if (!canonical) return undefined;
  const builtin = OFFLINE_VOICE_PACKS.find((p) => p.id === canonical);
  if (builtin) return builtin;
  const dynamicSpec = dynamicOfflineVoiceMap.get(canonical);
  if (!dynamicSpec) return undefined;
  return {
    id: dynamicSpec.canonicalId,
    engine: dynamicSpec.engine,
    title: dynamicSpec.displayName,
    subtitle: 'Modelo Neural ONNX (Hugging Face)',
    description: dynamicSpec.description,
    sizeLabel: dynamicSpec.sizeLabel,
    approxBytes: dynamicSpec.approxBytes,
    requiresConfirm: dynamicSpec.requiresConfirm,
    isPlus: dynamicSpec.requiredPlan === 'plus',
    voices: [dynamicSpec],
  };
}

export function resolveOfflineVoiceSpec(voiceId: string | null | undefined): OfflineVoiceSpec | null {
  const canonical = normalizeDownloadableVoiceId(voiceId);
  if (!canonical) return null;
  const builtin = ALL_OFFLINE_VOICES.find((v) => v.canonicalId === canonical);
  if (builtin) return builtin;
  return dynamicOfflineVoiceMap.get(canonical) ?? null;
}

/**
 * Expands installed pack IDs (including legacy aggregate IDs) into canonical voice IDs.
 */
export function normalizeInstalledVoiceIdSet(
  installedPackIds: ReadonlyArray<string>
): Set<DownloadableVoiceId> {
  const set = new Set<DownloadableVoiceId>();
  for (const raw of installedPackIds) {
    if (raw === 'kokoro-plus-ptbr') {
      set.add('dora');
      set.add('alex');
      continue;
    }
    const canonical = normalizeDownloadableVoiceId(raw);
    if (canonical) {
      set.add(canonical);
    }
  }
  return set;
}

export interface EffectiveVoiceResolution {
  tier: VoiceTierId;
  activeVoice: OfflineVoiceSpec | null;
  displayLabel: string;
  shortLabel: string;
}

/**
 * Resolves the UI voice selection state.
 */
export function resolveEffectiveVoiceSelection(params: {
  enginePreference: 'auto' | 'neural-offline' | 'web-speech';
  preferredOfflineVoiceId: string;
  installedPackIds: ReadonlyArray<string>;
  allowPlusVoices: boolean;
}): EffectiveVoiceResolution {
  if (params.enginePreference === 'web-speech') {
    return {
      tier: 'device',
      activeVoice: null,
      displayLabel: 'Voz Padrão do Aparelho',
      shortLabel: 'Voz do aparelho',
    };
  }

  const installedSet = normalizeInstalledVoiceIdSet(params.installedPackIds);
  const canUseVoice = (spec: OfflineVoiceSpec): boolean => {
    if (!installedSet.has(spec.canonicalId)) return false;
    if (spec.requiredPlan === 'plus' && !params.allowPlusVoices) return false;
    return true;
  };

  const preferredSpec = resolveOfflineVoiceSpec(params.preferredOfflineVoiceId);
  if (preferredSpec && canUseVoice(preferredSpec)) {
    return {
      tier: preferredSpec.engine,
      activeVoice: preferredSpec,
      displayLabel: preferredSpec.displayName,
      shortLabel: preferredSpec.shortName,
    };
  }

  // If user explicitly picked a downloadable voice that isn't downloaded yet, reflect it in selection
  // when enginePreference === 'neural-offline' (never silently downgrade to device!)
  if (
    params.enginePreference === 'neural-offline' &&
    preferredSpec &&
    (preferredSpec.requiredPlan !== 'plus' || params.allowPlusVoices)
  ) {
    return {
      tier: preferredSpec.engine,
      activeVoice: preferredSpec,
      displayLabel: preferredSpec.displayName,
      shortLabel: preferredSpec.shortName,
    };
  }

  // Among already-downloaded allowed packs, prefer the first available downloadable voice
  const fallbackVoice = getAllAvailableOfflineVoices().find((v) => canUseVoice(v)) ?? null;
  if (fallbackVoice) {
    return {
      tier: fallbackVoice.engine,
      activeVoice: fallbackVoice,
      displayLabel: fallbackVoice.displayName,
      shortLabel: fallbackVoice.shortName,
    };
  }

  return {
    tier: 'device',
    activeVoice: null,
    displayLabel: 'Voz Padrão do Aparelho',
    shortLabel: 'Voz do aparelho',
  };
}

export type StrictVoiceRouteDecision =
  | {
      route: 'offline-worker';
      voiceSpec: OfflineVoiceSpec;
    }
  | {
      route: 'blocked-download-required';
      voiceSpec: OfflineVoiceSpec;
      message: string;
    }
  | {
      route: 'native-device';
      voiceSpec: null;
    };

/**
 * STRICT playback routing rule (ENTREGA 1):
 * - Free plan OR explicit native system voice (`enginePreference === 'web-speech'`) -> `native-device` (AndroidTTS -> Web Speech).
 * - Basic or Plus plan when a downloadable voice (Dora, Alex, Faber) is selected:
 *   - If verified bytes (> 100 KB) are present -> `offline-worker` EXCLUSIVELY.
 *   - If bytes are missing/invalid -> `blocked-download-required` (NEVER redirects to AndroidTTS or speechSynthesis).
 */
export function resolveStrictVoicePlaybackRoute(params: {
  activePlan: 'free' | 'basic' | 'plus';
  enginePreference: 'auto' | 'neural-offline' | 'web-speech';
  selectedOfflineVoiceId: string | null | undefined;
  verifiedInstalledVoiceIds: ReadonlyArray<string>;
  allowPlusVoices: boolean;
}): StrictVoiceRouteDecision {
  // 1. Free mode OR explicit native device voice choice -> native device TTS
  if (params.activePlan === 'free' || params.enginePreference === 'web-speech') {
    return { route: 'native-device', voiceSpec: null };
  }

  const verifiedSet = normalizeInstalledVoiceIdSet(params.verifiedInstalledVoiceIds);
  let targetSpec = resolveOfflineVoiceSpec(params.selectedOfflineVoiceId);

  // If Basic plan had a Plus-only voice selected, switch target to Faber (Basic downloadable voice)
  if (targetSpec && targetSpec.requiredPlan === 'plus' && !params.allowPlusVoices) {
    targetSpec = resolveOfflineVoiceSpec('faber');
  }

  // If a downloadable voice is targeted (explicitly or as active Basic/Plus voice)
  if (targetSpec) {
    if (verifiedSet.has(targetSpec.canonicalId)) {
      return {
        route: 'offline-worker',
        voiceSpec: targetSpec,
      };
    }

    // Check if user explicitly selected neural-offline OR this voice is missing its bytes:
    // NEVER redirect Dora, Alex, or Faber to AndroidTTS / speechSynthesis!
    return {
      route: 'blocked-download-required',
      voiceSpec: targetSpec,
      message: `O pacote de voz ${targetSpec.shortName} ainda não foi baixado ou está incompleto. Baixe o pacote em Ajustes > Vozes para narrar, ou escolha "Voz Padrão do Aparelho".`,
    };
  }

  return { route: 'native-device', voiceSpec: null };
}

export interface VoiceFallbackDecision {
  nextTier: VoiceTierId;
  nextVoice: OfflineVoiceSpec | null;
  userNotice: string;
}

/**
 * Kept for error messaging: offline voice errors NEVER redirect to native device speech.
 */
export function resolveFallbackVoiceAfterError(params: {
  failedEngine: OfflineVoiceEngine;
  installedPackIds: ReadonlyArray<string>;
  voiceShortName?: string;
}): VoiceFallbackDecision {
  const label = params.voiceShortName || (params.failedEngine === 'kokoro' ? 'Dora/Alex' : 'Faber');
  return {
    nextTier: params.failedEngine,
    nextVoice: null,
    userNotice: `Não foi possível reproduzir com o pacote ${label}. Verifique se o pacote está baixado corretamente em Ajustes > Vozes ou alterne manualmente para a Voz Padrão do Aparelho.`,
  };
}

/**
 * Normalizes a progress callback into a clean integer 0..100.
 */
export function computeDownloadPercent(
  loaded?: number,
  total?: number,
  fallbackPercent?: number
): number {
  if (typeof loaded === 'number' && typeof total === 'number' && total > 0 && Number.isFinite(loaded)) {
    return Math.max(0, Math.min(100, Math.round((loaded / total) * 100)));
  }
  if (typeof fallbackPercent === 'number' && Number.isFinite(fallbackPercent)) {
    return Math.max(0, Math.min(100, Math.round(fallbackPercent)));
  }
  return 0;
}

export interface PrefetchPlan {
  currentPageIndices: number[];
  nextPageIndices: number[];
}

/**
 * Computes which upcoming sentences to pre-synthesize in the background worker
 * (1 to 2 sentences ahead) so playback has zero robotic gaps and page turns are instant.
 */
export function computeOfflineAudioPrefetchPlan(params: {
  currentIndex: number;
  currentPageSentenceCount: number;
  nextPageSentenceCount: number;
  lookahead?: number;
}): PrefetchPlan {
  const lookahead = Math.max(1, Math.min(3, params.lookahead ?? 2));
  const currentPageIndices: number[] = [];
  const nextPageIndices: number[] = [];

  if (params.currentPageSentenceCount <= 0) {
    return { currentPageIndices, nextPageIndices };
  }

  for (let offset = 1; offset <= lookahead; offset += 1) {
    const candidate = params.currentIndex + offset;
    if (candidate < params.currentPageSentenceCount) {
      currentPageIndices.push(candidate);
    } else {
      const nextPageIdx = candidate - params.currentPageSentenceCount;
      if (nextPageIdx >= 0 && nextPageIdx < params.nextPageSentenceCount) {
        nextPageIndices.push(nextPageIdx);
      }
    }
  }

  return { currentPageIndices, nextPageIndices };
}

/**
 * Cleans Portuguese text before feeding it to the offline phonemizer / synthesizer
 * so URLs, stray symbols, and smart punctuation don't produce awkward pauses.
 */
export function sanitizeTextForOfflineSpeech(rawText: string): string {
  return rawText
    .replace(/https?:\/\/\S+/gi, 'link')
    .replace(/[“”«»]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[•·▪●■□◆]/g, ', ')
    .replace(/\s+/g, ' ')
    .trim();
}
