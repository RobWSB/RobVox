/**
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 */

import { useEffect, useRef, useState } from 'react';
import {
  computeViewportMetrics,
  createDebouncedAction,
  ROTATION_DEBOUNCE_MS,
  type ViewportMetrics,
} from '../utils/responsiveLayout';

export interface ViewportOrientationState extends ViewportMetrics {
  /** Monotonic counter incremented after each debounced resize/orientationchange event. */
  layoutRevision: number;
}

function readWindowViewport(): { width: number; height: number } {
  if (typeof window === 'undefined') {
    return { width: 390, height: 844 };
  }
  const vv = window.visualViewport;
  const width = Math.round(vv?.width ?? window.innerWidth);
  const height = Math.round(vv?.height ?? window.innerHeight);
  return {
    width: width > 0 ? width : window.innerWidth,
    height: height > 0 ? height : window.innerHeight,
  };
}

/**
 * Listens to `resize`, `orientationchange`, and `visualViewport.resize` with a 150ms debounce.
 * Immediately recalculates real viewport dimensions, orientation, shelf column count, and bumps
 * `layoutRevision` without interrupting active audio or resetting reader state.
 */
export function useViewportOrientation(
  debounceMs: number = ROTATION_DEBOUNCE_MS,
  onRecalculated?: (metrics: ViewportMetrics) => void
): ViewportOrientationState {
  const onRecalculatedRef = useRef(onRecalculated);
  onRecalculatedRef.current = onRecalculated;

  const [state, setState] = useState<ViewportOrientationState>(() => {
    const { width, height } = readWindowViewport();
    return {
      ...computeViewportMetrics(width, height),
      layoutRevision: 0,
    };
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const commitMetrics = () => {
      const { width, height } = readWindowViewport();
      const nextMetrics = computeViewportMetrics(width, height);
      setState((prev) => ({
        ...nextMetrics,
        layoutRevision: prev.layoutRevision + 1,
      }));
      onRecalculatedRef.current?.(nextMetrics);
    };

    const debounced = createDebouncedAction(commitMetrics, debounceMs);

    const handleEvent = () => {
      debounced.trigger();
    };

    window.addEventListener('resize', handleEvent, { passive: true });
    window.addEventListener('orientationchange', handleEvent, { passive: true });
    window.visualViewport?.addEventListener('resize', handleEvent, { passive: true });

    return () => {
      debounced.cancel();
      window.removeEventListener('resize', handleEvent);
      window.removeEventListener('orientationchange', handleEvent);
      window.visualViewport?.removeEventListener('resize', handleEvent);
    };
  }, [debounceMs]);

  return state;
}
