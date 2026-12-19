/**
 * RobVox v2.0 — On-Demand Visual Figure & Table Viewer Modal
 * Displays WebP/JPEG figure & table crops directly via native URI (`Capacitor.convertFileSrc` / ObjectURL),
 * avoiding Base64 bridge transfers and keeping RAM clean.
 */

import { useState } from 'react';
import { Loader2, X, ZoomIn, ZoomOut, Image as ImageIcon, Table2 } from 'lucide-react';
import type { DetectedFigureCaption } from '../parser/types';
import { sanitizeSafeImageSrc } from '../utils/security';

interface FigureViewerModalProps {
  open: boolean;
  loading: boolean;
  error: string | null;
  caption: DetectedFigureCaption | null;
  imageUri: string | null;
  fromCache: boolean;
  onClose: () => void;
}

export function FigureViewerModal({
  open,
  loading,
  error,
  caption,
  imageUri,
  fromCache,
  onClose,
}: FigureViewerModalProps) {
  const [zoomed, setZoomed] = useState(false);

  if (!open) return null;
  const safeImageUri = sanitizeSafeImageSrc(imageUri);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={caption ? caption.label : 'Visualizador de figura'}
      data-testid="figure-viewer-modal"
      className="fixed inset-0 z-[90] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[88dvh] rounded-3xl bg-[#0E1117] border border-white/12 shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3.5 border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            {caption?.kind === 'table' ? (
              <Table2 className="w-4 h-4 text-[#38BDF8] shrink-0" aria-hidden="true" />
            ) : (
              <ImageIcon className="w-4 h-4 text-[#38BDF8] shrink-0" aria-hidden="true" />
            )}
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-white truncate">
                {caption?.label ?? 'Recorte visual'}
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                Página {caption?.pageNumber ?? '—'}
                {fromCache ? ' · Cache local' : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {safeImageUri && !loading && (
              <button
                type="button"
                onClick={() => setZoomed((z) => !z)}
                aria-label={zoomed ? 'Reduzir zoom' : 'Ampliar imagem'}
                className="min-h-[38px] min-w-[38px] rounded-xl border border-white/12 bg-white/5 hover:bg-white/10 text-slate-200 flex items-center justify-center cursor-pointer"
              >
                {zoomed ? <ZoomOut className="w-4 h-4" /> : <ZoomIn className="w-4 h-4" />}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar visualizador"
              data-testid="figure-viewer-close"
              className="min-h-[38px] min-w-[38px] rounded-xl border border-white/12 bg-white/5 hover:bg-white/10 text-slate-200 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-auto p-4 flex items-center justify-center bg-[#080B10]">
          {loading ? (
            <div className="py-12 flex flex-col items-center gap-3 text-slate-300">
              <Loader2 className="w-6 h-6 text-[#38BDF8] animate-spin" aria-hidden="true" />
              <p className="text-xs font-medium">Recortando imagem da página sob demanda...</p>
            </div>
          ) : error ? (
            <div className="py-8 px-4 text-center space-y-2">
              <p className="text-xs text-rose-400 font-medium">{error}</p>
            </div>
          ) : safeImageUri ? (
            <img
              src={safeImageUri}
              alt={caption?.captionText || caption?.label || 'Figura do PDF'}
              data-testid="figure-viewer-image"
              onClick={() => setZoomed((z) => !z)}
              className={`rounded-xl bg-white shadow-lg transition-transform duration-200 cursor-zoom-in ${
                zoomed ? 'max-w-none w-[150%] cursor-zoom-out' : 'max-w-full max-h-[62dvh] object-contain'
              }`}
            />
          ) : null}
        </div>

        {/* Caption footer */}
        {caption?.captionText && (
          <div className="px-4 py-3 border-t border-white/10 bg-[#0E1117] shrink-0">
            <p className="text-xs text-slate-300 leading-relaxed line-clamp-3">
              {caption.captionText}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
