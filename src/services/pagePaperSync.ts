/**
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 *
 * LocalStorage persistence + Supabase `public.licenses` sync for sheet-only paper color.
 * - Uses ONLY `.maybeSingle()` and `.update()` (NO Supabase Realtime).
 * - Syncs ONLY for active online licenses (`basic` or `plus`), excluding Free & offline Beta codes.
 * - Silently ignores network errors so reading is never blocked.
 */

import { getSupabaseClient } from './supabaseClient';
import type { ActiveOnlineLicenseState } from '../utils/licenseLogic';
import {
  PAGE_PAPER_CHANGE_EVENT,
  PAGE_PAPER_STORAGE_KEY,
  PAGE_PAPER_UPDATED_AT_STORAGE_KEY,
  isOnlineLicenseEligibleForPaperSync,
  parsePagePaperColor,
  reconcilePagePaperState,
  type PagePaperColor,
  type PagePaperState,
} from '../utils/pagePaper';

export function readLocalPagePaperState(): PagePaperState {
  if (typeof window === 'undefined') {
    return { paper: 'white', updatedAt: null };
  }
  try {
    const rawPaper = window.localStorage.getItem(PAGE_PAPER_STORAGE_KEY);
    const rawUpdatedAt = window.localStorage.getItem(PAGE_PAPER_UPDATED_AT_STORAGE_KEY);
    return {
      paper: parsePagePaperColor(rawPaper),
      updatedAt: rawUpdatedAt && rawUpdatedAt.trim() ? rawUpdatedAt.trim() : null,
    };
  } catch {
    return { paper: 'white', updatedAt: null };
  }
}

export function writeLocalPagePaperState(
  paper: PagePaperColor,
  updatedAt: string | null = new Date().toISOString()
): PagePaperState {
  const safePaper = parsePagePaperColor(paper);
  const next: PagePaperState = {
    paper: safePaper,
    updatedAt,
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(PAGE_PAPER_STORAGE_KEY, safePaper);
      if (updatedAt) {
        window.localStorage.setItem(PAGE_PAPER_UPDATED_AT_STORAGE_KEY, updatedAt);
      } else {
        window.localStorage.removeItem(PAGE_PAPER_UPDATED_AT_STORAGE_KEY);
      }
    } catch {
      // Ignore private-mode storage failures
    }
    try {
      window.dispatchEvent(
        new CustomEvent<PagePaperState>(PAGE_PAPER_CHANGE_EVENT, { detail: next })
      );
    } catch {
      // Ignore event dispatch failures
    }
  }
  return next;
}

export async function pushPagePaperToSupabase(
  onlineLicense: ActiveOnlineLicenseState | null,
  state: PagePaperState
): Promise<boolean> {
  if (!isOnlineLicenseEligibleForPaperSync(onlineLicense) || !onlineLicense) {
    return false;
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }

  const supabase = getSupabaseClient();
  if (!supabase) return false;

  const updatedAt = state.updatedAt || new Date().toISOString();
  try {
    const { error } = await supabase
      .from('licenses')
      .update({
        page_paper: state.paper,
        page_paper_updated_at: updatedAt,
      })
      .eq('license_key', onlineLicense.licenseKey.trim().toUpperCase());

    return !error;
  } catch {
    // Silently ignore network errors so reading is never interrupted
    return false;
  }
}

export async function syncPagePaperWithSupabase(
  onlineLicense: ActiveOnlineLicenseState | null
): Promise<PagePaperState> {
  const local = readLocalPagePaperState();
  if (!isOnlineLicenseEligibleForPaperSync(onlineLicense) || !onlineLicense) {
    return local;
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return local;
  }

  const supabase = getSupabaseClient();
  if (!supabase) return local;

  const licenseKey = onlineLicense.licenseKey.trim().toUpperCase();
  try {
    const { data, error } = await supabase
      .from('licenses')
      .select('page_paper, page_paper_updated_at')
      .eq('license_key', licenseKey)
      .maybeSingle();

    if (error || !data) {
      return local;
    }

    const reconciled = reconcilePagePaperState(local, {
      page_paper: (data as { page_paper?: unknown }).page_paper,
      page_paper_updated_at: (data as { page_paper_updated_at?: string | null })
        .page_paper_updated_at,
    });

    if (reconciled.shouldUpdateLocalFromRemote) {
      return writeLocalPagePaperState(reconciled.paper, reconciled.updatedAt);
    }

    if (reconciled.shouldPushLocalToRemote) {
      await pushPagePaperToSupabase(onlineLicense, {
        paper: reconciled.paper,
        updatedAt: reconciled.updatedAt,
      });
    }

    return {
      paper: reconciled.paper,
      updatedAt: reconciled.updatedAt,
    };
  } catch {
    // Silently ignore network errors without blocking reading
    return local;
  }
}
