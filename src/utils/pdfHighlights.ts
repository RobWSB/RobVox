/**
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 */

export interface PdfHighlightRect {
  x: number; // percentage 0..100 relative to page width
  y: number; // percentage 0..100 relative to page height
  width: number; // percentage 0..100
  height: number; // percentage 0..100
}

export interface PdfAnnotationRecord {
  id: string;
  bookId: string;
  pageNumber: number;
  selectedText: string;
  note: string;
  rects: PdfHighlightRect[];
  createdAt: number;
  updatedAt: number;
}

export interface DomRectLike {
  left: number;
  top: number;
  width: number;
  height: number;
}

function clampPct(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(100, Math.round(val * 1000) / 1000));
}

/**
 * Converts client-space DOMRects of a user text selection into page-relative percentage rectangles
 * (`x%`, `y%`, `width%`, `height%`) so highlights stay perfectly aligned across zoom levels and resizes.
 */
export function convertClientRectsToPagePercentages(
  clientRects: ReadonlyArray<DomRectLike>,
  pageBounds: DomRectLike
): PdfHighlightRect[] {
  if (pageBounds.width <= 0 || pageBounds.height <= 0) return [];

  const raw: PdfHighlightRect[] = [];
  for (const r of clientRects) {
    if (r.width < 1 || r.height < 1) continue;
    const relLeft = ((r.left - pageBounds.left) / pageBounds.width) * 100;
    const relTop = ((r.top - pageBounds.top) / pageBounds.height) * 100;
    const relWidth = (r.width / pageBounds.width) * 100;
    const relHeight = (r.height / pageBounds.height) * 100;

    // Skip rects completely outside page bounds
    if (relLeft + relWidth <= 0 || relTop + relHeight <= 0 || relLeft >= 100 || relTop >= 100) {
      continue;
    }

    const x = clampPct(relLeft);
    const y = clampPct(relTop);
    const maxW = Math.max(0, 100 - x);
    const maxH = Math.max(0, 100 - y);
    const width = Math.min(maxW, clampPct(relWidth));
    const height = Math.min(maxH, clampPct(relHeight));

    if (width >= 0.2 && height >= 0.2) {
      raw.push({ x, y, width, height });
    }
  }

  return mergeSameLineHighlightRects(raw);
}

/**
 * Merges fragmented PDF.js text-span rects sitting on the same visual line into clean continuous bars.
 */
export function mergeSameLineHighlightRects(rects: PdfHighlightRect[]): PdfHighlightRect[] {
  if (rects.length <= 1) return rects;

  const sorted = [...rects].sort((a, b) =>
    Math.abs(a.y - b.y) > 0.6 ? a.y - b.y : a.x - b.x
  );

  const merged: PdfHighlightRect[] = [];
  for (const rect of sorted) {
    const prev = merged[merged.length - 1];
    if (
      prev &&
      Math.abs(prev.y - rect.y) <= Math.max(prev.height, rect.height) * 0.45 &&
      rect.x <= prev.x + prev.width + 1.2
    ) {
      const nextRight = Math.max(prev.x + prev.width, rect.x + rect.width);
      const nextTop = Math.min(prev.y, rect.y);
      const nextBottom = Math.max(prev.y + prev.height, rect.y + rect.height);
      prev.x = clampPct(Math.min(prev.x, rect.x));
      prev.y = clampPct(nextTop);
      prev.width = clampPct(nextRight - prev.x);
      prev.height = clampPct(nextBottom - prev.y);
    } else {
      merged.push({ ...rect });
    }
  }

  return merged;
}

/**
 * Finds the top-right anchor rectangle for placing the tiny discreet note icon on an annotated highlight.
 */
export function getHighlightNoteBadgeAnchor(rects: PdfHighlightRect[]): {
  leftPct: number;
  topPct: number;
} | null {
  if (rects.length === 0) return null;
  const firstLine = rects[0];
  return {
    leftPct: Math.min(98.5, firstLine.x + firstLine.width),
    topPct: Math.max(0.5, firstLine.y),
  };
}

/**
 * Clamps the selection floating action toolbar cleanly within the page or viewport bounds.
 */
export function clampSelectionToolbarPosition(params: {
  anchorX: number;
  anchorY: number;
  toolbarWidth: number;
  toolbarHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  margin?: number;
}): { left: number; top: number } {
  const margin = params.margin ?? 12;
  const desiredLeft = params.anchorX - params.toolbarWidth / 2;
  const maxLeft = Math.max(margin, params.viewportWidth - params.toolbarWidth - margin);
  const left = Math.min(maxLeft, Math.max(margin, Math.round(desiredLeft)));

  const aboveTop = params.anchorY - params.toolbarHeight - 10;
  const belowTop = params.anchorY + 14;
  const maxTop = Math.max(margin, params.viewportHeight - params.toolbarHeight - margin);
  const top =
    aboveTop >= margin + 44
      ? Math.min(maxTop, Math.round(aboveTop))
      : Math.min(maxTop, Math.max(margin, Math.round(belowTop)));

  return { left, top };
}
