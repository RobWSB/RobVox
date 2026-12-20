/**
 * RobVox — Aplicativo de Leitura e Narração
 * Desenvolvedor: RWSB Ecossistema de Soluções Inteligentes
 *
 * Dynamic Hugging Face ONNX Voice Catalog (`src/utils/hfVoiceCatalog.ts`):
 * - Discovers available Piper/ONNX voice models directly from a Hugging Face repository
 *   via the Hub Tree API (`https://huggingface.co/api/models/{repo}/tree/{revision}`),
 *   so the app never depends solely on a single hardcoded model URL or env var.
 * - Supports:
 *   1) Default official Piper repository (`rhasspy/piper-voices`)
 *   2) Automatic repository extraction from `VITE_HF_VOICE_REPO` or `VITE_NEURAL_VOICE_MODEL_URL`
 *   3) User-selected custom Hugging Face repository right from "Gerenciar vozes"
 * - Caches discovered catalog in `localStorage` for instant offline availability and
 *   includes a curated fallback list of real Hugging Face ONNX models if offline on first open.
 */

import {
  FABER_VOICE_PACK_ID,
  MIN_VALID_VOICE_BYTES,
  PIPER_FABER_DIRECT_CONFIG_URL,
  PIPER_FABER_DIRECT_MODEL_URL,
  type OfflineVoiceSpec,
} from './offlineVoicePacks';

export const DEFAULT_HF_VOICE_REPO = 'rhasspy/piper-voices' as const;
export const DEFAULT_HF_VOICE_REVISION = 'main' as const;

export const HF_VOICE_REPO_STORAGE_KEY = 'robvox_hf_voice_repo_v1' as const;
export const HF_VOICE_CATALOG_CACHE_KEY = 'robvox_hf_voice_catalog_cache_v1' as const;
export const HF_VOICE_CATALOG_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

export interface HfRepoTarget {
  repoId: string;
  revision: string;
  subpaths: string[];
  isOfficialPiperRepo: boolean;
}

export interface HfTreeEntry {
  type?: string;
  path?: string;
  size?: number;
  lfs?: {
    size?: number;
    oid?: string;
  };
}

export interface HfCatalogCachePayload {
  repoId: string;
  revision: string;
  fetchedAt: number;
  voices: OfflineVoiceSpec[];
}

export interface HfCatalogFetchResult {
  repoId: string;
  revision: string;
  voices: OfflineVoiceSpec[];
  source: 'huggingface-live' | 'cache' | 'curated-fallback';
  fetchedAt: number;
  warning?: string;
}

const LANGUAGE_META: Record<string, { label: string; shortTag: string; priority: number }> = {
  'pt-BR': { label: 'Português (Brasil)', shortTag: 'PT-BR', priority: 0 },
  'pt-PT': { label: 'Português (Portugal)', shortTag: 'PT-PT', priority: 1 },
  'en-US': { label: 'Inglês (EUA)', shortTag: 'EN-US', priority: 2 },
  'en-GB': { label: 'Inglês (Reino Unido)', shortTag: 'EN-GB', priority: 3 },
  'es-ES': { label: 'Espanhol (Espanha)', shortTag: 'ES-ES', priority: 4 },
  'es-MX': { label: 'Espanhol (México)', shortTag: 'ES-MX', priority: 5 },
  'es-AR': { label: 'Espanhol (Argentina)', shortTag: 'ES-AR', priority: 6 },
  'fr-FR': { label: 'Francês', shortTag: 'FR', priority: 7 },
  'de-DE': { label: 'Alemão', shortTag: 'DE', priority: 8 },
  'it-IT': { label: 'Italiano', shortTag: 'IT', priority: 9 },
};

const QUALITY_META: Record<string, { label: string; rank: number }> = {
  high: { label: 'Alta', rank: 0 },
  medium: { label: 'Média', rank: 1 },
  low: { label: 'Leve', rank: 2 },
  x_low: { label: 'Ultra leve', rank: 3 },
  custom: { label: 'ONNX', rank: 1 },
};

function formatApproxSizeLabel(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '~60 MB';
  const mb = bytes / (1024 * 1024);
  if (mb >= 10) return `~${Math.round(mb)} MB`;
  if (mb >= 1) return `~${mb.toFixed(1)} MB`;
  return `~${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function capitalizeWord(word: string): string {
  if (!word) return '';
  return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
}

function prettifySpeakerName(raw: string): string {
  const cleaned = raw
    .replace(/\.onnx$/i, '')
    .replace(/[+_.-]+/g, ' ')
    .trim();
  if (!cleaned) return 'Voz ONNX';
  const specialMap: Record<string, string> = {
    tugao: 'Tugão',
    faber: 'Faber',
    cadu: 'Cadu',
    jeff: 'Jeff',
    edresson: 'Edresson',
    lessac: 'Lessac',
    amy: 'Amy',
    ryan: 'Ryan',
    alba: 'Alba',
    davefx: 'DaveFX',
    claude: 'Claude',
    ald: 'Ald',
  };
  return cleaned
    .split(/\s+/)
    .map((part) => specialMap[part.toLowerCase()] ?? capitalizeWord(part))
    .join(' ');
}

function normalizeLanguageCode(rawLang: string): string {
  const cleaned = rawLang.replace(/_/g, '-').trim();
  const match = cleaned.match(/^([a-z]{2,3})(?:-([a-z]{2}))?$/i);
  if (!match) return 'pt-BR';
  const base = match[1].toLowerCase();
  const region = match[2] ? match[2].toUpperCase() : undefined;
  if (region) return `${base}-${region}`;
  if (base === 'pt') return 'pt-BR';
  if (base === 'en') return 'en-US';
  if (base === 'es') return 'es-ES';
  return base;
}

function encodeHfPath(path: string): string {
  return path
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

/**
 * Parses a Hugging Face repository reference (owner/repo, full HF repo URL,
 * or direct `/resolve/.../file.onnx` URL) into a clean `{ repoId, revision, subpaths }`.
 */
export function parseHuggingFaceRepoInput(
  rawInput: string | null | undefined
): HfRepoTarget | null {
  if (!rawInput) return null;
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  // Match full Hugging Face URL:
  // https://huggingface.co/{owner}/{repo}[/resolve/{rev}/... | /tree/{rev}/... | /blob/{rev}/...]
  const urlMatch = trimmed.match(
    /^https?:\/\/(?:www\.)?(?:huggingface\.co|hf\.co)\/([^/\s?#]+)\/([^/\s?#]+)(?:\/(?:resolve|tree|blob)\/([^/\s?#]+)(?:\/([^?#]*))?)?/i
  );
  if (urlMatch) {
    const owner = urlMatch[1];
    const repo = urlMatch[2].replace(/\.git$/i, '');
    if (owner.toLowerCase() === 'api' || owner.toLowerCase() === 'datasets' || owner.toLowerCase() === 'spaces') {
      return null;
    }
    const repoId = `${owner}/${repo}`;
    const revision = urlMatch[3] || DEFAULT_HF_VOICE_REVISION;
    const isOfficial = repoId.toLowerCase() === DEFAULT_HF_VOICE_REPO.toLowerCase();
    return {
      repoId,
      revision,
      subpaths: isOfficial ? ['pt', 'en/en_US/amy/medium', 'en/en_US/lessac/medium', 'es/es_ES/davefx/medium'] : [''],
      isOfficialPiperRepo: isOfficial,
    };
  }

  // Match shorthand "owner/repo" or "owner/repo@revision"
  const shortMatch = trimmed.match(/^([a-zA-Z0-9._-]+)\/([a-zA-Z0-9._-]+)(?:@([a-zA-Z0-9._/-]+))?$/);
  if (shortMatch) {
    const repoId = `${shortMatch[1]}/${shortMatch[2].replace(/\.git$/i, '')}`;
    const revision = shortMatch[3] || DEFAULT_HF_VOICE_REVISION;
    const isOfficial = repoId.toLowerCase() === DEFAULT_HF_VOICE_REPO.toLowerCase();
    return {
      repoId,
      revision,
      subpaths: isOfficial ? ['pt', 'en/en_US/amy/medium', 'en/en_US/lessac/medium', 'es/es_ES/davefx/medium'] : [''],
      isOfficialPiperRepo: isOfficial,
    };
  }

  return null;
}

/**
 * Resolves the active Hugging Face voice repository from:
 * 1) User-saved repository override (`localStorage`)
 * 2) Explicit `VITE_HF_VOICE_REPO` env var
 * 3) Repository automatically extracted from `VITE_NEURAL_VOICE_MODEL_URL` / `NEURAL_VOICE_MODEL_URL`
 * 4) Default official Piper voices repository (`rhasspy/piper-voices`)
 */
export function resolveActiveHfVoiceRepoTarget(params?: {
  savedRepoOverride?: string | null;
  env?: Record<string, string | undefined>;
}): HfRepoTarget {
  const fromSaved = parseHuggingFaceRepoInput(params?.savedRepoOverride);
  if (fromSaved) return fromSaved;

  const sourceEnv: Record<string, string | undefined> =
    params?.env ??
    ((): Record<string, string | undefined> => {
      try {
        return (
          (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env ?? {}
        );
      } catch {
        return {};
      }
    })();

  const fromRepoEnv = parseHuggingFaceRepoInput(
    sourceEnv.VITE_HF_VOICE_REPO || sourceEnv.HF_VOICE_REPO
  );
  if (fromRepoEnv) return fromRepoEnv;

  const fromModelUrlEnv = parseHuggingFaceRepoInput(
    sourceEnv.VITE_NEURAL_VOICE_MODEL_URL || sourceEnv.NEURAL_VOICE_MODEL_URL
  );
  if (fromModelUrlEnv) return fromModelUrlEnv;

  return {
    repoId: DEFAULT_HF_VOICE_REPO,
    revision: DEFAULT_HF_VOICE_REVISION,
    subpaths: ['pt', 'en/en_US/amy/medium', 'en/en_US/lessac/medium', 'es/es_ES/davefx/medium'],
    isOfficialPiperRepo: true,
  };
}

export function buildDynamicHfCanonicalId(repoId: string, modelVoiceId: string): string {
  const lowerVoice = modelVoiceId.trim().toLowerCase();
  if (
    repoId.toLowerCase() === DEFAULT_HF_VOICE_REPO.toLowerCase() &&
    lowerVoice === 'pt_br-faber-medium'
  ) {
    return FABER_VOICE_PACK_ID;
  }
  const slugRepo = repoId
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const slugModel = modelVoiceId
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `hf-${slugRepo}--${slugModel}`;
}

/**
 * Parses a single `.onnx` file path from a Hugging Face repo into a full `OfflineVoiceSpec`.
 */
export function buildHfOnnxVoiceSpec(params: {
  repoId: string;
  revision: string;
  onnxPath: string;
  configPath?: string;
  onnxSizeBytes?: number;
  configSizeBytes?: number;
}): OfflineVoiceSpec {
  const normalizedPath = params.onnxPath.replace(/^\/+/, '');
  const fileName = normalizedPath.split('/').pop() || normalizedPath;
  const stem = fileName.replace(/\.onnx$/i, '');

  // Standard Piper filename pattern: `{lang}_{REGION}-{speaker}-{quality}` e.g. `pt_BR-cadu-medium`
  const piperMatch = stem.match(/^([a-z]{2,3}(?:[_-][A-Za-z]{2})?)-([a-zA-Z0-9_]+?)-(x_low|low|medium|high)$/i);

  let language = 'pt-BR';
  let speakerName = prettifySpeakerName(stem);
  let qualityKey = 'custom';

  if (piperMatch) {
    language = normalizeLanguageCode(piperMatch[1]);
    speakerName = prettifySpeakerName(piperMatch[2]);
    qualityKey = piperMatch[3].toLowerCase();
  } else {
    // Infer language from path/filename hints if custom repository
    const lowerPath = normalizedPath.toLowerCase();
    if (lowerPath.includes('pt_pt') || lowerPath.includes('pt-pt')) language = 'pt-PT';
    else if (lowerPath.includes('en_us') || lowerPath.includes('en-us') || lowerPath.startsWith('en/'))
      language = 'en-US';
    else if (lowerPath.includes('en_gb') || lowerPath.includes('en-gb')) language = 'en-GB';
    else if (lowerPath.includes('es_es') || lowerPath.includes('es-es') || lowerPath.startsWith('es/'))
      language = 'es-ES';
    else if (lowerPath.includes('es_mx') || lowerPath.includes('es-mx')) language = 'es-MX';
    else if (lowerPath.includes('fr_fr') || lowerPath.includes('fr-fr')) language = 'fr-FR';
    else if (lowerPath.includes('de_de') || lowerPath.includes('de-de')) language = 'de-DE';
    else if (lowerPath.includes('it_it') || lowerPath.includes('it-it')) language = 'it-IT';
  }

  const langMeta = LANGUAGE_META[language] ?? {
    label: language,
    shortTag: language.toUpperCase(),
    priority: 50,
  };
  const qualityMeta = QUALITY_META[qualityKey] ?? QUALITY_META.custom;

  const isOfficialFaber =
    params.repoId.toLowerCase() === DEFAULT_HF_VOICE_REPO.toLowerCase() &&
    stem.toLowerCase() === 'pt_br-faber-medium';

  const canonicalId = buildDynamicHfCanonicalId(params.repoId, stem);
  const encodedOnnxPath = encodeHfPath(normalizedPath);
  const resolvedConfigPath = params.configPath
    ? params.configPath.replace(/^\/+/, '')
    : `${normalizedPath}.json`;
  const encodedConfigPath = encodeHfPath(resolvedConfigPath);

  const modelUrl = isOfficialFaber
    ? PIPER_FABER_DIRECT_MODEL_URL
    : `https://huggingface.co/${params.repoId}/resolve/${params.revision}/${encodedOnnxPath}`;
  const configUrl = isOfficialFaber
    ? PIPER_FABER_DIRECT_CONFIG_URL
    : `https://huggingface.co/${params.repoId}/resolve/${params.revision}/${encodedConfigPath}`;

  const approxBytes =
    typeof params.onnxSizeBytes === 'number' && params.onnxSizeBytes > MIN_VALID_VOICE_BYTES
      ? params.onnxSizeBytes
      : 63 * 1024 * 1024;
  const configBytes =
    typeof params.configSizeBytes === 'number' && params.configSizeBytes > 0
      ? params.configSizeBytes
      : 12 * 1024;

  const displayName = isOfficialFaber
    ? 'Faber (Português — Leve)'
    : `${speakerName} (${langMeta.shortTag} · ${qualityMeta.label})`;

  const description = isOfficialFaber
    ? 'Voz masculina brasileira natural, leve e rápida para leituras longas offline.'
    : `Modelo ONNX do repositório ${params.repoId} (${langMeta.label}, qualidade ${qualityMeta.label.toLowerCase()}). Baixe uma vez e use 100% offline.`;

  return {
    id: isOfficialFaber ? 'piper-pt_BR-faber-medium' : `piper-hf-${canonicalId}`,
    canonicalId,
    packId: canonicalId,
    legacyPackId: 'piper-faber-ptbr',
    engine: 'piper',
    modelId: isOfficialFaber ? 'piper-pt_BR-faber-medium' : `piper-${stem}`,
    modelVoiceId: stem,
    displayName,
    shortName: speakerName,
    gender: inferVoiceGender(speakerName),
    language,
    description,
    requiredPlan: 'basic',
    sizeLabel: formatApproxSizeLabel(approxBytes),
    approxBytes,
    requiresConfirm: false,
    source: isOfficialFaber ? 'builtin' : 'huggingface',
    repoId: params.repoId,
    filePath: normalizedPath,
    qualityLabel: qualityMeta.label,
    modelUrl,
    configUrl,
    assets: [
      {
        id: `${canonicalId}-config`,
        label: `Configuração ${speakerName} (.onnx.json)`,
        stage: 'piper-model',
        url: configUrl,
        contentType: 'application/json',
        estimatedBytes: configBytes,
        minValidBytes: 64,
        exclusiveToVoice: true,
      },
      {
        id: `${canonicalId}-model`,
        label: `Modelo Neural ${speakerName} (.onnx)`,
        stage: 'piper-model',
        url: modelUrl,
        contentType: 'application/octet-stream',
        estimatedBytes: approxBytes,
        minValidBytes: MIN_VALID_VOICE_BYTES,
        exclusiveToVoice: true,
      },
    ],
  };
}

function inferVoiceGender(speakerName: string): 'female' | 'male' {
  const lower = speakerName.toLowerCase();
  const femaleHints = ['amy', 'alba', 'maria', 'ana', 'clara', 'dora', 'kathleen', 'kristin', 'ljspeech', 'lessac', 'cori', 'jenny', 'siwis'];
  if (femaleHints.some((hint) => lower.includes(hint))) return 'female';
  return 'male';
}

/**
 * Converts raw Hugging Face Hub Tree API entries into sorted, deduplicated `OfflineVoiceSpec[]`.
 * Only keeps `.onnx` model files (pairing `.onnx.json` configs when present).
 */
export function parseHuggingFaceTreeToOnnxVoices(params: {
  repoId: string;
  revision?: string;
  entries: ReadonlyArray<HfTreeEntry>;
}): OfflineVoiceSpec[] {
  const revision = params.revision || DEFAULT_HF_VOICE_REVISION;
  const fileMap = new Map<string, HfTreeEntry>();

  for (const entry of params.entries) {
    if (!entry || entry.type !== 'file' || !entry.path) continue;
    fileMap.set(entry.path.replace(/^\/+/, ''), entry);
  }

  const seenCanonical = new Set<string>();
  const voices: OfflineVoiceSpec[] = [];

  for (const [path, entry] of fileMap.entries()) {
    if (!path.toLowerCase().endsWith('.onnx')) continue;
    // Skip non-voice helper ONNX files if any (e.g. phonemizer/vad) unless no voice exists
    const lowerFile = (path.split('/').pop() || '').toLowerCase();
    if (lowerFile.startsWith('ort-') || lowerFile.includes('silero_vad')) continue;

    const configPathCandidate = `${path}.json`;
    const altConfigCandidate = path.replace(/\.onnx$/i, '.json');
    const configEntry = fileMap.get(configPathCandidate) ?? fileMap.get(altConfigCandidate);
    const resolvedConfigPath = fileMap.has(configPathCandidate)
      ? configPathCandidate
      : fileMap.has(altConfigCandidate)
        ? altConfigCandidate
        : configPathCandidate;

    const onnxSizeBytes = entry.lfs?.size ?? entry.size;
    const configSizeBytes = configEntry?.lfs?.size ?? configEntry?.size;

    const spec = buildHfOnnxVoiceSpec({
      repoId: params.repoId,
      revision,
      onnxPath: path,
      configPath: resolvedConfigPath,
      onnxSizeBytes,
      configSizeBytes,
    });

    if (seenCanonical.has(spec.canonicalId)) continue;
    seenCanonical.add(spec.canonicalId);
    voices.push(spec);
  }

  return sortHfVoiceSpecs(voices);
}

export function sortHfVoiceSpecs(voices: ReadonlyArray<OfflineVoiceSpec>): OfflineVoiceSpec[] {
  return [...voices].sort((a, b) => {
    // Official Faber always first for Portuguese familiarity
    if (a.canonicalId === FABER_VOICE_PACK_ID && b.canonicalId !== FABER_VOICE_PACK_ID) return -1;
    if (b.canonicalId === FABER_VOICE_PACK_ID && a.canonicalId !== FABER_VOICE_PACK_ID) return 1;

    const langA = LANGUAGE_META[a.language]?.priority ?? 50;
    const langB = LANGUAGE_META[b.language]?.priority ?? 50;
    if (langA !== langB) return langA - langB;

    const qualA = Object.values(QUALITY_META).find((q) => q.label === a.qualityLabel)?.rank ?? 2;
    const qualB = Object.values(QUALITY_META).find((q) => q.label === b.qualityLabel)?.rank ?? 2;
    if (qualA !== qualB) return qualA - qualB;

    return a.shortName.localeCompare(b.shortName, 'pt-BR');
  });
}

/**
 * Curated fallback list of real, verified ONNX models from `rhasspy/piper-voices`
 * used ONLY when the user is offline or Hugging Face Hub API is temporarily unreachable.
 */
export function getCuratedFallbackHfOnnxVoices(): OfflineVoiceSpec[] {
  const entries: HfTreeEntry[] = [
    {
      type: 'file',
      path: 'pt/pt_BR/faber/medium/pt_BR-faber-medium.onnx',
      size: 63201294,
    },
    {
      type: 'file',
      path: 'pt/pt_BR/faber/medium/pt_BR-faber-medium.onnx.json',
      size: 4882,
    },
    {
      type: 'file',
      path: 'pt/pt_BR/cadu/medium/pt_BR-cadu-medium.onnx',
      size: 63201294,
    },
    {
      type: 'file',
      path: 'pt/pt_BR/cadu/medium/pt_BR-cadu-medium.onnx.json',
      size: 4882,
    },
    {
      type: 'file',
      path: 'pt/pt_BR/jeff/medium/pt_BR-jeff-medium.onnx',
      size: 63201294,
    },
    {
      type: 'file',
      path: 'pt/pt_BR/jeff/medium/pt_BR-jeff-medium.onnx.json',
      size: 4882,
    },
    {
      type: 'file',
      path: 'pt/pt_BR/edresson/low/pt_BR-edresson-low.onnx',
      size: 63201294,
    },
    {
      type: 'file',
      path: 'pt/pt_BR/edresson/low/pt_BR-edresson-low.onnx.json',
      size: 4882,
    },
    {
      type: 'file',
      path: 'pt/pt_PT/tugao/medium/pt_PT-tugao-medium.onnx',
      size: 63201294,
    },
    {
      type: 'file',
      path: 'pt/pt_PT/tugao/medium/pt_PT-tugao-medium.onnx.json',
      size: 4882,
    },
    {
      type: 'file',
      path: 'en/en_US/amy/medium/en_US-amy-medium.onnx',
      size: 63201294,
    },
    {
      type: 'file',
      path: 'en/en_US/amy/medium/en_US-amy-medium.onnx.json',
      size: 4882,
    },
    {
      type: 'file',
      path: 'en/en_US/lessac/medium/en_US-lessac-medium.onnx',
      size: 63201294,
    },
    {
      type: 'file',
      path: 'en/en_US/lessac/medium/en_US-lessac-medium.onnx.json',
      size: 4882,
    },
    {
      type: 'file',
      path: 'es/es_ES/davefx/medium/es_ES-davefx-medium.onnx',
      size: 63201294,
    },
    {
      type: 'file',
      path: 'es/es_ES/davefx/medium/es_ES-davefx-medium.onnx.json',
      size: 4882,
    },
  ];

  return parseHuggingFaceTreeToOnnxVoices({
    repoId: DEFAULT_HF_VOICE_REPO,
    revision: DEFAULT_HF_VOICE_REVISION,
    entries,
  });
}

/* ───────────────────────────────────────────────────────────────────────────
 * LocalStorage persistence for selected Hugging Face repo & discovered catalog
 * ─────────────────────────────────────────────────────────────────────────── */

export function loadSavedHfVoiceRepo(): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(HF_VOICE_REPO_STORAGE_KEY);
    return raw && raw.trim() ? raw.trim() : null;
  } catch {
    return null;
  }
}

export function saveHfVoiceRepo(repoId: string | null): void {
  try {
    if (typeof localStorage === 'undefined') return;
    if (!repoId || !repoId.trim()) {
      localStorage.removeItem(HF_VOICE_REPO_STORAGE_KEY);
    } else {
      localStorage.setItem(HF_VOICE_REPO_STORAGE_KEY, repoId.trim());
    }
  } catch {
    // Ignore storage quota / private mode restrictions
  }
}

export function loadCachedHfVoiceCatalog(expectedRepoId?: string): HfCatalogCachePayload | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(HF_VOICE_CATALOG_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<HfCatalogCachePayload>;
    if (!parsed || typeof parsed.repoId !== 'string' || !Array.isArray(parsed.voices)) {
      return null;
    }
    if (expectedRepoId && parsed.repoId.toLowerCase() !== expectedRepoId.toLowerCase()) {
      return null;
    }
    if (parsed.voices.length === 0) return null;
    return {
      repoId: parsed.repoId,
      revision: parsed.revision || DEFAULT_HF_VOICE_REVISION,
      fetchedAt: typeof parsed.fetchedAt === 'number' ? parsed.fetchedAt : Date.now(),
      voices: parsed.voices,
    };
  } catch {
    return null;
  }
}

export function saveCachedHfVoiceCatalog(payload: HfCatalogCachePayload): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(HF_VOICE_CATALOG_CACHE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Queries the Hugging Face Hub Tree API to list all `.onnx` voice models available
 * in the target repository (supports both `rhasspy/piper-voices` and any custom HF repo).
 */
export async function fetchHuggingFaceOnnxVoiceCatalog(options?: {
  repoInput?: string | null;
  forceRefresh?: boolean;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
}): Promise<HfCatalogFetchResult> {
  const target = resolveActiveHfVoiceRepoTarget({
    savedRepoOverride: options?.repoInput ?? loadSavedHfVoiceRepo(),
  });

  // 1. Serve fresh localStorage cache immediately when not forcing refresh
  if (!options?.forceRefresh) {
    const cached = loadCachedHfVoiceCatalog(target.repoId);
    if (cached && Date.now() - cached.fetchedAt < HF_VOICE_CATALOG_TTL_MS) {
      return {
        repoId: cached.repoId,
        revision: cached.revision,
        voices: sortHfVoiceSpecs(cached.voices),
        source: 'cache',
        fetchedAt: cached.fetchedAt,
      };
    }
  }

  const doFetch = options?.fetchImpl ?? (typeof fetch !== 'undefined' ? fetch : null);
  if (!doFetch || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    const staleCache = loadCachedHfVoiceCatalog(target.repoId);
    if (staleCache) {
      return {
        repoId: staleCache.repoId,
        revision: staleCache.revision,
        voices: sortHfVoiceSpecs(staleCache.voices),
        source: 'cache',
        fetchedAt: staleCache.fetchedAt,
        warning: 'Sem conexão agora — exibindo modelos ONNX salvos em cache.',
      };
    }
    const fallbackVoices = target.isOfficialPiperRepo ? getCuratedFallbackHfOnnxVoices() : [];
    return {
      repoId: target.repoId,
      revision: target.revision,
      voices: fallbackVoices,
      source: 'curated-fallback',
      fetchedAt: Date.now(),
      warning: target.isOfficialPiperRepo
        ? 'Modo offline — exibindo lista padrão de modelos ONNX do Hugging Face.'
        : 'Sem conexão para consultar este repositório no Hugging Face.',
    };
  }

  try {
    const allEntries: HfTreeEntry[] = [];
    const subpaths = target.subpaths.length > 0 ? target.subpaths : [''];

    const responses = await Promise.allSettled(
      subpaths.map(async (subpath) => {
        const cleanSub = subpath.replace(/^\/+|\/+$/g, '');
        const encodedSub = cleanSub ? `/${encodeHfPath(cleanSub)}` : '';
        const apiUrl = `https://huggingface.co/api/models/${target.repoId}/tree/${encodeURIComponent(
          target.revision
        )}${encodedSub}?recursive=true`;

        const res = await doFetch(apiUrl, {
          method: 'GET',
          mode: 'cors',
          headers: { Accept: 'application/json' },
          signal: options?.signal,
        });
        if (!res.ok) {
          throw new Error(`HTTP ${res.status} ao consultar ${target.repoId}`);
        }
        const data = (await res.json()) as unknown;
        return Array.isArray(data) ? (data as HfTreeEntry[]) : [];
      })
    );

    let anySucceeded = false;
    let firstErrorMessage: string | null = null;
    for (const settled of responses) {
      if (settled.status === 'fulfilled') {
        anySucceeded = true;
        allEntries.push(...settled.value);
      } else if (!firstErrorMessage) {
        firstErrorMessage =
          settled.reason instanceof Error ? settled.reason.message : String(settled.reason);
      }
    }

    if (!anySucceeded) {
      throw new Error(firstErrorMessage || `Não foi possível listar ${target.repoId} no Hugging Face.`);
    }

    const voices = parseHuggingFaceTreeToOnnxVoices({
      repoId: target.repoId,
      revision: target.revision,
      entries: allEntries,
    });

    if (voices.length === 0) {
      throw new Error(`Nenhum arquivo de modelo .onnx foi encontrado em "${target.repoId}".`);
    }

    const fetchedAt = Date.now();
    saveCachedHfVoiceCatalog({
      repoId: target.repoId,
      revision: target.revision,
      fetchedAt,
      voices,
    });

    return {
      repoId: target.repoId,
      revision: target.revision,
      voices,
      source: 'huggingface-live',
      fetchedAt,
    };
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    const staleCache = loadCachedHfVoiceCatalog(target.repoId);
    if (staleCache) {
      return {
        repoId: staleCache.repoId,
        revision: staleCache.revision,
        voices: sortHfVoiceSpecs(staleCache.voices),
        source: 'cache',
        fetchedAt: staleCache.fetchedAt,
        warning: `Não foi possível atualizar agora (${reason}). Exibindo lista em cache.`,
      };
    }

    if (target.isOfficialPiperRepo) {
      return {
        repoId: target.repoId,
        revision: target.revision,
        voices: getCuratedFallbackHfOnnxVoices(),
        source: 'curated-fallback',
        fetchedAt: Date.now(),
        warning: `Não foi possível consultar o Hugging Face agora (${reason}). Exibindo modelos padrão disponíveis.`,
      };
    }

    throw new Error(reason);
  }
}

/**
 * Reconstructs a dynamic `OfflineVoiceSpec` from a persisted IndexedDB `VoicePackRecord.configJson`
 * so previously downloaded Hugging Face ONNX models remain playable even 100% offline.
 */
export function hydrateOfflineVoiceSpecFromConfigJson(
  configJson: string | undefined
): OfflineVoiceSpec | null {
  if (!configJson) return null;
  try {
    const parsed = JSON.parse(configJson) as {
      canonicalId?: string;
      modelVoiceId?: string;
      repoId?: string;
      filePath?: string;
      modelUrl?: string;
      configUrl?: string;
      verifiedBytes?: number;
      engine?: string;
    };
    if (!parsed || parsed.engine !== 'piper' || !parsed.modelVoiceId) {
      return null;
    }
    if (parsed.repoId && parsed.filePath) {
      return buildHfOnnxVoiceSpec({
        repoId: parsed.repoId,
        revision: DEFAULT_HF_VOICE_REVISION,
        onnxPath: parsed.filePath,
        onnxSizeBytes: parsed.verifiedBytes,
      });
    }
    if (parsed.modelUrl) {
      const target = parseHuggingFaceRepoInput(parsed.modelUrl);
      const urlParts = parsed.modelUrl.split('/resolve/');
      const relPath = urlParts[1]?.split('/').slice(1).join('/') || `${parsed.modelVoiceId}.onnx`;
      return buildHfOnnxVoiceSpec({
        repoId: target?.repoId || DEFAULT_HF_VOICE_REPO,
        revision: target?.revision || DEFAULT_HF_VOICE_REVISION,
        onnxPath: decodeURIComponent(relPath),
        onnxSizeBytes: parsed.verifiedBytes,
      });
    }
    return null;
  } catch {
    return null;
  }
}
