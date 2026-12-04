import type { ReflowBlock } from './textReflow';
import { normalizePdfPageText } from '../services/textSegmenter';

export interface NarrationSentence {
  id: string;
  pageNumber: number;
  blockIndex: number;
  sentenceIndexInPage: number;
  text: string;
  blockType: ReflowBlock['type'];
}

export interface BlockWithSentences {
  blockIndex: number;
  type: ReflowBlock['type'];
  sentences: NarrationSentence[];
}

// Common Portuguese abbreviations that should not split a sentence
const ABBREVIATIONS = new Set([
  'sr',
  'sra',
  'srta',
  'dr',
  'dra',
  'prof',
  'profa',
  'pag',
  'pág',
  'pags',
  'págs',
  'pp',
  'etc',
  'ex',
  'fig',
  'vol',
  'cap',
  'art',
  'inc',
  'obs',
  'tel',
  'av',
  'r',
  'n',
  'no',
  'nº',
  'ed',
  'rev',
  'ref',
  'vs',
  'min',
  'seg',
]);

const MAX_CHUNK_CHARS = 180;

function isAbbreviationEnding(prefix: string): boolean {
  const match = prefix.match(/([A-Za-zÀ-ÖØ-öø-ÿº]+)\.$/);
  if (!match) return false;
  const token = match[1].toLowerCase();
  if (token.length === 1) return true;
  return ABBREVIATIONS.has(token);
}

/**
 * Splits a long sentence into Chrome Android Web Speech-safe chunks (<= ~180 chars)
 * preferring natural clause punctuation (comma, semicolon, colon, em-dash).
 */
export function chunkLongSentence(sentence: string, maxChars = MAX_CHUNK_CHARS): string[] {
  const clean = sentence.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  if (clean.length <= maxChars) return [clean];

  const chunks: string[] = [];
  let remaining = clean;

  while (remaining.length > maxChars) {
    const windowStr = remaining.slice(0, maxChars);

    // 1. Prefer splitting after clause punctuation in the second half of the window
    let splitAt = -1;
    const clauseMatches = [...windowStr.matchAll(/[,;:—–]\s+/g)];
    for (let i = clauseMatches.length - 1; i >= 0; i -= 1) {
      const m = clauseMatches[i];
      if (m.index !== undefined && m.index >= Math.floor(maxChars * 0.4)) {
        splitAt = m.index + m[0].length;
        break;
      }
    }

    // 2. Otherwise split at the last whitespace before maxChars
    if (splitAt === -1) {
      const lastSpace = windowStr.lastIndexOf(' ');
      if (lastSpace >= Math.floor(maxChars * 0.35)) {
        splitAt = lastSpace + 1;
      } else {
        splitAt = maxChars;
      }
    }

    const piece = remaining.slice(0, splitAt).trim();
    if (piece) chunks.push(piece);
    remaining = remaining.slice(splitAt).trim();
  }

  if (remaining) {
    chunks.push(remaining);
  }

  return chunks;
}

/**
 * Splits a Portuguese paragraph into clean sentences without breaking abbreviations,
 * decimals, or HTTPS URLs, and chunks overly long sentences for Android Web Speech stability.
 */
export function splitTextIntoSentences(rawText: string, maxChars = MAX_CHUNK_CHARS): string[] {
  const normalized = normalizePdfPageText(rawText);
  const text = normalized.replace(/\s+/g, ' ').trim();
  if (!text) return [];

  const sentences: string[] = [];
  let start = 0;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch !== '.' && ch !== '!' && ch !== '?' && ch !== '…') {
      continue;
    }

    // Skip ellipsis dots until the final dot
    if (ch === '.' && text[i + 1] === '.') {
      continue;
    }

    // Skip decimal numbers (e.g., 3.14) and URLs (e.g., https://www.w3.org/...)
    const prevCh = i > 0 ? text[i - 1] : '';
    const nextCh = i + 1 < text.length ? text[i + 1] : '';
    if (ch === '.' && /\d/.test(prevCh) && /\d/.test(nextCh)) {
      continue;
    }

    // Only split if followed by whitespace, closing quote/bracket + whitespace, or end of string
    let endIdx = i + 1;
    while (endIdx < text.length && /["”»')\]*]/.test(text[endIdx])) {
      endIdx += 1;
    }

    const atEnd = endIdx >= text.length;
    const followedBySpace = !atEnd && /\s/.test(text[endIdx]);

    if (!atEnd && !followedBySpace) {
      continue;
    }

    const candidate = text.slice(start, endIdx).trim();

    // Avoid splitting after leading numbered section/list prefixes (e.g., "1. Introdução", "2. Resumo")
    if (ch === '.' && !atEnd && /^\d{1,3}\.$/.test(candidate)) {
      continue;
    }

    // Avoid splitting after known Portuguese abbreviations (e.g. "Dr. Silva", "pág. 12")
    if (ch === '.' && !atEnd && isAbbreviationEnding(candidate)) {
      continue;
    }

    if (candidate) {
      sentences.push(...chunkLongSentence(candidate, maxChars));
    }
    start = endIdx;
    while (start < text.length && /\s/.test(text[start])) {
      start += 1;
    }
    i = Math.max(i, start - 1);
  }

  if (start < text.length) {
    const tail = text.slice(start).trim();
    if (tail) {
      sentences.push(...chunkLongSentence(tail, maxChars));
    }
  }

  return sentences;
}

/**
 * Converts a page's ReflowBlocks into structured blocks + flat ordered NarrationSentences.
 */
export function buildPageNarrationUnits(
  pageNumber: number,
  blocks: ReflowBlock[]
): {
  blocksWithSentences: BlockWithSentences[];
  sentences: NarrationSentence[];
} {
  const blocksWithSentences: BlockWithSentences[] = [];
  const sentences: NarrationSentence[] = [];
  let idxInPage = 0;

  blocks.forEach((block, blockIndex) => {
    const parts = splitTextIntoSentences(block.text);
    const blockSentences: NarrationSentence[] = parts.map((text) => {
      const unit: NarrationSentence = {
        id: `p${pageNumber}-s${idxInPage}`,
        pageNumber,
        blockIndex,
        sentenceIndexInPage: idxInPage,
        text,
        blockType: block.type,
      };
      idxInPage += 1;
      sentences.push(unit);
      return unit;
    });

    if (blockSentences.length > 0) {
      blocksWithSentences.push({
        blockIndex,
        type: block.type,
        sentences: blockSentences,
      });
    }
  });

  return { blocksWithSentences, sentences };
}

/**
 * Estimates remaining listening time in seconds based on remaining sentences and speech rate.
 * Uses 155 words/min baseline for natural Portuguese speech at 1.0x.
 */
export function estimateRemainingSeconds(
  sentences: NarrationSentence[],
  currentIndex: number,
  rate: number
): number {
  if (sentences.length === 0 || currentIndex >= sentences.length) return 0;
  const safeIndex = Math.max(0, currentIndex);
  const safeRate = Math.max(0.5, Math.min(3, rate || 1));

  let wordCount = 0;
  for (let i = safeIndex; i < sentences.length; i += 1) {
    const words = sentences[i].text.trim().split(/\s+/).filter(Boolean).length;
    wordCount += words;
  }

  const baseWordsPerSecond = 155 / 60;
  const seconds = wordCount / (baseWordsPerSecond * safeRate);
  return Math.max(1, Math.round(seconds));
}

export function formatRemainingTimePt(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return '0 s';
  if (seconds < 60) return `${Math.round(seconds)} s`;
  const totalMinutes = Math.ceil(seconds / 60);
  if (totalMinutes < 60) return `${totalMinutes} min`;
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return mins > 0 ? `${hours} h ${mins} min` : `${hours} h`;
}

export function formatCountdownMmSs(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
