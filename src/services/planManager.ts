/**
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 */

import {
  COMMERCIAL_PLAN_MATRIX,
  PLAN_CONFIG,
  normalizePlanId,
  type CommercialPlanId,
} from '../config/planConfig';

export type CommercialFeatureId =
  | 'pdf-import'
  | 'theme-customization'
  | 'highlights-notes'
  | 'narration-continuous'
  | 'piper-voice'
  | 'kokoro-voice'
  | 'camera-reading'
  | 'translation'
  | 'offline-narration';

export interface BasicSlotRecord {
  slotId: number;
  bookId: string | null;
  /** Whether the slot's initial monthly placement has already been used in the active YYYY-MM cycle */
  initialUsedThisMonth: boolean;
  /** Number of replacements performed in this slot during the active YYYY-MM cycle (0..2) */
  swapsUsedThisMonth: number;
}

export interface MonthlyPlanUsageState {
  cycleKey: string;
  slots: BasicSlotRecord[];
  /** Distinct 1-based page numbers narrated per bookId under the Free plan (capped at 2 per PDF) */
  freeNarratedPagesByBook: Record<string, number[]>;
  /** Distinct page keys (`bookId:page`) narrated offline this month in Basic plan (max 20) */
  offlineNarratedPageKeysThisMonth: string[];
  /** Camera Reading captures consumed this month in Basic plan (max 10) */
  cameraUsesThisMonth: number;
  /** Distinct translated page keys (`pdfHash:page:targetLang`) consumed this month in Basic plan (max 20) */
  translatedPageKeysThisMonth: string[];
  /** Cumulative Free browser trial imports used (0, 1, or 2 — 1st file + 1 swap), persisted in encrypted vault */
  browserTrialImportsUsed?: number;
  /** Book IDs currently active on the Shelf from Free browser trial imports (max 1 active at a time) */
  browserTrialActiveBookIds?: string[];
}

export function getCurrentCycleKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

export function createInitialBasicSlots(existingBookIds: ReadonlyArray<string> = []): BasicSlotRecord[] {
  const totalSlots = PLAN_CONFIG.basicSimultaneousSlots;
  const slots: BasicSlotRecord[] = [];
  for (let i = 0; i < totalSlots; i += 1) {
    const bookId = existingBookIds[i] ?? null;
    slots.push({
      slotId: i + 1,
      bookId,
      initialUsedThisMonth: bookId !== null,
      swapsUsedThisMonth: 0,
    });
  }
  return slots;
}

export function createInitialMonthlyUsage(
  cycleKey: string = getCurrentCycleKey(),
  existingBookIds: ReadonlyArray<string> = []
): MonthlyPlanUsageState {
  return {
    cycleKey,
    slots: createInitialBasicSlots(existingBookIds),
    freeNarratedPagesByBook: {},
    offlineNarratedPageKeysThisMonth: [],
    cameraUsesThisMonth: 0,
    translatedPageKeysThisMonth: [],
    browserTrialImportsUsed: 0,
    browserTrialActiveBookIds: [],
  };
}

/**
 * Automatically resets monthly quotas and per-slot swap counters when `YYYY-MM` changes,
 * while preserving all books currently occupying Shelf slots and cumulative browser trial count.
 */
export function rolloverMonthlyUsageIfNeeded(
  state: MonthlyPlanUsageState,
  currentCycleKey: string = getCurrentCycleKey()
): MonthlyPlanUsageState {
  const normalizedBrowserUsed = Math.max(0, Math.floor(state.browserTrialImportsUsed ?? 0));
  const normalizedTrialIds = Array.isArray(state.browserTrialActiveBookIds)
    ? state.browserTrialActiveBookIds
    : [];

  if (state.cycleKey === currentCycleKey) {
    if (
      state.browserTrialImportsUsed === normalizedBrowserUsed &&
      Array.isArray(state.browserTrialActiveBookIds)
    ) {
      return state;
    }
    return {
      ...state,
      browserTrialImportsUsed: normalizedBrowserUsed,
      browserTrialActiveBookIds: normalizedTrialIds,
    };
  }

  return {
    cycleKey: currentCycleKey,
    slots: state.slots.map((slot) => ({
      slotId: slot.slotId,
      bookId: slot.bookId,
      initialUsedThisMonth: slot.bookId !== null,
      swapsUsedThisMonth: 0,
    })),
    freeNarratedPagesByBook: { ...state.freeNarratedPagesByBook },
    offlineNarratedPageKeysThisMonth: [],
    cameraUsesThisMonth: 0,
    translatedPageKeysThisMonth: [],
    browserTrialImportsUsed: normalizedBrowserUsed,
    browserTrialActiveBookIds: [...normalizedTrialIds],
  };
}

/**
 * Keeps Basic slots aligned with books actually present on the Shelf without ever deleting
 * user books on plan downgrade.
 */
export function reconcileBasicSlotsWithBooks(
  state: MonthlyPlanUsageState,
  currentBookIds: ReadonlyArray<string>
): MonthlyPlanUsageState {
  const bookSet = new Set(currentBookIds);
  let changed = false;

  const nextSlots = state.slots.map((slot) => {
    if (slot.bookId && !bookSet.has(slot.bookId)) {
      changed = true;
      return { ...slot, bookId: null };
    }
    return { ...slot };
  });

  const assignedSet = new Set(nextSlots.map((s) => s.bookId).filter(Boolean) as string[]);
  const unassigned = currentBookIds.filter((id) => !assignedSet.has(id));

  for (const bookId of unassigned) {
    const emptySlot = nextSlots.find((s) => s.bookId === null);
    if (!emptySlot) break;
    emptySlot.bookId = bookId;
    if (!emptySlot.initialUsedThisMonth) {
      emptySlot.initialUsedThisMonth = true;
    }
    changed = true;
  }

  const prevTrialIds = Array.isArray(state.browserTrialActiveBookIds)
    ? state.browserTrialActiveBookIds
    : [];
  const nextTrialIds = prevTrialIds.filter((id) => bookSet.has(id));
  if (nextTrialIds.length !== prevTrialIds.length) {
    changed = true;
  }

  return changed
    ? { ...state, slots: nextSlots, browserTrialActiveBookIds: nextTrialIds }
    : state;
}

/**
 * Resolves the active effective plan taking Owner Mode simulation into account.
 * Real end users remain strictly on `realPlan` (default 'free').
 */
export function getEffectivePlan(params: {
  realPlan: CommercialPlanId;
  ownerModeActive: boolean;
  ownerSimulatedPlan: CommercialPlanId;
}): CommercialPlanId {
  if (params.ownerModeActive) {
    return normalizePlanId(params.ownerSimulatedPlan);
  }
  return normalizePlanId(params.realPlan);
}

export function getRequiredPlanForFeature(feature: CommercialFeatureId): 'basic' | 'plus' {
  switch (feature) {
    case 'kokoro-voice':
      return 'plus';
    case 'theme-customization':
    case 'highlights-notes':
    case 'narration-continuous':
    case 'piper-voice':
    case 'camera-reading':
    case 'translation':
    case 'offline-narration':
    case 'pdf-import':
    default:
      return 'basic';
  }
}

export interface FeatureAccessResult {
  allowed: boolean;
  requiredPlan: 'basic' | 'plus' | null;
}

export function evaluateFeatureAccess(
  plan: CommercialPlanId,
  feature: CommercialFeatureId
): FeatureAccessResult {
  const caps = COMMERCIAL_PLAN_MATRIX[plan];
  switch (feature) {
    case 'theme-customization':
      return caps.allowThemeCustomization
        ? { allowed: true, requiredPlan: null }
        : { allowed: false, requiredPlan: 'basic' };
    case 'highlights-notes':
      return caps.allowHighlightsAndNotes
        ? { allowed: true, requiredPlan: null }
        : { allowed: false, requiredPlan: 'basic' };
    case 'narration-continuous':
      return caps.allowContinuousNarration
        ? { allowed: true, requiredPlan: null }
        : { allowed: false, requiredPlan: 'basic' };
    case 'piper-voice':
      return caps.allowPiperVoice
        ? { allowed: true, requiredPlan: null }
        : { allowed: false, requiredPlan: 'basic' };
    case 'kokoro-voice':
      return caps.allowKokoroVoice
        ? { allowed: true, requiredPlan: null }
        : { allowed: false, requiredPlan: 'plus' };
    case 'camera-reading':
      return caps.allowCameraReading
        ? { allowed: true, requiredPlan: null }
        : { allowed: false, requiredPlan: 'basic' };
    case 'translation':
      return caps.allowTranslation
        ? { allowed: true, requiredPlan: null }
        : { allowed: false, requiredPlan: 'basic' };
    case 'offline-narration':
      return caps.allowOfflineNarration
        ? { allowed: true, requiredPlan: null }
        : { allowed: false, requiredPlan: 'basic' };
    case 'pdf-import':
    default:
      return { allowed: true, requiredPlan: null };
  }
}

export interface BasicSlotAvailability {
  availableSlotsToImport: number;
  occupiedSlots: number;
  totalSlots: number;
  lockedEmptySlots: number;
  totalSwapsRemainingThisMonth: number;
  maxSwapsPerSlot: number;
  /** True when user holds > 10 books from a previous downgrade — blocks new imports without deleting files */
  overDowngradeLimit: boolean;
}

export function evaluateBasicSlotAvailability(
  state: MonthlyPlanUsageState,
  currentShelfBookCount?: number
): BasicSlotAvailability {
  const maxSwaps = PLAN_CONFIG.basicMonthlySwapsPerSlot;
  const totalSlots = state.slots.length;
  let occupiedSlots = 0;
  let availableSlotsToImport = 0;
  let lockedEmptySlots = 0;
  let totalSwapsRemainingThisMonth = 0;

  for (const slot of state.slots) {
    totalSwapsRemainingThisMonth += Math.max(0, maxSwaps - slot.swapsUsedThisMonth);
    if (slot.bookId !== null) {
      occupiedSlots += 1;
    } else if (!slot.initialUsedThisMonth || slot.swapsUsedThisMonth < maxSwaps) {
      availableSlotsToImport += 1;
    } else {
      lockedEmptySlots += 1;
    }
  }

  const actualCount = Math.max(occupiedSlots, currentShelfBookCount ?? occupiedSlots);
  const overDowngradeLimit = actualCount >= totalSlots && availableSlotsToImport === 0;

  return {
    availableSlotsToImport: actualCount >= totalSlots ? 0 : availableSlotsToImport,
    occupiedSlots: actualCount,
    totalSlots,
    lockedEmptySlots,
    totalSwapsRemainingThisMonth,
    maxSwapsPerSlot: maxSwaps,
    overDowngradeLimit,
  };
}

/**
 * Checks whether deleting `bookId` under the Basic plan will leave its slot locked
 * until the next monthly renewal (all 2 monthly swaps already exhausted).
 */
export function shouldWarnBeforeDeletingBookInBasic(
  plan: CommercialPlanId,
  state: MonthlyPlanUsageState,
  bookId: string
): boolean {
  if (plan !== 'basic') return false;
  const slot = state.slots.find((s) => s.bookId === bookId);
  if (!slot) return false;
  return slot.initialUsedThisMonth && slot.swapsUsedThisMonth >= PLAN_CONFIG.basicMonthlySwapsPerSlot;
}

/**
 * Places a newly imported book into the first eligible Basic slot.
 * Priority: untouched empty slot first, then empty slot with remaining monthly swaps.
 */
export function recordBookImportedIntoBasicSlot(
  state: MonthlyPlanUsageState,
  bookId: string
): { updated: MonthlyPlanUsageState; assignedSlotId: number | null } {
  const maxSwaps = PLAN_CONFIG.basicMonthlySwapsPerSlot;
  const untouchedIdx = state.slots.findIndex(
    (s) => s.bookId === null && !s.initialUsedThisMonth
  );
  const swapIdx =
    untouchedIdx >= 0
      ? untouchedIdx
      : state.slots.findIndex((s) => s.bookId === null && s.swapsUsedThisMonth < maxSwaps);

  if (swapIdx < 0) {
    return { updated: state, assignedSlotId: null };
  }

  const nextSlots = state.slots.map((slot, idx) => {
    if (idx !== swapIdx) return slot;
    if (!slot.initialUsedThisMonth) {
      return {
        ...slot,
        bookId,
        initialUsedThisMonth: true,
      };
    }
    return {
      ...slot,
      bookId,
      swapsUsedThisMonth: slot.swapsUsedThisMonth + 1,
    };
  });

  return {
    updated: { ...state, slots: nextSlots },
    assignedSlotId: nextSlots[swapIdx].slotId,
  };
}

/**
 * Frees the Basic slot occupied by `bookId` on deletion while keeping monthly swap history intact.
 */
export function recordBookDeletedFromBasicSlot(
  state: MonthlyPlanUsageState,
  bookId: string
): MonthlyPlanUsageState {
  let changed = false;
  const nextSlots = state.slots.map((slot) => {
    if (slot.bookId !== bookId) return slot;
    changed = true;
    return {
      ...slot,
      bookId: null,
    };
  });

  const nextFreeMap = { ...state.freeNarratedPagesByBook };
  if (bookId in nextFreeMap) {
    delete nextFreeMap[bookId];
    changed = true;
  }

  const prevTrialIds = Array.isArray(state.browserTrialActiveBookIds)
    ? state.browserTrialActiveBookIds
    : [];
  const nextTrialIds = prevTrialIds.filter((id) => id !== bookId);
  if (nextTrialIds.length !== prevTrialIds.length) {
    changed = true;
  }

  return changed
    ? {
        ...state,
        slots: nextSlots,
        freeNarratedPagesByBook: nextFreeMap,
        browserTrialActiveBookIds: nextTrialIds,
      }
    : state;
}

/**
 * Records a user-imported PDF during the Free browser trial (1 active at a time, max 2 total).
 */
export function recordFreeBrowserTrialImport(
  state: MonthlyPlanUsageState,
  importedBookIds: ReadonlyArray<string>
): MonthlyPlanUsageState {
  if (importedBookIds.length === 0) return state;
  const currentUsed = Math.max(0, Math.floor(state.browserTrialImportsUsed ?? 0));
  const nextUsed = Math.min(
    PLAN_CONFIG.browserTrialTotalLimit,
    currentUsed + importedBookIds.length
  );
  const existingActive = Array.isArray(state.browserTrialActiveBookIds)
    ? state.browserTrialActiveBookIds
    : [];
  const nextActive = Array.from(new Set([...existingActive, ...importedBookIds]));
  return {
    ...state,
    browserTrialImportsUsed: nextUsed,
    browserTrialActiveBookIds: nextActive,
  };
}

export type BrowserTrialDeleteWarningKind = 'none' | 'one-swap-remaining' | 'final-file';

/**
 * Determines which honest confirmation notice to show before deleting a PDF in Free browser mode:
 * - 'one-swap-remaining': deleting the 1st trial PDF (browserTrialImportsUsed === 1)
 * - 'final-file': deleting the 2nd/final trial PDF (browserTrialImportsUsed >= 2)
 * - 'none': starter demo book, installed app, or paid/Beta plan
 */
export function getFreeBrowserTrialDeleteWarning(params: {
  plan: CommercialPlanId;
  isInstalled: boolean;
  state: MonthlyPlanUsageState;
  bookId: string;
}): BrowserTrialDeleteWarningKind {
  if (params.plan !== 'free' || params.isInstalled) return 'none';
  const activeIds = Array.isArray(params.state.browserTrialActiveBookIds)
    ? params.state.browserTrialActiveBookIds
    : [];
  if (!activeIds.includes(params.bookId)) return 'none';

  const used = Math.max(0, Math.floor(params.state.browserTrialImportsUsed ?? 0));
  if (used >= PLAN_CONFIG.browserTrialTotalLimit) {
    return 'final-file';
  }
  if (used === 1) {
    return 'one-swap-remaining';
  }
  return 'none';
}

export interface QuotaConsumptionResult {
  allowed: boolean;
  alreadyCounted: boolean;
  used: number;
  limit: number | null;
  updatedState: MonthlyPlanUsageState;
}

/**
 * Free plan narration tasting sample: allows up to 2 distinct narrated pages per PDF.
 * Basic & Plus plans have unlimited online narration pages.
 */
export function checkAndConsumeFreeNarrationPage(
  plan: CommercialPlanId,
  state: MonthlyPlanUsageState,
  bookId: string,
  pageNumber: number
): QuotaConsumptionResult {
  if (plan !== 'free') {
    return {
      allowed: true,
      alreadyCounted: false,
      used: 0,
      limit: null,
      updatedState: state,
    };
  }

  const limit = PLAN_CONFIG.freeNarrationPagesPerBook;
  const existing = state.freeNarratedPagesByBook[bookId] ?? [];
  if (existing.includes(pageNumber)) {
    return {
      allowed: true,
      alreadyCounted: true,
      used: existing.length,
      limit,
      updatedState: state,
    };
  }

  if (existing.length >= limit) {
    return {
      allowed: false,
      alreadyCounted: false,
      used: existing.length,
      limit,
      updatedState: state,
    };
  }

  const nextPages = [...existing, pageNumber];
  return {
    allowed: true,
    alreadyCounted: false,
    used: nextPages.length,
    limit,
    updatedState: {
      ...state,
      freeNarratedPagesByBook: {
        ...state.freeNarratedPagesByBook,
        [bookId]: nextPages,
      },
    },
  };
}

/**
 * Returns true if the Free user has reached their 2-page tasting limit for this book
 * and is about to turn to a 3rd un-narrated page.
 */
export function hasReachedFreeNarrationLimitForNextPage(
  plan: CommercialPlanId,
  state: MonthlyPlanUsageState,
  bookId: string,
  nextPageNumber: number
): boolean {
  if (plan !== 'free') return false;
  const existing = state.freeNarratedPagesByBook[bookId] ?? [];
  if (existing.includes(nextPageNumber)) return false;
  return existing.length >= PLAN_CONFIG.freeNarrationPagesPerBook;
}

/**
 * Consumes 1 offline narrated page for Basic plan (max 20/month across books).
 * Free plan blocks offline narration; Plus plan is unlimited.
 */
export function checkAndConsumeOfflineNarrationPage(
  plan: CommercialPlanId,
  state: MonthlyPlanUsageState,
  pageKey: string
): QuotaConsumptionResult {
  if (plan === 'plus') {
    return { allowed: true, alreadyCounted: false, used: 0, limit: null, updatedState: state };
  }
  if (plan === 'free') {
    return { allowed: false, alreadyCounted: false, used: 0, limit: 0, updatedState: state };
  }

  const limit = PLAN_CONFIG.basicMonthlyOfflinePages;
  if (state.offlineNarratedPageKeysThisMonth.includes(pageKey)) {
    return {
      allowed: true,
      alreadyCounted: true,
      used: state.offlineNarratedPageKeysThisMonth.length,
      limit,
      updatedState: state,
    };
  }

  if (state.offlineNarratedPageKeysThisMonth.length >= limit) {
    return {
      allowed: false,
      alreadyCounted: false,
      used: state.offlineNarratedPageKeysThisMonth.length,
      limit,
      updatedState: state,
    };
  }

  const nextKeys = [...state.offlineNarratedPageKeysThisMonth, pageKey];
  return {
    allowed: true,
    alreadyCounted: false,
    used: nextKeys.length,
    limit,
    updatedState: {
      ...state,
      offlineNarratedPageKeysThisMonth: nextKeys,
    },
  };
}

/**
 * Consumes 1 Camera Reading capture (Basic: 10/month, Plus: unlimited, Free: locked).
 */
export function checkAndConsumeCameraCapture(
  plan: CommercialPlanId,
  state: MonthlyPlanUsageState
): QuotaConsumptionResult {
  if (plan === 'plus') {
    return { allowed: true, alreadyCounted: false, used: 0, limit: null, updatedState: state };
  }
  if (plan === 'free') {
    return { allowed: false, alreadyCounted: false, used: 0, limit: 0, updatedState: state };
  }

  const limit = PLAN_CONFIG.basicMonthlyCameraCaptures;
  if (state.cameraUsesThisMonth >= limit) {
    return {
      allowed: false,
      alreadyCounted: false,
      used: state.cameraUsesThisMonth,
      limit,
      updatedState: state,
    };
  }

  const nextUsed = state.cameraUsesThisMonth + 1;
  return {
    allowed: true,
    alreadyCounted: false,
    used: nextUsed,
    limit,
    updatedState: {
      ...state,
      cameraUsesThisMonth: nextUsed,
    },
  };
}

/**
 * Consumes 1 translated page credit (Basic: 20 distinct pages/month; cached pages never double-charged).
 * Plus: unlimited. Free: locked.
 */
export function checkAndConsumeTranslatedPage(
  plan: CommercialPlanId,
  state: MonthlyPlanUsageState,
  pageKey: string
): QuotaConsumptionResult {
  if (plan === 'plus') {
    return { allowed: true, alreadyCounted: false, used: 0, limit: null, updatedState: state };
  }
  if (plan === 'free') {
    return { allowed: false, alreadyCounted: false, used: 0, limit: 0, updatedState: state };
  }

  const limit = PLAN_CONFIG.basicMonthlyTranslatedPages;
  if (state.translatedPageKeysThisMonth.includes(pageKey)) {
    return {
      allowed: true,
      alreadyCounted: true,
      used: state.translatedPageKeysThisMonth.length,
      limit,
      updatedState: state,
    };
  }

  if (state.translatedPageKeysThisMonth.length >= limit) {
    return {
      allowed: false,
      alreadyCounted: false,
      used: state.translatedPageKeysThisMonth.length,
      limit,
      updatedState: state,
    };
  }

  const nextKeys = [...state.translatedPageKeysThisMonth, pageKey];
  return {
    allowed: true,
    alreadyCounted: false,
    used: nextKeys.length,
    limit,
    updatedState: {
      ...state,
      translatedPageKeysThisMonth: nextKeys,
    },
  };
}

/**
 * Resets all monthly counters and Free tasting samples for Owner Mode testing
 * without removing any books currently stored on the Shelf.
 */
export function resetMonthlyCountersForTesting(
  state: MonthlyPlanUsageState,
  currentBookIds: ReadonlyArray<string>
): MonthlyPlanUsageState {
  void state;
  return {
    cycleKey: getCurrentCycleKey(),
    slots: createInitialBasicSlots(currentBookIds),
    freeNarratedPagesByBook: {},
    offlineNarratedPageKeysThisMonth: [],
    cameraUsesThisMonth: 0,
    translatedPageKeysThisMonth: [],
    browserTrialImportsUsed: 0,
    browserTrialActiveBookIds: [],
  };
}
