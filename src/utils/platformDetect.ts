/**
 * RobVox — Aplicativo de Leitura e Narração
 * Desenvolvedor: RWSB Ecossistema de Soluções Inteligentes
 *
 * Multi-Channel Environment Detection & Google Play Store Compliance Guard.
 *
 * Rules:
 * - Play Store (`VITE_DISTRIBUTION_CHANNEL=playstore`), TWA (`android-app://`),
 *   Capacitor native container, or already-installed standalone PWA:
 *   -> `installPromptMode = 'hidden'` (STRICTLY hide all APK/PWA/app-install prompts & external links).
 * - Web Desktop or iOS:
 *   -> `installPromptMode = 'pwa_only'` (standard PWA install prompt / quick guide only).
 * - Web Android:
 *   -> `installPromptMode = 'android_store_first'` (prioritize `VITE_PLAY_STORE_URL` or optional
 *      `VITE_APK_DOWNLOAD_URL` outside Play Store, with discreet secondary PWA option).
 */

export type DistributionChannelMode = 'web' | 'playstore' | 'apk';

export type DeviceOsKind = 'android' | 'ios' | 'desktop';

export type InstallPromptMode = 'hidden' | 'pwa_only' | 'android_store_first';

export interface PlatformDetectInput {
  env?: Record<string, string | undefined>;
  userAgent?: string;
  maxTouchPoints?: number;
  referrer?: string;
  matchMediaStandalone?: boolean;
  navigatorStandalone?: boolean;
  hasCapacitorNative?: boolean;
  hasAndroidNativeBridge?: boolean;
}

export interface PlatformEnvironmentInfo {
  channel: DistributionChannelMode;
  os: DeviceOsKind;
  isStandalonePwa: boolean;
  isTwa: boolean;
  isCapacitorNative: boolean;
  isInstalledApp: boolean;
  /** True when Play Store policy / installed-app rules forbid showing any install or APK banner. */
  shouldHideInstallPrompts: boolean;
  installPromptMode: InstallPromptMode;
  playStoreUrl: string | null;
  apkDownloadUrl: string | null;
}

function readViteEnv(): Record<string, string | undefined> {
  try {
    return (
      (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env ?? {}
    );
  } catch {
    return {};
  }
}

export function parseDistributionChannelEnv(
  rawChannel?: string | null
): DistributionChannelMode | null {
  if (!rawChannel || typeof rawChannel !== 'string') return null;
  const normalized = rawChannel.trim().toLowerCase();
  if (normalized === 'web') return 'web';
  if (normalized === 'playstore' || normalized === 'play_store' || normalized === 'android_play') {
    return 'playstore';
  }
  if (normalized === 'apk' || normalized === 'android_apk') return 'apk';
  return null;
}

function sanitizeHttpsUrl(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
}

export function detectDeviceOs(userAgent: string, maxTouchPoints = 0): DeviceOsKind {
  const ua = (userAgent || '').toLowerCase();
  if (ua.includes('android')) return 'android';
  if (/iphone|ipad|ipod/.test(ua) || (ua.includes('macintosh') && maxTouchPoints > 1)) {
    return 'ios';
  }
  return 'desktop';
}

export function detectPlatformEnvironment(
  input?: PlatformDetectInput
): PlatformEnvironmentInfo {
  const env = input?.env ?? readViteEnv();

  const rawEnvChannel = env.VITE_DISTRIBUTION_CHANNEL ?? env.VITE_APP_CHANNEL;
  const parsedChannel = parseDistributionChannelEnv(rawEnvChannel);

  const userAgent =
    input?.userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '');
  const maxTouchPoints =
    input?.maxTouchPoints ??
    (typeof navigator !== 'undefined' ? navigator.maxTouchPoints ?? 0 : 0);
  const referrer =
    input?.referrer ?? (typeof document !== 'undefined' ? document.referrer : '');

  const matchMediaStandalone =
    input?.matchMediaStandalone ??
    (typeof window !== 'undefined'
      ? Boolean(window.matchMedia?.('(display-mode: standalone)')?.matches)
      : false);
  const navigatorStandalone =
    input?.navigatorStandalone ??
    (typeof navigator !== 'undefined'
      ? Boolean((navigator as Navigator & { standalone?: boolean }).standalone)
      : false);

  const win =
    typeof window !== 'undefined'
      ? (window as Window & {
          Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string };
          AndroidTTS?: { isAvailable?: () => boolean };
          RobVoxPlayBilling?: unknown;
        })
      : null;

  const isCapacitorNative =
    input?.hasCapacitorNative ??
    Boolean(
      win?.Capacitor?.isNativePlatform?.() ||
        win?.Capacitor?.getPlatform?.() === 'android' ||
        win?.RobVoxPlayBilling
    );

  const hasAndroidNativeBridge =
    input?.hasAndroidNativeBridge ?? Boolean(win?.AndroidTTS?.isAvailable?.());

  const isTwa = referrer.toLowerCase().startsWith('android-app://');
  const isStandalonePwa = Boolean(matchMediaStandalone || navigatorStandalone);

  const channel: DistributionChannelMode =
    parsedChannel ??
    (isCapacitorNative || isTwa ? 'playstore' : hasAndroidNativeBridge ? 'apk' : 'web');

  const os = detectDeviceOs(userAgent, maxTouchPoints);
  const isInstalledApp = isStandalonePwa || isTwa || isCapacitorNative || hasAndroidNativeBridge;

  // STRICT Play Store & Installed App Compliance:
  // Never show APK or PWA install prompts inside Play Store, TWA, Capacitor, APK, or installed PWA.
  const shouldHideInstallPrompts =
    channel === 'playstore' || channel === 'apk' || isInstalledApp;

  const rawPlayStoreUrl = sanitizeHttpsUrl(env.VITE_PLAY_STORE_URL);
  const playStoreUrl =
    rawPlayStoreUrl && rawPlayStoreUrl.startsWith('https://play.google.com/')
      ? rawPlayStoreUrl
      : null;

  // APK download link is strictly disallowed inside Play Store mode
  const apkDownloadUrl =
    channel === 'playstore' ? null : sanitizeHttpsUrl(env.VITE_APK_DOWNLOAD_URL);

  let installPromptMode: InstallPromptMode = 'hidden';
  if (!shouldHideInstallPrompts) {
    installPromptMode = os === 'android' ? 'android_store_first' : 'pwa_only';
  }

  return {
    channel,
    os,
    isStandalonePwa,
    isTwa,
    isCapacitorNative,
    isInstalledApp,
    shouldHideInstallPrompts,
    installPromptMode,
    playStoreUrl,
    apkDownloadUrl,
  };
}
