/**
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 */

import {
  PLAN_CONFIG,
  normalizePlanId,
  type CommercialPlanId,
  type PlanStatus,
} from '../config/planConfig';
import {
  evaluateBasicSlotAvailability,
  type MonthlyPlanUsageState,
} from '../services/planManager';

export type { CommercialPlanId, PlanStatus };

export type ImportGateReason =
  | 'none'
  | 'install-required'
  | 'plus-limit-reached'
  | 'basic-slots-limit-reached';

export const PLAN_LIMITS_CONFIG = {
  browserImportLimit: PLAN_CONFIG.browserImportLimit,
  installedImportLimit: PLAN_CONFIG.installedImportLimit,
  basicSimultaneousSlots: PLAN_CONFIG.basicSimultaneousSlots,
  basicMonthlySwapsPerSlot: PLAN_CONFIG.basicMonthlySwapsPerSlot,
  allowPlusVoicePreview: PLAN_CONFIG.allowPlusVoicePreview,
  plusSubscriptionEnabled: PLAN_CONFIG.subscriptionsEnabled,
} as const;

export interface PlusVoiceAccessEvaluation {
  allowed: boolean;
  isPreview: boolean;
  badgeLabel: string;
  lockedReason: string | null;
}

/**
 * Evaluates access to the Plus expressive offline voice pack (Kokoro — Dora & Alex).
 * Strictly requires RobVox Plus (or Owner simulating Plus).
 */
export function evaluatePlusVoiceAccess(params: {
  planStatus: PlanStatus;
  allowPlusVoicePreview?: boolean;
}): PlusVoiceAccessEvaluation {
  const normalized = normalizePlanId(params.planStatus);
  const previewEnabled = params.allowPlusVoicePreview ?? PLAN_LIMITS_CONFIG.allowPlusVoicePreview;

  if (normalized === 'plus') {
    return {
      allowed: true,
      isPreview: false,
      badgeLabel: 'RobVox Plus • Incluso',
      lockedReason: null,
    };
  }

  if (previewEnabled) {
    return {
      allowed: true,
      isPreview: true,
      badgeLabel: 'RobVox Plus • Prévia liberada',
      lockedReason: null,
    };
  }

  return {
    allowed: false,
    isPreview: false,
    badgeLabel: 'Exclusivo RobVox Plus',
    lockedReason: 'As vozes expressivas Dora e Alex são exclusivas do plano RobVox Plus.',
  };
}

/**
 * Evaluates access to the lightweight offline voice pack (Piper — Faber).
 * Unlocked on Básico and Plus; locked on Free.
 */
export function evaluatePiperVoiceAccess(params: {
  planStatus: PlanStatus;
}): { allowed: boolean; requiredPlan: 'basic' | null; lockedReason: string | null } {
  const normalized = normalizePlanId(params.planStatus);
  if (normalized === 'basic' || normalized === 'plus') {
    return { allowed: true, requiredPlan: null, lockedReason: null };
  }
  return {
    allowed: false,
    requiredPlan: 'basic',
    lockedReason: 'Disponível nos planos RobVox Básico e Plus.',
  };
}

export const BROWSER_IMPORTS_STORAGE_KEY = 'robvox_browser_user_imports_count';
export const INSTALLED_IMPORTS_STORAGE_KEY = 'robvox_installed_user_imports_count';
export const PLAN_STATUS_STORAGE_KEY = 'robvox_plan_status';

export function parseImportCounter(rawValue: string | null | undefined): number {
  if (!rawValue) return 0;
  const parsed = Number.parseInt(rawValue, 10);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return parsed;
}

export function parsePlanStatus(rawValue: string | null | undefined): CommercialPlanId {
  return normalizePlanId(rawValue);
}

export interface ImportAccessEvaluation {
  allowed: boolean;
  maxFilesToProcess: number;
  gateReason: ImportGateReason;
  gateAfterBatch: ImportGateReason;
  remainingSlots: number | null;
}

/**
 * Centralized 3-plan import limit evaluator:
 * - Plus (or legacy 'pro'): unlimited imports in both browser and installed app.
 * - Basic: 10 simultaneous Shelf slots with up to 2 monthly swaps per slot (never deletes existing books on downgrade).
 * - Free (Browser): up to 1 user-imported PDF; 2nd+ triggers install modal.
 * - Free (Installed): up to 5 user-imported PDFs; 6th+ triggers commercial Plans modal.
 */
export function evaluateImportAccess(params: {
  planStatus: PlanStatus;
  isInstalled: boolean;
  browserImportsCount: number;
  installedImportsCount: number;
  incomingFileCount?: number;
  monthlyUsage?: MonthlyPlanUsageState | null;
  currentShelfBookCount?: number;
}): ImportAccessEvaluation {
  const incoming = Math.max(1, Math.floor(params.incomingFileCount ?? 1));
  const normalized = normalizePlanId(params.planStatus);

  if (normalized === 'plus') {
    return {
      allowed: true,
      maxFilesToProcess: incoming,
      gateReason: 'none',
      gateAfterBatch: 'none',
      remainingSlots: null,
    };
  }

  if (normalized === 'basic') {
    if (params.monthlyUsage) {
      const slotInfo = evaluateBasicSlotAvailability(
        params.monthlyUsage,
        params.currentShelfBookCount
      );
      if (slotInfo.availableSlotsToImport <= 0) {
        return {
          allowed: false,
          maxFilesToProcess: 0,
          gateReason: 'basic-slots-limit-reached',
          gateAfterBatch: 'basic-slots-limit-reached',
          remainingSlots: 0,
        };
      }
      return {
        allowed: true,
        maxFilesToProcess: Math.min(slotInfo.availableSlotsToImport, incoming),
        gateReason: 'none',
        gateAfterBatch:
          incoming > slotInfo.availableSlotsToImport ? 'basic-slots-limit-reached' : 'none',
        remainingSlots: slotInfo.availableSlotsToImport,
      };
    }

    const usedBasic = Math.max(0, params.currentShelfBookCount ?? 0);
    const remainingBasic = Math.max(0, PLAN_LIMITS_CONFIG.basicSimultaneousSlots - usedBasic);
    if (remainingBasic <= 0) {
      return {
        allowed: false,
        maxFilesToProcess: 0,
        gateReason: 'basic-slots-limit-reached',
        gateAfterBatch: 'basic-slots-limit-reached',
        remainingSlots: 0,
      };
    }
    return {
      allowed: true,
      maxFilesToProcess: Math.min(remainingBasic, incoming),
      gateReason: 'none',
      gateAfterBatch: incoming > remainingBasic ? 'basic-slots-limit-reached' : 'none',
      remainingSlots: remainingBasic,
    };
  }

  // Free plan
  if (!params.isInstalled) {
    const used = Math.max(0, params.browserImportsCount);
    const remaining = Math.max(0, PLAN_LIMITS_CONFIG.browserImportLimit - used);

    if (remaining <= 0) {
      return {
        allowed: false,
        maxFilesToProcess: 0,
        gateReason: 'install-required',
        gateAfterBatch: 'install-required',
        remainingSlots: 0,
      };
    }

    return {
      allowed: true,
      maxFilesToProcess: Math.min(remaining, incoming),
      gateReason: 'none',
      gateAfterBatch: incoming > remaining ? 'install-required' : 'none',
      remainingSlots: remaining,
    };
  }

  // Installed app on Free plan: independent 5-file allowance
  const usedInstalled = Math.max(0, params.installedImportsCount);
  const remainingInstalled = Math.max(0, PLAN_LIMITS_CONFIG.installedImportLimit - usedInstalled);

  if (remainingInstalled <= 0) {
    return {
      allowed: false,
      maxFilesToProcess: 0,
      gateReason: 'plus-limit-reached',
      gateAfterBatch: 'plus-limit-reached',
      remainingSlots: 0,
    };
  }

  return {
    allowed: true,
    maxFilesToProcess: Math.min(remainingInstalled, incoming),
    gateReason: 'none',
    gateAfterBatch: incoming > remainingInstalled ? 'plus-limit-reached' : 'none',
    remainingSlots: remainingInstalled,
  };
}

export interface InstalledFreeUsageInfo {
  visible: boolean;
  used: number;
  limit: number;
  percent: number;
  isLimitReached: boolean;
  label: string;
}

export function getInstalledFreeUsage(params: {
  planStatus: PlanStatus;
  isInstalled: boolean;
  installedImportsCount: number;
}): InstalledFreeUsageInfo {
  const normalized = normalizePlanId(params.planStatus);
  const limit = PLAN_LIMITS_CONFIG.installedImportLimit;
  const used = Math.min(limit, Math.max(0, Math.floor(params.installedImportsCount)));
  const percent = Math.min(100, Math.round((used / limit) * 100));
  const visible = params.isInstalled && normalized === 'free';

  return {
    visible,
    used,
    limit,
    percent,
    isLimitReached: used >= limit,
    label: `Plano Free • ${used} de ${limit} arquivos usados`,
  };
}
