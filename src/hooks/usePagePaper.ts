import { useCallback, useEffect, useState } from 'react';
import type { ActiveOnlineLicenseState } from '../utils/licenseLogic';
import {
  PAGE_PAPER_CHANGE_EVENT,
  PAGE_PAPER_STORAGE_KEY,
  isOnlineLicenseEligibleForPaperSync,
  type PagePaperColor,
  type PagePaperState,
} from '../utils/pagePaper';
import {
  pushPagePaperToSupabase,
  readLocalPagePaperState,
  syncPagePaperWithSupabase,
  writeLocalPagePaperState,
} from '../services/pagePaperSync';

interface UsePagePaperOptions {
  onlineLicense: ActiveOnlineLicenseState | null;
  /** Sync immediately when this hook mounts (e.g., on App open and Reader open). */
  syncOnMount?: boolean;
  /** Sync when tab/app returns to foreground (`visibilitychange` -> `visible`). */
  syncOnVisibilityChange?: boolean;
}

export function usePagePaper({
  onlineLicense,
  syncOnMount = true,
  syncOnVisibilityChange = true,
}: UsePagePaperOptions) {
  const [paperState, setPaperState] = useState<PagePaperState>(() => readLocalPagePaperState());

  // Stay synchronized across App and Reader instances via custom event & storage event
  useEffect(() => {
    const handleCustomEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<PagePaperState>).detail;
      if (detail) {
        setPaperState(detail);
      } else {
        setPaperState(readLocalPagePaperState());
      }
    };
    const handleStorageEvent = (ev: StorageEvent) => {
      if (ev.key === PAGE_PAPER_STORAGE_KEY || ev.key === null) {
        setPaperState(readLocalPagePaperState());
      }
    };
    window.addEventListener(PAGE_PAPER_CHANGE_EVENT, handleCustomEvent);
    window.addEventListener('storage', handleStorageEvent);
    return () => {
      window.removeEventListener(PAGE_PAPER_CHANGE_EVENT, handleCustomEvent);
      window.removeEventListener('storage', handleStorageEvent);
    };
  }, []);

  const syncNow = useCallback(async () => {
    if (!isOnlineLicenseEligibleForPaperSync(onlineLicense)) {
      return;
    }
    const next = await syncPagePaperWithSupabase(onlineLicense);
    setPaperState(next);
  }, [onlineLicense]);

  // Sync on mount (app startup or entering Reader) and whenever active online license changes
  useEffect(() => {
    if (!syncOnMount) return;
    void syncNow();
  }, [syncNow, syncOnMount]);

  // Sync on visibilitychange -> visible (no Supabase Realtime)
  useEffect(() => {
    if (!syncOnVisibilityChange) return;
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void syncNow();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [syncNow, syncOnVisibilityChange]);

  const setPagePaper = useCallback(
    (nextPaper: PagePaperColor) => {
      const nowIso = new Date().toISOString();
      const written = writeLocalPagePaperState(nextPaper, nowIso);
      setPaperState(written);
      if (isOnlineLicenseEligibleForPaperSync(onlineLicense)) {
        void pushPagePaperToSupabase(onlineLicense, written);
      }
    },
    [onlineLicense]
  );

  return {
    pagePaper: paperState.paper,
    pagePaperUpdatedAt: paperState.updatedAt,
    setPagePaper,
    syncNow,
  };
}
