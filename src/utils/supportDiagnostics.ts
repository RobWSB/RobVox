/**
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 *
 * Permanent Support Card diagnostics & mailto helpers:
 * - Short, privacy-safe technical diagnostics (never exposes full license keys)
 * - Reads `window.AndroidNetwork.getNetworkState()` safely inside `try/catch`
 * - Reads/writes concise last voice download/playback error in `localStorage['robvox_last_error']` (<= 200 chars)
 */

import type { CommercialPlanId } from '../config/planConfig';
import { PAGE_PAPER_STORAGE_KEY, parsePagePaperColor, type PagePaperColor } from './pagePaper';

export const SUPPORT_EMAIL = 'robvoxsuporte@gmail.com' as const;
export const SUPPORT_MAILTO_SUBJECT = '[RobVox] Relato de erro' as const;
export const LAST_ERROR_STORAGE_KEY = 'robvox_last_error' as const;
export const MAX_LAST_ERROR_LENGTH = 200 as const;

export type SupportPlatformLabel = 'Android' | 'Web';

export interface SupportWindowLike {
  AndroidNetwork?: {
    getNetworkState?: () => unknown;
  };
  AndroidTTS?: unknown;
}

export interface SupportDiagnosticInput {
  platform: SupportPlatformLabel;
  activePlan: CommercialPlanId;
  licensePrefix: string;
  selectedVoice: string;
  pagePaper: PagePaperColor;
  networkState: string;
  lastError: string;
}

/**
 * Returns `Android` when either `window.AndroidNetwork` or `window.AndroidTTS` exists; otherwise `Web`.
 */
export function detectSupportPlatform(win?: SupportWindowLike | null): SupportPlatformLabel {
  if (win && (win.AndroidNetwork || win.AndroidTTS)) {
    return 'Android';
  }
  return 'Web';
}

/**
 * Extracts ONLY the safe prefix of an active license/access code (e.g. `RVX-PLS`, `RVX-BSC`,
 * `RVX-BAS`, `RVX-B15`, `RVX-B30`, `RVX-VIP`, `RVX-DEV`), never exposing the full key.
 * Always returns `nenhum` on the Free plan or when no code is present.
 */
export function extractSafeLicensePrefix(params: {
  activePlan: CommercialPlanId;
  licenseKey?: string | null;
  accessCode?: string | null;
}): string {
  if (params.activePlan === 'free') {
    return 'nenhum';
  }

  const rawCandidate = (params.licenseKey || params.accessCode || '').trim().toUpperCase();
  if (!rawCandidate) {
    return 'nenhum';
  }

  const knownPrefixes = [
    'RVX-PLS',
    'RVX-BSC',
    'RVX-BAS',
    'RVX-B15',
    'RVX-B30',
    'RVX-VIP',
    'RVX-DEV',
  ] as const;

  for (const prefix of knownPrefixes) {
    if (rawCandidate === prefix || rawCandidate.startsWith(`${prefix}-`)) {
      return prefix;
    }
  }

  const segments = rawCandidate.split('-').filter(Boolean);
  if (segments.length >= 2 && segments[0] === 'RVX') {
    return `${segments[0]}-${segments[1].slice(0, 4)}`;
  }
  if (segments.length >= 1 && segments[0].startsWith('RVX')) {
    return segments[0].slice(0, 8);
  }

  return 'nenhum';
}

/**
 * Reads `window.AndroidNetwork.getNetworkState()` safely inside `try/catch` when available.
 * Falls back cleanly to `online`/`offline` when the Android bridge is absent.
 */
export function readSafeNetworkState(
  win?: SupportWindowLike | null,
  fallbackOnline?: boolean
): string {
  if (win?.AndroidNetwork && typeof win.AndroidNetwork.getNetworkState === 'function') {
    try {
      const raw = win.AndroidNetwork.getNetworkState();
      if (typeof raw === 'string' && raw.trim()) {
        return raw.replace(/\s+/g, ' ').trim().slice(0, 80);
      }
      if (raw && typeof raw === 'object') {
        const serialized = JSON.stringify(raw);
        if (serialized && serialized !== '{}') {
          return serialized.slice(0, 80);
        }
      }
      if (typeof raw === 'boolean') {
        return raw ? 'online' : 'offline';
      }
    } catch {
      return 'erro-leitura-android';
    }
  }

  if (typeof fallbackOnline === 'boolean') {
    return fallbackOnline ? 'online' : 'offline';
  }
  if (typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean') {
    return navigator.onLine ? 'online' : 'offline';
  }
  return 'desconhecido';
}

/**
 * Sanitizes and truncates the last voice download/playback error to <= 200 characters
 * so `mailto:` links never break and full license keys are never leaked.
 */
export function sanitizeLastErrorForSupport(raw: string | null | undefined): string {
  if (!raw || typeof raw !== 'string') {
    return 'nenhum';
  }
  const cleaned = raw
    .replace(/data:[^,\s]+,[^\s]+/gi, '[dados-ocultos]')
    .replace(/\bRVX[A-Z0-9]*-[A-Z0-9]{2,4}-[A-Z0-9-]{4,}\b/gi, '[codigo-oculto]')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) {
    return 'nenhum';
  }
  if (cleaned.length <= MAX_LAST_ERROR_LENGTH) {
    return cleaned;
  }
  return `${cleaned.slice(0, MAX_LAST_ERROR_LENGTH - 3)}...`;
}

/**
 * Persists the latest voice download or playback error into `localStorage['robvox_last_error']`
 * capped strictly at 200 characters.
 */
export function recordRobvoxLastError(rawError: string | null | undefined): void {
  if (typeof window === 'undefined') return;
  const sanitized = sanitizeLastErrorForSupport(rawError);
  if (sanitized === 'nenhum') return;
  try {
    window.localStorage.setItem(LAST_ERROR_STORAGE_KEY, sanitized);
  } catch {
    // Ignore storage quota or private-mode restrictions
  }
}

/**
 * Reads the latest voice download or playback error from `localStorage['robvox_last_error']`.
 */
export function readRobvoxLastError(): string {
  if (typeof window === 'undefined') return 'nenhum';
  try {
    const raw = window.localStorage.getItem(LAST_ERROR_STORAGE_KEY);
    return sanitizeLastErrorForSupport(raw);
  } catch {
    return 'nenhum';
  }
}

/**
 * Reads the persisted sheet paper color (`white` or `ivory`) from `localStorage`.
 */
export function readStoredPagePaperForSupport(): PagePaperColor {
  if (typeof window === 'undefined') return 'white';
  try {
    return parsePagePaperColor(window.localStorage.getItem(PAGE_PAPER_STORAGE_KEY));
  } catch {
    return 'white';
  }
}

/**
 * Builds the compact multi-line support diagnostic block displayed in Settings and copied/sent by email.
 */
export function buildSupportDiagnosticBlock(input: SupportDiagnosticInput): string {
  const voiceClean = (input.selectedVoice || 'Voz do aparelho').replace(/\s+/g, ' ').trim();
  const paperClean: PagePaperColor = input.pagePaper === 'ivory' ? 'ivory' : 'white';
  const errorClean = sanitizeLastErrorForSupport(input.lastError);
  const netClean = (input.networkState || 'desconhecido').replace(/\s+/g, ' ').trim();
  const prefixClean = (input.licensePrefix || 'nenhum').trim() || 'nenhum';

  return [
    `Plataforma: ${input.platform}`,
    `Plano: ${input.activePlan} | Prefixo: ${prefixClean}`,
    `Voz: ${voiceClean} | Papel: ${paperClean}`,
    `Rede: ${netClean}`,
    `Ultimo erro: ${errorClean}`,
  ].join('\n');
}

/**
 * Builds the `mailto:robvoxsuporte@gmail.com` link with subject `[RobVox] Relato de erro`
 * and a concise body containing the diagnostic block and space for the user's description.
 */
export function buildSupportMailtoUrl(diagnosticBlock: string): string {
  const body = [
    'Conte em qual tela você estava, qual voz usava e o que falhou:',
    '',
    '',
    '--- Diagnóstico ---',
    diagnosticBlock,
  ].join('\n');

  return `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(SUPPORT_MAILTO_SUBJECT)}&body=${encodeURIComponent(body)}`;
}
