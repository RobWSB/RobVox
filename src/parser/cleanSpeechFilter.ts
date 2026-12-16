/**
 * RobVox v2.0 — Clean Speech vs Visual Display Text Filter
 *
 * Separates visual `displayText` from TTS-bound `speechText`:
 * 1. Geometrically detects superscript numeric citations (`fontSize` smaller than body +
 *    baseline shifted upward, composed EXCLUSIVELY of digits/commas/hyphens/dashes/brackets)
 *    and removes them from `speechText` without affecting scientific units/powers (`cm²`, `m³`, `10⁻⁶`).
 * 2. Strips parenthetical author-date citations containing a year (19xx/20xx) or `et al.`
 *    from `speechText` while preserving:
 *      - preceding prepositions ("segundo Silva, 2020")
 *      - statistical/numeric parentheses ("(n = 42)", "(p < 0.05)", "(IC 95%)")
 *      - narrative citations integrated into the clause ("John (2003) mostrou...")
 * 3. Expands technical/clinical Portuguese acronyms & units via `applyPronunciationDictionary`.
 */

import type { RawPdfTextItem } from './types';
import { applyPronunciationDictionary } from './pronunciationDict';

export interface SpanGeometryClassification {
  item: RawPdfTextItem;
  isSuperscriptNumericCitation: boolean;
}

/**
 * Pattern matching superscript numeric citation tokens ONLY (digits, commas, hyphens, dashes, spaces, optional brackets).
 * Explicitly rejects scientific units/exponents like `-6`, `⁻⁶`, `2+`, `cm²`, `m³`, `%`.
 */
const SUPERSCRIPT_NUMERIC_CITATION_RE = /^[\[\(]?\s*\d{1,3}(?:\s*[,;–—-]\s*\d{1,3})*\s*[\]\)]?$/;

/**
 * Checks whether the previous non-empty text ends in a scientific unit or numeric base
 * (e.g. `cm`, `m`, `km`, `10`, `× 10`, `kg/m`, `s`) where a superscript `2`, `3`, `-6` is a power, NOT a citation.
 */
function isPrecededByScientificPowerBase(previousText: string): boolean {
  const trimmed = previousText.trimEnd();
  if (!trimmed) return false;
  // Base 10 scientific notation (`10` before `-6` or `6`), or metric/SI unit (`cm`, `mm`, `m`, `km`, `kg/m`, `s`, `L`, `g`)
  if (/(?:^|[\s(×x·])10$/i.test(trimmed)) return true;
  if (/(?:^|[\s(/])(?:c|m|k|d|µ|u|n)?m$/i.test(trimmed)) return true;
  if (/(?:^|[\s(/])(?:kg\/m|m\/s|s|L|g|mol|Hz|Pa|N|J|W|V|A)$/i.test(trimmed)) return true;
  // Algebraic variable followed by exponent: `x` or `r` or `R` alone before `2`
  if (/(?:^|[\s(])[xXyYrRnN]$/.test(trimmed)) return true;
  return false;
}

/**
 * Classifies spans inside a single horizontal line to detect geometric superscript numeric citations.
 */
export function classifyLineSpansForCitations(
  spans: RawPdfTextItem[],
  bodyFontSize: number,
  lineBaselineY: number
): SpanGeometryClassification[] {
  const results: SpanGeometryClassification[] = [];
  let accumulatedText = '';

  for (const item of spans) {
    const trimmed = item.str.trim();
    const isSmallerFont = item.fontSize <= bodyFontSize * 0.84;
    // In PDF coordinate space, Y increases upward; superscripts sit above the line baseline
    const isBaselineElevated = item.y >= lineBaselineY + Math.max(1.2, bodyFontSize * 0.14);
    const isPureCitationToken =
      trimmed.length > 0 &&
      trimmed.length <= 16 &&
      SUPERSCRIPT_NUMERIC_CITATION_RE.test(trimmed) &&
      !/^[+-]\d+$/.test(trimmed);

    const hasScientificPowerBefore = isPrecededByScientificPowerBase(accumulatedText);
    // Citations typically follow a word, closing quote, or sentence punctuation (e.g. `dor.1,2`, `efeito1`, `estudo2–4`)
    const followsProseOrPunctuation = /[\p{L}.,;:!?)"”'’\]]$/u.test(accumulatedText.trimEnd());

    const isSuperscriptNumericCitation =
      isSmallerFont &&
      isBaselineElevated &&
      isPureCitationToken &&
      followsProseOrPunctuation &&
      !hasScientificPowerBefore;

    results.push({ item, isSuperscriptNumericCitation });
    if (item.str) {
      accumulatedText += item.str;
    }
  }

  return results;
}

/**
 * Strips inline bracketed numeric citations like `[1]`, `[1, 2]`, `[1–3]` from `speechText`,
 * while leaving scientific units and statistical expressions untouched.
 */
export function stripBracketNumericCitations(text: string): string {
  return text.replace(
    /\s*\[\s*\d{1,3}(?:\s*[,;–—-]\s*\d{1,3})*\s*\]/g,
    ''
  );
}

/**
 * Determines whether the content inside `(...)` is an academic author-date citation
 * (contains a year `19xx`/`20xx` or `et al.`) and NOT statistical data like `(n = 42)` or `(p < 0.05)`.
 */
function isParentheticalAuthorDateContent(inner: string): boolean {
  const clean = inner.trim();
  if (!clean) return false;

  // Never remove statistical expressions or numeric formulas
  if (/^(?:n|p|r|t|z|f|df|sd|dp|ic|ci|or|rr|hr|iqr|md)\s*[=<>≤≥]/i.test(clean)) {
    return false;
  }
  if (/\b(?:n\s*=\s*\d|p\s*[<>=≤≥]\s*0?[.,]\d|IC\s*95|CI\s*95)/i.test(clean)) {
    return false;
  }

  const hasYear = /\b(?:19\d{2}|20\d{2})[a-z]?\b/.test(clean);
  const hasEtAl = /\bet\s+al\.?/i.test(clean);
  if (!hasYear && !hasEtAl) return false;

  // Must contain at least one author name / capitalized word OR `et al.` (a bare `(2003)` is handled separately for narrative citations)
  const hasAuthorWord = /[\p{Lu}][\p{Ll}]{1,}/u.test(clean) || /[A-Z]{2,}/.test(clean);
  return hasAuthorWord || hasEtAl;
}

/**
 * Checks if a bare year parenthetical `(2003)` is part of a narrative citation like `John (2003) mostrou...`
 * or `Silva e cols. (2019) observaram...` — which MUST be preserved in speechText!
 */
function isNarrativeBareYear(inner: string, textBeforeParen: string): boolean {
  const clean = inner.trim();
  if (!/^(?:19\d{2}|20\d{2})[a-z]?(?:\s*[,;]\s*(?:19\d{2}|20\d{2})[a-z]?)*$/.test(clean)) {
    return false;
  }
  const beforeTrim = textBeforeParen.trimEnd();
  // Preceded by a capitalized surname or `et al.` / `e colaboradores`
  return /(?:[\p{Lu}][\p{Ll}'’-]{1,}|et\s+al\.?|colaboradores|cols\.?)$/u.test(beforeTrim);
}

/**
 * Removes parenthetical author-date citations from `speechText` cleanly:
 * - Omits `(Silva, 2020)`, `(Souza et al., 2019; Lima, 2021)`, `(OMS, 2022)`
 * - Preserves narrative citations: `John (2003) mostrou...`
 * - Preserves statistical parentheses: `(n = 42)`, `(p < 0.05)`
 * - Preserves unparenthesized prepositional phrases: `segundo Silva, 2020`
 * - Avoids breaking preceding prepositions if a parenthetical citation immediately follows a dangling preposition
 */
export function stripParentheticalAuthorDateCitations(text: string): string {
  if (!text || !text.includes('(')) return text;

  let output = '';
  let cursor = 0;

  while (cursor < text.length) {
    const openIdx = text.indexOf('(', cursor);
    if (openIdx === -1) {
      output += text.slice(cursor);
      break;
    }

    const closeIdx = text.indexOf(')', openIdx + 1);
    if (closeIdx === -1) {
      output += text.slice(cursor);
      break;
    }

    const prefixChunk = text.slice(cursor, openIdx);
    const inner = text.slice(openIdx + 1, closeIdx);
    const fullBefore = output + prefixChunk;

    if (isNarrativeBareYear(inner, fullBefore)) {
      // Preserve narrative citations like `John (2003) mostrou...`
      output += prefixChunk + `(${inner})`;
      cursor = closeIdx + 1;
      continue;
    }

    if (isParentheticalAuthorDateContent(inner)) {
      // Check if directly preceded by a preposition like "segundo ", "conforme ", "de acordo com ", "em "
      const danglingPrep = /\b(?:segundo|conforme|de\s+acordo\s+com|para|em|por)\s*$/i.test(fullBefore);
      if (danglingPrep) {
        // Keep the author-year readable without parentheses so the preposition isn't orphaned
        output += prefixChunk + inner.trim();
      } else {
        // Cleanly omit the parenthetical citation and normalize surrounding whitespace before punctuation
        output += prefixChunk.replace(/[ \t]+$/, '');
        const nextChar = text[closeIdx + 1] ?? '';
        if (nextChar && !/[\s.,;:!?)]/.test(nextChar)) {
          output += ' ';
        }
      }
      cursor = closeIdx + 1;
      continue;
    }

    output += prefixChunk + `(${inner})`;
    cursor = closeIdx + 1;
  }

  return output
    .replace(/\s+([.,;:!?])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * Produces the final `speechText` from a reconstructed paragraph/block text.
 */
export function buildCleanSpeechText(params: {
  textWithoutSuperscripts: string;
  rawText: string;
  cleanReadingEnabled: boolean;
  customPronunciationMap?: Record<string, string>;
}): string {
  if (!params.cleanReadingEnabled) {
    return params.rawText.replace(/\s+/g, ' ').trim();
  }

  let speech = params.textWithoutSuperscripts;
  speech = stripBracketNumericCitations(speech);
  speech = stripParentheticalAuthorDateCitations(speech);
  speech = applyPronunciationDictionary(speech, params.customPronunciationMap);
  return speech.replace(/\s+([.,;:!?])/g, '$1').replace(/\s{2,}/g, ' ').trim();
}
