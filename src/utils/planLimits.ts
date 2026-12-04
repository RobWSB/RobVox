import { PLAN_CONFIG, type PlanStatus } from '../config/planConfig';

export type { PlanStatus };

export type ImportGateReason = 'none' | 'install-required' | 'plus-limit-reached';

export const PLAN_LIMITS_CONFIG = {
  browserImportLimit: PLAN_CONFIG.browserImportLimit,
  installedImportLimit: PLAN_CONFIG.installedImportLimit,
  /**
   * Trava oficial do modo RobVox Plus:
   * Controlada em `src/config/planConfig.ts` (`allowPlusVoicePreview: false`).
   */
  allowPlusVoicePreview: PLAN_CONFIG.allowPlusVoicePreview,
  plusSubscriptionEnabled: PLAN_CONFIG.plusSubscriptionEnabled,
} as const;

export interface PlusVoiceAccessEvaluation {
  allowed: boolean;
  isPreview: boolean;
  badgeLabel: string;
  lockedReason: string | null;
}

/**
 * Evaluates access to the Plus expressive offline voice pack (Kokoro).
 * Connected directly to `planStatus` and `allowPlusVoicePreview` so future
 * subscription gating requires changing only a single line.
 */
export function evaluatePlusVoiceAccess(params: {
  planStatus: PlanStatus;
  allowPlusVoicePreview?: boolean;
}): PlusVoiceAccessEvaluation {
  const previewEnabled = params.allowPlusVoicePreview ?? PLAN_LIMITS_CONFIG.allowPlusVoicePreview;

  if (params.planStatus === 'pro') {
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
    badgeLabel: 'RobVox Plus',
    lockedReason: 'Disponível para assinantes do RobVox Plus.',
  };
}

export const BROWSER_IMPORTS_STORAGE_KEY = 'robvox_browser_user_imports_count';
export const INSTALLED_IMPORTS_STORAGE_KEY = 'robvox_installed_user_imports_count';
export const PLAN_STATUS_STORAGE_KEY = 'robvox_plan_status';

/**
 * Safely parses a persisted user import counter.
 * Demo/sample books preloaded on first run are never recorded in these counters.
 */
export function parseImportCounter(rawValue: string | null | undefined): number {
  if (!rawValue) return 0;
  const parsed = Number.parseInt(rawValue, 10);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return parsed;
}

/**
 * Safely resolves the active subscription tier.
 * Defaults to 'free' until connected to a real subscription backend.
 */
export function parsePlanStatus(rawValue: string | null | undefined): PlanStatus {
  return rawValue === 'pro' ? 'pro' : 'free';
}

export interface ImportAccessEvaluation {
  allowed: boolean;
  maxFilesToProcess: number;
  gateReason: ImportGateReason;
  gateAfterBatch: ImportGateReason;
  remainingSlots: number | null;
}

/**
 * Centralized 3-stage import limit evaluator:
 * - Pro plan: unlimited imports in both browser and installed app.
 * - Stage 1 (Browser, Free): up to 1 user-imported PDF; 2nd+ triggers install modal.
 * - Stage 2 (Installed, Free): up to 5 new user-imported PDFs tracked independently.
 * - Stage 3 (Installed, Free, >= 5): blocks further imports and opens RobVox Plus modal.
 */
export function evaluateImportAccess(params: {
  planStatus: PlanStatus;
  isInstalled: boolean;
  browserImportsCount: number;
  installedImportsCount: number;
  incomingFileCount?: number;
}): ImportAccessEvaluation {
  const incoming = Math.max(1, Math.floor(params.incomingFileCount ?? 1));

  if (params.planStatus === 'pro') {
    return {
      allowed: true,
      maxFilesToProcess: incoming,
      gateReason: 'none',
      gateAfterBatch: 'none',
      remainingSlots: null,
    };
  }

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

  // Installed app on free tier: independent 5-file allowance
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

/**
 * Computes the discreet free-plan usage indicator shown only when running
 * the installed app on the free plan.
 */
export function getInstalledFreeUsage(params: {
  planStatus: PlanStatus;
  isInstalled: boolean;
  installedImportsCount: number;
}): InstalledFreeUsageInfo {
  const limit = PLAN_LIMITS_CONFIG.installedImportLimit;
  const used = Math.min(limit, Math.max(0, Math.floor(params.installedImportsCount)));
  const percent = Math.min(100, Math.round((used / limit) * 100));
  const visible = params.isInstalled && params.planStatus === 'free';

  return {
    visible,
    used,
    limit,
    percent,
    isLimitReached: used >= limit,
    label: `Plano Gratuito • ${used} de ${limit} arquivos usados`,
  };
}
