/**
 * RobVox v2.0 — Contextual Figure & Table Caption Detector + Prose Mention Matcher
 *
 * Identifies real captions (`Tabela`, `Quadro`, `Figura`, `Gráfico`, `Fig.`, `Tab.`, `Table`, `Figure` + ID)
 * using contextual scoring while rejecting Table of Contents dot-leaders (`.....`) and mid-sentence prose
 * mentions (`"Figura 2 mostra..."`, `"na\nFigura 2"`).
 */

import type {
  DetectedFigureCaption,
  FigureMentionChip,
  NormalizedRect,
  PdfRect,
} from './types';

export interface CaptionCandidateLine {
  lineIndex: number;
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  isBoldPrefix: boolean;
  gapAbove: number;
  gapBelow: number;
  prevLineText: string;
}

const CAPTION_START_RE =
  /^(Tabela|Quadro|Figura|Gr[aá]fico|Fig\.?|Tab\.?|Table|Figure)\s*([0-9]+(?:[.,][0-9]+)?[A-Za-z]?)\s*([—–\-:.])?\s*(.*)$/i;

const PROSE_MENTION_VERB_RE =
  /^(?:mostra|apresenta|ilustra|demonstra|indica|resume|exibe|evidencia|cont[eé]m|descreve|compara|lista|detalha|shows|presents|illustrates|summarizes|displays|depicts|lists)\b/i;

const DANGLING_PREPOSITION_END_RE =
  /\b(?:na|no|nas|nos|da|do|das|dos|pela|pelo|conforme|segundo|ver|veja|vide|como|em|a|o|in|on|of|see|from|the)\s*$/i;

const TOC_DOT_LEADER_RE = /(?:\.{4,}|…{2,}|\s\.\s\.\s\.)/;

function normalizeCaptionKind(prefix: string): 'figure' | 'table' {
  const lower = prefix.toLowerCase();
  if (lower.startsWith('tab') || lower.startsWith('quadro')) {
    return 'table';
  }
  return 'figure';
}

function formatCanonicalLabel(kind: 'figure' | 'table', identifier: string): string {
  return `${kind === 'table' ? 'Tabela' : 'Figura'} ${identifier}`;
}

function clamp01(val: number): number {
  return Math.max(0, Math.min(1, val));
}

/**
 * Computes a normalized (0..1, top-left origin) crop bounding box for the visual table/figure
 * associated with a detected caption.
 */
function computeCaptionCropRect(params: {
  kind: 'figure' | 'table';
  captionBbox: PdfRect;
  pageWidth: number;
  pageHeight: number;
  imageRects?: PdfRect[];
}): NormalizedRect {
  const { kind, captionBbox, pageWidth, pageHeight, imageRects } = params;
  const safeW = Math.max(1, pageWidth);
  const safeH = Math.max(1, pageHeight);

  // Convert PDF bottom-left Y to top-left Y
  const capTop = safeH - (captionBbox.y + captionBbox.height);
  const capBottom = safeH - captionBbox.y;

  // If PDF.js reported an image rect near this caption, enclose both the image and caption cleanly
  if (imageRects && imageRects.length > 0) {
    let bestRect: PdfRect | null = null;
    let bestDist = Infinity;
    for (const img of imageRects) {
      const imgTop = safeH - (img.y + img.height);
      const imgBottom = safeH - img.y;
      const dist = Math.min(Math.abs(imgBottom - capTop), Math.abs(capBottom - imgTop));
      if (dist < bestDist && dist < safeH * 0.28) {
        bestDist = dist;
        bestRect = img;
      }
    }
    if (bestRect) {
      const imgTop = safeH - (bestRect.y + bestRect.height);
      const imgBottom = safeH - bestRect.y;
      const padX = safeW * 0.025;
      const padY = safeH * 0.015;
      const left = clamp01((Math.min(bestRect.x, captionBbox.x) - padX) / safeW);
      const right = clamp01(
        (Math.max(bestRect.x + bestRect.width, captionBbox.x + captionBbox.width) + padX) / safeW
      );
      const top = clamp01((Math.min(imgTop, capTop) - padY) / safeH);
      const bottom = clamp01((Math.max(imgBottom, capBottom) + padY) / safeH);
      return {
        left,
        top,
        width: Math.max(0.25, right - left),
        height: Math.max(0.18, bottom - top),
      };
    }
  }

  // Academic convention: Table captions sit ABOVE the table; Figure captions usually sit BELOW the figure
  const topNorm =
    kind === 'table'
      ? clamp01((capTop - safeH * 0.02) / safeH)
      : clamp01((capTop - safeH * 0.34) / safeH);
  const bottomNorm =
    kind === 'table'
      ? clamp01((capBottom + safeH * 0.34) / safeH)
      : clamp01((capBottom + safeH * 0.05) / safeH);

  return {
    left: 0.04,
    top: topNorm,
    width: 0.92,
    height: Math.max(0.2, bottomNorm - topNorm),
  };
}

/**
 * Scores candidate lines on a page and returns high-confidence Figure / Table captions
 * along with the set of line indices that belong to real captions.
 */
export function detectCaptionsOnPage(params: {
  pageNumber: number;
  lines: CaptionCandidateLine[];
  bodyFontSize: number;
  pageWidth: number;
  pageHeight: number;
  imageRects?: PdfRect[];
}): {
  captions: DetectedFigureCaption[];
  captionLineIndices: Set<number>;
} {
  const { pageNumber, lines, bodyFontSize, pageWidth, pageHeight, imageRects } = params;
  const captions: DetectedFigureCaption[] = [];
  const captionLineIndices = new Set<number>();

  for (const line of lines) {
    const trimmed = line.text.trim();
    if (trimmed.length < 6) continue;

    // 1. Hard reject Table of Contents dot-leaders (`Figura 1 ....... 12`)
    if (TOC_DOT_LEADER_RE.test(trimmed)) continue;

    const match = trimmed.match(CAPTION_START_RE);
    if (!match) continue;

    const [, prefixRaw, identifier, delimiter, restRaw] = match;
    const rest = (restRaw ?? '').trim();

    // 2. Hard reject mid-sentence mentions like "Figura 2 mostra..." or wrapped "na\nFigura 2"
    if (!delimiter && PROSE_MENTION_VERB_RE.test(rest)) continue;
    if (DANGLING_PREPOSITION_END_RE.test(line.prevLineText.trim())) continue;
    // Reject trailing bare page number TOC style without delimiter: "Figura 1 Fluxograma 14"
    if (!delimiter && /\s\d{1,3}$/.test(rest) && rest.length < 48) continue;

    // 3. Contextual confidence scoring
    let score = 1; // Starts at line start
    if (delimiter) score += 2.5;
    if (line.isBoldPrefix) score += 1.5;
    if (line.fontSize <= bodyFontSize * 0.94) score += 1.0;
    if (line.gapAbove >= bodyFontSize * 0.55 || line.gapBelow >= bodyFontSize * 0.55) score += 1.0;
    if (rest.length >= 6) score += 0.5;

    // Check proximity to an extracted image box
    if (imageRects && imageRects.length > 0) {
      const capTop = pageHeight - (line.y + line.height);
      const capBottom = pageHeight - line.y;
      const nearImage = imageRects.some((img) => {
        const imgTop = pageHeight - (img.y + img.height);
        const imgBottom = pageHeight - img.y;
        return Math.min(Math.abs(imgBottom - capTop), Math.abs(capBottom - imgTop)) < pageHeight * 0.22;
      });
      if (nearImage) score += 2.0;
    }

    if (score < 3.5) continue;

    const kind = normalizeCaptionKind(prefixRaw);
    const label = formatCanonicalLabel(kind, identifier);
    const id = `p${pageNumber}_${kind}_${identifier.replace(/[^a-zA-Z0-9]/g, '')}`;
    const captionBbox: PdfRect = {
      x: line.x,
      y: line.y,
      width: line.width,
      height: line.height,
    };

    captionLineIndices.add(line.lineIndex);
    captions.push({
      id,
      kind,
      label,
      identifier,
      captionText: trimmed,
      pageNumber,
      captionBbox,
      cropRect: computeCaptionCropRect({
        kind,
        captionBbox,
        pageWidth,
        pageHeight,
        imageRects,
      }),
      confidence: Math.min(1, Math.round((score / 7.5) * 100) / 100),
    });
  }

  return { captions, captionLineIndices };
}

const PROSE_MENTION_RE =
  /\b(Tabela|Quadro|Figura|Gr[aá]fico|Fig\.?|Tab\.?|Table|Figure)\s*([0-9]+(?:[.,][0-9]+)?[A-Za-z]?)\b/gi;

/**
 * Finds prose references to figures/tables (e.g. "como ilustrado na Figura 1" or "ver Tabela 2")
 * and maps them to discreet interactive chips pointing to the matching caption page.
 */
export function findCaptionMentionsInText(
  text: string,
  knownCaptions: DetectedFigureCaption[],
  fallbackPageNumber: number
): FigureMentionChip[] {
  if (!text) return [];
  const chips: FigureMentionChip[] = [];
  const seenKeys = new Set<string>();

  const captionByKey = new Map<string, DetectedFigureCaption>();
  for (const cap of knownCaptions) {
    captionByKey.set(`${cap.kind}:${cap.identifier.toLowerCase()}`, cap);
  }

  let match: RegExpExecArray | null;
  PROSE_MENTION_RE.lastIndex = 0;
  while ((match = PROSE_MENTION_RE.exec(text)) !== null) {
    const kind = normalizeCaptionKind(match[1]);
    const identifier = match[2];
    const key = `${kind}:${identifier.toLowerCase()}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);

    const matched = captionByKey.get(key);
    chips.push({
      captionId: matched?.id ?? `p${fallbackPageNumber}_${kind}_${identifier.replace(/[^a-zA-Z0-9]/g, '')}`,
      kind,
      label: matched?.label ?? formatCanonicalLabel(kind, identifier),
      targetPage: matched?.pageNumber ?? fallbackPageNumber,
    });
  }

  return chips;
}
