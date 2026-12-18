/**
 * RobVox v2.0 — Protected Internal Sentence Slicer for Zero-Cut TTS
 *
 * Keeps the whole paragraph selected visually in Reader 3D while slicing `speechText` internally
 * into chained sentences capped at 250–300 characters (default 280) to eliminate Android
 * `TextToSpeech` silent buffer cuts:
 * 1. Protects academic abbreviations and formatted numbers (`et al.`, `Fig.`, `Tab.`, `Dr.`, `Dra.`,
 *    `Prof.`, `p.`, `pp.`, `nº`, `1.250`, `3,14`) before sentence segmentation.
 * 2. If a single academic sentence exceeds `maxChars`, breaks cleanly at the nearest comma (`,`),
 *    semicolon (`;`), colon (`:`), or em-dash (`—`) before the cap.
 */

export const DEFAULT_SAFE_TTS_SLICE_MAX = 280 as const;

/**
 * Cleans raw PDF text before speech synthesis:
 * - Rejoins words hyphenated across line breaks (including Portuguese accented characters)
 * - Rebuilds broken cedillas/accents (e.g. `c, ão` -> `ção`, `c, ões` -> `ções`)
 * - Collapses redundant whitespace into single spaces
 */
export function sanitizeForSpeech(text: string): string {
  return (text || '')
    .replace(/([\p{L}\p{N}_]+)-\s*\n\s*([\p{L}\p{N}_]+)/gu, '$1$2')
    .replace(/([\p{L}\p{N}_]+)\s*-+\s*\n\s*([\p{L}\p{N}_]+)/gu, '$1$2')
    .replace(/c,\s*ão/gi, 'ção')
    .replace(/c,\s*ões/gi, 'ções')
    .replace(/\s+/g, ' ')
    .trim();
}

const DOT_PLACEHOLDER = '\uE001';

const PROTECTED_ABBREVIATIONS = [
  'et al.',
  'Fig.',
  'Tab.',
  'Dr.',
  'Dra.',
  'Prof.',
  'Profa.',
  'Sr.',
  'Sra.',
  'p.',
  'pp.',
  'nº.',
  'art.',
  'cap.',
  'vol.',
  'ed.',
  'ex.',
  'etc.',
  'obs.',
  'ref.',
  'tel.',
  'vs.',
  'cols.',
  'aprox.',
  'min.',
  'máx.',
  'max.',
] as const;

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function protectAbbreviationsAndNumbers(text: string): string {
  let out = text;

  // Protect thousand separators & decimals like `1.250`, `10.5`, `0.05`
  out = out.replace(/(\d)\.(\d)/g, `$1${DOT_PLACEHOLDER}$2`);

  // Protect abbreviations like `et al.`, `Fig.`, `Dr.`, `p.`, `pp.`, `Prof.`
  for (const abbr of PROTECTED_ABBREVIATIONS) {
    const escaped = escapeRegex(abbr);
    const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${escaped}`, 'giu');
    out = out.replace(pattern, (match) => match.replace(/\./g, DOT_PLACEHOLDER));
  }

  // Protect single-letter initials like `J. Silva` or `R. W. Barbosa`
  out = out.replace(/(?<![\p{L}\p{N}])([\p{Lu}])\.(?=\s+[\p{Lu}])/gu, `$1${DOT_PLACEHOLDER}`);

  return out;
}

function restoreDots(text: string): string {
  return text.replace(new RegExp(DOT_PLACEHOLDER, 'g'), '.');
}

/**
 * Splits an over-long single academic sentence cleanly at the nearest `,`, `;`, `:`, or `—`
 * before `maxChars` (falling back to word boundary only if no clause punctuation exists).
 */
function splitLongSentenceAtClause(sentence: string, maxChars: number): string[] {
  const result: string[] = [];
  let remaining = sentence.trim();

  while (remaining.length > maxChars) {
    const windowStr = remaining.slice(0, maxChars + 1);
    const minAccept = Math.floor(maxChars * 0.42);

    // Prefer semicolon/colon/dash, then comma, then space
    let cutIdx = -1;
    for (const punct of ['; ', ': ', ' — ', ' – ', ', ']) {
      const idx = windowStr.lastIndexOf(punct);
      if (idx >= minAccept) {
        cutIdx = idx + punct.trimEnd().length;
        break;
      }
    }

    if (cutIdx === -1) {
      const spaceIdx = windowStr.lastIndexOf(' ');
      cutIdx = spaceIdx >= minAccept ? spaceIdx : maxChars;
    }

    const head = remaining.slice(0, cutIdx).trim();
    if (head) result.push(head);
    remaining = remaining.slice(cutIdx).trim();
  }

  if (remaining) {
    result.push(remaining);
  }
  return result;
}

/**
 * Slices a paragraph or block's `speechText` into chained, engine-safe TTS utterances (<= 280 chars).
 */
export function sliceSpeechTextForEngine(
  speechText: string,
  maxChars: number = DEFAULT_SAFE_TTS_SLICE_MAX
): string[] {
  const normalized = sanitizeForSpeech(speechText);
  if (!normalized) return [];

  const safeCap = Math.max(120, Math.min(300, Math.floor(maxChars)));
  const protectedText = protectAbbreviationsAndNumbers(normalized);

  // Split at real sentence boundaries (`.`, `!`, `?`, `…`) followed by whitespace or end
  const rawSentences: string[] = [];
  const sentenceRegex = /[^.!?…]+(?:[.!?…]+(?:["”'’)\]]+)?|$)/g;
  let match: RegExpExecArray | null;
  while ((match = sentenceRegex.exec(protectedText)) !== null) {
    const restored = restoreDots(match[0]).trim();
    if (restored) {
      rawSentences.push(restored);
    }
  }

  if (rawSentences.length === 0) {
    return splitLongSentenceAtClause(normalized, safeCap);
  }

  const slices: string[] = [];
  for (const sentence of rawSentences) {
    if (sentence.length <= safeCap) {
      slices.push(sentence);
    } else {
      slices.push(...splitLongSentenceAtClause(sentence, safeCap));
    }
  }

  return slices;
}
