const SHARE_CACHE = 'robvox-share-target-v1';

export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

type PromptListener = (event: BeforeInstallPromptEvent | null) => void;

let earlyDeferredPrompt: BeforeInstallPromptEvent | null = null;
const promptListeners = new Set<PromptListener>();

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

/**
 * Registers the offline-first RobVox Service Worker safely without disrupting
 * local Vite development preview or failing in restricted environments.
 */
export async function registerRobVoxServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return null;
  }

  const doRegister = async (): Promise<ServiceWorkerRegistration | null> => {
    try {
      const registration = await navigator.serviceWorker.register('/sw.js', {
        scope: '/',
        updateViaCache: 'none',
      });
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
