export interface RawTextLine {
  text: string;
  x: number;
  y: number;
  fontSize: number;
  width?: number;
}

export interface RawPageLines {
  pageNumber: number;
  lines: RawTextLine[];
}

export interface ReflowBlock {
  type: 'heading' | 'paragraph' | 'list-item';
  text: string;
}

export interface ReflowPageResult {
  pageNumber: number;
  blocks: ReflowBlock[];
  strippedLinesCount: number;
}

export interface ReflowOptions {
  stripHeadersFooters: boolean;
}

/**
 * Normalizes a candidate header/footer line by replacing numbers and
 * standalone Roman numerals so running headers like "RobVox — Página 1"
 * match across pages.
 */
export function normalizeHeaderFooterCandidate(line: string): string {
  return line
    .trim()
    .toLowerCase()
    .replace(/\b(p[áa]gina|p[áa]g\.?|page|p\.)\s*\d+\b/gi, '#page#')
    .replace(/\b\d+\b/g, '#')
    .replace(/\b[ivxlcdm]{1,5}\b(?=\s*$)/gi, '#')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Detects repetitive headers and footers across multi-page documents.
 * Inspects the first 2 lines (top) and last 2 lines (bottom) of each page.
 */
export function detectRepetitiveHeadersFooters(pages: RawPageLines[]): Set<string> {
  if (pages.length < 2) {
    return new Set();
  }

  const topCounts = new Map<string, number>();
  const bottomCounts = new Map<string, number>();

  for (const page of pages) {
    const nonEmpty = page.lines.filter((l) => l.text.trim().length > 0);
    if (nonEmpty.length === 0) continue;

    const topSeen = new Set<string>();
    const bottomSeen = new Set<string>();

    const topSlice = nonEmpty.slice(0, Math.min(2, nonEmpty.length));
    for (const line of topSlice) {
      const trimmed = line.text.trim();
      if (trimmed.length > 90) continue;
      const norm = normalizeHeaderFooterCandidate(trimmed);
      if (norm && !topSeen.has(norm)) {
        topSeen.add(norm);
        topCounts.set(norm, (topCounts.get(norm) ?? 0) + 1);
      }
    }

    const bottomSlice = nonEmpty.slice(Math.max(0, nonEmpty.length - 2));
    for (const line of bottomSlice) {
      const trimmed = line.text.trim();
      if (trimmed.length > 90) continue;
      const norm = normalizeHeaderFooterCandidate(trimmed);
      if (norm && !bottomSeen.has(norm)) {
        bottomSeen.add(norm);
        bottomCounts.set(norm, (bottomCounts.get(norm) ?? 0) + 1);
      }
    }
  }

  const minPagesThreshold = Math.max(2, Math.ceil(pages.length * 0.4));
  const repetitive = new Set<string>();

  for (const [sig, count] of topCounts.entries()) {
    if (count >= minPagesThreshold) {
      repetitive.add(`top:${sig}`);
    }
  }

  for (const [sig, count] of bottomCounts.entries()) {
    if (count >= minPagesThreshold) {
      repetitive.add(`bottom:${sig}`);
    }
  }

  return repetitive;
}

const LETTER_END_HYPHEN_RE = /[A-Za-zÀ-ÖØ-öø-ÿ][\u00AD-]$/;
const LOWERCASE_START_RE = /^[a-zà-öø-ÿ]/;
const LIST_ITEM_RE = /^(?:[•●▪◦‣–—*-]\s+|\d{1,3}[.)]\s+|[a-zA-Z][.)]\s+)/;
const TERMINAL_PUNCT_RE = /[.!?…"”»)]$/;
const STANDALONE_PAGE_NUMBER_RE = /^(?:[-–—]\s*)?(?:p[áa]gina\s+|p[áa]g\.?\s+|page\s+)?\d{1,4}(?:\s*\/\s*\d{1,4})?(?:\s*[-–—])?$/i;

/**
 * Joins two consecutive line texts, reconnecting hyphenated words split across lines.
 */
export function mergeLineText(current: string, next: string): string {
  const left = current.trimEnd();
  const right = next.trimStart();
  if (!left) return right;
  if (!right) return left;

  // Reconnect hyphenated line-break word (e.g., "desenvolvi-" + "mento" -> "desenvolvimento")
  if (LETTER_END_HYPHEN_RE.test(left) && LOWERCASE_START_RE.test(right)) {
    return `${left.slice(0, -1)}${right}`;
  }

  return `${left} ${right}`;
}

function computeMedian(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

/**
 * Cleans and reflows a single page's extracted lines into readable blocks.
 */
export function cleanAndReflowPage(
  page: RawPageLines,
  repetitiveSignatures: Set<string>,
  options: ReflowOptions
): ReflowPageResult {
  const rawNonEmpty = page.lines
    .map((l) => ({ ...l, text: l.text.replace(/\s+/g, ' ').trim() }))
    .filter((l) => l.text.length > 0);

  if (rawNonEmpty.length === 0) {
    return { pageNumber: page.pageNumber, blocks: [], strippedLinesCount: 0 };
  }

  let strippedLinesCount = 0;
  const filteredLines: RawTextLine[] = [];

  for (let i = 0; i < rawNonEmpty.length; i += 1) {
    const line = rawNonEmpty[i];
    const isTopRegion = i < 2;
    const isBottomRegion = i >= rawNonEmpty.length - 2;

    if (options.stripHeadersFooters && (isTopRegion || isBottomRegion)) {
      const norm = normalizeHeaderFooterCandidate(line.text);
      const isRepetitiveTop = isTopRegion && repetitiveSignatures.has(`top:${norm}`);
      const isRepetitiveBottom = isBottomRegion && repetitiveSignatures.has(`bottom:${norm}`);
      const isBarePageNum = STANDALONE_PAGE_NUMBER_RE.test(line.text);

      if (isRepetitiveTop || isRepetitiveBottom || isBarePageNum) {
        strippedLinesCount += 1;
        continue;
      }
    }

    filteredLines.push(line);
  }

  if (filteredLines.length === 0) {
    return { pageNumber: page.pageNumber, blocks: [], strippedLinesCount };
  }

  // Estimate dominant body font size weighted by character count so short pages with headings still detect headings accurately
  const fontSizeWeights = new Map<number, number>();
  for (const l of filteredLines) {
    if (l.fontSize > 0) {
      const bucket = Math.round(l.fontSize * 2) / 2;
      fontSizeWeights.set(bucket, (fontSizeWeights.get(bucket) ?? 0) + l.text.length);
    }
  }
  let medianFontSize = 12;
  let bestWeight = -1;
  for (const [size, weight] of fontSizeWeights.entries()) {
    if (weight > bestWeight || (weight === bestWeight && size < medianFontSize)) {
      bestWeight = weight;
      medianFontSize = size;
    }
  }

  const verticalGaps: number[] = [];
  for (let i = 1; i < filteredLines.length; i += 1) {
    const gap = Math.abs(filteredLines[i - 1].y - filteredLines[i].y);
    if (gap > 1 && gap < medianFontSize * 4) {
      verticalGaps.push(gap);
    }
  }
  const medianLineStep = computeMedian(verticalGaps) || medianFontSize * 1.35;

  const lineLengths = filteredLines.map((l) => l.text.length);
  const maxTypicalLineLength = Math.max(40, ...lineLengths);

  const blocks: ReflowBlock[] = [];
  let currentBlock: ReflowBlock | null = null;
  let prevLine: RawTextLine | null = null;

  const flushCurrent = () => {
    if (currentBlock && currentBlock.text.trim().length > 0) {
      blocks.push({
        type: currentBlock.type,
        text: currentBlock.text.trim(),
      });
    }
    currentBlock = null;
  };

  for (const line of filteredLines) {
    const isBulletItem = /^[•●▪◦‣–—*-]\s+/.test(line.text);
    const isHeading =
      line.fontSize >= medianFontSize * 1.18 &&
      line.text.length <= 120 &&
      !isBulletItem;
    const isListItem = !isHeading && LIST_ITEM_RE.test(line.text);

    if (isHeading) {
      if (
        currentBlock &&
        currentBlock.type === 'heading' &&
        prevLine &&
        Math.abs(prevLine.y - line.y) <= line.fontSize * 1.8
      ) {
        currentBlock.text = mergeLineText(currentBlock.text, line.text);
      } else {
        flushCurrent();
        currentBlock = { type: 'heading', text: line.text };
      }
      prevLine = line;
      continue;
    }

    if (isListItem) {
      flushCurrent();
      currentBlock = { type: 'list-item', text: line.text };
      prevLine = line;
      continue;
    }

    if (!currentBlock || currentBlock.type === 'heading') {
      flushCurrent();
      currentBlock = { type: 'paragraph', text: line.text };
      prevLine = line;
      continue;
    }

    // Decide whether to continue the current paragraph/list-item or break to a new paragraph
    const gap = prevLine ? Math.abs(prevLine.y - line.y) : 0;
    const isLargeVerticalGap = gap > medianLineStep * 1.55;
    const prevEndedSentence = prevLine ? TERMINAL_PUNCT_RE.test(prevLine.text.trim()) : false;
    const prevWasShortLine = prevLine
      ? prevLine.text.length < maxTypicalLineLength * 0.68
      : false;
    const startsWithCapital = /^[A-ZÀ-ÖØ-Þ0-9"“«(]/.test(line.text);
    const isHyphenContinuation =
      prevLine !== null &&
      LETTER_END_HYPHEN_RE.test(prevLine.text.trimEnd()) &&
      LOWERCASE_START_RE.test(line.text.trimStart());

    const shouldStartNewParagraph =
      !isHyphenContinuation &&
      (isLargeVerticalGap || (prevEndedSentence && prevWasShortLine && startsWithCapital));

    if (shouldStartNewParagraph) {
      flushCurrent();
      currentBlock = { type: 'paragraph', text: line.text };
    } else {
      currentBlock.text = mergeLineText(currentBlock.text, line.text);
    }

    prevLine = line;
  }

  flushCurrent();

  return {
    pageNumber: page.pageNumber,
    blocks,
    strippedLinesCount,
  };
}

/**
 * Reflows an entire set of extracted pages with cross-page header/footer detection.
 */
export function cleanAndReflowDocument(
  pages: RawPageLines[],
  options: ReflowOptions
): ReflowPageResult[] {
  const repetitive = options.stripHeadersFooters
    ? detectRepetitiveHeadersFooters(pages)
    : new Set<string>();

  return pages.map((page) => cleanAndReflowPage(page, repetitive, options));
}

/**
 * Detects whether a PDF appears to be image-only (scanned without OCR text layer).
 */
export function isImageOnlyDocument(pages: RawPageLines[]): boolean {
  if (pages.length === 0) return true;

  let totalReadableChars = 0;
  for (const page of pages) {
    for (const line of page.lines) {
      const cleaned = line.text.replace(/[^A-Za-zÀ-ÖØ-öø-ÿ0-9]/g, '');
      totalReadableChars += cleaned.length;
    }
  }

  const avgPerPage = totalReadableChars / pages.length;
  return totalReadableChars < 24 && avgPerPage < 12;
}
