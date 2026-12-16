/**
 * RobVox v2.0 — Geometric PDF Layout Web Worker
 * Runs single-stage page layout organization, citation filtering, and caption detection off the main thread.
 */

import { organizePageGeometry } from '../parser/geometricLayout';
import type {
  GeometricParseOptions,
  RawPdfPageGeometry,
  StructuredPageData,
} from '../parser/types';

export interface PdfLayoutWorkerRequest {
  requestId: number;
  rawPage: RawPdfPageGeometry;
  options: GeometricParseOptions;
}

export interface PdfLayoutWorkerResponse {
  requestId: number;
  ok: boolean;
  page?: StructuredPageData;
  error?: string;
}

const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<PdfLayoutWorkerRequest>) => void) | null;
  postMessage: (msg: PdfLayoutWorkerResponse) => void;
};

workerScope.onmessage = (event: MessageEvent<PdfLayoutWorkerRequest>) => {
  const { requestId, rawPage, options } = event.data;
  try {
    const page = organizePageGeometry(rawPage, options);
    workerScope.postMessage({ requestId, ok: true, page });
  } catch (err) {
    workerScope.postMessage({
      requestId,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
  }
};
