/**
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 */

export type PlanStatus = 'free' | 'pro';

/**
 * Central subscription & edition feature flags for RobVox.
 *
 * RobVox Plus is officially LOCKED until the commercial subscription system
 * is integrated (`userPlan: 'free'`, `plusSubscriptionEnabled: false`,
 * `allowPlusVoicePreview: false`).
 */
export const PLAN_CONFIG = {
  /** Active user plan — remains 'free' until subscription verification is enabled */
  userPlan: 'free' as PlanStatus,
  /** Official toggle for RobVox Plus checkout/subscription system (locked until launch) */
  plusSubscriptionEnabled: false,
  /** Official lock on RobVox Plus neural voices (Dora & Alex) — strictly disabled on free plan */
  allowPlusVoicePreview: false,
  /** Maximum PDFs in web browser before prompting installation */
  browserImportLimit: 1,
  /** Maximum PDFs in installed app on the free plan before showing RobVox Plus */
  installedImportLimit: 5,
  /** Current commercial app release version */
  appVersion: '1.2.0',
} as const;

export function isPlusActive(planStatus: PlanStatus = PLAN_CONFIG.userPlan): boolean {
  return planStatus === 'pro' && PLAN_CONFIG.plusSubscriptionEnabled;
}
