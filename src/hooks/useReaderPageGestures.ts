import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { ReaderMode } from '../types/robvox';
import {
  evaluateHorizontalPageSwipe,
  evaluateVerticalTouchPull,
  evaluateWheelOverscroll,
  getScrollEdges,
  INITIAL_WHEEL_OVERSCROLL_STATE,
  isInPageTurnCooldown,
  PAGE_TURN_COOLDOWN_MS,
  type PageTurnDirection,
  type ScrollEdges,
  type WheelOverscrollState,
} from '../utils/readerGestures';

export type PageTurnSource = 'vertical-gesture' | 'horizontal-gesture' | 'wheel';

export interface EdgePullIndicatorState {
  direction: PageTurnDirection;
  progress: number;
  ready: boolean;
  source: 'touch' | 'wheel';
}

interface UseReaderPageGesturesOptions {
  stageRef: RefObject<HTMLElement | null>;
  currentPage: number;
  totalPages: number;
  mode: ReaderMode;
  zoom: number;
  disabled?: boolean;
  onTurnPage: (direction: PageTurnDirection, source: PageTurnSource) => void;
}

interface ActiveTouchSession {
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  startEdges: ScrollEdges;
  multiTouchDetected: boolean;
  hadTextSelectionAtStart: boolean;
}

function hasActiveTextSelection(): boolean {
  if (typeof window === 'undefined') return false;
  const sel = window.getSelection();
  return Boolean(sel && sel.toString().trim().length > 0);
}

/**
 * Manages vertical overscroll (touch pull + mouse/touchpad wheel) and horizontal swipe
 * page turning inside the Reader viewport with cooldown protection, pull-to-refresh
 * prevention, text-selection safety, and zoomed PDF panning compatibility.
 */
export function useReaderPageGestures({
  stageRef,
  currentPage,
  totalPages,
  mode,
  zoom,
  disabled = false,
  onTurnPage,
}: UseReaderPageGesturesOptions) {
  const [edgeIndicator, setEdgeIndicator] = useState<EdgePullIndicatorState | null>(null);

  const lastTurnAtRef = useRef<number>(0);
  const suppressTapUntilRef = useRef<number>(0);
  const touchSessionRef = useRef<ActiveTouchSession | null>(null);
  const wheelStateRef = useRef<WheelOverscrollState>(INITIAL_WHEEL_OVERSCROLL_STATE);
  const wheelClearTimerRef = useRef<number | null>(null);

  // Keep latest props in refs so native listeners never detach mid-gesture
  const stateRef = useRef({
    currentPage,
    totalPages,
    mode,
    zoom,
    disabled,
    onTurnPage,
  });
  stateRef.current = { currentPage, totalPages, mode, zoom, disabled, onTurnPage };

  const clearWheelIndicatorTimer = useCallback(() => {
    if (wheelClearTimerRef.current !== null) {
      window.clearTimeout(wheelClearTimerRef.current);
      wheelClearTimerRef.current = null;
    }
  }, []);

  const notifyExternalPageTurn = useCallback(() => {
    lastTurnAtRef.current = Date.now();
    wheelStateRef.current = INITIAL_WHEEL_OVERSCROLL_STATE;
    touchSessionRef.current = null;
    clearWheelIndicatorTimer();
    setEdgeIndicator(null);
  }, [clearWheelIndicatorTimer]);

  const wasRecentGesture = useCallback(() => {
    return Date.now() < suppressTapUntilRef.current;
  }, []);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    const readEdges = (): ScrollEdges =>
      getScrollEdges({
        scrollTop: el.scrollTop,
        scrollHeight: el.scrollHeight,
        clientHeight: el.clientHeight,
        scrollLeft: el.scrollLeft,
        scrollWidth: el.scrollWidth,
        clientWidth: el.clientWidth,
      });

    const fireTurn = (direction: PageTurnDirection, source: PageTurnSource) => {
      const now = Date.now();
      if (isInPageTurnCooldown(now, lastTurnAtRef.current, PAGE_TURN_COOLDOWN_MS)) {
        return;
      }
      lastTurnAtRef.current = now;
      suppressTapUntilRef.current = now + 320;
      wheelStateRef.current = INITIAL_WHEEL_OVERSCROLL_STATE;
      touchSessionRef.current = null;
      clearWheelIndicatorTimer();
      setEdgeIndicator(null);
      stateRef.current.onTurnPage(direction, source);
    };

    const handleTouchStart = (e: TouchEvent) => {
      if (stateRef.current.disabled) return;

      if (e.touches.length !== 1) {
        if (touchSessionRef.current) {
          touchSessionRef.current.multiTouchDetected = true;
        }
        setEdgeIndicator(null);
        return;
      }

      const touch = e.touches[0];
      touchSessionRef.current = {
        startX: touch.clientX,
        startY: touch.clientY,
        lastX: touch.clientX,
        lastY: touch.clientY,
        startEdges: readEdges(),
        multiTouchDetected: false,
        hadTextSelectionAtStart: hasActiveTextSelection(),
      };
    };

    const handleTouchMove = (e: TouchEvent) => {
      const session = touchSessionRef.current;
      if (!session || stateRef.current.disabled) return;

      if (e.touches.length !== 1) {
        session.multiTouchDetected = true;
        setEdgeIndicator(null);
        return;
      }

      if (session.multiTouchDetected || session.hadTextSelectionAtStart) return;

      const touch = e.touches[0];
      session.lastX = touch.clientX;
      session.lastY = touch.clientY;

      const now = Date.now();
      if (isInPageTurnCooldown(now, lastTurnAtRef.current, PAGE_TURN_COOLDOWN_MS)) {
        return;
      }

      const { currentPage: page, totalPages: total } = stateRef.current;
      const canPrev = page > 1;
      const canNext = page < total;

      const deltaX = touch.clientX - session.startX;
      const deltaY = touch.clientY - session.startY;

      const pull = evaluateVerticalTouchPull({
        deltaY,
        deltaX,
        startedAtTop: session.startEdges.atTop,
        startedAtBottom: session.startEdges.atBottom,
        canPrev,
        canNext,
      });

      if (pull.direction) {
        // Prevent native pull-to-refresh when pulling down from the very top edge
        if (pull.direction === 'prev' && e.cancelable) {
          e.preventDefault();
        }
        setEdgeIndicator({
          direction: pull.direction,
          progress: pull.progress,
          ready: pull.readyToTrigger,
          source: 'touch',
        });
      } else {
        setEdgeIndicator((prev) => (prev?.source === 'touch' ? null : prev));
      }
    };

    const handleTouchEnd = () => {
      const session = touchSessionRef.current;
      touchSessionRef.current = null;
      setEdgeIndicator((prev) => (prev?.source === 'touch' ? null : prev));

      if (!session || session.multiTouchDetected || stateRef.current.disabled) return;

      const now = Date.now();
      if (isInPageTurnCooldown(now, lastTurnAtRef.current, PAGE_TURN_COOLDOWN_MS)) {
        return;
      }

      const deltaX = session.lastX - session.startX;
      const deltaY = session.lastY - session.startY;
      const { currentPage: page, totalPages: total, mode: activeMode, zoom: activeZoom } =
        stateRef.current;
      const canPrev = page > 1;
      const canNext = page < total;

      // 1. Check horizontal swipe first when clearly horizontal
      const horizontalDir = evaluateHorizontalPageSwipe({
        deltaX,
        deltaY,
        mode: activeMode,
        zoom: activeZoom,
        startedAtLeft: session.startEdges.atLeft,
        startedAtRight: session.startEdges.atRight,
        hasHorizontalOverflow: session.startEdges.hasHorizontalOverflow,
        hasTextSelection: session.hadTextSelectionAtStart || hasActiveTextSelection(),
        canPrev,
        canNext,
      });

      if (horizontalDir) {
        fireTurn(horizontalDir, 'horizontal-gesture');
        return;
      }

      // 2. Otherwise check vertical overscroll pull threshold (~72px)
      if (!session.hadTextSelectionAtStart) {
        const pull = evaluateVerticalTouchPull({
          deltaY,
          deltaX,
          startedAtTop: session.startEdges.atTop,
          startedAtBottom: session.startEdges.atBottom,
          canPrev,
          canNext,
        });

        if (pull.direction && pull.readyToTrigger) {
          fireTurn(pull.direction, 'vertical-gesture');
        }
      }
    };

    const handleTouchCancel = () => {
      touchSessionRef.current = null;
      setEdgeIndicator((prev) => (prev?.source === 'touch' ? null : prev));
    };

    const handleWheel = (e: WheelEvent) => {
      if (stateRef.current.disabled || e.ctrlKey || e.metaKey) return;

      const now = Date.now();
      const { currentPage: page, totalPages: total } = stateRef.current;
      const evaluation = evaluateWheelOverscroll(wheelStateRef.current, {
        deltaY: e.deltaY,
        deltaX: e.deltaX,
        nowMs: now,
        lastTurnAtMs: lastTurnAtRef.current,
        edges: readEdges(),
        canPrev: page > 1,
        canNext: page < total,
      });

      wheelStateRef.current = evaluation.nextState;

      if (evaluation.trigger) {
        fireTurn(evaluation.trigger, 'wheel');
        return;
      }

      if (evaluation.indicator) {
        setEdgeIndicator({
          direction: evaluation.indicator.direction,
          progress: evaluation.indicator.progress,
          ready: evaluation.indicator.ready,
          source: 'wheel',
        });
        clearWheelIndicatorTimer();
        wheelClearTimerRef.current = window.setTimeout(() => {
          wheelStateRef.current = INITIAL_WHEEL_OVERSCROLL_STATE;
          setEdgeIndicator((prev) => (prev?.source === 'wheel' ? null : prev));
        }, 380);
      } else {
        setEdgeIndicator((prev) => (prev?.source === 'wheel' ? null : prev));
      }
    };

    el.addEventListener('touchstart', handleTouchStart, { passive: true });
    el.addEventListener('touchmove', handleTouchMove, { passive: false });
    el.addEventListener('touchend', handleTouchEnd, { passive: true });
    el.addEventListener('touchcancel', handleTouchCancel, { passive: true });
    el.addEventListener('wheel', handleWheel, { passive: true });

    return () => {
      el.removeEventListener('touchstart', handleTouchStart);
      el.removeEventListener('touchmove', handleTouchMove);
      el.removeEventListener('touchend', handleTouchEnd);
      el.removeEventListener('touchcancel', handleTouchCancel);
      el.removeEventListener('wheel', handleWheel);
      clearWheelIndicatorTimer();
    };
  }, [stageRef, clearWheelIndicatorTimer]);

  return {
    edgeIndicator,
    notifyExternalPageTurn,
    wasRecentGesture,
  };
}
