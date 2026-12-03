import type { LanguageCode } from '../types/robvox';

/**
 * Pure translation planning, cache key hashing, online payload parsing, and export formatting.
 * No fake/mock dictionary translations: all actual translations come from real neural/native/online engines.
 */

export interface OpusModelStep {
  modelId: string;
  inputPrefix: string;
}

export const OPUS_EN_ROMANCE_MODEL = 'Xenova/opus-mt-en-ROMANCE';
export const OPUS_ROMANCE_EN_MODEL = 'Xenova/opus-mt-ROMANCE-en';
export const OPUS_DE_EN_MODEL = 'Xenova/opus-mt-de-en';
export const OPUS_EN_DE_MODEL = 'Xenova/opus-mt-en-de';

const ROMANCE_PREFIX_BY_TARGET: Partial<Record<LanguageCode, string>> = {
  'pt-BR': '>>pt_br<< ',
  es: '>>es<< ',
  fr: '>>fr<< ',
  it: '>>it<< ',
};

/**
 * Resolves the real Hugging Face ONNX OPUS-MT model chain required to translate
 * a given language pair offline via @huggingface/transformers.
 */
export function resolveOpusModelPlan(
  sourceLang: LanguageCode,
  targetLang: LanguageCode
): OpusModelStep[] {
  if (sourceLang === targetLang) return [];

  // English -> Romance (pt-BR, es, fr, it)
  if (sourceLang === 'en') {
    const prefix = ROMANCE_PREFIX_BY_TARGET[targetLang];
    if (prefix) {
      return [{ modelId: OPUS_EN_ROMANCE_MODEL, inputPrefix: prefix }];
    }
    if (targetLang === 'de') {
      return [{ modelId: OPUS_EN_DE_MODEL, inputPrefix: '' }];
    }
    return [];
  }

  // Romance -> English
  if (
    (sourceLang === 'pt-BR' || sourceLang === 'es' || sourceLang === 'fr' || sourceLang === 'it') &&
    targetLang === 'en'
  ) {
    return [{ modelId: OPUS_ROMANCE_EN_MODEL, inputPrefix: '' }];
  }

  // German -> English
  if (sourceLang === 'de' && targetLang === 'en') {
    return [{ modelId: OPUS_DE_EN_MODEL, inputPrefix: '' }];
  }

  // Romance -> Romance (pivot cleanly via English using the 2 core OPUS-MT models)
  if (
    (sourceLang === 'pt-BR' || sourceLang === 'es' || sourceLang === 'fr' || sourceLang === 'it') &&
    ROMANCE_PREFIX_BY_TARGET[targetLang]
  ) {
    return [
      { modelId: OPUS_ROMANCE_EN_MODEL, inputPrefix: '' },
      { modelId: OPUS_EN_ROMANCE_MODEL, inputPrefix: ROMANCE_PREFIX_BY_TARGET[targetLang]! },
    ];
  }

  // German -> Romance (pivot via English)
  if (sourceLang === 'de' && ROMANCE_PREFIX_BY_TARGET[targetLang]) {
    return [
      { modelId: OPUS_DE_EN_MODEL, inputPrefix: '' },
      { modelId: OPUS_EN_ROMANCE_MODEL, inputPrefix: ROMANCE_PREFIX_BY_TARGET[targetLang]! },
    ];
  }

  // Romance -> German
  if (
    (sourceLang === 'pt-BR' || sourceLang === 'es' || sourceLang === 'fr' || sourceLang === 'it') &&
    targetLang === 'de'
  ) {
    return [
      { modelId: OPUS_ROMANCE_EN_MODEL, inputPrefix: '' },
      { modelId: OPUS_EN_DE_MODEL, inputPrefix: '' },
    ];
  }

  return [];
}

/**
 * Checks whether all OPUS-MT models required for a language pair are already installed locally.
 */
export function hasInstalledModelsForPair(
  installedModelIds: Set<string>,
  sourceLang: LanguageCode,
  targetLang: LanguageCode
): boolean {
  if (sourceLang === targetLang) return true;
  const plan = resolveOpusModelPlan(sourceLang, targetLang);
  if (plan.length === 0) return false;
  return plan.every((step) => installedModelIds.has(step.modelId));
}

/**
 * Maps RobVox LanguageCode to standard ISO tag for online translation queries.
 */
export function toQuickOnlineLangCode(code: LanguageCode): string {
  if (code === 'pt-BR') return 'pt';
  return code;
}

/**
 * Safely parses the JSON response from the public Google Translate GTX endpoint.
 */
export function parseGoogleGtxPayload(data: unknown): string | null {
  if (!Array.isArray(data) || !Array.isArray(data[0])) return null;
  const parts: string[] = [];
  for (const segment of data[0]) {
    if (Array.isArray(segment) && typeof segment[0] === 'string') {
      parts.push(segment[0]);
    }
  }
  const combined = parts.join('').trim();
  return combined.length > 0 ? combined : null;
}

/**
 * Safely parses the JSON response from the MyMemory public translation endpoint,
 * rejecting quota warning strings so they never leak into user content.
 */
function decodeBasicTextEntities(input: string): string {
  return input
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&#x0*27;|&apos;/gi, "'")
    .replace(/&amp;/gi, '&')
    .replace(/&nbsp;/gi, ' ');
}

export function parseMyMemoryPayload(data: unknown): string | null {
  if (typeof data !== 'object' || data === null) return null;
  const record = data as {
    responseStatus?: number | string;
    responseData?: { translatedText?: unknown };
  };
  const statusNum = Number(record.responseStatus);
  if (statusNum !== 200) return null;
  const text = record.responseData?.translatedText;
  if (typeof text !== 'string') return null;
  const trimmed = decodeBasicTextEntities(text).trim();
  if (!trimmed || /MYMEMORY WARNING/i.test(trimmed)) return null;
  return trimmed;
}

/**
 * Computes a compact deterministic FNV-1a hex hash string for cache keys.
 */
export function hashStringFnv1a(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function buildTranslationCacheKey(
  pdfHash: string,
  sourceLang: LanguageCode,
  targetLang: LanguageCode,
  sourceText: string
): string {
  const normalized = sourceText.trim().replace(/\s+/g, ' ');
  return `${pdfHash}::${sourceLang}->${targetLang}::${hashStringFnv1a(normalized)}:${normalized.length}`;
}

export interface ExportTranslatedPage {
  pageNumber: number;
  originalSentences: string[];
  translatedSentences: string[];
}

/**
 * Formats translated document content safely as pure text (.txt) or Markdown (.md).
 */
export function formatTranslatedExport(
  bookTitle: string,
  sourceLang: LanguageCode,
  targetLang: LanguageCode,
  pages: ExportTranslatedPage[],
  format: 'txt' | 'md',
  bilingual = false
): string {
  const safeTitle = bookTitle.replace(/[\r\n<>]/g, ' ').trim() || 'Documento RobVox';
  const lines: string[] = [];

  if (format === 'md') {
    lines.push(`# ${safeTitle}`);
    lines.push('');
    lines.push(`> Tradução gerada no RobVox (${sourceLang} → ${targetLang})`);
    lines.push('');
    for (const page of pages) {
      lines.push(`## Página ${page.pageNumber}`);
      lines.push('');
      page.translatedSentences.forEach((tr, idx) => {
        const orig = page.originalSentences[idx] ?? '';
        if (bilingual && orig) {
          lines.push(`**Original:** ${orig}`);
          lines.push(`**Tradução:** ${tr}`);
          lines.push('');
        } else {
          lines.push(tr);
          lines.push('');
        }
      });
    }
  } else {
    lines.push(`${safeTitle} (${sourceLang} -> ${targetLang})`);
    lines.push('='.repeat(Math.min(60, safeTitle.length + 14)));
    lines.push('');
    for (const page of pages) {
      lines.push(`--- Página ${page.pageNumber} ---`);
      page.translatedSentences.forEach((tr, idx) => {
        const orig = page.originalSentences[idx] ?? '';
        if (bilingual && orig) {
          lines.push(`[Original] ${orig}`);
          lines.push(`[Tradução] ${tr}`);
          lines.push('');
        } else {
          lines.push(tr);
        }
      });
      lines.push('');
    }
  }

  return lines.join('\n').trim() + '\n';
}
