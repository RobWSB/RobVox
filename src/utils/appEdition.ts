/**
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 */

export type AppEdition = 'basic' | 'full';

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

export function parseAppEdition(raw: unknown): AppEdition {
  return raw === 'full' ? 'full' : 'basic';
}

export interface FullEditionInviteCheckInput {
  isInstalled: boolean;
  appEdition: AppEdition;
  inviteDismissed: boolean;
}

/**
 * Shows the discreet "Versão Completa disponível" card on the Shelf
 * only when the app is installed, still on Basic Edition, and the user
 * has not chosen "Continuar na versão básica".
 */
export function shouldShowFullEditionInvite(input: FullEditionInviteCheckInput): boolean {
  return input.isInstalled && input.appEdition === 'basic' && !input.inviteDismissed;
}

/**
 * Determines whether tapping a heavier on-demand module requires asking
 * the user's explicit authorization to activate/download it when on Basic Edition.
 */
export function requiresBasicEditionModuleAuthorization(
  appEdition: AppEdition,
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
