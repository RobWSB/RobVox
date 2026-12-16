/**
 * RobVox v2.0 — Cross-Platform Runtime Guards (Web, PWA & Capacitor Android APK)
 *
 * Ensures every native Capacitor/Android capability explicitly checks `Capacitor.isNativePlatform()`
 * before touching native plugins, providing silent, error-free fallbacks on Web and PWA.
 */

export type RobVoxRuntimePlatform = 'android-apk' | 'pwa' | 'web';

/**
 * Returns `true` ONLY when running inside a real native Capacitor container (e.g. Android APK).
 * Never returns `true` on desktop/mobile Web or installed PWA.
 */
export function isNativeCapacitorPlatform(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const cap = window.Capacitor;
    if (!cap) return false;
    if (typeof cap.isNativePlatform === 'function') {
      return Boolean(cap.isNativePlatform());
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Returns `true` when running inside the native Android APK shell
 * (Capacitor native container or native WebView exposing `window.AndroidTTS` / `window.AndroidShare`).
 */
export function isNativeAndroidRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  if (isNativeCapacitorPlatform()) return true;
  try {
    if (typeof window.AndroidTTS?.isAvailable === 'function' && window.AndroidTTS.isAvailable()) {
      return true;
    }
    if (typeof window.AndroidShare?.consumePendingPdfUri === 'function') {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

/**
 * Returns `true` ONLY in the native Android APK where the `TTS_SETTINGS` shortcut can be opened.
 * Always returns `false` on Web and PWA so the Android shortcut button stays hidden.
 */
export function canOpenNativeAndroidTtsSettings(): boolean {
  if (typeof window === 'undefined') return false;
  if (!isNativeAndroidRuntime()) return false;
  try {
    return (
      typeof window.AndroidTTS?.openTtsSettings === 'function' ||
      typeof window.AndroidShare?.openTtsSettings === 'function' ||
      (typeof window.AndroidTTS?.isAvailable === 'function' && window.AndroidTTS.isAvailable())
    );
  } catch {
    return false;
  }
}

/**
 * Returns `true` when running as an installed standalone PWA on Web/mobile.
 */
export function isStandalonePwa(): boolean {
  if (typeof window === 'undefined') return false;
  if (isNativeAndroidRuntime()) return false;
  try {
    if (typeof window.matchMedia === 'function') {
      if (window.matchMedia('(display-mode: standalone)').matches) return true;
    }
    const nav = navigator as Navigator & { standalone?: boolean };
    if (nav.standalone === true) return true;
  } catch {
    // Ignore restricted matchMedia contexts
  }
  return false;
}

/**
 * Identifies the active runtime tier: `'android-apk'`, `'pwa'`, or `'web'`.
 */
export function detectRuntimePlatform(): RobVoxRuntimePlatform {
  if (isNativeAndroidRuntime()) return 'android-apk';
  if (isStandalonePwa()) return 'pwa';
  return 'web';
}
