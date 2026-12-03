import type { ReactNode } from 'react';
import type { BookTurnDirection } from '../utils/bookPageTurn';

export interface ActiveBookFlip {
  id: number;
  direction: BookTurnDirection;
  leavingPage: number;
}

interface BookPageTurnStageProps {
  currentPage: number;
  flipState: ActiveBookFlip | null;
  renderPage: (pageNumber: number, isOverlaySnapshot: boolean) => ReactNode;
}

/**
 * Physical 3D CSS book page-turn stage for Modo Leitura.
 *
 * Fixed physical direction rules (left-hand book spine at transform-origin: 0% 50%):
 * - Forward (next page): current/leaving page sits on top and turns right-to-left (0deg -> -102deg),
 *   lifting off to reveal the new page underneath with a dissolving cast shadow.
 * - Backward (prev page): leaving page stays underneath while the previous page swings back
 *   left-to-right (-96deg -> 0deg) to cover it smoothly.
 */
export function BookPageTurnStage({
  currentPage,
  flipState,
  renderPage,
}: BookPageTurnStageProps) {
  if (!flipState) {
    return (
      <div
        data-testid="book-page-turn-stage"
        data-book-turn-direction="idle"
        className="relative min-h-full"
      >
        {renderPage(currentPage, false)}
      </div>
    );
  }

  if (flipState.direction === 'forward') {
    return (
      <div
        data-testid="book-page-turn-stage"
        data-book-turn-direction="forward"
        className="rv-book-stage relative min-h-full"
      >
        {/* Base Layer: Incoming (next) page revealed smoothly underneath */}
        <div className="relative z-0 min-h-full">
          {renderPage(currentPage, false)}
          <div
            key={`under-fwd-${flipState.id}`}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-10 rv-book-under-forward"
          />
        </div>

        {/* Top Turning Leaf: Outgoing page swings right-to-left around the left spine */}
        <div
          key={`leaf-fwd-${flipState.id}`}
          aria-hidden="true"
          data-testid="book-turning-leaf"
          className="pointer-events-none absolute inset-0 z-20 rv-book-leaf rv-book-leaf-forward"
        >
          <div className="min-h-full w-full overflow-hidden">
            {renderPage(flipState.leavingPage, true)}
          </div>
          <div className="pointer-events-none absolute inset-0 rv-book-crease-forward" />
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid="book-page-turn-stage"
      data-book-turn-direction="backward"
      className="rv-book-stage relative min-h-full"
    >
      {/* Base Layer: Outgoing page sitting calmly underneath while being covered */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0 overflow-hidden"
      >
        {renderPage(flipState.leavingPage, true)}
        <div
          key={`under-bwd-${flipState.id}`}
          className="pointer-events-none absolute inset-0 z-10 rv-book-under-backward"
        />
      </div>

      {/* Top Returning Leaf: Incoming (previous) page swings left-to-right into place */}
      <div
        key={`leaf-bwd-${flipState.id}`}
        data-testid="book-turning-leaf"
        className="relative z-20 min-h-full rv-book-leaf rv-book-leaf-backward"
      >
        {renderPage(currentPage, false)}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rv-book-crease-backward"
        />
      </div>
    </div>
  );
}
