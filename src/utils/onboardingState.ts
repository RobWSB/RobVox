export const TUTORIAL_SEEN_STORAGE_KEY = 'robvox_tutorial_seen_v1';
export const PAGE_SWITCHER_TIP_SEEN_STORAGE_KEY = 'robvox_reader_page_tip_seen_v1';

/**
 * Safely interprets persisted boolean flags from storage.
 */
export function parseSeenFlag(raw: string | null | undefined): boolean {
  return raw === '1' || raw === 'true';
}

/**
 * Reads a persisted seen flag from browser storage without throwing in restricted contexts.
 */
export function readSeenFlag(key: string): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return parseSeenFlag(window.localStorage.getItem(key));
  } catch {
    return false;
  }
}

/**
 * Persists a seen flag safely without throwing when storage is unavailable.
 */
export function writeSeenFlag(key: string, seen: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (seen) {
      window.localStorage.setItem(key, '1');
    } else {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore restricted storage environments
  }
}

/**
 * Clamps any user-entered page value (number or numeric string) into [1, totalPages].
 * Falls back to fallbackPage when input is empty or non-numeric.
 */
export function clampPageNumber(
  raw: number | string,
  totalPages: number,
  fallbackPage = 1
): number {
  const safeTotal = Number.isFinite(totalPages) && totalPages >= 1 ? Math.floor(totalPages) : 1;
  const safeFallback = Math.min(safeTotal, Math.max(1, Math.floor(fallbackPage || 1)));

  const parsed =
    typeof raw === 'number' ? raw : Number.parseInt(String(raw).replace(/[^\d-]/g, ''), 10);

  if (!Number.isFinite(parsed)) {
    return safeFallback;
  }
  return Math.min(safeTotal, Math.max(1, Math.floor(parsed)));
}

/**
 * Returns whether previous / next page actions should be enabled.
 */
export function getPageStepAvailability(
  currentPage: number,
  totalPages: number
): { canPrev: boolean; canNext: boolean } {
  const safeTotal = Math.max(1, Math.floor(totalPages || 1));
  const safeCurrent = clampPageNumber(currentPage, safeTotal);
  return {
    canPrev: safeCurrent > 1,
    canNext: safeCurrent < safeTotal,
  };
}

/**
 * Resolves the next tutorial card index clamped to [0, totalSteps - 1].
 */
export function resolveTutorialStep(
  currentStep: number,
  delta: number,
  totalSteps: number
): number {
  const safeTotal = Math.max(1, Math.floor(totalSteps || 1));
  const next = Math.floor(currentStep) + Math.floor(delta);
  return Math.min(safeTotal - 1, Math.max(0, next));
}

/**
 * Evaluates a horizontal touch swipe gesture for carousel cards.
 * Returns +1 to advance (swipe left), -1 to go back (swipe right), or 0 for tap/vertical scroll.
 */
export function evaluateHorizontalSwipe(
  deltaX: number,
  deltaY: number,
  minDistancePx = 45
): -1 | 0 | 1 {
  if (Math.abs(deltaX) < minDistancePx) return 0;
  if (Math.abs(deltaY) > Math.abs(deltaX) * 0.85) return 0;
  return deltaX < 0 ? 1 : -1;
}
