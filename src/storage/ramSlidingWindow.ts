/**
 * RobVox v2.0 — Layer 1: RAM Sliding Window Manager (Current ± 1 Page)
 *
 * Strictly retains ONLY `[currentPage - 1, currentPage, currentPage + 1]` in RAM.
 * Whenever the active page moves, older pages are immediately discarded and `page.cleanup()`
 * is invoked on evicted PDF.js `PDFPageProxy` handles to release font tables and graphic buffers.
 */

import type { StructuredPageData } from '../parser/types';

export interface CleanablePdfPage {
  cleanup: (resetStats?: boolean) => boolean | void;
}

export interface RamWindowEntry<TPage extends CleanablePdfPage = CleanablePdfPage> {
  pageNumber: number;
  pdfPage?: TPage | null;
  structured?: StructuredPageData | null;
  touchedAt: number;
}

/**
 * Computes the exact set of page numbers allowed in RAM for a given active page.
 */
export function computeSlidingWindowPages(currentPage: number, totalPages: number): number[] {
  const safeTotal = Math.max(1, totalPages);
  const clamped = Math.min(safeTotal, Math.max(1, Math.floor(currentPage)));
  const pages: number[] = [];
  if (clamped - 1 >= 1) pages.push(clamped - 1);
  pages.push(clamped);
  if (clamped + 1 <= safeTotal) pages.push(clamped + 1);
  return pages;
}

export class RamSlidingWindow<TPage extends CleanablePdfPage = CleanablePdfPage> {
  private readonly entries = new Map<number, RamWindowEntry<TPage>>();
  private activePage = 1;
  private totalPages = 1;
  private evictedCleanupCount = 0;

  constructor(totalPages = 1, initialPage = 1) {
    this.totalPages = Math.max(1, totalPages);
    this.activePage = Math.min(this.totalPages, Math.max(1, initialPage));
  }

  public setDocumentBounds(totalPages: number, currentPage = 1): number[] {
    this.totalPages = Math.max(1, totalPages);
    return this.setActivePage(currentPage);
  }

  public getAllowedPages(): number[] {
    return computeSlidingWindowPages(this.activePage, this.totalPages);
  }

  public getActivePage(): number {
    return this.activePage;
  }

  public getEvictedCleanupCount(): number {
    return this.evictedCleanupCount;
  }

  public getEntry(pageNumber: number): RamWindowEntry<TPage> | undefined {
    return this.entries.get(pageNumber);
  }

  public getStructuredPage(pageNumber: number): StructuredPageData | null {
    return this.entries.get(pageNumber)?.structured ?? null;
  }

  public getCachedPageNumbers(): number[] {
    return Array.from(this.entries.keys()).sort((a, b) => a - b);
  }

  public setPdfPage(pageNumber: number, pdfPage: TPage): void {
    const allowed = new Set(this.getAllowedPages());
    if (!allowed.has(pageNumber)) {
      // Outside the current sliding window — immediately release PDF.js buffers
      try {
        pdfPage.cleanup();
        this.evictedCleanupCount += 1;
      } catch {
        // Ignore cleanup errors
      }
      return;
    }

    const existing = this.entries.get(pageNumber);
    if (existing?.pdfPage && existing.pdfPage !== pdfPage) {
      try {
        existing.pdfPage.cleanup();
        this.evictedCleanupCount += 1;
      } catch {
        // Ignore
      }
    }

    this.entries.set(pageNumber, {
      pageNumber,
      pdfPage,
      structured: existing?.structured ?? null,
      touchedAt: Date.now(),
    });
  }

  public setStructuredPage(pageNumber: number, structured: StructuredPageData): void {
    const allowed = new Set(this.getAllowedPages());
    if (!allowed.has(pageNumber)) {
      return;
    }
    const existing = this.entries.get(pageNumber);
    this.entries.set(pageNumber, {
      pageNumber,
      pdfPage: existing?.pdfPage ?? null,
      structured,
      touchedAt: Date.now(),
    });
  }

  /**
   * Moves the sliding window to `nextPage`, discarding all pages outside `[nextPage - 1, nextPage, nextPage + 1]`
   * and calling `page.cleanup()` on every evicted PDF.js page handle.
   * Returns the list of evicted page numbers.
   */
  public setActivePage(nextPage: number): number[] {
    this.activePage = Math.min(this.totalPages, Math.max(1, Math.floor(nextPage)));
    const allowed = new Set(this.getAllowedPages());
    const evicted: number[] = [];

    for (const [pageNum, entry] of this.entries.entries()) {
      if (!allowed.has(pageNum)) {
        if (entry.pdfPage) {
          try {
            entry.pdfPage.cleanup();
            this.evictedCleanupCount += 1;
          } catch {
            // Ignore cleanup errors
          }
        }
        this.entries.delete(pageNum);
        evicted.push(pageNum);
      }
    }

    return evicted;
  }

  /**
   * Clears every entry in RAM and invokes `page.cleanup()` on all retained PDF.js pages.
   */
  public clearAll(): void {
    for (const entry of this.entries.values()) {
      if (entry.pdfPage) {
        try {
          entry.pdfPage.cleanup();
          this.evictedCleanupCount += 1;
        } catch {
          // Ignore cleanup errors
        }
      }
    }
    this.entries.clear();
  }
}
