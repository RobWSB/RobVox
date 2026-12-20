/**
 * RobVox — Browser History Back-Navigation Coordinator
 * Synchronizes open modals, bottom sheets, secondary tabs, and full-screen overlays
 * with the browser History API (`pushState` / `popstate`) so the browser Back button
 * and mobile edge-swipe gesture cleanly close the topmost layer without leaving the app.
 */

export interface BackLayerEntry {
  id: string;
  onClose: () => void;
  closedByPopstate: boolean;
}

export interface HistoryLike {
  state: unknown;
  pushState: (data: unknown, unused: string, url?: string | URL | null) => void;
  replaceState: (data: unknown, unused: string, url?: string | URL | null) => void;
  back: () => void;
}

const BACK_LAYER_STATE_KEY = '__rvBackLayerId';

export function getBackLayerIdFromState(state: unknown): string | null {
  if (!state || typeof state !== 'object') return null;
  const candidate = (state as Record<string, unknown>)[BACK_LAYER_STATE_KEY];
  return typeof candidate === 'string' && candidate.length > 0 ? candidate : null;
}

function buildLayerHistoryState(currentState: unknown, layerId: string): Record<string, unknown> {
  const base =
    currentState && typeof currentState === 'object'
      ? { ...(currentState as Record<string, unknown>) }
      : {};
  base[BACK_LAYER_STATE_KEY] = layerId;
  return base;
}

export interface BackNavigationController {
  registerLayer: (id: string, onClose: () => void) => void;
  unregisterLayer: (id: string) => void;
  handlePopState: () => void;
  hasOrphanedLayerState: () => boolean;
  getActiveLayerCount: () => number;
  getTopLayerId: () => string | null;
}

export function createBackNavigationController(
  getHistory: () => HistoryLike | null,
  getCurrentHref: () => string,
  scheduleCleanup: (fn: () => void) => void = (fn) => {
    setTimeout(fn, 0);
  }
): BackNavigationController {
  const layers: BackLayerEntry[] = [];
  let ignoringSyntheticPopCount = 0;

  const isLayerActive = (id: string) => layers.some((entry) => entry.id === id);

  const hasOrphanedLayerState = (): boolean => {
    const history = getHistory();
    if (!history) return false;
    const stateLayerId = getBackLayerIdFromState(history.state);
    return Boolean(stateLayerId && !isLayerActive(stateLayerId));
  };

  const registerLayer = (id: string, onClose: () => void): void => {
    const existing = layers.find((entry) => entry.id === id);
    if (existing) {
      existing.onClose = onClose;
      return;
    }

    const history = getHistory();
    const shouldReplaceOrphaned = hasOrphanedLayerState();

    layers.push({ id, onClose, closedByPopstate: false });

    if (history) {
      const nextState = buildLayerHistoryState(history.state, id);
      const href = getCurrentHref();
      try {
        if (shouldReplaceOrphaned) {
          history.replaceState(nextState, '', href);
        } else {
          history.pushState(nextState, '', href);
        }
      } catch {
        // Ignore SecurityError in sandboxed or non-standard WebView contexts
      }
    }
  };

  const unregisterLayer = (id: string): void => {
    const idx = layers.findIndex((entry) => entry.id === id);
    if (idx === -1) return;
    const [removed] = layers.splice(idx, 1);

    if (removed.closedByPopstate) {
      return;
    }

    // Defer history.back() to the next macrotask so modal-to-modal transitions
    // or route navigations (e.g. closing Profile -> opening Settings or /privacidade)
    // can replace/push cleanly without being undone by an asynchronous back().
    scheduleCleanup(() => {
      const history = getHistory();
      if (!history) return;
      if (getBackLayerIdFromState(history.state) === id && !isLayerActive(id)) {
        ignoringSyntheticPopCount += 1;
        try {
          history.back();
        } catch {
          ignoringSyntheticPopCount = Math.max(0, ignoringSyntheticPopCount - 1);
        }
      }
    });
  };

  const handlePopState = (): void => {
    if (ignoringSyntheticPopCount > 0) {
      ignoringSyntheticPopCount -= 1;
      return;
    }

    const top = layers[layers.length - 1];
    if (!top) return;

    const history = getHistory();
    const currentStateId = history ? getBackLayerIdFromState(history.state) : null;
    if (currentStateId === top.id) {
      // History still points to the top layer (e.g. hash or unrelated popstate)
      return;
    }

    top.closedByPopstate = true;
    layers.pop();
    top.onClose();
  };

  return {
    registerLayer,
    unregisterLayer,
    handlePopState,
    hasOrphanedLayerState,
    getActiveLayerCount: () => layers.length,
    getTopLayerId: () => layers[layers.length - 1]?.id ?? null,
  };
}

let layerSequence = 0;
export function nextBackLayerId(prefix = 'layer'): string {
  layerSequence += 1;
  return `${prefix}-${layerSequence}`;
}

let listenerAttached = false;

export const globalBackNavigation = createBackNavigationController(
  () => (typeof window !== 'undefined' ? window.history : null),
  () => (typeof window !== 'undefined' ? window.location.href : '/')
);

export function ensureGlobalBackListener(): void {
  if (typeof window === 'undefined' || listenerAttached) return;
  listenerAttached = true;
  window.addEventListener('popstate', () => {
    globalBackNavigation.handlePopState();
  });
}
