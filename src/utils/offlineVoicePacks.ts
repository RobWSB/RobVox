export type OfflineVoiceEngine = 'piper' | 'kokoro';

export type VoiceTierId = 'device' | 'piper' | 'kokoro';

export type OfflineVoicePackId = 'piper-faber-ptbr' | 'kokoro-plus-ptbr';

export interface OfflineVoiceSpec {
  id: string;
  packId: OfflineVoicePackId;
  engine: OfflineVoiceEngine;
  modelVoiceId: string;
  displayName: string;
  shortName: string;
  gender: 'female' | 'male';
  language: 'pt-BR';
  description: string;
}

export interface OfflineVoicePackDefinition {
  id: OfflineVoicePackId;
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

export const PIPER_PACK_ID: OfflineVoicePackId = 'piper-faber-ptbr';
export const KOKORO_PACK_ID: OfflineVoicePackId = 'kokoro-plus-ptbr';

export const KOKORO_MODEL_ID = 'onnx-community/Kokoro-82M-v1.0-ONNX' as const;

/**
 * Official RobVox Offline Voice Packs catalog:
 * - Pack 1 (Piper): Brazilian Portuguese `pt_BR-faber-medium` (never `edresson`).
 * - Pack 2 (Kokoro Plus): Brazilian Portuguese `pf_dora` and `pm_alex`.
 */
export const OFFLINE_VOICE_PACKS: readonly OfflineVoicePackDefinition[] = [
  {
    id: PIPER_PACK_ID,
    engine: 'piper',
    title: 'Pacote Voz Atualizada',
    subtitle: 'Narração Offline Leve',
    description:
      'Voz brasileira natural, leve e rápida para ouvir livros longos mesmo sem internet ou com a tela bloqueada.',
    sizeLabel: '~45 MB',
    approxBytes: 45 * 1024 * 1024,
    requiresConfirm: false,
    isPlus: false,
    voices: [
      {
        id: PIPER_FABER_VOICE_ID,
        packId: PIPER_PACK_ID,
        engine: 'piper',
        modelVoiceId: 'pt_BR-faber-medium',
        displayName: 'Faber (Português — Leve)',
        shortName: 'Faber',
        gender: 'male',
        language: 'pt-BR',
        description: 'Tom equilibrado e claro para leituras diárias.',
      },
    ],
  },
  {
    id: KOKORO_PACK_ID,
    engine: 'kokoro',
    title: 'Pacote Adicional Plus',
    subtitle: 'Vozes Expressivas',
    description:
      'Vozes brasileiras de alta expressividade com entonação envolvente, salvas no aparelho para uso offline.',
    sizeLabel: '~100 a 300 MB',
    approxBytes: 120 * 1024 * 1024,
    requiresConfirm: true,
    isPlus: true,
    voices: [
      {
        id: KOKORO_DORA_VOICE_ID,
        packId: KOKORO_PACK_ID,
        engine: 'kokoro',
        modelVoiceId: 'pf_dora',
        displayName: 'Dora (Feminina • Plus)',
        shortName: 'Dora',
        gender: 'female',
        language: 'pt-BR',
        description: 'Voz feminina calorosa e expressiva para romances e estudos.',
      },
      {
        id: KOKORO_ALEX_VOICE_ID,
        packId: KOKORO_PACK_ID,
        engine: 'kokoro',
        modelVoiceId: 'pm_alex',
        displayName: 'Alex (Masculina • Plus)',
        shortName: 'Alex',
        gender: 'male',
        language: 'pt-BR',
        description: 'Voz masculina firme e natural para livros longos e artigos.',
      },
    ],
  },
] as const;

export const ALL_OFFLINE_VOICES: readonly OfflineVoiceSpec[] = OFFLINE_VOICE_PACKS.flatMap(
  (pack) => pack.voices
);

export function getOfflineVoicePackById(
  packId: string
): OfflineVoicePackDefinition | undefined {
  return OFFLINE_VOICE_PACKS.find((p) => p.id === packId);
}

export function resolveOfflineVoiceSpec(voiceId: string | null | undefined): OfflineVoiceSpec | null {
  if (!voiceId) return null;
  return (
    ALL_OFFLINE_VOICES.find((v) => v.id === voiceId || v.modelVoiceId === voiceId) ?? null
  );
}

export interface EffectiveVoiceResolution {
  tier: VoiceTierId;
  activeVoice: OfflineVoiceSpec | null;
  displayLabel: string;
  shortLabel: string;
}

/**
 * Deterministically resolves which voice engine and speaker should narrate,
 * guaranteeing instant automatic fallback to an available offline pack or Device Voice.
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

  const installedSet = new Set(params.installedPackIds);
  const canUseVoice = (spec: OfflineVoiceSpec): boolean => {
    if (!installedSet.has(spec.packId)) return false;
    if (spec.engine === 'kokoro' && !params.allowPlusVoices) return false;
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

  // Fallback priority among installed packs: Piper (lightweight/reliable) then Kokoro (if allowed)
  const fallbackVoice = ALL_OFFLINE_VOICES.find((v) => canUseVoice(v)) ?? null;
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

export interface VoiceFallbackDecision {
  nextTier: VoiceTierId;
  nextVoice: OfflineVoiceSpec | null;
  userNotice: string;
}

/**
 * Resolves the safe fallback target if an offline voice engine fails at runtime
 * (e.g. low memory on Plus pack, worker blocked, or missing cached files).
 * Never leaves the player mute.
 */
export function resolveFallbackVoiceAfterError(params: {
  failedEngine: OfflineVoiceEngine;
  installedPackIds: ReadonlyArray<string>;
}): VoiceFallbackDecision {
  const installedSet = new Set(params.installedPackIds);

  if (params.failedEngine === 'kokoro' && installedSet.has(PIPER_PACK_ID)) {
    const faber = resolveOfflineVoiceSpec(PIPER_FABER_VOICE_ID);
    if (faber) {
      return {
        nextTier: 'piper',
        nextVoice: faber,
        userNotice:
          'Não foi possível usar esta voz agora; alternando para a voz offline leve (Faber).',
      };
    }
  }

  return {
    nextTier: 'device',
    nextVoice: null,
    userNotice: 'Não foi possível usar esta voz agora; alternando para a voz padrão.',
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
