import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateHorizontalPageSwipe,
  evaluateVerticalTouchPull,
  evaluateWheelOverscroll,
  getScrollEdges,
  INITIAL_WHEEL_OVERSCROLL_STATE,
  isInPageTurnCooldown,
  PAGE_TURN_COOLDOWN_MS,
  WHEEL_BOUNDARY_ARM_MS,
} from './readerGestures';

test('getScrollEdges accurately detects top/bottom/left/right with sub-pixel tolerance', () => {
  const atTop = getScrollEdges({
    scrollTop: 2,
    scrollHeight: 1600,
    clientHeight: 800,
    scrollLeft: 0,
    scrollWidth: 600,
    clientWidth: 600,
  });
  assert.equal(atTop.atTop, true);
  assert.equal(atTop.atBottom, false);
  assert.equal(atTop.hasVerticalOverflow, true);
  assert.equal(atTop.hasHorizontalOverflow, false);

  const atBottom = getScrollEdges({
    scrollTop: 797,
    scrollHeight: 1600,
    clientHeight: 800,
    scrollLeft: 0,
    scrollWidth: 600,
    clientWidth: 600,
  });
  assert.equal(atBottom.atTop, false);
  assert.equal(atBottom.atBottom, true);

  const shortPage = getScrollEdges({
    scrollTop: 0,
    scrollHeight: 600,
    clientHeight: 800,
    scrollLeft: 0,
    scrollWidth: 600,
    clientWidth: 600,
  });
  assert.equal(shortPage.atTop, true);
  assert.equal(shortPage.atBottom, true);
  assert.equal(shortPage.hasVerticalOverflow, false);
});

test('isInPageTurnCooldown enforces 520ms double-skip protection', () => {
  assert.equal(isInPageTurnCooldown(1000, 0), false);
  assert.equal(isInPageTurnCooldown(1300, 1000), true);
  assert.equal(isInPageTurnCooldown(1000 + PAGE_TURN_COOLDOWN_MS - 1, 1000), true);
  assert.equal(isInPageTurnCooldown(1000 + PAGE_TURN_COOLDOWN_MS, 1000), false);
});

test('evaluateVerticalTouchPull triggers next/prev only when gesture started at boundary and exceeds ~72px', () => {
  // Started at bottom, pulling up 80px -> ready for next
  const nextReady = evaluateVerticalTouchPull({
    deltaY: -80,
    deltaX: 5,
    startedAtTop: false,
    startedAtBottom: true,
    canPrev: true,
    canNext: true,
  });
  assert.equal(nextReady.direction, 'next');
  assert.equal(nextReady.readyToTrigger, true);

  // Started mid-page (not at bottom), pulling up 120px -> blocked (no accidental turn while scrolling!)
  const midPage = evaluateVerticalTouchPull({
    deltaY: -120,
    deltaX: 0,
    startedAtTop: false,
    startedAtBottom: false,
    canPrev: true,
    canNext: true,
  });
  assert.equal(midPage.direction, null);
  assert.equal(midPage.readyToTrigger, false);

  // Started at top, pulling down 40px -> shows partial indicator, not ready yet
  const prevPartial = evaluateVerticalTouchPull({
    deltaY: 40,
    deltaX: 4,
    startedAtTop: true,
    startedAtBottom: false,
    canPrev: true,
    canNext: true,
  });
  assert.equal(prevPartial.direction, 'prev');
  assert.equal(prevPartial.readyToTrigger, false);
  assert.ok(prevPartial.progress > 0.4 && prevPartial.progress < 1);

  // First page (canPrev: false) -> never shows prev indicator
  const firstPage = evaluateVerticalTouchPull({
    deltaY: 90,
    deltaX: 0,
    startedAtTop: true,
    startedAtBottom: false,
    canPrev: false,
    canNext: true,
  });
  assert.equal(firstPage.direction, null);
});

test('evaluateWheelOverscroll requires boundary arming on scrollable pages and blocks during cooldown', () => {
  const bottomEdges = getScrollEdges({
    scrollTop: 800,
    scrollHeight: 1600,
    clientHeight: 800,
    scrollLeft: 0,
    scrollWidth: 600,
    clientWidth: 600,
  });

  // First arrival at bottom arms the edge without triggering immediately
  const r1 = evaluateWheelOverscroll(INITIAL_WHEEL_OVERSCROLL_STATE, {
    deltaY: 120,
    deltaX: 0,
    nowMs: 1000,
    lastTurnAtMs: 0,
    edges: bottomEdges,
    canPrev: true,
    canNext: true,
  });
  assert.equal(r1.trigger, null);
  assert.equal(r1.nextState.armedEdge, 'next');

  // Intentional extra scroll after arming window shows progress first (single event capped at 90 < 140)
  const r2 = evaluateWheelOverscroll(r1.nextState, {
    deltaY: 200,
    deltaX: 0,
    nowMs: 1000 + WHEEL_BOUNDARY_ARM_MS + 20,
    lastTurnAtMs: 0,
    edges: bottomEdges,
    canPrev: true,
    canNext: true,
  });
  assert.equal(r2.trigger, null);
  assert.equal(r2.indicator?.direction, 'next');
  assert.ok((r2.indicator?.progress ?? 0) > 0.5);

  // Second intentional push crosses threshold -> triggers 'next'
  const r3 = evaluateWheelOverscroll(r2.nextState, {
    deltaY: 80,
    deltaX: 0,
    nowMs: 1000 + WHEEL_BOUNDARY_ARM_MS + 80,
    lastTurnAtMs: 0,
    edges: bottomEdges,
    canPrev: true,
    canNext: true,
  });
  assert.equal(r3.trigger, 'next');

  // Immediate scroll during 520ms cooldown is blocked
  const duringCooldown = evaluateWheelOverscroll(INITIAL_WHEEL_OVERSCROLL_STATE, {
    deltaY: 100,
    deltaX: 0,
    nowMs: 1500,
    lastTurnAtMs: 1300,
    edges: bottomEdges,
    canPrev: true,
    canNext: true,
  });
  assert.equal(duringCooldown.trigger, null);
  assert.equal(duringCooldown.indicator, null);
});

test('evaluateHorizontalPageSwipe enforces axis dominance, text selection guard, and zoomed PDF edge compatibility', () => {
  // Clean right-to-left swipe -> next page
  assert.equal(
    evaluateHorizontalPageSwipe({
      deltaX: -85,
      deltaY: 15,
      mode: 'reflow',
      zoom: 1,
      startedAtLeft: true,
      startedAtRight: true,
      hasHorizontalOverflow: false,
      hasTextSelection: false,
      canPrev: true,
      canNext: true,
    }),
    'next'
  );

  // Clean left-to-right swipe -> prev page
  assert.equal(
    evaluateHorizontalPageSwipe({
      deltaX: 85,
      deltaY: -12,
      mode: 'original',
      zoom: 1,
      startedAtLeft: true,
      startedAtRight: true,
      hasHorizontalOverflow: false,
      hasTextSelection: false,
      canPrev: true,
      canNext: true,
    }),
    'prev'
  );

  // Diagonal scroll (|deltaX| not clearly > |deltaY|) -> ignored
  assert.equal(
    evaluateHorizontalPageSwipe({
      deltaX: -75,
      deltaY: -65,
      mode: 'reflow',
      zoom: 1,
      startedAtLeft: true,
      startedAtRight: true,
      hasHorizontalOverflow: false,
      hasTextSelection: false,
      canPrev: true,
      canNext: true,
    }),
    null
  );

  // Text selection active -> ignored
  assert.equal(
    evaluateHorizontalPageSwipe({
      deltaX: -90,
      deltaY: 5,
      mode: 'reflow',
      zoom: 1,
      startedAtLeft: true,
      startedAtRight: true,
      hasHorizontalOverflow: false,
      hasTextSelection: true,
      canPrev: true,
      canNext: true,
    }),
    null
  );

  // Zoomed PDF in the middle of the sheet -> allowed to pan, does NOT turn page
  assert.equal(
    evaluateHorizontalPageSwipe({
      deltaX: -95,
      deltaY: 5,
      mode: 'original',
      zoom: 1.6,
      startedAtLeft: false,
      startedAtRight: false,
      hasHorizontalOverflow: true,
      hasTextSelection: false,
      canPrev: true,
      canNext: true,
    }),
    null
  );

  // Zoomed PDF already resting at right edge -> swiping left advances page
  assert.equal(
    evaluateHorizontalPageSwipe({
      deltaX: -95,
      deltaY: 5,
      mode: 'original',
      zoom: 1.6,
      startedAtLeft: false,
      startedAtRight: true,
      hasHorizontalOverflow: true,
      hasTextSelection: false,
      canPrev: true,
      canNext: true,
    }),
    'next'
  );
});
