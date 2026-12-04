/**
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 */

export const ROTATION_DEBOUNCE_MS = 150;

export type ViewportOrientation = 'portrait' | 'landscape';

export type DeviceFormFactor =
  | 'phone-portrait'
  | 'phone-landscape'
  | 'tablet-portrait'
  | 'tablet-landscape';

export interface ViewportMetrics {
  width: number;
  height: number;
  orientation: ViewportOrientation;
  formFactor: DeviceFormFactor;
  shelfColumns: 2 | 3 | 4 | 5 | 6;
}

/**
 * Classifies the current viewport orientation using real dimensions.
 */
export function resolveViewportOrientation(width: number, height: number): ViewportOrientation {
  const safeW = Number.isFinite(width) && width > 0 ? width : 390;
  const safeH = Number.isFinite(height) && height > 0 ? height : 844;
  return safeW > safeH ? 'landscape' : 'portrait';
}

/**
 * Computes the optimal Estante (Library) grid column count based on real screen width & orientation:
 * - Portrait smartphone (< 640px): 2 columns
 * - Landscape smartphone (short height <= 520px) or portrait tablet (640px..1023px): 3 to 4 columns
 * - Landscape tablet / wide screen (>= 1024px): 5 to 6 columns
 */
export function computeShelfGridColumns(width: number, height: number): 2 | 3 | 4 | 5 | 6 {
  const safeW = Number.isFinite(width) && width > 0 ? width : 390;
  const safeH = Number.isFinite(height) && height > 0 ? height : 844;
  const isLandscape = safeW > safeH;

  // Portrait phone
  if (safeW < 640) {
    return 2;
  }

  // Landscape phone (typically height <= 520px and width 640..960px)
  if (isLandscape && safeH <= 520) {
    return safeW >= 780 ? 4 : 3;
  }

  // Portrait tablet or medium landscape viewport
  if (safeW < 1024) {
    return safeW >= 760 ? 4 : 3;
  }

  // Landscape tablet / desktop
  if (safeW < 1280) {
    return 5;
  }

  return 6;
}

/**
 * Classifies the active Android phone / tablet form factor & orientation.
 */
export function resolveDeviceFormFactor(width: number, height: number): DeviceFormFactor {
  const safeW = Number.isFinite(width) && width > 0 ? width : 390;
  const safeH = Number.isFinite(height) && height > 0 ? height : 844;
  const isLandscape = safeW > safeH;

  if (isLandscape) {
    return safeH <= 520 ? 'phone-landscape' : 'tablet-landscape';
  }
  return safeW >= 640 ? 'tablet-portrait' : 'phone-portrait';
}

/**
 * Computes full normalized viewport metrics for layout adaptation.
 */
export function computeViewportMetrics(width: number, height: number): ViewportMetrics {
  const safeW = Math.max(280, Math.round(Number.isFinite(width) && width > 0 ? width : 390));
  const safeH = Math.max(280, Math.round(Number.isFinite(height) && height > 0 ? height : 844));
  return {
    width: safeW,
    height: safeH,
    orientation: resolveViewportOrientation(safeW, safeH),
    formFactor: resolveDeviceFormFactor(safeW, safeH),
    shelfColumns: computeShelfGridColumns(safeW, safeH),
  };
}

/**
 * Computes the safe horizontal fit width for a rendered PDF page canvas inside the reader stage,
 * ensuring clean margins in both portrait and landscape orientations.
 */
export function computePdfFitWidth(
  containerWidth: number,
  horizontalPadding = 24,
  minWidth = 260
): number {
  const safeContainer = Number.isFinite(containerWidth) && containerWidth > 0 ? containerWidth : 390;
  return Math.max(minWidth, Math.round(safeContainer - horizontalPadding));
}

export interface DebouncedController {
  trigger: () => void;
  cancel: () => void;
}

/**
 * Pure, testable debounce helper used for resize & orientationchange recalculations (default 150ms).
 */
export function createDebouncedAction(
  callback: () => void,
  delayMs: number = ROTATION_DEBOUNCE_MS,
  schedule: (fn: () => void, ms: number) => ReturnType<typeof setTimeout> = setTimeout,
  clear: (id: ReturnType<typeof setTimeout>) => void = clearTimeout
): DebouncedController {
  let timerId: ReturnType<typeof setTimeout> | null = null;

  const cancel = () => {
    if (timerId !== null) {
      clear(timerId);
      timerId = null;
    }
  };

  const trigger = () => {
    cancel();
    timerId = schedule(() => {
      timerId = null;
      callback();
    }, delayMs);
  };

  return { trigger, cancel };
}
