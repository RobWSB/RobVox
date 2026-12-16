import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type {
  DocumentInitParameters,
  PDFDocumentProxy,
  PDFPageProxy,
  TextItem,
} from 'pdfjs-dist/types/src/display/api';
import type { PdfLinkAnnotation } from '../types/robvox';
import {
  isImageOnlyDocument,
  type RawPageLines,
  type RawTextLine,
} from '../utils/textReflow';
import type {
  RawPdfPageGeometry,
  RawPdfTextItem,
} from '../parser/types';

// Configure matching local worker bundled by Vite (zero external CDN calls)
pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

type SecureDocumentInitParameters = DocumentInitParameters & {
  isEvalSupported: false;
};

export interface LoadedPdfHandle {
  doc: PDFDocumentProxy;
  destroy: () => Promise<void>;
}

/**
 * Loads a PDF binary safely with eval explicitly disabled and XFA disabled.
 */
export async function loadPdfDocument(data: ArrayBuffer | Uint8Array): Promise<LoadedPdfHandle> {
  const bytes = data instanceof Uint8Array ? new Uint8Array(data) : new Uint8Array(data.slice(0));
  const params: SecureDocumentInitParameters = {
    data: bytes,
    isEvalSupported: false,
    enableXfa: false,
    disableWorkerRendering: true,
    useSystemFonts: true,
  };
  const loadingTask = pdfjsLib.getDocument(params);
  const doc = await loadingTask.promise;
  return {
    doc,
    destroy: async () => {
      try {
        await doc.cleanup();
      } catch {
        // Ignore cleanup errors during teardown
      }
      await loadingTask.destroy();
    },
  };
}

/**
 * Renders the first page of a PDF to a compact JPEG data URL for the local shelf cover.
 */
export async function renderCoverDataUrl(doc: PDFDocumentProxy): Promise<string | null> {
  try {
    const page = await doc.getPage(1);
    const baseViewport = page.getViewport({ scale: 1 });
    const targetWidth = 340;
    const scale = Math.min(1.5, Math.max(0.4, targetWidth / baseViewport.width));
    const viewport = page.getViewport({ scale });

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);

    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }

    const renderTask = page.render({
      canvas,
      viewport,
      background: '#FFFFFF',
    });
    await renderTask.promise;

    const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    page.cleanup();
    canvas.width = 0;
    canvas.height = 0;
    return dataUrl;
  } catch {
    return null;
  }
}

function isTextItem(item: unknown): item is TextItem {
  return (
    typeof item === 'object' &&
    item !== null &&
    'str' in item &&
    typeof (item as TextItem).str === 'string' &&
    'transform' in item
  );
}

/**
 * Extracts visually ordered text lines (top-to-bottom, left-to-right) from a PDF page.
 */
export async function extractRawLinesFromPage(
  page: PDFPageProxy,
  pageNumber: number
): Promise<RawPageLines> {
  const textContent = await page.getTextContent();
  interface Span {
    str: string;
    x: number;
    y: number;
    fontSize: number;
    width: number;
    hasEOL: boolean;
  }

  const spans: Span[] = [];
  for (const rawItem of textContent.items) {
    if (!isTextItem(rawItem)) continue;
    const str = rawItem.str;
    if (!str && !rawItem.hasEOL) continue;
    const t = rawItem.transform;
    const fontSize = Math.max(6, Math.round((Math.hypot(t[0], t[1]) || Math.abs(t[3]) || 12) * 10) / 10);
    spans.push({
      str,
      x: t[4],
      y: t[5],
      fontSize,
      width: rawItem.width ?? 0,
      hasEOL: Boolean(rawItem.hasEOL),
    });
  }

  if (spans.length === 0) {
    return { pageNumber, lines: [] };
  }

  // Group spans onto horizontal lines using Y proximity threshold
  interface LineBucket {
    y: number;
    fontSizeSum: number;
    count: number;
    spans: Span[];
  }

  const buckets: LineBucket[] = [];

  for (const span of spans) {
    if (!span.str.trim()) continue;
    const tolerance = Math.max(2.5, span.fontSize * 0.45);
    let target = buckets.find((b) => Math.abs(b.y - span.y) <= tolerance);
    if (!target) {
      target = { y: span.y, fontSizeSum: 0, count: 0, spans: [] };
      buckets.push(target);
    }
    target.spans.push(span);
    target.fontSizeSum += span.fontSize;
    target.count += 1;
  }

  // Sort buckets top-to-bottom (higher PDF Y comes first)
  buckets.sort((a, b) => b.y - a.y);

  const lines: RawTextLine[] = buckets.map((bucket) => {
    bucket.spans.sort((a, b) => a.x - b.x);
    let lineText = '';
    let prevEndX: number | null = null;
    for (const s of bucket.spans) {
      if (prevEndX !== null) {
        const gap = s.x - prevEndX;
        const needsSpace = gap > s.fontSize * 0.18 && !lineText.endsWith(' ') && !s.str.startsWith(' ');
        if (needsSpace) {
          lineText += ' ';
        }
      }
      lineText += s.str;
      prevEndX = s.x + Math.max(s.width, s.str.length * s.fontSize * 0.45);
    }
    const minX = bucket.spans[0]?.x ?? 0;
    const avgFontSize = bucket.count > 0 ? bucket.fontSizeSum / bucket.count : 12;

    return {
      text: lineText.replace(/\s+/g, ' ').trim(),
      x: minX,
      y: bucket.y,
      fontSize: avgFontSize,
    };
  });

  return {
    pageNumber,
    lines: lines.filter((l) => l.text.length > 0),
  };
}

/**
 * Inspects a PDF binary during import: gets total pages, cover image, and checks for text layer.
 */
export async function inspectPdfForImport(buffer: ArrayBuffer): Promise<{
  totalPages: number;
  coverDataUrl: string | null;
  hasTextLayer: boolean;
}> {
  const handle = await loadPdfDocument(buffer);
  try {
    const totalPages = handle.doc.numPages;
    const coverDataUrl = await renderCoverDataUrl(handle.doc);

    const sampleCount = Math.min(totalPages, 5);
    const sampledPages: RawPageLines[] = [];
    for (let p = 1; p <= sampleCount; p += 1) {
      const page = await handle.doc.getPage(p);
      sampledPages.push(await extractRawLinesFromPage(page, p));
      page.cleanup();
    }

    const imageOnly = isImageOnlyDocument(sampledPages);
    return {
      totalPages,
      coverDataUrl,
      hasTextLayer: !imageOnly,
    };
  } finally {
    await handle.destroy();
  }
}

/**
 * Extracts single-page raw text items with full geometry (`x`, `y`, `width`, `height`, `fontSize`, `fontName`, `isBold`)
 * for the v2.0 single-stage geometric Web Worker parser — never loads or scans the entire PDF upfront.
 */
export async function extractRawPageGeometry(
  page: PDFPageProxy,
  pageNumber: number
): Promise<RawPdfPageGeometry> {
  const viewport = page.getViewport({ scale: 1 });
  const textContent = await page.getTextContent();
  const styles = (textContent.styles ?? {}) as Record<
    string,
    { fontFamily?: string; ascent?: number; descent?: number }
  >;

  const items: RawPdfTextItem[] = [];
  for (const rawItem of textContent.items) {
    if (!isTextItem(rawItem)) continue;
    if (!rawItem.str && !rawItem.hasEOL) continue;

    const t = rawItem.transform;
    const fontSize = Math.max(
      5,
      Math.round((Math.hypot(t[0], t[1]) || Math.abs(t[3]) || 12) * 10) / 10
    );
    const fontName = rawItem.fontName ?? '';
    const styleFamily = styles[fontName]?.fontFamily ?? '';
    const isBold = /bold|black|heavy|semibold|demi/i.test(`${fontName} ${styleFamily}`);

    items.push({
      str: rawItem.str,
      x: t[4],
      y: t[5],
      width: rawItem.width ?? 0,
      height: rawItem.height || fontSize,
      fontSize,
      fontName,
      isBold,
      hasEOL: Boolean(rawItem.hasEOL),
    });
  }

  return {
    pageNumber,
    pageWidth: viewport.width || 595,
    pageHeight: viewport.height || 842,
    items,
  };
}

/**
 * Extracts raw lines from all pages of an open PDFDocumentProxy for legacy callers.
 */
export async function extractAllPagesRawLines(doc: PDFDocumentProxy): Promise<RawPageLines[]> {
  const pages: RawPageLines[] = [];
  for (let p = 1; p <= doc.numPages; p += 1) {
    const page = await doc.getPage(p);
    pages.push(await extractRawLinesFromPage(page, p));
    page.cleanup();
  }
  return pages;
}

/**
 * Extracts external link annotations positioned in viewport coordinates for safe click interception.
 */
export async function extractPageLinkAnnotations(
  page: PDFPageProxy,
  viewport: pdfjsLib.PageViewport
): Promise<PdfLinkAnnotation[]> {
  const annotations = await page.getAnnotations({ intent: 'display' });
  const links: PdfLinkAnnotation[] = [];

  for (let idx = 0; idx < annotations.length; idx += 1) {
    const ann = annotations[idx] as {
      subtype?: string;
      url?: string;
      unsafeUrl?: string;
      rect?: number[];
      id?: string;
    };
    if (ann.subtype !== 'Link') continue;
    const rawUrl = ann.url || ann.unsafeUrl;
    if (!rawUrl || !Array.isArray(ann.rect) || ann.rect.length < 4) continue;

    const p1 = viewport.convertToViewportPoint(ann.rect[0], ann.rect[1]);
    const p2 = viewport.convertToViewportPoint(ann.rect[2], ann.rect[3]);
    const left = Math.min(Number(p1[0]), Number(p2[0]));
    const top = Math.min(Number(p1[1]), Number(p2[1]));
    const right = Math.max(Number(p1[0]), Number(p2[0]));
    const bottom = Math.max(Number(p1[1]), Number(p2[1]));

    links.push({
      id: ann.id || `link-${idx}`,
      rawUrl,
      rect: [left, top, right - left, bottom - top],
    });
  }

  return links;
}

export { pdfjsLib };
