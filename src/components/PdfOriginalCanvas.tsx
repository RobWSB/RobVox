/**
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 */

import { useCallback, useEffect, useMemo, useRef, useState, type TouchEvent } from 'react';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist/types/src/display/api';
import { Copy, Highlighter, StickyNote } from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';
import { extractPageLinkAnnotations, pdfjsLib } from '../services/pdfEngine';
import type { PdfLinkAnnotation } from '../types/robvox';
import {
  clampSelectionToolbarPosition,
  convertClientRectsToPagePercentages,
  getHighlightNoteBadgeAnchor,
  type PdfAnnotationRecord,
  type PdfHighlightRect,
} from '../utils/pdfHighlights';
import { computePdfFitWidth } from '../utils/responsiveLayout';
import {
  PAGE_PAPER_IVORY_HEX,
  PAGE_PAPER_WHITE_HEX,
  type PagePaperColor,
} from '../utils/pagePaper';

interface PdfOriginalCanvasProps {
  doc: PDFDocumentProxy;
  pageNumber: number;
  zoom: number;
  containerWidth: number;
  layoutRevision?: number;
  pagePaper?: PagePaperColor;
  pageTransitionClass?: string;
  pageTransitionKey?: number;
  annotations?: PdfAnnotationRecord[];
  pulsingAnnotationId?: string | null;
  onZoomChange: (nextZoom: number) => void;
  onSelectLink: (rawUrl: string) => void;
  onCenterTap: () => void;
  onCopySelection?: (text: string) => void;
  onCreateHighlight?: (payload: {
    selectedText: string;
    rects: PdfHighlightRect[];
    openNoteImmediately: boolean;
  }) => void;
  onSelectAnnotation?: (annotation: PdfAnnotationRecord, anchor: { x: number; y: number }) => void;
  onSelectionActiveChange?: (active: boolean) => void;
}

interface PendingPdfSelection {
  text: string;
  rects: PdfHighlightRect[];
  toolbarLeft: number;
  toolbarTop: number;
}

export function PdfOriginalCanvas({
  doc,
  pageNumber,
  zoom,
  containerWidth,
  layoutRevision = 0,
  pagePaper = 'white',
  pageTransitionClass,
  pageTransitionKey = 0,
  annotations = [],
  pulsingAnnotationId = null,
  onZoomChange,
  onSelectLink,
  onCenterTap,
  onCopySelection,
  onCreateHighlight,
  onSelectAnnotation,
  onSelectionActiveChange,
}: PdfOriginalCanvasProps) {
  const { t } = useI18n();
  const stageBoxRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const textLayerRef = useRef<HTMLDivElement | null>(null);

  const [pageSize, setPageSize] = useState<{ width: number; height: number }>({
    width: 600,
    height: 848,
  });
  const [links, setLinks] = useState<PdfLinkAnnotation[]>([]);
  const [rendering, setRendering] = useState(true);
  const [renderError, setRenderError] = useState<string | null>(null);
  const [pendingSelection, setPendingSelection] = useState<PendingPdfSelection | null>(null);

  // Pinch-to-zoom state
  const pinchStartDistanceRef = useRef<number | null>(null);
  const pinchStartZoomRef = useRef<number>(zoom);
  const [pinchPreviewScale, setPinchPreviewScale] = useState(1);

  const pageAnnotations = useMemo(
    () => annotations.filter((a) => a.pageNumber === pageNumber),
    [annotations, pageNumber]
  );

  const clearSelectionMenu = useCallback(() => {
    setPendingSelection(null);
    onSelectionActiveChange?.(false);
  }, [onSelectionActiveChange]);

  // Clear selection toolbar whenever page, zoom, or viewport orientation changes
  useEffect(() => {
    clearSelectionMenu();
  }, [pageNumber, zoom, layoutRevision, clearSelectionMenu]);

  useEffect(() => {
    const el = stageBoxRef.current;
    if (!el || !pageTransitionClass || pageTransitionKey === 0) return;
    el.classList.remove(
      'rv-page-enter-next',
      'rv-page-enter-prev',
      'rv-page-enter-h-next',
      'rv-page-enter-h-prev'
    );
    void el.offsetWidth;
    el.classList.add(pageTransitionClass);
  }, [pageTransitionClass, pageTransitionKey]);

  useEffect(() => {
    let cancelled = false;
    let renderTask: RenderTask | null = null;
    let textLayerInstance: pdfjsLib.TextLayer | null = null;

    async function renderPage() {
      setRendering(true);
      setRenderError(null);

      try {
        const page = await doc.getPage(pageNumber);
        if (cancelled) return;

        const baseViewport = page.getViewport({ scale: 1 });
        const safeWidth = computePdfFitWidth(containerWidth, 24, 260);
        const fitScale = Math.min(1.6, safeWidth / baseViewport.width);
        const finalScale = Math.max(0.4, Math.min(3.5, fitScale * zoom));
        const viewport = page.getViewport({ scale: finalScale });

        setPageSize({
          width: Math.round(viewport.width),
          height: Math.round(viewport.height),
        });

        const canvas = canvasRef.current;
        if (!canvas || cancelled) return;

        const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.round(viewport.width)}px`;
        canvas.style.height = `${Math.round(viewport.height)}px`;

        const transform = dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined;

        renderTask = page.render({
          canvas,
          viewport,
          transform,
          background: PAGE_PAPER_WHITE_HEX,
        });

        await renderTask.promise;
        if (cancelled) return;

        // Sheet-only ivory book-paper tint via multiply composite (restoring source-over immediately;
        // because renderPage always starts from clean #FFFFFF, toggling never double-applies ivory)
        if (pagePaper === 'ivory') {
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.save();
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.globalCompositeOperation = 'multiply';
            ctx.fillStyle = PAGE_PAPER_IVORY_HEX;
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.globalCompositeOperation = 'source-over';
            ctx.restore();
          }
        }

        // Render selectable TextLayer aligned to viewport (gracefully handles image-only PDFs)
        const textContainer = textLayerRef.current;
        if (textContainer) {
          textContainer.replaceChildren();
          textContainer.style.setProperty('--scale-factor', String(viewport.scale));
          try {
            const textContent = await page.getTextContent();
            if (cancelled) return;

            if (textContent.items && textContent.items.length > 0) {
              textLayerInstance = new pdfjsLib.TextLayer({
                textContentSource: textContent,
                container: textContainer,
                viewport,
              });
              await textLayerInstance.render();
            }
          } catch {
            // Image-only or restricted text layer — leave clean without error
          }
        }

        // Extract safe link overlays
        const pageLinks = await extractPageLinkAnnotations(page, viewport);
        if (!cancelled) {
          setLinks(pageLinks);
          setRendering(false);
        }
      } catch (err) {
        if (cancelled) return;
        if (err instanceof Error && err.name === 'RenderingCancelledException') {
          return;
        }
        setRenderError('Não foi possível renderizar esta página do PDF.');
        setRendering(false);
      }
    }

    renderPage();

    return () => {
      cancelled = true;
      if (renderTask) {
        try {
          renderTask.cancel();
        } catch {
          // Ignore cancel errors
        }
      }
      if (textLayerInstance) {
        try {
          textLayerInstance.cancel();
        } catch {
          // Ignore cancel errors
        }
      }
    };
  }, [doc, pageNumber, zoom, containerWidth, layoutRevision, pagePaper]);

  // Observe text selection strictly inside this page's .rv-text-layer
  const evaluateCurrentSelection = useCallback(() => {
    const textEl = textLayerRef.current;
    const stageEl = stageBoxRef.current;
    if (!textEl || !stageEl) {
      clearSelectionMenu();
      return;
    }

    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
      clearSelectionMenu();
      return;
    }

    const rawText = sel.toString().replace(/\s+/g, ' ').trim();
    if (!rawText) {
      clearSelectionMenu();
      return;
    }

    const range = sel.getRangeAt(0);
    const commonNode = range.commonAncestorContainer;
    if (!textEl.contains(commonNode) && !commonNode.contains(textEl)) {
      clearSelectionMenu();
      return;
    }

    const pageBounds = stageEl.getBoundingClientRect();
    if (pageBounds.width <= 0 || pageBounds.height <= 0) {
      clearSelectionMenu();
      return;
    }

    const clientRects = Array.from(range.getClientRects()).map((r) => ({
      left: r.left,
      top: r.top,
      width: r.width,
      height: r.height,
    }));

    const percentageRects = convertClientRectsToPagePercentages(clientRects, {
      left: pageBounds.left,
      top: pageBounds.top,
      width: pageBounds.width,
      height: pageBounds.height,
    });

    if (percentageRects.length === 0) {
      clearSelectionMenu();
      return;
    }

    const bounding = range.getBoundingClientRect();
    const pos = clampSelectionToolbarPosition({
      anchorX: bounding.left + bounding.width / 2,
      anchorY: bounding.top,
      toolbarWidth: 256,
      toolbarHeight: 46,
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
    });

    setPendingSelection({
      text: rawText,
      rects: percentageRects,
      toolbarLeft: pos.left,
      toolbarTop: pos.top,
    });
    onSelectionActiveChange?.(true);
  }, [clearSelectionMenu, onSelectionActiveChange]);

  useEffect(() => {
    let timer: number | null = null;
    const schedule = () => {
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        timer = null;
        evaluateCurrentSelection();
      }, 45);
    };

    document.addEventListener('selectionchange', schedule);
    window.addEventListener('scroll', clearSelectionMenu, true);

    return () => {
      if (timer !== null) window.clearTimeout(timer);
      document.removeEventListener('selectionchange', schedule);
      window.removeEventListener('scroll', clearSelectionMenu, true);
    };
  }, [evaluateCurrentSelection, clearSelectionMenu]);

  const handleActionCopy = () => {
    if (!pendingSelection) return;
    const selectedText = pendingSelection.text;
    window.getSelection()?.removeAllRanges();
    clearSelectionMenu();
    onCopySelection?.(selectedText);
  };

  const handleActionHighlight = (openNoteImmediately: boolean) => {
    if (!pendingSelection) return;
    const payload = {
      selectedText: pendingSelection.text,
      rects: pendingSelection.rects,
      openNoteImmediately,
    };
    window.getSelection()?.removeAllRanges();
    clearSelectionMenu();
    onCreateHighlight?.(payload);
  };

  const getTouchDistance = (touches: React.TouchList): number => {
    const dx = touches[0].clientX - touches[1].clientX;
    const dy = touches[0].clientY - touches[1].clientY;
    return Math.hypot(dx, dy);
  };

  const handleTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2) {
      pinchStartDistanceRef.current = getTouchDistance(e.touches);
      pinchStartZoomRef.current = zoom;
      setPinchPreviewScale(1);
    }
  };

  const handleTouchMove = (e: TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2 && pinchStartDistanceRef.current) {
      const currentDist = getTouchDistance(e.touches);
      const ratio = currentDist / pinchStartDistanceRef.current;
      const clampedRatio = Math.max(0.5, Math.min(2.5, ratio));
      setPinchPreviewScale(clampedRatio);
    }
  };

  const handleTouchEnd = () => {
    if (pinchStartDistanceRef.current !== null) {
      const nextZoom =
        Math.round(
          Math.max(0.6, Math.min(2.5, pinchStartZoomRef.current * pinchPreviewScale)) * 20
        ) / 20;
      pinchStartDistanceRef.current = null;
      setPinchPreviewScale(1);
      if (Math.abs(nextZoom - zoom) >= 0.05) {
        onZoomChange(nextZoom);
      }
    }
  };

  const handleSurfaceClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const selection = window.getSelection();
    if (selection && selection.toString().trim().length > 0) {
      return;
    }
    const target = e.target as HTMLElement;
    if (target.closest('button') || target.closest('a')) {
      return;
    }

    // Hit-test existing light-yellow highlights on this page before toggling Focus Mode
    const stageEl = stageBoxRef.current;
    if (stageEl && pageAnnotations.length > 0 && onSelectAnnotation) {
      const bounds = stageEl.getBoundingClientRect();
      if (bounds.width > 0 && bounds.height > 0) {
        const clickXPct = ((e.clientX - bounds.left) / bounds.width) * 100;
        const clickYPct = ((e.clientY - bounds.top) / bounds.height) * 100;
        const hitPad = 0.7;
        const hit = pageAnnotations.find((ann) =>
          ann.rects.some(
            (r) =>
              clickXPct >= r.x - hitPad &&
              clickXPct <= r.x + r.width + hitPad &&
              clickYPct >= r.y - hitPad &&
              clickYPct <= r.y + r.height + hitPad
          )
        );
        if (hit) {
          e.stopPropagation();
          onSelectAnnotation(hit, { x: e.clientX, y: e.clientY });
          return;
        }
      }
    }

    onCenterTap();
  };

  return (
    <div
      className="flex flex-col items-center justify-start py-4 sm:py-6 px-3 min-h-full"
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onClick={handleSurfaceClick}
    >
      {renderError ? (
        <div
          role="alert"
          className="max-w-md w-full rounded-2xl border border-rv-danger/30 bg-rv-danger-soft px-5 py-4 text-sm text-rv-danger"
        >
          {renderError}
        </div>
      ) : (
        <div
          ref={stageBoxRef}
          data-testid="pdf-page-stage"
          data-page-paper={pagePaper}
          draggable={false}
          onContextMenu={(e) => e.preventDefault()}
          className="relative rounded-sm shadow-lg border border-black/10 overflow-hidden"
          style={{
            width: `${pageSize.width}px`,
            height: `${pageSize.height}px`,
            backgroundColor: pagePaper === 'ivory' ? PAGE_PAPER_IVORY_HEX : PAGE_PAPER_WHITE_HEX,
            transform: pinchPreviewScale !== 1 ? `scale(${pinchPreviewScale})` : undefined,
            transformOrigin: 'top center',
          }}
        >
          <canvas
            ref={canvasRef}
            data-testid="pdf-canvas"
            data-page-paper={pagePaper}
            draggable={false}
            onContextMenu={(e) => e.preventDefault()}
            className="block"
            aria-label={`PDF ${pageNumber}`}
          />

          {/* Soft light-yellow highlights layer (percentage coordinates, mix-blend-multiply preserves dark text) */}
          {pageAnnotations.length > 0 && (
            <div
              aria-hidden="true"
              className="absolute inset-0 z-[1] pointer-events-none"
            >
              {pageAnnotations.map((ann) => {
                const isPulsing = pulsingAnnotationId === ann.id;
                return ann.rects.map((rect, idx) => (
                  <div
                    key={`${ann.id}-${idx}`}
                    data-testid="pdf-highlight-rect"
                    data-annotation-id={ann.id}
                    className={`absolute rounded-[3px] ${
                      isPulsing ? 'rv-pdf-highlight-pulse' : ''
                    }`}
                    style={{
                      left: `${rect.x}%`,
                      top: `${rect.y}%`,
                      width: `${rect.width}%`,
                      height: `${rect.height}%`,
                      backgroundColor: 'rgba(254, 240, 138, 0.38)',
                      mixBlendMode: 'multiply',
                    }}
                  />
                ));
              })}
            </div>
          )}

          {/* Selectable text overlay */}
          <div
            ref={textLayerRef}
            data-testid="pdf-text-layer"
            className="rv-text-layer"
          />

          {/* Safe intercepted PDF links overlay */}
          {links.length > 0 && (
            <div className="absolute inset-0 z-[3] pointer-events-none">
              {links.map((link) => {
                const [left, top, width, height] = link.rect;
                return (
                  <button
                    key={link.id}
                    type="button"
                    aria-label={link.rawUrl}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectLink(link.rawUrl);
                    }}
                    className="pointer-events-auto absolute rounded-xs bg-teal-600/10 hover:bg-teal-600/20 border-b border-teal-700/50 cursor-pointer focus-visible:outline-2"
                    style={{
                      left: `${left}px`,
                      top: `${top}px`,
                      width: `${Math.max(24, width)}px`,
                      height: `${Math.max(20, height)}px`,
                    }}
                  />
                );
              })}
            </div>
          )}

          {/* Discreet clickable top-right note badge on annotated highlights */}
          {pageAnnotations.some((ann) => ann.note.trim().length > 0) && (
            <div className="absolute inset-0 z-[4] pointer-events-none">
              {pageAnnotations.map((ann) => {
                if (ann.note.trim().length === 0) return null;
                const anchor = getHighlightNoteBadgeAnchor(ann.rects);
                if (!anchor) return null;
                return (
                  <button
                    key={`badge-${ann.id}`}
                    type="button"
                    data-testid="pdf-highlight-note-badge"
                    aria-label={t('readerHighlightViewTitle')}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectAnnotation?.(ann, { x: e.clientX, y: e.clientY });
                    }}
                    style={{
                      left: `${anchor.leftPct}%`,
                      top: `${anchor.topPct}%`,
                      transform: 'translate(-40%, -55%)',
                    }}
                    className="pointer-events-auto absolute flex h-5 w-5 items-center justify-center rounded-full bg-[#0F766E] text-white shadow-md ring-2 ring-white/90 hover:scale-110 transition-transform cursor-pointer"
                  >
                    <StickyNote className="w-2.5 h-2.5" />
                  </button>
                );
              })}
            </div>
          )}

          {rendering && (
            <div className="absolute inset-0 z-10 bg-white/70 flex items-center justify-center">
              <span className="text-xs font-medium text-neutral-700 px-3 py-1.5 rounded-lg bg-white border border-neutral-200 shadow-xs">
                {t('readerLoadingPage', { page: pageNumber })}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Sleek 3-action floating toolbar for PDF text selection (Copiar · Grifar · Nota) */}
      {pendingSelection && (
        <div
          data-testid="pdf-selection-toolbar"
          role="toolbar"
          aria-label={t('readerHighlightViewTitle')}
          style={{
            left: `${pendingSelection.toolbarLeft}px`,
            top: `${pendingSelection.toolbarTop}px`,
          }}
          className="fixed z-[80] flex items-center gap-1 rounded-2xl border border-white/15 bg-[#0E1117]/95 backdrop-blur-xl px-1.5 py-1.5 shadow-[0_14px_36px_-8px_rgba(0,0,0,0.65)]"
        >
          <button
            type="button"
            data-testid="pdf-sel-copy"
            onMouseDown={(e) => e.preventDefault()}
            onClick={handleActionCopy}
            className="inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-xl text-xs font-semibold text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5 text-[#38BDF8]" />
            <span>{t('readerSelectionCopy')}</span>
          </button>

          <span className="h-4 w-px bg-white/15" aria-hidden="true" />

          <button
            type="button"
            data-testid="pdf-sel-highlight"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => handleActionHighlight(false)}
            className="inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-xl text-xs font-semibold text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <Highlighter className="w-3.5 h-3.5 text-[#FEF08A]" />
            <span>{t('readerSelectionHighlight')}</span>
          </button>

          <span className="h-4 w-px bg-white/15" aria-hidden="true" />

          <button
            type="button"
            data-testid="pdf-sel-note"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => handleActionHighlight(true)}
            className="inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-xl text-xs font-semibold text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <StickyNote className="w-3.5 h-3.5 text-[#38BDF8]" />
            <span>{t('readerSelectionNote')}</span>
          </button>
        </div>
      )}
    </div>
  );
}
