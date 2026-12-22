/**
 * RobVox — Unified Screen Wake Lock & Native Display Bridge (`src/services/wakeLock.ts`)
 *
 * Coordinates multiple independent keep-awake consumers (e.g. PDF reader, Public
 * Library reader, and TTS narration) via reference-counted source IDs so stopping
 * one consumer never prematurely turns off the screen while another is still active.
 *
 * - Web/PWA: uses Screen Wake Lock API (`navigator.wakeLock.request('screen')`)
 *   with silent fallback when unsupported or denied.
 * - Android APK (Capacitor): forwards to the zero-permission JavaScript interface
 *   `window.RobVoxNativeDisplay.setKeepScreenOn(boolean)` in `MainActivity.java`.
 */

export interface RobVoxNativeDisplayBridge {
  setKeepScreenOn?: (keepOn: boolean) => void;
  setImmersiveMode?: (enabled: boolean) => void;
  syncMediaSession?: (title: string, subtitle: string, isPlaying: boolean) => void;
  stopMediaSession?: () => void;
  openBatteryOptimizationSettings?: () => boolean;
  isIgnoringBatteryOptimizations?: () => boolean;
  downloadAndOpenApk?: (url: string, fileName: string) => boolean;
}

declare global {
  interface Window {
    RobVoxNativeDisplay?: RobVoxNativeDisplayBridge;
  }
}

let activeSentinel: WakeLockSentinel | null = null;
const activeSources = new Set<string>();
let lastNativeKeepScreenOn: boolean | null = null;

function getNativeDisplayBridge(): RobVoxNativeDisplayBridge | null {
  try {
    if (typeof window === 'undefined') return null;
    return window.RobVoxNativeDisplay ?? null;
  } catch {
    return null;
  }
}

function syncNativeKeepScreenOn(shouldStayAwake: boolean): boolean {
  const bridge = getNativeDisplayBridge();
  if (!bridge || typeof bridge.setKeepScreenOn !== 'function') {
    return false;
  }
  if (lastNativeKeepScreenOn === shouldStayAwake) {
    return true;
  }
  try {
    bridge.setKeepScreenOn(shouldStayAwake);
    lastNativeKeepScreenOn = shouldStayAwake;
    return true;
  } catch {
    return false;
  }
}

export function setNativeImmersiveMode(enabled: boolean): boolean {
  const bridge = getNativeDisplayBridge();
  if (!bridge || typeof bridge.setImmersiveMode !== 'function') {
    return false;
  }
  try {
    bridge.setImmersiveMode(enabled);
    return true;
  } catch {
    return false;
  }
}

export function syncNativeMediaSession(
  title: string,
  subtitle: string,
  isPlaying: boolean
): boolean {
  const bridge = getNativeDisplayBridge();
  if (!bridge || typeof bridge.syncMediaSession !== 'function') {
    return false;
  }
  try {
    bridge.syncMediaSession(title, subtitle, isPlaying);
    return true;
  } catch {
    return false;
  }
}

export function stopNativeMediaSession(): boolean {
  const bridge = getNativeDisplayBridge();
  if (!bridge || typeof bridge.stopMediaSession !== 'function') {
    return false;
  }
  try {
    bridge.stopMediaSession();
    return true;
  } catch {
    return false;
  }
}

export function canOpenNativeBatterySettings(): boolean {
  const bridge = getNativeDisplayBridge();
  return Boolean(bridge && typeof bridge.openBatteryOptimizationSettings === 'function');
}

export function openNativeBatteryOptimizationSettings(): boolean {
  const bridge = getNativeDisplayBridge();
  if (!bridge || typeof bridge.openBatteryOptimizationSettings !== 'function') {
    return false;
  }
  try {
    return Boolean(bridge.openBatteryOptimizationSettings());
  } catch {
    return false;
  }
}

export function isNativeIgnoringBatteryOptimizations(): boolean | null {
  const bridge = getNativeDisplayBridge();
  if (!bridge || typeof bridge.isIgnoringBatteryOptimizations !== 'function') {
    return null;
  }
  try {
    return Boolean(bridge.isIgnoringBatteryOptimizations());
  } catch {
    return null;
  }
}

export function openNativeApkDownload(url: string, fileName: string): boolean {
  const bridge = getNativeDisplayBridge();
  if (!bridge || typeof bridge.downloadAndOpenApk !== 'function') {
    return false;
  }
  if (!url.trim().startsWith('https://')) {
    return false;
  }
  try {
    return Boolean(bridge.downloadAndOpenApk(url, fileName));
  } catch {
    return false;
  }
}

export function isWakeLockSupported(): boolean {
  try {
    const hasWebApi =
      typeof navigator !== 'undefined' &&
      'wakeLock' in navigator &&
      typeof navigator.wakeLock?.request === 'function';
    const hasNativeBridge =
      typeof getNativeDisplayBridge()?.setKeepScreenOn === 'function';
    return hasWebApi || hasNativeBridge;
  } catch {
    return false;
  }
}

function isWebWakeLockApiAvailable(): boolean {
  try {
    return (
      typeof navigator !== 'undefined' &&
      'wakeLock' in navigator &&
      typeof navigator.wakeLock?.request === 'function'
    );
  } catch {
    return false;
  }
}

export function hasActiveWakeLockSources(): boolean {
  return activeSources.size > 0;
}

export async function acquireScreenWakeLock(): Promise<boolean> {
  const nativeApplied = syncNativeKeepScreenOn(true);

  if (!isWebWakeLockApiAvailable()) {
    return nativeApplied;
  }
  if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
    return nativeApplied;
  }
  if (activeSentinel && !activeSentinel.released) {
    return true;
  }

  try {
    activeSentinel = await navigator.wakeLock.request('screen');
    activeSentinel.addEventListener('release', () => {
      activeSentinel = null;
    });
    return true;
  } catch {
    activeSentinel = null;
    return nativeApplied;
  }
}

export async function releaseScreenWakeLock(): Promise<void> {
  syncNativeKeepScreenOn(false);

  if (!activeSentinel) return;
  const sentinel = activeSentinel;
  activeSentinel = null;
  try {
    if (!sentinel.released) {
      await sentinel.release();
    }
  } catch {
    // Ignore already released sentinel
  }
}

/**
 * Registers or unregisters a named keep-awake source (e.g. `'tts-playback'`,
 * `'pdf-reader'`, `'public-book-reader'`) and syncs both Web Wake Lock and
 * native Android `FLAG_KEEP_SCREEN_ON`.
 */
export async function setWakeLockSource(
  sourceId: string,
  active: boolean
): Promise<boolean> {
  if (active) {
    activeSources.add(sourceId);
  } else {
    activeSources.delete(sourceId);
  }

  if (activeSources.size > 0) {
    return acquireScreenWakeLock();
  }

  await releaseScreenWakeLock();
  return false;
}

/**
 * Re-acquires the screen Wake Lock when the app returns to the foreground,
 * or releases the Web sentinel cleanly when minimized (`hidden`).
 */
export async function handleWakeLockVisibilityChange(): Promise<boolean> {
  if (typeof document === 'undefined') return false;

  if (document.visibilityState === 'visible') {
    if (activeSources.size > 0) {
      return acquireScreenWakeLock();
    }
    return false;
  }

  // App minimized / tab hidden: release Web Wake Lock cleanly (browser usually
  // releases automatically, and native Android MainActivity clears flag onPause)
  await releaseScreenWakeLock();
  return false;
}

/**
 * Test-only reset helper to ensure isolated unit tests.
 */
export async function resetWakeLockSourcesForTest(): Promise<void> {
  activeSources.clear();
  lastNativeKeepScreenOn = null;
  await releaseScreenWakeLock();
  lastNativeKeepScreenOn = null;
}
