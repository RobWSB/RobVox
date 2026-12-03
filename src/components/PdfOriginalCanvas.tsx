import { useEffect, useRef, useState, type TouchEvent } from 'react';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist/types/src/display/api';
import { extractPageLinkAnnotations, pdfjsLib } from '../services/pdfEngine';
import type { PdfLinkAnnotation } from '../types/robvox';

interface PdfOriginalCanvasProps {
  doc: PDFDocumentProxy;
  pageNumber: number;
  zoom: number;
  containerWidth: number;
  pageTransitionClass?: string;
  pageTransitionKey?: number;
  onZoomChange: (nextZoom: number) => void;
  onSelectLink: (rawUrl: string) => void;
  onCenterTap: () => void;
}

export function PdfOriginalCanvas({
  doc,
  pageNumber,
  zoom,
  containerWidth,
  pageTransitionClass,
  pageTransitionKey = 0,
  onZoomChange,
  onSelectLink,
  onCenterTap,
}: PdfOriginalCanvasProps) {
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

  // Pinch-to-zoom state
  const pinchStartDistanceRef = useRef<number | null>(null);
  const pinchStartZoomRef = useRef<number>(zoom);
  const [pinchPreviewScale, setPinchPreviewScale] = useState(1);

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
        const safeWidth = Math.max(280, containerWidth - 24);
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
          background: '#FFFFFF',
        });

        await renderTask.promise;
        if (cancelled) return;

        // Render selectable TextLayer aligned to viewport
        const textContainer = textLayerRef.current;
        if (textContainer) {
          textContainer.replaceChildren();
          textContainer.style.setProperty('--scale-factor', String(viewport.scale));
          const textContent = await page.getTextContent();
          if (cancelled) return;

          textLayerInstance = new pdfjsLib.TextLayer({
            textContentSource: textContent,
            container: textContainer,
            viewport,
          });
          await textLayerInstance.render();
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
  }, [doc, pageNumber, zoom, containerWidth]);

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
      const nextZoom = Math.round(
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
    // Do not toggle focus mode if the user is selecting text or clicking a PDF link
    const selection = window.getSelection();
    if (selection && selection.toString().trim().length > 0) {
      return;
    }
    const target = e.target as HTMLElement;
    if (target.closest('button') || target.closest('a')) {
      return;
    }
    onCenterTap();
  };

  return (
    <div
      className="flex flex-col items-center justify-start py-4 sm:py-6 px-3 min-h-full select-text"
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
          className="relative bg-white rounded-sm shadow-lg border border-black/10 overflow-hidden"
          style={{
            width: `${pageSize.width}px`,
            height: `${pageSize.height}px`,
            transform: pinchPreviewScale !== 1 ? `scale(${pinchPreviewScale})` : undefined,
            transformOrigin: 'top center',
          }}
        >
          <canvas
            ref={canvasRef}
            data-testid="pdf-canvas"
            className="block"
            aria-label={`Página ${pageNumber} do PDF`}
          />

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
                    aria-label={`Abrir link externo do PDF: ${link.rawUrl}`}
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

          {rendering && (
            <div className="absolute inset-0 z-10 bg-white/70 flex items-center justify-center">
              <span className="text-xs font-medium text-neutral-700 px-3 py-1.5 rounded-lg bg-white border border-neutral-200 shadow-xs">
                Carregando página {pageNumber}...
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
