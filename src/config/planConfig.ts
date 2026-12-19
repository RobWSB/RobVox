/**
 * RobVox — Aplicativo de Leitura e Narração
 * Desenvolvedor: RWSB Ecossistema de Soluções Inteligentes
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 RWSB Ecossistema de Soluções Inteligentes. Todos os direitos reservados.
 */

import { APP_VERSION_NUMBER } from '../config.js';

export type CommercialPlanId = 'free' | 'basic' | 'plus';

/**
 * Legacy-compatible plan alias (`pro` normalizes to `plus`).
 */
export type PlanStatus = CommercialPlanId | 'pro';

export interface PlanCapabilities {
  id: CommercialPlanId;
  /** Max simultaneous user-imported PDFs in browser on Free plan (null = unlimited) */
  browserImportLimit: number | null;
  /** Max total cumulative user-imported PDFs during Free browser trial (1st file + 1 swap = 2) */
  browserTrialTotalLimit: number | null;
  /** Max user PDFs in installed app (Free: 5 cumulative, Basic: 10 simultaneous slots, Plus: unlimited) */
  installedImportLimit: number | null;
  /** Basic plan monthly replacements allowed per slot (null = not applicable / unlimited) */
  monthlySwapsPerSlot: number | null;
  /** Free plan tasting sample: max narrated pages per PDF (null = unlimited) */
  maxNarratedPagesPerBook: number | null;
  /** Monthly offline narrated pages quota (null = unlimited, 0 = locked) */
  monthlyOfflinePagesLimit: number | null;
  /** Monthly instant camera reading captures (null = unlimited, 0 = locked) */
  monthlyCameraCapturesLimit: number | null;
  /** Monthly translated pages quota (null = unlimited, 0 = locked) */
  monthlyTranslatedPagesLimit: number | null;
  allowThemeCustomization: boolean;
  allowHighlightsAndNotes: boolean;
  allowContinuousNarration: boolean;
  allowPiperVoice: boolean;
  allowKokoroVoice: boolean;
  allowCameraReading: boolean;
  allowTranslation: boolean;
  allowOfflineNarration: boolean;
}

function isDevelopmentRuntime(): boolean {
  try {
    return Boolean(
      (import.meta as ImportMeta & { env?: { DEV?: boolean } }).env?.DEV
    );
  } catch {
    return false;
  }
}

/**
 * Central commercial 3-plan & release configuration for RobVox.
 *
 * Subscriptions remain officially LOCKED (`defaultUserPlan: 'free'`,
 * `subscriptionsEnabled: false`) until commercial billing is connected.
 * Local Owner Mode setup & plan simulation are restricted strictly to DEV builds
 * so production users can never self-elevate their plan via client-side storage.
 */
export const PLAN_CONFIG = {
  /** Real end-user default plan until subscription checkout is integrated */
  defaultUserPlan: 'free' as CommercialPlanId,
  /** Backward-compatible alias for `defaultUserPlan` */
  userPlan: 'free' as CommercialPlanId,
  /** Master lock for paid checkout / subscription activation */
  subscriptionsEnabled: false,
  /** Legacy alias kept in sync with `subscriptionsEnabled` */
  plusSubscriptionEnabled: false,
  /** Allows local Owner password setup strictly in development builds (never in production) */
  allowLocalOwnerSetup: isDevelopmentRuntime(),
  /** Strict lock on Plus voices (Kokoro Dora & Alex) on non-Plus plans */
  allowPlusVoicePreview: false,
  /** Free plan browser simultaneous active PDFs limit (1 PDF at a time) */
  browserImportLimit: 1,
  /** Free plan browser total trial PDFs limit (1st file + 1 swap = 2 PDFs total) */
  browserTrialTotalLimit: 2,
  /** Free plan installed mobile app import limit (up to 3 PDFs) */
  installedImportLimit: 3,
  /** Free plan narration tasting limit per PDF */
  freeNarrationPagesPerBook: 2,
  /** Legacy Basic slots field retained for schema compatibility (Basic now has unlimited local library) */
  basicSimultaneousSlots: 10,
  /** Legacy Basic swaps field retained for schema compatibility (Basic has no slot rotation) */
  basicMonthlySwapsPerSlot: 2,
  /** Basic plan monthly offline narrated pages */
  basicMonthlyOfflinePages: 20,
  /** Legacy camera captures quota (Camera / Capturas is now Plus-exclusive) */
  basicMonthlyCameraCaptures: 0,
  /** Basic plan monthly translated pages */
  basicMonthlyTranslatedPages: 20,
  /** Current commercial app release version */
  appVersion: APP_VERSION_NUMBER,
} as const;

export const COMMERCIAL_PLAN_MATRIX: Record<CommercialPlanId, PlanCapabilities> = {
  free: {
    id: 'free',
    browserImportLimit: PLAN_CONFIG.browserImportLimit,
    browserTrialTotalLimit: PLAN_CONFIG.browserTrialTotalLimit,
    installedImportLimit: PLAN_CONFIG.installedImportLimit,
    monthlySwapsPerSlot: 0,
    maxNarratedPagesPerBook: PLAN_CONFIG.freeNarrationPagesPerBook,
    monthlyOfflinePagesLimit: 0,
    monthlyCameraCapturesLimit: 0,
    monthlyTranslatedPagesLimit: 0,
    allowThemeCustomization: false,
    allowHighlightsAndNotes: false,
    allowContinuousNarration: false,
    allowPiperVoice: false,
    allowKokoroVoice: false,
    allowCameraReading: false,
    allowTranslation: false,
    allowOfflineNarration: false,
  },
  basic: {
    id: 'basic',
    browserImportLimit: null,
    browserTrialTotalLimit: null,
    installedImportLimit: null,
    monthlySwapsPerSlot: null,
    maxNarratedPagesPerBook: null,
    monthlyOfflinePagesLimit: null,
    monthlyCameraCapturesLimit: 0,
    monthlyTranslatedPagesLimit: PLAN_CONFIG.basicMonthlyTranslatedPages,
    allowThemeCustomization: false,
    allowHighlightsAndNotes: true,
    allowContinuousNarration: true,
    allowPiperVoice: true,
    allowKokoroVoice: false,
    allowCameraReading: false,
    allowTranslation: true,
    allowOfflineNarration: true,
  },
  plus: {
    id: 'plus',
    browserImportLimit: null,
    browserTrialTotalLimit: null,
    installedImportLimit: null,
    monthlySwapsPerSlot: null,
    maxNarratedPagesPerBook: null,
    monthlyOfflinePagesLimit: null,
    monthlyCameraCapturesLimit: null,
    monthlyTranslatedPagesLimit: null,
    allowThemeCustomization: true,
    allowHighlightsAndNotes: true,
    allowContinuousNarration: true,
    allowPiperVoice: true,
    allowKokoroVoice: true,
    allowCameraReading: true,
    allowTranslation: true,
    allowOfflineNarration: true,
  },
};

export function normalizePlanId(raw: unknown): CommercialPlanId {
  if (raw === 'plus' || raw === 'pro') return 'plus';
  if (raw === 'basic') return 'basic';
  return 'free';
}

export function isPlusActive(planStatus: PlanStatus = PLAN_CONFIG.defaultUserPlan): boolean {
  const normalized = normalizePlanId(planStatus);
  return normalized === 'plus' && PLAN_CONFIG.subscriptionsEnabled;
}
