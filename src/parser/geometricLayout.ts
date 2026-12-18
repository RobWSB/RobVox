/**
 * RobVox v2.0 — Single-Stage Geometric PDF Layout Organizer
 *
 * Processes raw PDF.js text items with coordinates (`x`, `y`, `width`, `height`, `fontSize`, `isBold`):
 * 1. Detects empty / scanned image-only pages early so workers never spin pointlessly.
 * 2. Strips repetitive header & footer bands (top/bottom 9%) using neighbor page fingerprints
 *    while ignoring variable page numbers.
 * 3. Detects 1-column vs 2-column layouts via vertical empty corridor analysis while preserving
 *    full-width blocks (title, abstract) and honoring the discreet `forceSingleColumn` toggle.
 * 4. Reconstructs paragraphs by alignment + vertical leading and rejoins hyphenated word breaks
 *    (`palavra-\nquebrada` -> `palavraquebrada`) without swallowing headings or list items.
 * 5. Detects tabular rows (`table-excluded`) so stray table cells are NOT read aloud by TTS.
 * 6. Detects structural headings (Resumo, Introdução, Métodos, Resultados, Discussão, Conclusão)
 *    for the quick Section Index.
 * 7. Stitches paragraphs seamlessly across column 1 -> column 2 AND across page N -> page N+1
 *    when the trailing line lacks terminal punctuation (`.`, `!`, `?`, `:`, `…`).
 */

import { buildCleanSpeechText, classifyLineSpansForCitations } from './cleanSpeechFilter';
import {
  detectCaptionsOnPage,
  findCaptionMentionsInText,
  type CaptionCandidateLine,
} from './captionDetector';
import {
  PARSER_VERSION,
  type AcademicSectionKind,
  type DetectedFigureCaption,
  type DetectedSection,
  type GeometricParseOptions,
  type PageBandFingerprint,
  type PdfRect,
  type RawPdfPageGeometry,
  type RawPdfTextItem,
  type StructuredBlock,
  type StructuredPageData,
} from './types';

interface GeometricLine {
  lineIndex: number;
  column: 0 | 1 | 'full';
  x: number;
  right: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  isBoldLine: boolean;
  isBoldPrefix: boolean;
  rawText: string;
  displayText: string;
  textWithoutSuperscripts: string;
  spans: RawPdfTextItem[];
  isTabularRow: boolean;
}

const TERMINAL_PUNCTUATION_RE = /[.!?:…»”"')\]][0-9\s]*$/;
const LIST_ITEM_RE = /^(?:[•●▪◦‣–—-]\s+|\(?[0-9]{1,3}[.)]\s+|[a-zA-Z][.)]\s+|[ivxIVX]{1,4}[.)]\s+)/;

const SECTION_PATTERNS: Array<{ kind: AcademicSectionKind; regex: RegExp }> = [
  { kind: 'abstract', regex: /^(?:\d+(?:\.\d+)*\.?\s*)?(?:resumo|abstract|sum[aá]rio\s+executivo|sinopse)\b/i },
  { kind: 'introduction', regex: /^(?:\d+(?:\.\d+)*\.?\s*)?(?:introdu[cç][aã]o|introduction|apresenta[cç][aã]o|contextualiza[cç][aã]o)\b/i },
  { kind: 'methods', regex: /^(?:\d+(?:\.\d+)*\.?\s*)?(?:m[eé]todos|metodologia|materiais?\s+e\s+m[eé]todos|casu[ií]stica|methods|methodology|materials\s+and\s+methods)\b/i },
  { kind: 'results', regex: /^(?:\d+(?:\.\d+)*\.?\s*)?(?:resultados|results|achados)\b/i },
  { kind: 'discussion', regex: /^(?:\d+(?:\.\d+)*\.?\s*)?(?:discuss[aã]o|discussion|an[aá]lise\s+e\s+discuss[aã]o)\b/i },
  { kind: 'conclusion', regex: /^(?:\d+(?:\.\d+)*\.?\s*)?(?:conclus[aãõo]e?s?|considera[cç][õo]es\s+finais|conclusion|conclusions)\b/i },
  { kind: 'references', regex: /^(?:\d+(?:\.\d+)*\.?\s*)?(?:refer[eê]ncias(?:\s+bibliogr[aá]ficas)?|bibliografia|references)\b/i },
  { kind: 'chapter', regex: /^(?:cap[ií]tulo|chapter|parte|se[cç][aã]o|unidade)\s+(?:\d+|[IVXLCDM]+)\b/i },
];

export function normalizeBandText(text: string): string {
  return text
    .toLowerCase()
    .replace(/\b\d+\b/g, '#')
    .replace(/\s+/g, ' ')
    .trim();
}

function isStandalonePageNumber(text: string): boolean {
  const clean = text.trim();
  return /^(?:p[aá]g(?:ina)?\.?\s*)?\d{1,5}(?:\s*(?:\/|de|of)\s*\d{1,5})?$/i.test(clean);
}

function computeMedian(values: number[], fallback: number): number {
  if (values.length === 0) return fallback;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function detectAcademicSectionKind(text: string): AcademicSectionKind | null {
  const clean = text.trim();
  if (!clean || clean.length > 96) return null;
  for (const entry of SECTION_PATTERNS) {
    if (entry.regex.test(clean)) {
      return entry.kind;
    }
  }
  return null;
}

/**
 * Rejoins hyphenated Portuguese/English words across line breaks (`palavra-\nquebrada` -> `palavraquebrada`)
 * while preserving real compound hyphenated words when the first fragment is a standalone prefix like `pós-` or `pré-`.
 */
export function joinWrappedLineText(prev: string, next: string): string {
  const left = prev.trimEnd();
  const right = next.trimStart();
  if (!left) return right;
  if (!right) return left;

  if (/[\p{L}]{2,}-$/u.test(left) && /^[\p{Ll}]/u.test(right)) {
    const keepHyphenPrefix = /\b(?:p[oó]s|pr[eé]|pr[oó]|ex|vice|sub|rec[eé]m|auto|anti|co|extra|infra|inter|intra|mini|multi|neo|pan|pseudo|semi|sobre|super|supra|tele|ultra)-$/iu;
    if (keepHyphenPrefix.test(left)) {
      return `${left}${right}`;
    }
    return `${left.slice(0, -1)}${right}`;
  }

  return `${left} ${right}`;
}

/**
 * Groups raw PDF text items into horizontal lines within a vertical Y tolerance.
 * Detects multi-column tabular rows (3+ separated short cells on the same Y band) so TTS skips raw table noise.
 */
const SUPERSCRIPT_CHAR_MAP: Record<string, string> = {
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
  ',': '˒',
  ';': '˒',
  '-': '⁻',
  '–': '⁻',
  '—': '⁻',
};

function formatSoftSuperscriptDisplay(raw: string): string {
  const cleaned = raw.replace(/[\[\]()\s]/g, '');
  let out = '';
  for (const ch of cleaned) {
    out += SUPERSCRIPT_CHAR_MAP[ch] ?? '';
  }
  return out;
}

function buildHorizontalLines(
  items: RawPdfTextItem[],
  bodyFontSize: number,
  column: 0 | 1 | 'full',
  startIndex: number
): GeometricLine[] {
  const nonEmpty = items.filter((it) => it.str.trim().length > 0);
  if (nonEmpty.length === 0) return [];

  interface Bucket {
    baselineY: number;
    spans: RawPdfTextItem[];
  }

  // Sort top-to-bottom first, then left-to-right
  const sorted = [...nonEmpty].sort((a, b) => {
    if (Math.abs(b.y - a.y) > bodyFontSize * 0.45) {
      return b.y - a.y;
    }
    return a.x - b.x;
  });

  const buckets: Bucket[] = [];
  for (const item of sorted) {
    const tol = Math.max(2.6, Math.max(bodyFontSize, item.fontSize) * 0.48);
    // Allow superscripts slightly above an existing baseline (up to 0.55 * bodyFontSize) to stay attached to their host line
    const target = buckets.find((b) => {
      const dy = item.y - b.baselineY;
      if (Math.abs(dy) <= tol) return true;
      if (dy > 0 && dy <= bodyFontSize * 0.62 && item.fontSize <= bodyFontSize * 0.84) {
        return true;
      }
      return false;
    });

    if (target) {
      target.spans.push(item);
      // Anchor baseline to body-sized spans rather than superscripts
      if (item.fontSize >= bodyFontSize * 0.88) {
        const bodySpans = target.spans.filter((s) => s.fontSize >= bodyFontSize * 0.88);
        target.baselineY = computeMedian(
          bodySpans.map((s) => s.y),
          target.baselineY
        );
      }
    } else {
      buckets.push({ baselineY: item.y, spans: [item] });
    }
  }

  buckets.sort((a, b) => b.baselineY - a.baselineY);

  return buckets
    .map((bucket, idx): GeometricLine => {
      bucket.spans.sort((a, b) => a.x - b.x);
      const classified = classifyLineSpansForCitations(
        bucket.spans,
        bodyFontSize,
        bucket.baselineY
      );

      let rawText = '';
      let displayText = '';
      let textWithoutSuperscripts = '';
      let prevEndX: number | null = null;
      let largeGapCount = 0;

      for (const entry of classified) {
        const s = entry.item;
        const estimatedWidth = Math.max(s.width || 0, s.str.length * s.fontSize * 0.45);
        if (prevEndX !== null) {
          const gap = s.x - prevEndX;
          if (gap > bodyFontSize * 2.4) {
            largeGapCount += 1;
          }
          const needsSpace =
            gap > s.fontSize * 0.18 &&
            !rawText.endsWith(' ') &&
            !s.str.startsWith(' ');
          if (needsSpace) {
            rawText += ' ';
            if (!entry.isSuperscriptNumericCitation) {
              displayText += ' ';
              textWithoutSuperscripts += ' ';
            }
          }
        }

        rawText += s.str;
        if (entry.isSuperscriptNumericCitation) {
          // Softly format superscript numeric citations in displayText (e.g. dor.¹˒²) while excluding from speechText
          displayText += formatSoftSuperscriptDisplay(s.str);
        } else {
          displayText += s.str;
          textWithoutSuperscripts += s.str;
        }

        prevEndX = s.x + estimatedWidth;
      }

      const minX = bucket.spans[0]?.x ?? 0;
      const maxRight = Math.max(
        ...bucket.spans.map((s) => s.x + Math.max(s.width || 0, s.str.length * s.fontSize * 0.45))
      );
      const avgFontSize = computeMedian(
        bucket.spans.map((s) => s.fontSize),
        bodyFontSize
      );
      const maxHeight = Math.max(...bucket.spans.map((s) => s.height || s.fontSize));
      const boldCount = bucket.spans.filter(
        (s) => s.isBold || /bold|black|heavy|semibold|demi/i.test(s.fontName ?? '')
      ).length;
      const firstSpanBold = Boolean(
        bucket.spans[0]?.isBold ||
          /bold|black|heavy|semibold|demi/i.test(bucket.spans[0]?.fontName ?? '')
      );

      const cleanRaw = rawText.replace(/\s+/g, ' ').trim();
      const cleanDisplay = (displayText.replace(/\s+/g, ' ').trim() || cleanRaw);
      const cleanNoSup = textWithoutSuperscripts.replace(/\s+/g, ' ').trim();

      // Heuristic for tabular data rows: >= 2 wide column gaps on one line AND numeric/short cells (not normal prose)
      const hasManyNumbers = (cleanRaw.match(/\d+(?:[.,]\d+)?/g) ?? []).length >= 2;
      const isTabularRow = largeGapCount >= 2 && (hasManyNumbers || cleanRaw.length < 90);

      return {
        lineIndex: startIndex + idx,
        column,
        x: minX,
        right: maxRight,
        y: bucket.baselineY,
        width: Math.max(0, maxRight - minX),
        height: maxHeight,
        fontSize: avgFontSize,
        isBoldLine: boldCount > 0 && boldCount >= Math.ceil(bucket.spans.length * 0.6),
        isBoldPrefix: firstSpanBold,
        rawText: cleanRaw,
        displayText: cleanDisplay,
        textWithoutSuperscripts: cleanNoSup,
        spans: bucket.spans,
        isTabularRow,
      };
    })
    .filter((l) => l.rawText.length > 0);
}

/**
 * Detects whether a page has a clear 2-column vertical corridor (gutter) in the middle 35%-65% of the text bounds,
 * while separating full-width header/title/abstract lines that span across the gutter.
 */
function detectColumnSplitX(
  items: RawPdfTextItem[],
  pageWidth: number,
  bodyFontSize: number,
  forceSingleColumn: boolean
): number | null {
  if (forceSingleColumn || items.length < 8 || pageWidth <= 0) {
    return null;
  }

  const contentItems = items.filter((it) => it.str.trim().length > 0);
  if (contentItems.length < 8) return null;

  const minX = Math.min(...contentItems.map((i) => i.x));
  const maxX = Math.max(
    ...contentItems.map((i) => i.x + Math.max(i.width || 0, i.str.length * i.fontSize * 0.45))
  );
  const spanWidth = maxX - minX;
  if (spanWidth < pageWidth * 0.48) return null;

  // Ignore wide items (like page title or abstract spanning > 55% of text area) when probing for a gutter
  const narrowItems = contentItems.filter((it) => {
    const w = Math.max(it.width || 0, it.str.length * it.fontSize * 0.45);
    return w < spanWidth * 0.52;
  });
  if (narrowItems.length < 8) return null;

  const searchStart = minX + spanWidth * 0.36;
  const searchEnd = minX + spanWidth * 0.64;
  const step = Math.max(2, spanWidth / 80);

  let bestGutterX: number | null = null;
  let bestScore = -1;

  for (let x = searchStart; x <= searchEnd; x += step) {
    let crossing = 0;
    let leftCount = 0;
    let rightCount = 0;
    const leftYs = new Set<number>();
    const rightYs = new Set<number>();

    for (const it of narrowItems) {
      const itRight = it.x + Math.max(it.width || 0, it.str.length * it.fontSize * 0.45);
      if (it.x < x - 2 && itRight > x + 2) {
        crossing += 1;
      } else if (itRight <= x + 2) {
        leftCount += 1;
        leftYs.add(Math.round(it.y / Math.max(6, bodyFontSize)));
      } else if (it.x >= x - 2) {
        rightCount += 1;
        rightYs.add(Math.round(it.y / Math.max(6, bodyFontSize)));
      }
    }

    // Need substantial balanced content on both left and right sides with almost zero crossing items
    if (
      leftYs.size >= 3 &&
      rightYs.size >= 3 &&
      leftCount >= 4 &&
      rightCount >= 4 &&
      crossing <= Math.max(1, Math.floor(narrowItems.length * 0.03))
    ) {
      const balance = Math.min(leftYs.size, rightYs.size) / Math.max(leftYs.size, rightYs.size);
      const centerBonus = 1 - Math.abs(x - (minX + spanWidth * 0.5)) / (spanWidth * 0.3);
      const score = balance * 3 + centerBonus - crossing * 2;
      if (score > bestScore) {
        bestScore = score;
        bestGutterX = x;
      }
    }
  }

  return bestGutterX;
}

/**
 * Organizes a single PDF page geometrically into clean blocks, sections, and figure/table captions.
 */
export function organizePageGeometry(
  rawPage: RawPdfPageGeometry,
  options: GeometricParseOptions
): StructuredPageData {
  const {
    fileHash,
    forceSingleColumn = false,
    stripHeadersFooters = true,
    cleanReadingEnabled = true,
    neighborBands = [],
    customPronunciationMap,
  } = options;

  const nonEmptyItems = rawPage.items.filter((it) => it.str.trim().length > 0);
  const totalVisibleChars = nonEmptyItems.reduce((sum, it) => sum + it.str.trim().length, 0);

  if (nonEmptyItems.length === 0 || totalVisibleChars < 6) {
    return {
      fileHash,
      parserVersion: PARSER_VERSION,
      pageNumber: rawPage.pageNumber,
      forceSingleColumn,
      detectedColumns: 1,
      isScannedEmpty: true,
      strippedHeaderFooterCount: 0,
      blocks: [],
      sections: [],
      captions: [],
      bandFingerprint: { topTexts: [], bottomTexts: [] },
      updatedAt: Date.now(),
    };
  }

  const pageWidth = rawPage.pageWidth || 595;
  const pageHeight = rawPage.pageHeight || 842;
  const bodyFontSize = computeMedian(
    nonEmptyItems.map((i) => i.fontSize),
    11
  );

  // Extract top 9% & bottom 9% band fingerprints for cross-page header/footer detection
  const topBandY = pageHeight * 0.91;
  const bottomBandY = pageHeight * 0.09;

  const preliminaryLines = buildHorizontalLines(nonEmptyItems, bodyFontSize, 'full', 0);
  const topBandLines = preliminaryLines.filter((l) => l.y >= topBandY);
  const bottomBandLines = preliminaryLines.filter((l) => l.y <= bottomBandY);

  const bandFingerprint: PageBandFingerprint = {
    topTexts: topBandLines.map((l) => normalizeBandText(l.rawText)).filter(Boolean),
    bottomTexts: bottomBandLines.map((l) => normalizeBandText(l.rawText)).filter(Boolean),
  };

  const neighborTopSet = new Set(neighborBands.flatMap((b) => b.topTexts));
  const neighborBottomSet = new Set(neighborBands.flatMap((b) => b.bottomTexts));

  let strippedHeaderFooterCount = 0;
  const removedLineYs = new Set<number>();

  if (stripHeadersFooters) {
    for (const line of topBandLines) {
      const norm = normalizeBandText(line.rawText);
      const isShortHeader = line.rawText.length <= 95;
      if (isStandalonePageNumber(line.rawText) || (isShortHeader && neighborTopSet.has(norm))) {
        removedLineYs.add(Math.round(line.y));
        strippedHeaderFooterCount += 1;
      }
    }
    for (const line of bottomBandLines) {
      const norm = normalizeBandText(line.rawText);
      const isShortFooter = line.rawText.length <= 95;
      if (isStandalonePageNumber(line.rawText) || (isShortFooter && neighborBottomSet.has(norm))) {
        removedLineYs.add(Math.round(line.y));
        strippedHeaderFooterCount += 1;
      }
    }
  }

  const filteredItems = nonEmptyItems.filter((it) => {
    if (removedLineYs.size === 0) return true;
    for (const ry of removedLineYs) {
      if (Math.abs(it.y - ry) <= Math.max(3, bodyFontSize * 0.45)) {
        return false;
      }
    }
    return true;
  });

  // Detect 1-col vs 2-col split
  const splitX = detectColumnSplitX(filteredItems, pageWidth, bodyFontSize, forceSingleColumn);
  const detectedColumns: 1 | 2 = splitX !== null ? 2 : 1;

  let orderedLines: GeometricLine[] = [];

  if (splitX === null) {
    orderedLines = buildHorizontalLines(filteredItems, bodyFontSize, 'full', 0);
  } else {
    // Separate full-width spanning lines (e.g., Title / Abstract across the gutter) from left & right columns
    const allPassLines = buildHorizontalLines(filteredItems, bodyFontSize, 'full', 0);
    const fullWidthTop: GeometricLine[] = [];
    const fullWidthBottom: GeometricLine[] = [];
    const leftItems: RawPdfTextItem[] = [];
    const rightItems: RawPdfTextItem[] = [];

    const isLineSplitAcrossColumns = (line: GeometricLine): boolean =>
      line.spans.some((s) => s.x + Math.max(s.width || 0, s.str.length * s.fontSize * 0.45) <= splitX + 4) &&
      line.spans.some((s) => s.x >= splitX - 4) &&
      !line.spans.some(
        (s) =>
          s.x < splitX - 6 &&
          s.x + Math.max(s.width || 0, s.str.length * s.fontSize * 0.45) > splitX + 6
      );

    // Find vertical range of 2-column body (including rows that have spans on both sides of the gutter)
    const splitBodyYs: number[] = [];
    for (const line of allPassLines) {
      const spansAcrossGutter = line.x < splitX - 8 && line.right > splitX + 8;
      if (!spansAcrossGutter || isLineSplitAcrossColumns(line)) {
        splitBodyYs.push(line.y);
      }
    }
    const maxColY = splitBodyYs.length > 0 ? Math.max(...splitBodyYs) : pageHeight;
    const minColY = splitBodyYs.length > 0 ? Math.min(...splitBodyYs) : 0;

    for (const line of allPassLines) {
      const spansAcrossGutter = line.x < splitX - 8 && line.right > splitX + 8;
      const hasSplitColumnSpans = isLineSplitAcrossColumns(line);

      if (spansAcrossGutter && !hasSplitColumnSpans && line.y >= maxColY - bodyFontSize * 0.5) {
        fullWidthTop.push({ ...line, column: 'full' });
      } else if (spansAcrossGutter && !hasSplitColumnSpans && line.y <= minColY + bodyFontSize * 0.5) {
        fullWidthBottom.push({ ...line, column: 'full' });
      } else {
        for (const s of line.spans) {
          const sMid = s.x + Math.max(s.width || 0, s.str.length * s.fontSize * 0.45) / 2;
          if (sMid < splitX) {
            leftItems.push(s);
          } else {
            rightItems.push(s);
          }
        }
      }
    }

    const col0Lines = buildHorizontalLines(leftItems, bodyFontSize, 0, fullWidthTop.length);
    const col1Lines = buildHorizontalLines(
      rightItems,
      bodyFontSize,
      1,
      fullWidthTop.length + col0Lines.length
    );

    orderedLines = [
      ...fullWidthTop,
      ...col0Lines,
      ...col1Lines,
      ...fullWidthBottom.map((l, i) => ({
        ...l,
        lineIndex: fullWidthTop.length + col0Lines.length + col1Lines.length + i,
      })),
    ];
  }

  // Re-index cleanly
  orderedLines = orderedLines.map((line, idx) => ({ ...line, lineIndex: idx }));

  // Calculate typical vertical leading within each column
  const leadings: number[] = [];
  for (let i = 1; i < orderedLines.length; i += 1) {
    const prev = orderedLines[i - 1];
    const curr = orderedLines[i];
    if (prev.column === curr.column && prev.y > curr.y) {
      const dy = prev.y - curr.y;
      if (dy > bodyFontSize * 0.6 && dy < bodyFontSize * 2.5) {
        leadings.push(dy);
      }
    }
  }
  const medianLeading = computeMedian(leadings, bodyFontSize * 1.35);

  // Detect Figure & Table captions contextually
  const candidateLines: CaptionCandidateLine[] = orderedLines.map((line, idx) => {
    const prev = idx > 0 && orderedLines[idx - 1].column === line.column ? orderedLines[idx - 1] : null;
    const next =
      idx + 1 < orderedLines.length && orderedLines[idx + 1].column === line.column
        ? orderedLines[idx + 1]
        : null;
    return {
      lineIndex: line.lineIndex,
      text: line.rawText,
      x: line.x,
      y: line.y,
      width: line.width,
      height: line.height,
      fontSize: line.fontSize,
      isBoldPrefix: line.isBoldPrefix,
      gapAbove: prev ? Math.max(0, prev.y - line.y - line.height) : bodyFontSize,
      gapBelow: next ? Math.max(0, line.y - next.y - next.height) : bodyFontSize,
      prevLineText: prev?.rawText ?? '',
    };
  });

  const { captions, captionLineIndices } = detectCaptionsOnPage({
    pageNumber: rawPage.pageNumber,
    lines: candidateLines,
    bodyFontSize,
    pageWidth,
    pageHeight,
    imageRects: rawPage.imageRects,
  });
  const captionByLine = new Map<number, DetectedFigureCaption>();
  for (const cap of captions) {
    const lineMatch = orderedLines.find(
      (l) => captionLineIndices.has(l.lineIndex) && l.rawText === cap.captionText
    );
    if (lineMatch) {
      captionByLine.set(lineMatch.lineIndex, cap);
    }
  }

  // Group ordered lines into logical blocks (headings, list-items, captions, table-excluded, paragraphs)
  interface DraftBlock {
    type: StructuredBlock['type'];
    column: 0 | 1 | 'full';
    rawText: string;
    displayText: string;
    textWithoutSuperscripts: string;
    bbox: PdfRect;
    sectionKind?: AcademicSectionKind;
    captionId?: string;
    lastLine: GeometricLine;
  }

  const draftBlocks: DraftBlock[] = [];

  for (const line of orderedLines) {
    const lineBbox: PdfRect = {
      x: line.x,
      y: line.y,
      width: line.width,
      height: line.height,
    };

    // 1. Real Figure/Table Caption
    const matchedCaption = captionByLine.get(line.lineIndex);
    if (matchedCaption) {
      draftBlocks.push({
        type: 'caption',
        column: line.column,
        rawText: line.rawText,
        displayText: line.displayText,
        textWithoutSuperscripts: line.textWithoutSuperscripts,
        bbox: lineBbox,
        captionId: matchedCaption.id,
        lastLine: line,
      });
      continue;
    }

    // 2. Tabular cell row (excluded from TTS narration to avoid reading stray table numbers)
    if (line.isTabularRow) {
      const prev = draftBlocks[draftBlocks.length - 1];
      if (prev && prev.type === 'table-excluded' && prev.column === line.column) {
        prev.rawText = `${prev.rawText}\n${line.rawText}`;
        prev.displayText = `${prev.displayText}\n${line.displayText}`;
        prev.bbox = mergeRects(prev.bbox, lineBbox);
        prev.lastLine = line;
      } else {
        draftBlocks.push({
          type: 'table-excluded',
          column: line.column,
          rawText: line.rawText,
          displayText: line.displayText,
          textWithoutSuperscripts: '',
          bbox: lineBbox,
          lastLine: line,
        });
      }
      continue;
    }

    // 3. Structural Heading detection
    const sectionKind = detectAcademicSectionKind(line.rawText);
    const isLargerFont = line.fontSize >= bodyFontSize * 1.16;
    const isShortBoldHeading =
      line.isBoldLine &&
      line.rawText.length <= 92 &&
      !/[.,;]$/.test(line.rawText) &&
      (sectionKind !== null || /^\d+(?:\.\d+)*\.?\s+[A-ZÁÉÍÓÚÂÊÔÃÕÇ]/.test(line.rawText));
    const isHeading =
      (isLargerFont && line.rawText.length <= 120) ||
      isShortBoldHeading ||
      (sectionKind !== null && line.rawText.length <= 72 && !/[.,;]$/.test(line.rawText));

    if (isHeading) {
      const prev = draftBlocks[draftBlocks.length - 1];
      // Merge multi-line title/heading when same column, same large font, tight leading, and no section change
      if (
        prev &&
        prev.type === 'heading' &&
        prev.column === line.column &&
        !sectionKind &&
        Math.abs(prev.lastLine.fontSize - line.fontSize) <= 1.2 &&
        prev.lastLine.y - line.y <= line.fontSize * 1.65 &&
        prev.rawText.length + line.rawText.length <= 150
      ) {
        prev.rawText = joinWrappedLineText(prev.rawText, line.rawText);
        prev.displayText = joinWrappedLineText(prev.displayText, line.displayText);
        prev.textWithoutSuperscripts = joinWrappedLineText(
          prev.textWithoutSuperscripts,
          line.textWithoutSuperscripts
        );
        prev.bbox = mergeRects(prev.bbox, lineBbox);
        prev.lastLine = line;
      } else {
        draftBlocks.push({
          type: 'heading',
          column: line.column,
          rawText: line.rawText,
          displayText: line.displayText,
          textWithoutSuperscripts: line.textWithoutSuperscripts,
          bbox: lineBbox,
          sectionKind: sectionKind ?? undefined,
          lastLine: line,
        });
      }
      continue;
    }

    // 4. List item detection
    if (LIST_ITEM_RE.test(line.rawText)) {
      draftBlocks.push({
        type: 'list-item',
        column: line.column,
        rawText: line.rawText,
        displayText: line.displayText,
        textWithoutSuperscripts: line.textWithoutSuperscripts,
        bbox: lineBbox,
        lastLine: line,
      });
      continue;
    }

    // 5. Continuation into previous caption (wrapped multi-line caption text)
    const prev = draftBlocks[draftBlocks.length - 1];
    if (
      prev &&
      prev.type === 'caption' &&
      prev.column === line.column &&
      prev.lastLine.y - line.y <= medianLeading * 1.35 &&
      line.fontSize <= bodyFontSize * 0.98
    ) {
      prev.rawText = joinWrappedLineText(prev.rawText, line.rawText);
      prev.displayText = joinWrappedLineText(prev.displayText, line.displayText);
      prev.textWithoutSuperscripts = joinWrappedLineText(
        prev.textWithoutSuperscripts,
        line.textWithoutSuperscripts
      );
      prev.bbox = mergeRects(prev.bbox, lineBbox);
      prev.lastLine = line;
      const capObj = captions.find((c) => c.id === prev.captionId);
      if (capObj) {
        capObj.captionText = prev.rawText;
      }
      continue;
    }

    // 6. Paragraph reconstruction & cross-column stitching
    if (prev && (prev.type === 'paragraph' || prev.type === 'list-item')) {
      const sameColumn = prev.column === line.column;
      const verticalGap = prev.lastLine.y - line.y;
      const startsNewIndentedPara =
        sameColumn &&
        line.x - prev.lastLine.x >= bodyFontSize * 0.9 &&
        TERMINAL_PUNCTUATION_RE.test(prev.rawText);
      const isNormalSameColWrap =
        sameColumn &&
        verticalGap > 0 &&
        verticalGap <= medianLeading * 1.48 &&
        !startsNewIndentedPara;

      // Cross-column continuation: end of Column 0 lacks terminal punctuation -> stitch smoothly with first line of Column 1
      const isCrossColumnStitch =
        prev.column === 0 &&
        line.column === 1 &&
        !TERMINAL_PUNCTUATION_RE.test(prev.rawText);

      if (isNormalSameColWrap || isCrossColumnStitch) {
        prev.rawText = joinWrappedLineText(prev.rawText, line.rawText);
        prev.displayText = joinWrappedLineText(prev.displayText, line.displayText);
        prev.textWithoutSuperscripts = joinWrappedLineText(
          prev.textWithoutSuperscripts,
          line.textWithoutSuperscripts
        );
        prev.bbox = mergeRects(prev.bbox, lineBbox);
        prev.lastLine = line;
        if (isCrossColumnStitch) {
          prev.column = 1;
        }
        continue;
      }
    }

    draftBlocks.push({
      type: 'paragraph',
      column: line.column,
      rawText: line.rawText,
      displayText: line.displayText,
      textWithoutSuperscripts: line.textWithoutSuperscripts,
      bbox: lineBbox,
      lastLine: line,
    });
  }

  // Build final StructuredBlock list & DetectedSection list
  const sections: DetectedSection[] = [];
  const blocks: StructuredBlock[] = draftBlocks.map((draft, idx) => {
    const isSpoken = draft.type !== 'table-excluded';
    const speechText = isSpoken
      ? buildCleanSpeechText({
          textWithoutSuperscripts: draft.textWithoutSuperscripts,
          rawText: draft.rawText,
          cleanReadingEnabled,
          customPronunciationMap,
        })
      : '';

    const displayText = cleanReadingEnabled ? draft.displayText : draft.rawText;

    const mentions =
      draft.type === 'paragraph' || draft.type === 'list-item'
        ? findCaptionMentionsInText(draft.rawText, captions, rawPage.pageNumber)
        : undefined;

    if (draft.type === 'heading') {
      const kind = draft.sectionKind ?? detectAcademicSectionKind(draft.rawText) ?? 'other';
      sections.push({
        id: `sec-p${rawPage.pageNumber}-b${idx}`,
        title: draft.rawText,
        kind,
        pageNumber: rawPage.pageNumber,
        blockIndex: idx,
      });
    }

    return {
      id: `p${rawPage.pageNumber}_b${idx}`,
      blockIndex: idx,
      type: draft.type,
      column: draft.column,
      displayText,
      speechText,
      rawText: draft.rawText,
      bbox: draft.bbox,
      sectionKind: draft.sectionKind,
      captionId: draft.captionId,
      mentions: mentions && mentions.length > 0 ? mentions : undefined,
    };
  });

  // Mark if the last spoken paragraph lacks terminal punctuation (candidate for cross-page stitching)
  for (let i = blocks.length - 1; i >= 0; i -= 1) {
    if (blocks[i].type === 'paragraph') {
      if (!TERMINAL_PUNCTUATION_RE.test(blocks[i].rawText)) {
        blocks[i].continuesToNext = true;
      }
      break;
    }
  }

  return {
    fileHash,
    parserVersion: PARSER_VERSION,
    pageNumber: rawPage.pageNumber,
    forceSingleColumn,
    detectedColumns,
    isScannedEmpty: blocks.filter((b) => b.type !== 'table-excluded').length === 0,
    strippedHeaderFooterCount,
    blocks,
    sections,
    captions,
    bandFingerprint,
    updatedAt: Date.now(),
  };
}

/**
 * Stitches a broken paragraph across a page boundary (page N -> page N+1) when the final paragraph
 * of page N does not end in terminal punctuation (`.`, `!`, `?`, `:`, `…`) and the first block of
 * page N+1 is a continuing paragraph (not a heading/caption/list-item).
 *
 * Returns updated clones of both pages so the full sentence is narrated smoothly without a cut!
 */
export function stitchCrossPageParagraph(
  prevPage: StructuredPageData,
  nextPage: StructuredPageData
): { prevPage: StructuredPageData; nextPage: StructuredPageData; stitched: boolean } {
  const prevBlocks = prevPage.blocks.map((b) => ({ ...b }));
  const nextBlocks = nextPage.blocks.map((b) => ({ ...b }));

  let lastParaIdx = -1;
  for (let i = prevBlocks.length - 1; i >= 0; i -= 1) {
    if (prevBlocks[i].type === 'paragraph') {
      lastParaIdx = i;
      break;
    }
  }
  const firstNextIdx = nextBlocks.findIndex((b) => b.type !== 'table-excluded');

  if (lastParaIdx === -1 || firstNextIdx === -1) {
    return { prevPage, nextPage, stitched: false };
  }

  const tail = prevBlocks[lastParaIdx];
  const head = nextBlocks[firstNextIdx];

  if (
    head.type !== 'paragraph' ||
    TERMINAL_PUNCTUATION_RE.test(tail.rawText) ||
    tail.continuedFromPrev === undefined && !tail.continuesToNext
  ) {
    return { prevPage, nextPage, stitched: false };
  }

  // Extract only the completing sentence fragment from the head of page N+1 (up to first terminal punctuation)
  const rawJoined = joinWrappedLineText(tail.rawText, head.rawText);
  const displayJoined = joinWrappedLineText(tail.displayText, head.displayText);
  const speechJoined = joinWrappedLineText(tail.speechText, head.speechText);

  // Pull the entire first paragraph fragment onto page N if short, or up to the first sentence end
  const firstSentenceMatch = head.rawText.match(/^(.+?[.!?…])(?:\s+(.*))?$/s);
  if (firstSentenceMatch && firstSentenceMatch[2]?.trim()) {
    const carryRaw = firstSentenceMatch[1].trim();
    const remainRaw = firstSentenceMatch[2].trim();

    const displayMatch = head.displayText.match(/^(.+?[.!?…])(?:\s+(.*))?$/s);
    const speechMatch = head.speechText.match(/^(.+?[.!?…])(?:\s+(.*))?$/s);

    tail.rawText = joinWrappedLineText(tail.rawText, carryRaw);
    tail.displayText = displayMatch
      ? joinWrappedLineText(tail.displayText, displayMatch[1].trim())
      : joinWrappedLineText(tail.displayText, carryRaw);
    tail.speechText = speechMatch
      ? joinWrappedLineText(tail.speechText, speechMatch[1].trim())
      : joinWrappedLineText(tail.speechText, carryRaw);
    tail.continuesToNext = false;

    head.rawText = remainRaw;
    head.displayText = displayMatch?.[2]?.trim() || remainRaw;
    head.speechText = speechMatch?.[2]?.trim() || remainRaw;
    head.continuedFromPrev = true;
  } else {
    // Whole short head paragraph completes the sentence
    tail.rawText = rawJoined;
    tail.displayText = displayJoined;
    tail.speechText = speechJoined;
    tail.continuesToNext = false;
    nextBlocks.splice(firstNextIdx, 1);
  }

  return {
    prevPage: { ...prevPage, blocks: prevBlocks },
    nextPage: { ...nextPage, blocks: nextBlocks },
    stitched: true,
  };
}

function mergeRects(a: PdfRect, b: PdfRect): PdfRect {
  const minX = Math.min(a.x, b.x);
  const minY = Math.min(a.y, b.y);
  const maxX = Math.max(a.x + a.width, b.x + b.width);
  const maxY = Math.max(a.y + a.height, b.y + b.height);
  return {
    x: minX,
    y: minY,
    width: maxX - minX,
    height: maxY - minY,
  };
}
