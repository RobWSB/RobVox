/**
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 *
 * Pure logic for Sheet-Only Paper Color (`Branco` #FFFFFF & `Palha` #F7F1E1),
 * online license sync eligibility, and newest-timestamp reconciliation.
 */

import type { ActiveOnlineLicenseState } from './licenseLogic';

export type PagePaperColor = 'white' | 'ivory';

export const PAGE_PAPER_STORAGE_KEY = 'robvox_page_paper' as const;
export const PAGE_PAPER_UPDATED_AT_STORAGE_KEY = 'robvox_page_paper_updated_at' as const;
export const PAGE_PAPER_CHANGE_EVENT = 'robvox-page-paper-changed' as const;

export const PAGE_PAPER_WHITE_HEX = '#FFFFFF' as const;
export const PAGE_PAPER_IVORY_HEX = '#F7F1E1' as const;
export const PAGE_PAPER_TEXT_HEX = '#1A1A1A' as const;

export const PAGE_PAPER_SPECS: Record<
  PagePaperColor,
  { id: PagePaperColor; label: string; background: string; text: string }
> = {
  white: {
    id: 'white',
    label: 'Branco',
    background: PAGE_PAPER_WHITE_HEX,
    text: PAGE_PAPER_TEXT_HEX,
  },
  ivory: {
    id: 'ivory',
    label: 'Palha',
    background: PAGE_PAPER_IVORY_HEX,
    text: PAGE_PAPER_TEXT_HEX,
  },
};

export const OFFLINE_BETA_KEY_PREFIXES = [
  'RVX-B15-',
  'RVX-B30-',
  'RVX-VIP-',
  'RVX-DEV-',
] as const;

export interface PagePaperState {
  paper: PagePaperColor;
  updatedAt: string | null;
}

export interface PagePaperReconciliationResult {
  winner: 'local' | 'remote' | 'equal';
  paper: PagePaperColor;
  updatedAt: string | null;
  shouldUpdateLocalFromRemote: boolean;
  shouldPushLocalToRemote: boolean;
}

export function parsePagePaperColor(raw: unknown): PagePaperColor {
  return raw === 'ivory' ? 'ivory' : 'white';
}

export function isValidPagePaperValue(raw: unknown): raw is PagePaperColor {
  return raw === 'white' || raw === 'ivory';
}

export function parseIsoTimestampMs(iso: string | null | undefined): number | null {
  if (!iso || typeof iso !== 'string') return null;
  const parsed = Date.parse(iso);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Returns true ONLY when an active online license (`basic` or `plus`) is present.
 * Strictly excludes Free mode and offline Beta codes (`RVX-B15-`, `RVX-B30-`, `RVX-VIP-`, `RVX-DEV-`).
 */
export function isOnlineLicenseEligibleForPaperSync(
  onlineLicense:
    | (Pick<ActiveOnlineLicenseState, 'licenseKey' | 'plan'> & { expiresAt?: string | null })
    | null
    | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!onlineLicense) return false;
  if (onlineLicense.plan !== 'basic' && onlineLicense.plan !== 'plus') return false;

  const normalizedKey = (onlineLicense.licenseKey || '').trim().toUpperCase();
  if (!normalizedKey) return false;

  for (const betaPrefix of OFFLINE_BETA_KEY_PREFIXES) {
    if (normalizedKey.startsWith(betaPrefix)) {
      return false;
    }
  }

  if (typeof onlineLicense.expiresAt === 'string' && onlineLicense.expiresAt.trim()) {
    const expMs = Date.parse(onlineLicense.expiresAt);
    if (Number.isFinite(expMs) && expMs <= nowMs) {
      return false;
    }
  }

  return true;
}

/**
 * Reconciles local and remote (`public.licenses`) paper preference using ISO timestamps.
 * Always keeps the newest valid timestamp:
 * - If remote is newer -> update local.
 * - If local is newer (or remote has no paper/timestamp while local has one) -> push local to DB.
 * - If equal or neither has a timestamp -> keep local, optionally pull valid remote if local never set.
 */
export function reconcilePagePaperState(
  local: PagePaperState,
  remote: { page_paper?: unknown; page_paper_updated_at?: string | null } | null
): PagePaperReconciliationResult {
  const localPaper = parsePagePaperColor(local.paper);
  const localMs = parseIsoTimestampMs(local.updatedAt);

  const remoteHasValidPaper = remote !== null && isValidPagePaperValue(remote.page_paper);
  const remotePaper = remoteHasValidPaper ? (remote.page_paper as PagePaperColor) : null;
  const remoteUpdatedAt =
    remote && typeof remote.page_paper_updated_at === 'string'
      ? remote.page_paper_updated_at
      : null;
  const remoteMs = parseIsoTimestampMs(remoteUpdatedAt);

  // Case 1: Both have valid timestamps -> newest ISO timestamp wins
  if (localMs !== null && remoteMs !== null && remotePaper !== null) {
    if (remoteMs > localMs) {
      return {
        winner: 'remote',
        paper: remotePaper,
        updatedAt: remoteUpdatedAt,
        shouldUpdateLocalFromRemote: true,
        shouldPushLocalToRemote: false,
      };
    }
    if (localMs > remoteMs) {
      return {
        winner: 'local',
        paper: localPaper,
        updatedAt: local.updatedAt,
        shouldUpdateLocalFromRemote: false,
        shouldPushLocalToRemote: true,
      };
    }
    return {
      winner: 'equal',
      paper: localPaper,
      updatedAt: local.updatedAt,
      shouldUpdateLocalFromRemote: false,
      shouldPushLocalToRemote: false,
    };
  }

  // Case 2: Remote has valid paper & timestamp, local never explicitly set
  if (localMs === null && remoteMs !== null && remotePaper !== null) {
    return {
      winner: 'remote',
      paper: remotePaper,
      updatedAt: remoteUpdatedAt,
      shouldUpdateLocalFromRemote: true,
      shouldPushLocalToRemote: false,
    };
  }

  // Case 3: Local has explicit timestamp, remote is empty/null -> push local to DB
  if (localMs !== null && (remoteMs === null || remotePaper === null)) {
    return {
      winner: 'local',
      paper: localPaper,
      updatedAt: local.updatedAt,
      shouldUpdateLocalFromRemote: false,
      shouldPushLocalToRemote: true,
    };
  }

  // Case 4: Neither has a timestamp, but remote has a valid paper value while local is default unset
  if (localMs === null && remoteMs === null && remotePaper !== null && remotePaper !== localPaper) {
    return {
      winner: 'remote',
      paper: remotePaper,
      updatedAt: null,
      shouldUpdateLocalFromRemote: true,
      shouldPushLocalToRemote: false,
    };
  }

  return {
    winner: 'equal',
    paper: localPaper,
    updatedAt: local.updatedAt,
    shouldUpdateLocalFromRemote: false,
    shouldPushLocalToRemote: false,
  };
}
