import type { ReaderMode } from '../types/robvox';

export const PAGE_TURN_COOLDOWN_MS = 520;
export const TOUCH_VERTICAL_THRESHOLD_PX = 72;
export const WHEEL_EDGE_THRESHOLD = 140;
export const WHEEL_SINGLE_EVENT_CAP = 90;
export const WHEEL_IDLE_RESET_MS = 320;
export const WHEEL_BOUNDARY_ARM_MS = 140;
export const HORIZONTAL_SWIPE_THRESHOLD_PX = 62;
export const HORIZONTAL_AXIS_DOMINANCE = 1.45;
export const EDGE_EPSILON_PX = 4;

export type PageTurnDirection = 'prev' | 'next';

export interface ScrollMetrics {
  scrollTop: number;
  scrollHeight: number;
  clientHeight: number;
  scrollLeft: number;
  scrollWidth: number;
  clientWidth: number;
}

export interface ScrollEdges {
  atTop: boolean;
  atBottom: boolean;
  atLeft: boolean;
  atRight: boolean;
  hasVerticalOverflow: boolean;
  hasHorizontalOverflow: boolean;
}

/**
 * Computes scroll boundary flags with a small epsilon to absorb fractional DPR rounding.
 */
export function getScrollEdges(metrics: ScrollMetrics, epsilon = EDGE_EPSILON_PX): ScrollEdges {
  const maxScrollTop = Math.max(0, metrics.scrollHeight - metrics.clientHeight);
  const maxScrollLeft = Math.max(0, metrics.scrollWidth - metrics.clientWidth);

  const hasVerticalOverflow = maxScrollTop > epsilon;
  const hasHorizontalOverflow = maxScrollLeft > epsilon;

  const atTop = !hasVerticalOverflow || metrics.scrollTop <= epsilon;
  const atBottom = !hasVerticalOverflow || metrics.scrollTop >= maxScrollTop - epsilon;
  const atLeft = !hasHorizontalOverflow || metrics.scrollLeft <= epsilon;
  const atRight = !hasHorizontalOverflow || metrics.scrollLeft >= maxScrollLeft - epsilon;

  return {
    atTop,
    atBottom,
    atLeft,
    atRight,
    hasVerticalOverflow,
    hasHorizontalOverflow,
  };
}

/**
 * Prevents accidental double page skips right after a page transition.
 */
export function isInPageTurnCooldown(
  nowMs: number,
  lastTurnAtMs: number,
  cooldownMs = PAGE_TURN_COOLDOWN_MS
): boolean {
  if (lastTurnAtMs <= 0) return false;
  return nowMs - lastTurnAtMs < cooldownMs;
}

export interface VerticalTouchPullInput {
  deltaY: number;
  deltaX: number;
  startedAtTop: boolean;
  startedAtBottom: boolean;
  canPrev: boolean;
  canNext: boolean;
  thresholdPx?: number;
}

export interface VerticalTouchPullResult {
  direction: PageTurnDirection | null;
  pullPx: number;
  progress: number;
  readyToTrigger: boolean;
}

/**
 * Evaluates a vertical touch overscroll pull when the user started already resting
 * at the top or bottom limit of the page.
 */
export function evaluateVerticalTouchPull(
  input: VerticalTouchPullInput
): VerticalTouchPullResult {
  const threshold = input.thresholdPx ?? TOUCH_VERTICAL_THRESHOLD_PX;
  const absY = Math.abs(input.deltaY);
  const absX = Math.abs(input.deltaX);

  // Ignore mostly horizontal drags so they don't show a vertical edge pill
  if (absY < 10 || absX > absY * 0.95) {
    return { direction: null, pullPx: 0, progress: 0, readyToTrigger: false };
  }

  // Pulling finger DOWN (deltaY > 0) while already at TOP -> previous page
  if (input.deltaY > 0 && input.startedAtTop && input.canPrev) {
    const progress = Math.min(1, input.deltaY / threshold);
    return {
      direction: 'prev',
      pullPx: input.deltaY,
      progress,
      readyToTrigger: input.deltaY >= threshold,
    };
  }

  // Pulling finger UP (deltaY < 0) while already at BOTTOM -> next page
  if (input.deltaY < 0 && input.startedAtBottom && input.canNext) {
    const pullPx = -input.deltaY;
    const progress = Math.min(1, pullPx / threshold);
    return {
      direction: 'next',
      pullPx,
      progress,
      readyToTrigger: pullPx >= threshold,
    };
  }

  return { direction: null, pullPx: 0, progress: 0, readyToTrigger: false };
}

export interface WheelOverscrollState {
  direction: PageTurnDirection | null;
  accumulated: number;
  lastEventAtMs: number;
  edgeArmedAtMs: number | null;
  armedEdge: PageTurnDirection | null;
}

export const INITIAL_WHEEL_OVERSCROLL_STATE: WheelOverscrollState = {
  direction: null,
  accumulated: 0,
  lastEventAtMs: 0,
  edgeArmedAtMs: null,
  armedEdge: null,
};

export interface WheelOverscrollInput {
  deltaY: number;
  deltaX: number;
  nowMs: number;
  lastTurnAtMs: number;
  edges: ScrollEdges;
  canPrev: boolean;
  canNext: boolean;
  threshold?: number;
  cooldownMs?: number;
}

export interface WheelOverscrollEvaluation {
  nextState: WheelOverscrollState;
  indicator: { direction: PageTurnDirection; progress: number; ready: boolean } | null;
  trigger: PageTurnDirection | null;
}

/**
 * Pure state machine for intentional mouse/touchpad overscroll at page boundaries.
 * Guarantees:
 * - No triggers during post-turn cooldown.
 * - Requires resting at the boundary before a new extra push triggers a turn (prevents fast scroll double-skips).
 * - Clamps single high-delta wheel ticks so one flick never bypasses the intentional threshold.
 */
export function evaluateWheelOverscroll(
  state: WheelOverscrollState,
  input: WheelOverscrollInput
): WheelOverscrollEvaluation {
  const threshold = input.threshold ?? WHEEL_EDGE_THRESHOLD;
  const cooldownMs = input.cooldownMs ?? PAGE_TURN_COOLDOWN_MS;

  if (isInPageTurnCooldown(input.nowMs, input.lastTurnAtMs, cooldownMs)) {
    return {
      nextState: INITIAL_WHEEL_OVERSCROLL_STATE,
      indicator: null,
      trigger: null,
    };
  }

  // Ignore predominantly horizontal wheel gestures (trackpad horizontal pan)
  if (Math.abs(input.deltaY) < 2 || Math.abs(input.deltaX) > Math.abs(input.deltaY) * 1.1) {
    return { nextState: state, indicator: null, trigger: null };
  }

  const desiredDir: PageTurnDirection = input.deltaY > 0 ? 'next' : 'prev';
  const atDesiredEdge = desiredDir === 'next' ? input.edges.atBottom : input.edges.atTop;
  const canMove = desiredDir === 'next' ? input.canNext : input.canPrev;

  if (!atDesiredEdge || !canMove) {
    return {
      nextState: INITIAL_WHEEL_OVERSCROLL_STATE,
      indicator: null,
      trigger: null,
    };
  }

  // If the page fits completely in the viewport (no vertical scroll), the user is already at the boundary.
  // If the page DOES scroll vertically, arm the edge first and require a brief pause or separate push
  // before accumulating overscroll so inertia from scrolling to the bottom never jumps pages accidentally.
  const needsBoundaryArm = input.edges.hasVerticalOverflow;
  let edgeArmedAtMs = state.armedEdge === desiredDir ? state.edgeArmedAtMs : null;

  if (needsBoundaryArm) {
    if (edgeArmedAtMs === null) {
      return {
        nextState: {
          direction: null,
          accumulated: 0,
          lastEventAtMs: input.nowMs,
          edgeArmedAtMs: input.nowMs,
          armedEdge: desiredDir,
        },
        indicator: null,
        trigger: null,
      };
    }

    if (input.nowMs - edgeArmedAtMs < WHEEL_BOUNDARY_ARM_MS) {
      return {
        nextState: {
          ...state,
          lastEventAtMs: input.nowMs,
        },
        indicator: null,
        trigger: null,
      };
    }
  } else {
    edgeArmedAtMs = edgeArmedAtMs ?? input.nowMs;
  }

  // Reset accumulator if user paused scrolling or reversed direction
  const isStale = state.lastEventAtMs > 0 && input.nowMs - state.lastEventAtMs > WHEEL_IDLE_RESET_MS;
  const baseAccumulated =
    !isStale && state.direction === desiredDir ? state.accumulated : 0;

  const step = Math.min(WHEEL_SINGLE_EVENT_CAP, Math.abs(input.deltaY));
  const nextAccumulated = baseAccumulated + step;
  const progress = Math.min(1, nextAccumulated / threshold);

  if (nextAccumulated >= threshold) {
    return {
      nextState: INITIAL_WHEEL_OVERSCROLL_STATE,
      indicator: { direction: desiredDir, progress: 1, ready: true },
      trigger: desiredDir,
    };
  }

  return {
    nextState: {
      direction: desiredDir,
      accumulated: nextAccumulated,
      lastEventAtMs: input.nowMs,
      edgeArmedAtMs,
      armedEdge: desiredDir,
    },
    indicator: {
      direction: desiredDir,
      progress,
      ready: false,
    },
    trigger: null,
  };
}

export interface HorizontalPageSwipeInput {
  deltaX: number;
  deltaY: number;
  mode: ReaderMode;
  zoom: number;
  startedAtLeft: boolean;
  startedAtRight: boolean;
  hasHorizontalOverflow: boolean;
  hasTextSelection: boolean;
  canPrev: boolean;
  canNext: boolean;
  thresholdPx?: number;
}

/**
 * Evaluates a horizontal touch swipe for page turning:
 * - Right-to-left (deltaX < 0) -> 'next'
 * - Left-to-right (deltaX > 0) -> 'prev'
 * - Requires clear X-axis dominance over Y-axis and >= 62px distance.
 * - Never triggers when user is selecting text.
 * - In zoomed PDF Original mode (zoom > 100% with horizontal overflow), permits normal panning
 *   and only triggers a page turn when the gesture started already resting at the corresponding side edge.
 */
export function evaluateHorizontalPageSwipe(
  input: HorizontalPageSwipeInput
): PageTurnDirection | null {
  if (input.hasTextSelection) return null;

  const threshold = input.thresholdPx ?? HORIZONTAL_SWIPE_THRESHOLD_PX;
  const absX = Math.abs(input.deltaX);
  const absY = Math.abs(input.deltaY);

  if (absX < threshold) return null;
  if (absX <= absY * HORIZONTAL_AXIS_DOMINANCE) return null;

  const direction: PageTurnDirection = input.deltaX < 0 ? 'next' : 'prev';

  if (direction === 'next' && !input.canNext) return null;
  if (direction === 'prev' && !input.canPrev) return null;

  const isZoomedPdf =
    input.mode === 'original' && input.zoom > 1.01 && input.hasHorizontalOverflow;

  if (isZoomedPdf) {
    if (direction === 'next' && !input.startedAtRight) return null;
    if (direction === 'prev' && !input.startedAtLeft) return null;
  }

  return direction;
}
