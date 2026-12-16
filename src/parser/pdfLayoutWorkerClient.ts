/**
 * RobVox v2.0 — Geometric PDF Layout Worker Client
 * Dispatches raw PDF page geometry to `pdfLayout.worker.ts` with graceful main-thread fallback.
 */

import { organizePageGeometry } from './geometricLayout';
import type {
  GeometricParseOptions,
  RawPdfPageGeometry,
  StructuredPageData,
} from './types';
import type {
  PdfLayoutWorkerRequest,
  PdfLayoutWorkerResponse,
} from '../workers/pdfLayout.worker';

interface PendingJob {
  resolve: (page: StructuredPageData) => void;
  reject: (err: Error) => void;
}

let workerInstance: Worker | null = null;
let workerFailed = false;
let nextRequestId = 1;
const pendingJobs = new Map<number, PendingJob>();

function getOrCreateWorker(): Worker | null {
  if (workerFailed || typeof window === 'undefined' || typeof Worker === 'undefined') {
    return null;
  }
  if (workerInstance) return workerInstance;

  try {
    const w = new Worker(new URL('../workers/pdfLayout.worker.ts', import.meta.url), {
      type: 'module',
    });
    w.onmessage = (event: MessageEvent<PdfLayoutWorkerResponse>) => {
      const { requestId, ok, page, error } = event.data;
      const job = pendingJobs.get(requestId);
      if (!job) return;
      pendingJobs.delete(requestId);
      if (ok && page) {
        job.resolve(page);
      } else {
        job.reject(new Error(error || 'Falha ao organizar layout da página no worker.'));
      }
    };
    w.onerror = () => {
      workerFailed = true;
      workerInstance?.terminate();
      workerInstance = null;
      for (const [id, job] of pendingJobs.entries()) {
        pendingJobs.delete(id);
        job.reject(new Error('Worker de layout indisponível; usando fallback local.'));
      }
    };
    workerInstance = w;
    return w;
  } catch {
    workerFailed = true;
    return null;
  }
}

/**
 * Organizes a PDF page inside the dedicated Web Worker (with transparent main-thread fallback).
 */
export async function parsePageGeometryInWorker(
  rawPage: RawPdfPageGeometry,
  options: GeometricParseOptions
): Promise<StructuredPageData> {
  const worker = getOrCreateWorker();
  if (!worker) {
    return organizePageGeometry(rawPage, options);
  }

  const requestId = nextRequestId++;
  try {
    return await new Promise<StructuredPageData>((resolve, reject) => {
      pendingJobs.set(requestId, { resolve, reject });
      const payload: PdfLayoutWorkerRequest = { requestId, rawPage, options };
      worker.postMessage(payload);
    });
  } catch {
    // Graceful synchronous fallback if worker crashes
    return organizePageGeometry(rawPage, options);
  }
}

export function disposePdfLayoutWorker(): void {
  if (workerInstance) {
    workerInstance.terminate();
    workerInstance = null;
  }
  pendingJobs.clear();
}
