/*
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 */

export const LONG_PRESS_DURATION_MS = 450;
export const LONG_PRESS_MOVE_TOLERANCE_PX = 8;

export interface Point2D {
  x: number;
  y: number;
}

/**
 * Returns true if pointer/touch moved past the scroll-safe tolerance (8px),
 * meaning any pending long-press must be canceled immediately so mobile scroll is never blocked.
 */
export function hasExceededLongPressMoveTolerance(
  start: Point2D,
  current: Point2D,
  tolerancePx = LONG_PRESS_MOVE_TOLERANCE_PX
): boolean {
  const dx = current.x - start.x;
  const dy = current.y - start.y;
  return Math.hypot(dx, dy) > tolerancePx;
}

/**
 * Clamps a desktop floating context menu position inside viewport bounds with comfortable padding.
 */
export function clampFloatingMenuPosition(params: {
  clientX: number;
  clientY: number;
  menuWidth: number;
  menuHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  margin?: number;
}): { left: number; top: number } {
  const margin = params.margin ?? 12;
  const maxLeft = Math.max(margin, params.viewportWidth - params.menuWidth - margin);
  const maxTop = Math.max(margin, params.viewportHeight - params.menuHeight - margin);
  return {
    left: Math.min(maxLeft, Math.max(margin, Math.round(params.clientX))),
    top: Math.min(maxTop, Math.max(margin, Math.round(params.clientY))),
  };
}
