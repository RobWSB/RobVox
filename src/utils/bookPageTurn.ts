import type { ReaderMode } from '../types/robvox';

export type BookTurnDirection = 'forward' | 'backward';

/** Duration of the CSS 3D book page-turn animation (380ms–450ms sweet spot) */
export const BOOK_TURN_DURATION_MS = 420;

/** Minimum lock window during a 3D book turn to prevent accidental double page skips */
export const BOOK_TURN_LOCK_MS = 440;

/**
 * Resolves the fixed physical book turn direction from page indices:
 * - Advancing (toPage > fromPage): 'forward' (right-to-left leaf flip around left spine)
 * - Going back (toPage < fromPage): 'backward' (left-to-right returning leaf over current page)
 */
export function resolveBookTurnDirection(
  fromPage: number,
  toPage: number
): BookTurnDirection | null {
  if (toPage > fromPage) return 'forward';
  if (toPage < fromPage) return 'backward';
  return null;
}

export interface BookFlipEligibilityInput {
  mode: ReaderMode;
  documentHidden: boolean;
  reducedMotion: boolean;
}

/**
 * Determines whether the 3D CSS book page-turn animation should visually play.
 * Never blocks or delays background/lockscreen narration when document is hidden.
 */
export function shouldUseBookFlipAnimation(input: BookFlipEligibilityInput): boolean {
  if (input.mode !== 'reflow') return false;
  if (input.documentHidden) return false;
  if (input.reducedMotion) return false;
  return true;
}

/**
 * Computes which sentence indices on the NEXT page should be pre-translated
 * in Dubbed Mode as narration nears the end of the current page, ensuring
 * zero-delay continuity across automatic page turns.
 */
export function getCrossPageLookaheadIndices(
  currentSentenceIndex: number,
  currentPageSentenceCount: number,
  nextPageSentenceCount: number,
  lookaheadCount = 3
): number[] {
  if (currentPageSentenceCount <= 0 || nextPageSentenceCount <= 0 || lookaheadCount <= 0) {
    return [];
  }

  const clampedCurrent = Math.max(0, Math.min(currentPageSentenceCount - 1, currentSentenceIndex));
  const remainingInCurrentPage = currentPageSentenceCount - 1 - clampedCurrent;
  const neededFromNextPage = lookaheadCount - remainingInCurrentPage;

  if (neededFromNextPage <= 0) return [];

  const count = Math.min(nextPageSentenceCount, neededFromNextPage);
  const indices: number[] = [];
  for (let i = 0; i < count; i += 1) {
    indices.push(i);
  }
  return indices;
}

export type KeyboardReaderAction =
  | 'next-page'
  | 'prev-page'
  | 'next-sentence'
  | 'prev-sentence'
  | null;

export interface KeyboardReaderInput {
  key: string;
  shiftKey: boolean;
  isPlaying: boolean;
  hasSentences: boolean;
}

/**
 * Resolves consistent keyboard navigation inside the Reader:
 * - ArrowRight / PageDown always turn to the next page (right-to-left book flip in Modo Leitura).
 * - ArrowLeft / PageUp always turn to the previous page (left-to-right book flip in Modo Leitura).
 * - Shift + ArrowRight / ArrowLeft step individual sentences while narrating.
 */
export function resolveKeyboardReaderAction(input: KeyboardReaderInput): KeyboardReaderAction {
  if (input.key === 'ArrowRight') {
    if (input.shiftKey && input.isPlaying && input.hasSentences) {
      return 'next-sentence';
    }
    return 'next-page';
  }
  if (input.key === 'ArrowLeft') {
    if (input.shiftKey && input.isPlaying && input.hasSentences) {
      return 'prev-sentence';
    }
    return 'prev-page';
  }
  if (input.key === 'PageDown') return 'next-page';
  if (input.key === 'PageUp') return 'prev-page';
  return null;
}
