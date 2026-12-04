/**
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 */

import type { SleepTimerMode } from '../types/robvox';

export const DEFAULT_SLEEP_TIMER_MODE: SleepTimerMode = 'off';

export const SLEEP_TIMER_MODES: ReadonlyArray<SleepTimerMode> = Object.freeze([
  'off',
  '15',
  '30',
  '45',
  '60',
  'end-of-page',
]);

export function parseSleepTimerMode(raw: unknown): SleepTimerMode {
  if (
    raw === 'off' ||
    raw === '15' ||
    raw === '30' ||
    raw === '45' ||
    raw === '60' ||
    raw === 'end-of-page'
  ) {
    return raw;
  }
  return DEFAULT_SLEEP_TIMER_MODE;
}

export function getSleepTimerInitialSeconds(mode: SleepTimerMode): number | null {
  if (mode === 'off' || mode === 'end-of-page') {
    return null;
  }
  const minutes = Number.parseInt(mode, 10);
  return Number.isFinite(minutes) && minutes > 0 ? minutes * 60 : null;
}

export interface SleepTimerSentenceDecision {
  shouldPause: boolean;
  reason: 'none' | 'countdown-finished' | 'end-of-page';
  nextMode: SleepTimerMode;
}

/**
 * Evaluates whether narration should smoothly pause after completing the current sentence.
 * Guarantees that countdown expiry finishes the active sentence first and automatically
 * resets the Sleep Timer back to 'off' so the next reading session is never interrupted.
 */
export function resolveSleepTimerAfterSentence(params: {
  mode: SleepTimerMode;
  countdownPendingStop: boolean;
  isLastSentenceOfPage: boolean;
}): SleepTimerSentenceDecision {
  if (params.countdownPendingStop) {
    return {
      shouldPause: true,
      reason: 'countdown-finished',
      nextMode: 'off',
    };
  }

  if (params.mode === 'end-of-page' && params.isLastSentenceOfPage) {
    return {
      shouldPause: true,
      reason: 'end-of-page',
      nextMode: 'off',
    };
  }

  return {
    shouldPause: false,
    reason: 'none',
    nextMode: params.mode,
  };
}
