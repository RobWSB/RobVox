import {
  reduceManualUpdateState,
  type AppUpdateCheckStatus,
  type ManualUpdateBannerState,
} from '../utils/appEdition';
import { isCapacitorNativeEnvironment } from '../utils/apiConfig';

const SHARE_CACHE = 'robvox-share-target-v1';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

type PromptListener = (event: BeforeInstallPromptEvent | null) => void;
type UpdateListener = (state: ManualUpdateBannerState) => void;

let earlyDeferredPrompt: BeforeInstallPromptEvent | null = null;
const promptListeners = new Set<PromptListener>();

let activeRegistration: ServiceWorkerRegistration | null = null;
let reloadRequestedByUser = false;
let updateState: ManualUpdateBannerState = {
  updateAvailable: false,
  dismissed: false,
  applying: false,
};
const updateListeners = new Set<UpdateListener>();

function emitUpdateState(): void {
  const snapshot = { ...updateState };
  updateListeners.forEach((listener) => listener(snapshot));
}

function dispatchUpdateAction(
  action: Parameters<typeof reduceManualUpdateState>[1]
): void {
  updateState = reduceManualUpdateState(updateState, action);
  emitUpdateState();
}

function attachUpdateListeners(registration: ServiceWorkerRegistration): void {
  activeRegistration = registration;

  if (registration.waiting) {
    dispatchUpdateAction({ type: 'UPDATE_DETECTED' });
  }

  registration.addEventListener('updatefound', () => {
    const installingWorker = registration.installing;
    if (!installingWorker) return;

    installingWorker.addEventListener('statechange', () => {
      // Only prompt when an updated version finished installing alongside an active controller
      if (
        installingWorker.state === 'installed' &&
        navigator.serviceWorker.controller
      ) {
        dispatchUpdateAction({ type: 'UPDATE_DETECTED' });
      }
    });
  });
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    earlyDeferredPrompt = e as BeforeInstallPromptEvent;
    promptListeners.forEach((listener) => listener(earlyDeferredPrompt));
  });

  window.addEventListener('appinstalled', () => {
    earlyDeferredPrompt = null;
    promptListeners.forEach((listener) => listener(null));
  });

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      // Reload ONLY when the user explicitly clicked "Atualizar agora"
      if (reloadRequestedByUser) {
        reloadRequestedByUser = false;
        window.location.reload();
      }
    });
  }

  // Testability hook for automated verification of the user-authorized update banner
  (window as Window & { __robvoxSimulateUpdateAvailable?: () => void }).__robvoxSimulateUpdateAvailable =
    () => {
      dispatchUpdateAction({ type: 'UPDATE_DETECTED' });
    };
}

export function getCapturedInstallPrompt(): BeforeInstallPromptEvent | null {
  return earlyDeferredPrompt;
}

export function clearCapturedInstallPrompt(): void {
  earlyDeferredPrompt = null;
  promptListeners.forEach((listener) => listener(null));
}

export function subscribeCapturedInstallPrompt(listener: PromptListener): () => void {
  promptListeners.add(listener);
  return () => {
    promptListeners.delete(listener);
  };
}

export function getAppUpdateSnapshot(): ManualUpdateBannerState {
  return { ...updateState };
}

export function subscribeAppUpdate(listener: UpdateListener): () => void {
  updateListeners.add(listener);
  listener({ ...updateState });
  return () => {
    updateListeners.delete(listener);
  };
}

export function dismissPendingAppUpdate(): void {
  dispatchUpdateAction({ type: 'USER_DISMISS' });
}

/**
 * Applies a waiting app update ONLY after explicit user authorization.
 */
export function applyPendingAppUpdate(): void {
  if (!updateState.updateAvailable) return;
  dispatchUpdateAction({ type: 'USER_CONFIRM_APPLY' });

  const waiting = activeRegistration?.waiting;
  if (waiting) {
    reloadRequestedByUser = true;
    waiting.postMessage({ type: 'SKIP_WAITING' });
    return;
  }

  // Fallback when running without an active waiting worker (e.g. direct manual refresh)
  if (typeof window !== 'undefined') {
    window.location.reload();
  }
}

/**
 * Manually checks if a newer RobVox version is ready without forcing any reload.
 */
export async function checkForAppUpdate(): Promise<
  Exclude<AppUpdateCheckStatus, 'idle' | 'checking'>
> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return updateState.updateAvailable ? 'update-available' : 'unavailable';
  }

  if (updateState.updateAvailable) {
    dispatchUpdateAction({ type: 'MANUAL_CHECK_FOUND' });
    return 'update-available';
  }

  try {
    const registration =
      activeRegistration ?? (await navigator.serviceWorker.getRegistration('/')) ?? null;

    if (!registration) {
      return 'up-to-date';
    }

    activeRegistration = registration;
    await registration.update();

    if (registration.waiting) {
      dispatchUpdateAction({ type: 'MANUAL_CHECK_FOUND' });
      return 'update-available';
    }

    if (registration.installing) {
      await new Promise<void>((resolve) => {
        const worker = registration.installing;
        if (!worker) {
          resolve();
          return;
        }
        const timeout = window.setTimeout(resolve, 4000);
        worker.addEventListener('statechange', () => {
          if (worker.state === 'installed' || worker.state === 'redundant') {
            window.clearTimeout(timeout);
            resolve();
          }
        });
      });

      if (registration.waiting) {
        dispatchUpdateAction({ type: 'MANUAL_CHECK_FOUND' });
        return 'update-available';
      }
    }

    return 'up-to-date';
  } catch {
    return typeof navigator !== 'undefined' && !navigator.onLine ? 'unavailable' : 'up-to-date';
  }
}

/**
 * Registers the offline-first RobVox Service Worker safely without disrupting
 * local Vite development preview or failing in restricted environments.
 * Updates NEVER auto-activate; they wait for user consent via AppUpdateBanner.
 */
export async function registerRobVoxServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (
    typeof window === 'undefined' ||
    !('serviceWorker' in navigator) ||
    isCapacitorNativeEnvironment()
  ) {
    return null;
  }

  const doRegister = async (): Promise<ServiceWorkerRegistration | null> => {
    try {
      const registration = await navigator.serviceWorker.register('/sw.js', {
        scope: '/',
        updateViaCache: 'none',
      });
      attachUpdateListeners(registration);
      void registration.update().catch(() => undefined);
      return registration;
    } catch {
      return null;
    }
  };

  if (document.readyState === 'complete') {
    return doRegister();
  }

  return new Promise((resolve) => {
    window.addEventListener(
      'load',
      () => {
        void doRegister().then(resolve);
      },
      { once: true }
    );
  });
}

/**
 * Consumes any PDF files sent to RobVox via the Android Share Menu (Web Share Target)
 * and stored temporarily by the Service Worker in Cache Storage.
 */
export async function consumeSharedPdfsFromCache(): Promise<File[]> {
  if (typeof window === 'undefined' || !('caches' in window)) {
    return [];
  }

  try {
    const cache = await caches.open(SHARE_CACHE);
    const keys = await cache.keys();
    if (keys.length === 0) return [];

    const files: File[] = [];
    for (const req of keys) {
      const res = await cache.match(req);
      if (res) {
        const blob = await res.blob();
        const encodedName = res.headers.get('X-RobVox-Filename');
        let fileName = 'compartilhado.pdf';
        if (encodedName) {
          try {
            fileName = decodeURIComponent(encodedName);
          } catch {
            fileName = 'compartilhado.pdf';
          }
        }
        files.push(new File([blob], fileName, { type: 'application/pdf' }));
      }
      await cache.delete(req);
    }

    // Clean ?shared-pdf=1 from URL bar without reload
    if (window.location.search.includes('shared-pdf=')) {
      const cleanUrl = window.location.pathname + window.location.hash;
      window.history.replaceState({}, '', cleanUrl || '/');
    }

    return files;
  } catch {
    return [];
  }
}
