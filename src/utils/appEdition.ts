/**
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 */

/**
 * Bundle edition strictly separated from commercial subscription plans (`Free`, `Básico`, `Plus`):
 * - `'light'`: Instalação Leve (fast install, heavy optional modules on demand)
 * - `'full'`: Instalação Completa (all optional modules authorized on demand)
 */
export type AppBundleEdition = 'light' | 'full';

/** Legacy type alias kept for backward compatibility across callers */
export type AppEdition = AppBundleEdition;

export type FullEditionModuleId =
  | 'camera'
  | 'piper-voice'
  | 'offline-translation'
  | 'full-bundle';

export type AppUpdateCheckStatus =
  | 'idle'
  | 'checking'
  | 'update-available'
  | 'up-to-date'
  | 'unavailable';

/**
 * Safely parses `appBundleEdition` (transparently migrating legacy `'basic'` -> `'light'`).
 */
export function parseAppEdition(raw: unknown): AppBundleEdition {
  return raw === 'full' ? 'full' : 'light';
}

export interface FullEditionInviteCheckInput {
  isInstalled: boolean;
  appEdition: AppBundleEdition;
  inviteDismissed: boolean;
}

/**
 * Shows the discreet "Instalação Completa disponível" card on the Shelf
 * only when the app is installed, still on Light Installation, and the user
 * has not chosen "Continuar na instalação leve".
 */
export function shouldShowFullEditionInvite(input: FullEditionInviteCheckInput): boolean {
  return input.isInstalled && input.appEdition === 'light' && !input.inviteDismissed;
}

/**
 * Determines whether tapping a heavier on-demand module requires asking
 * the user's explicit authorization to activate/download it when on Light Installation.
 */
export function requiresBasicEditionModuleAuthorization(
  appEdition: AppBundleEdition,
  moduleId: FullEditionModuleId
): boolean {
  if (appEdition === 'full') return false;
  return (
    moduleId === 'camera' ||
    moduleId === 'piper-voice' ||
    moduleId === 'offline-translation' ||
    moduleId === 'full-bundle'
  );
}

export interface ManualUpdateBannerState {
  updateAvailable: boolean;
  dismissed: boolean;
  applying: boolean;
}

/**
 * Pure state machine for manual user-authorized PWA updates.
 * Updates NEVER activate automatically; the user must tap "Atualizar agora".
 */
export function reduceManualUpdateState(
  state: ManualUpdateBannerState,
  action:
    | { type: 'UPDATE_DETECTED' }
    | { type: 'USER_DISMISS' }
    | { type: 'USER_CONFIRM_APPLY' }
    | { type: 'MANUAL_CHECK_FOUND' }
    | { type: 'RESET' }
): ManualUpdateBannerState {
  switch (action.type) {
    case 'UPDATE_DETECTED':
      return { updateAvailable: true, dismissed: false, applying: false };
    case 'MANUAL_CHECK_FOUND':
      return { updateAvailable: true, dismissed: false, applying: false };
    case 'USER_DISMISS':
      return { ...state, dismissed: true, applying: false };
    case 'USER_CONFIRM_APPLY':
      if (!state.updateAvailable) return state;
      return { ...state, applying: true };
    case 'RESET':
      return { updateAvailable: false, dismissed: false, applying: false };
    default:
      return state;
  }
}

export function isUpdateBannerVisible(state: ManualUpdateBannerState): boolean {
  return state.updateAvailable && !state.dismissed;
}
