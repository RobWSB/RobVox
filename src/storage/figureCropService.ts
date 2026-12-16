/**
 * RobVox v2.0 — On-Demand Visual Figure & Table Cropper (Persisted to Native Disk Cache)
 *
 * 1. Checks `nativeCacheRepo` (`Directory.Cache/robvox_cache/<fileHash>/figures/p{page}_{id}.webp`) first.
 * 2. On cache miss, renders ONLY the target PDF page onto a temporary off-screen `<canvas>`,
 *    crops the figure/table normalized bounding box, exports compact WebP (JPEG fallback),
 *    writes directly to disk, immediately zeroes canvas buffers (`width = 0; height = 0`) and
 *    calls `page.cleanup()` to keep RAM usage flat.
 * 3. Returns a native URI (`Capacitor.convertFileSrc` / ObjectURL) — never passes heavy Base64 strings.
 */

import type { PDFDocumentProxy } from 'pdfjs-dist/types/src/display/api';
import type { DetectedFigureCaption } from '../parser/types';
import { nativeCacheRepo } from './nativeCacheRepo';

export interface CroppedFigureResult {
  uri: string;
  fromCache: boolean;
  caption: DetectedFigureCaption;
}

function canvasToCompactBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (webpBlob) => {
        if (webpBlob && webpBlob.size > 0) {
          resolve(webpBlob);
          return;
        }
        canvas.toBlob(
          (jpegBlob) => {
            if (jpegBlob && jpegBlob.size > 0) {
              resolve(jpegBlob);
            } else {
              reject(new Error('Não foi possível exportar o recorte visual da página.'));
            }
          },
          'image/jpeg',
          0.86
        );
      },
      'image/webp',
      0.86
    );
  });
}

export async function getOrGenerateFigureCrop(params: {
  pdfDoc: PDFDocumentProxy;
  fileHash: string;
  caption: DetectedFigureCaption;
}): Promise<CroppedFigureResult> {
  const { pdfDoc, fileHash, caption } = params;
  const fileName = `p${caption.pageNumber}_${caption.id}.webp`;

  // 1. Check Layer 3 native disk cache first
  const cachedUri = await nativeCacheRepo.getCachedAssetUri(fileHash, 'figures', fileName);
  if (cachedUri) {
    return {
      uri: cachedUri,
      fromCache: true,
      caption,
    };
  }

  // 2. Render target page off-screen on demand & crop immediately
  const page = await pdfDoc.getPage(caption.pageNumber);
  const fullCanvas = document.createElement('canvas');
  const cropCanvas = document.createElement('canvas');

  try {
    const baseViewport = page.getViewport({ scale: 1 });
    // Target crisp ~1200px width without blowing up mobile RAM
    const scale = Math.min(2.0, Math.max(1.2, 1200 / Math.max(1, baseViewport.width)));
    const viewport = page.getViewport({ scale });

    fullCanvas.width = Math.round(viewport.width);
    fullCanvas.height = Math.round(viewport.height);

    const fullCtx = fullCanvas.getContext('2d');
    if (fullCtx) {
      fullCtx.fillStyle = '#FFFFFF';
      fullCtx.fillRect(0, 0, fullCanvas.width, fullCanvas.height);
    }

    await page.render({
      canvas: fullCanvas,
      viewport,
      background: '#FFFFFF',
    }).promise;

    const sx = Math.max(0, Math.floor(caption.cropRect.left * fullCanvas.width));
    const sy = Math.max(0, Math.floor(caption.cropRect.top * fullCanvas.height));
    const sw = Math.min(
      fullCanvas.width - sx,
      Math.max(120, Math.ceil(caption.cropRect.width * fullCanvas.width))
    );
    const sh = Math.min(
      fullCanvas.height - sy,
      Math.max(120, Math.ceil(caption.cropRect.height * fullCanvas.height))
    );

    cropCanvas.width = sw;
    cropCanvas.height = sh;
    const cropCtx = cropCanvas.getContext('2d');
    if (!cropCtx) {
      throw new Error('Contexto 2D indisponível para recorte.');
    }
    cropCtx.fillStyle = '#FFFFFF';
    cropCtx.fillRect(0, 0, sw, sh);
    cropCtx.drawImage(fullCanvas, sx, sy, sw, sh, 0, 0, sw, sh);

    const blob = await canvasToCompactBlob(cropCanvas);
    const saved = await nativeCacheRepo.writeAssetBlob({
      fileHash,
      category: 'figures',
      fileName,
      blob,
      directory: 'CACHE',
    });

    return {
      uri: saved.uri,
      fromCache: false,
      caption,
    };
  } finally {
    // Release off-screen canvases & PDF.js page resources immediately
    fullCanvas.width = 0;
    fullCanvas.height = 0;
    cropCanvas.width = 0;
    cropCanvas.height = 0;
    try {
      page.cleanup();
    } catch {
      // Ignore cleanup errors
    }
  }
}
