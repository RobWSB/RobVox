import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOOK_TURN_DURATION_MS,
  BOOK_TURN_LOCK_MS,
  getCrossPageLookaheadIndices,
  resolveBookTurnDirection,
  resolveKeyboardReaderAction,
  shouldUseBookFlipAnimation,
} from './bookPageTurn';

test('resolveBookTurnDirection maps forward/backward transitions strictly by page order', () => {
  assert.equal(resolveBookTurnDirection(1, 2), 'forward');
  assert.equal(resolveBookTurnDirection(2, 5), 'forward');
  assert.equal(resolveBookTurnDirection(3, 2), 'backward');
  assert.equal(resolveBookTurnDirection(4, 1), 'backward');
  assert.equal(resolveBookTurnDirection(2, 2), null);
});

test('shouldUseBookFlipAnimation runs only in visible Modo Leitura without reduced motion', () => {
  assert.equal(
    shouldUseBookFlipAnimation({ mode: 'reflow', documentHidden: false, reducedMotion: false }),
    true
  );
  assert.equal(
    shouldUseBookFlipAnimation({ mode: 'original', documentHidden: false, reducedMotion: false }),
    false
  );
  // Background / locked-screen narration never triggers or blocks on visual 3D flips
  assert.equal(
    shouldUseBookFlipAnimation({ mode: 'reflow', documentHidden: true, reducedMotion: false }),
    false
  );
  assert.equal(
    shouldUseBookFlipAnimation({ mode: 'reflow', documentHidden: false, reducedMotion: true }),
    false
  );
});

test('getCrossPageLookaheadIndices pre-translates upcoming next-page sentences smoothly before page end', () => {
  // 6 sentences on current page (indices 0..5), 5 on next page, lookahead = 3
  assert.deepEqual(getCrossPageLookaheadIndices(0, 6, 5, 3), []);
  assert.deepEqual(getCrossPageLookaheadIndices(2, 6, 5, 3), []);
  // At index 3, only 2 sentences remain (4, 5) -> pre-translate next page [0]
  assert.deepEqual(getCrossPageLookaheadIndices(3, 6, 5, 3), [0]);
  // At index 4, only 1 sentence remains (5) -> pre-translate next page [0, 1]
  assert.deepEqual(getCrossPageLookaheadIndices(4, 6, 5, 3), [0, 1]);
  // At last sentence (index 5), 0 remain -> pre-translate next page [0, 1, 2]
  assert.deepEqual(getCrossPageLookaheadIndices(5, 6, 5, 3), [0, 1, 2]);
  // Caps cleanly when next page has fewer sentences than needed
  assert.deepEqual(getCrossPageLookaheadIndices(5, 6, 2, 3), [0, 1]);
  // 1-sentence current page immediately pre-translates next page
  assert.deepEqual(getCrossPageLookaheadIndices(0, 1, 4, 3), [0, 1, 2]);
  // Empty next page returns empty
  assert.deepEqual(getCrossPageLookaheadIndices(5, 6, 0, 3), []);
});

test('resolveKeyboardReaderAction keeps ArrowLeft/ArrowRight bound to page turns and Shift+Arrows for sentences', () => {
  assert.equal(
    resolveKeyboardReaderAction({ key: 'ArrowRight', shiftKey: false, isPlaying: false, hasSentences: true }),
    'next-page'
  );
  assert.equal(
    resolveKeyboardReaderAction({ key: 'ArrowRight', shiftKey: false, isPlaying: true, hasSentences: true }),
    'next-page'
  );
  assert.equal(
    resolveKeyboardReaderAction({ key: 'ArrowLeft', shiftKey: false, isPlaying: true, hasSentences: true }),
    'prev-page'
  );
  assert.equal(
    resolveKeyboardReaderAction({ key: 'ArrowRight', shiftKey: true, isPlaying: true, hasSentences: true }),
    'next-sentence'
  );
  assert.equal(
    resolveKeyboardReaderAction({ key: 'ArrowLeft', shiftKey: true, isPlaying: true, hasSentences: true }),
    'prev-sentence'
  );
  assert.equal(
    resolveKeyboardReaderAction({ key: 'PageDown', shiftKey: false, isPlaying: false, hasSentences: false }),
    'next-page'
  );
  assert.equal(
    resolveKeyboardReaderAction({ key: 'PageUp', shiftKey: false, isPlaying: false, hasSentences: false }),
    'prev-page'
  );
  assert.ok(BOOK_TURN_DURATION_MS >= 380 && BOOK_TURN_DURATION_MS <= 450);
  assert.ok(BOOK_TURN_LOCK_MS >= BOOK_TURN_DURATION_MS);
});
