/**
 * RobVox v2.0 — Android Share Intent & PWA File Handling Bridge
 *
 * Strictly isolates native Android Intent / Capacitor `App` plugin listeners behind
 * `isNativeCapacitorPlatform()` / `isNativeAndroidRuntime()` so Web & PWA never invoke missing
 * native plugins. On Web/PWA, also supports the standard PWA `launchQueue` File Handling API
 * alongside the Service Worker `/share-target` manifest route.
 */

import {
  isNativeAndroidRuntime,
  isNativeCapacitorPlatform,
} from '../storage/platformRuntime';

export interface SharedPdfPayload {
  uri: string;
  fileName?: string;
}

interface LaunchParamsLike {
  files?: Array<{ getFile?: () => Promise<File> }>;
}

interface LaunchQueueLike {
  setConsumer?: (consumer: (launchParams: LaunchParamsLike) => void) => void;
}

function extractFileNameFromUri(uri: string, fallback = 'documento-compartilhado.pdf'): string {
  try {
    const clean = decodeURIComponent(uri.split('?')[0]);
    const lastSeg = clean.split('/').pop() || '';
    if (lastSeg && /\.pdf$/i.test(lastSeg)) {
      return lastSeg;
    }
    if (lastSeg && lastSeg.length <= 80 && !lastSeg.includes(':')) {
      return `${lastSeg}.pdf`;
    }
  } catch {
    // Fallback below
  }
  return fallback;
}

/**
 * Fetches a shared PDF URI (`content://`, `file://`, or `https://`) via native `Capacitor.convertFileSrc`
 * (when on a native Capacitor platform) as a streamable Blob/File without base64 bloat.
 */
export async function resolveSharedPdfUriToFile(payload: SharedPdfPayload): Promise<File | null> {
  if (!payload.uri) return null;
  const convertedUrl =
    isNativeCapacitorPlatform() && typeof window.Capacitor?.convertFileSrc === 'function'
      ? window.Capacitor.convertFileSrc(payload.uri)
      : payload.uri;

  try {
    const response = await fetch(convertedUrl);
    if (!response.ok) return null;
    const blob = await response.blob();
    if (blob.size === 0) return null;
    const fileName = payload.fileName || extractFileNameFromUri(payload.uri);
    return new File([blob], fileName, { type: 'application/pdf' });
  } catch {
    return null;
  }
}

/**
 * Subscribes to Android Share Intent / Capacitor `appUrlOpen` events (ONLY on native Android/APK)
 * and PWA `window.launchQueue` file launches (on Web/PWA).
 * Returns an unsubscribe cleanup callback.
 */
export function subscribeAndroidSharePdf(
  onSharedPdf: (file: File) => void
): () => void {
  if (typeof window === 'undefined') {
    return () => undefined;
  }

  let disposed = false;
  const handledUris = new Set<string>();

  const processUri = async (rawUri: string | null | undefined, fileName?: string) => {
    if (disposed || !rawUri) return;
    const uri = rawUri.trim();
    if (!uri || handledUris.has(uri)) return;
    const looksLikePdfOrContent =
      /\.pdf(?:$|\?)/i.test(uri) ||
      uri.startsWith('content://') ||
      uri.startsWith('file://');
    if (!looksLikePdfOrContent) return;

    handledUris.add(uri);
    const file = await resolveSharedPdfUriToFile({ uri, fileName });
    if (file && !disposed) {
      onSharedPdf(file);
    }
  };

  // PWA File Handling fallback (`window.launchQueue`) for Web/PWA environments
  if (!isNativeAndroidRuntime()) {
    try {
      const lq = (window as unknown as { launchQueue?: LaunchQueueLike }).launchQueue;
      if (lq && typeof lq.setConsumer === 'function') {
        lq.setConsumer((launchParams) => {
          if (disposed || !launchParams?.files?.length) return;
          for (const handle of launchParams.files) {
            if (typeof handle?.getFile === 'function') {
              void handle
                .getFile()
                .then((file) => {
                  if (!disposed && file && (file.type === 'application/pdf' || /\.pdf$/i.test(file.name))) {
                    onSharedPdf(file);
                  }
                })
                .catch(() => undefined);
            }
          }
        });
      }
    } catch {
      // Ignore browsers without File Handling API
    }
    return () => {
      disposed = true;
    };
  }

  // Native Android APK only below this point
  // 1. Check pending URI exposed synchronously by native WebView bridge (`window.AndroidShare`)
  try {
    const pendingUri = window.AndroidShare?.consumePendingPdfUri?.();
    if (pendingUri) {
      void processUri(pendingUri);
    }
  } catch {
    // Ignore bridge errors
  }

  // 2. Listen for runtime `android-share-pdf` CustomEvent dispatched by MainActivity / WebView
  const handleCustomShare = (ev: Event) => {
    const detail = (ev as CustomEvent<SharedPdfPayload | string>).detail;
    if (typeof detail === 'string') {
      void processUri(detail);
    } else if (detail && typeof detail.uri === 'string') {
      void processUri(detail.uri, detail.fileName);
    }
  };
  window.addEventListener('android-share-pdf', handleCustomShare);

  // 3. Capacitor App plugin (`getLaunchUrl` + `appUrlOpen`) strictly guarded by `isNativeCapacitorPlatform()`
  let capListenerHandle: { remove: () => void } | null = null;
  if (isNativeCapacitorPlatform()) {
    const capApp = window.Capacitor?.Plugins?.App;
    if (capApp) {
      if (typeof capApp.getLaunchUrl === 'function') {
        void capApp
          .getLaunchUrl()
          .then((res) => {
            if (res?.url) {
              void processUri(res.url);
            }
          })
          .catch(() => undefined);
      }
      if (typeof capApp.addListener === 'function') {
        try {
          const handleOrPromise = capApp.addListener('appUrlOpen', (data) => {
            if (data?.url) {
              void processUri(data.url);
            }
          });
          if (handleOrPromise && typeof (handleOrPromise as Promise<{ remove: () => void }>).then === 'function') {
            void (handleOrPromise as Promise<{ remove: () => void }>).then((h) => {
              if (disposed) {
                h.remove();
              } else {
                capListenerHandle = h;
              }
            });
          } else if (handleOrPromise && typeof (handleOrPromise as { remove: () => void }).remove === 'function') {
            capListenerHandle = handleOrPromise as { remove: () => void };
          }
        } catch {
          // Ignore Capacitor plugin unavailability
        }
      }
    }
  }

  return () => {
    disposed = true;
    window.removeEventListener('android-share-pdf', handleCustomShare);
    capListenerHandle?.remove();
  };
}
