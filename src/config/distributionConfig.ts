/**
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 *
 * Dual Web/PWA + Google Play Store Distribution & Compliance Configuration.
 *
 * NOTE FOR PLAY STORE LAUNCH:
 * When the official Android app is published on Google Play Store:
 * 1. Set `playStoreAppPublished = true` and populate `playStoreUrl`.
 * 2. Update `public/.well-known/assetlinks.json` with the real SHA-256 signing certificate fingerprint.
 * 3. In `public/manifest.json` and `public/manifest.webmanifest`, change `"prefer_related_applications"` from `false` to `true`
 *    so Android Chrome recommends installing the Play Store app instead of creating duplicate PWA icons.
 */

export type DistributionChannel = 'web' | 'play_store';

export interface DistributionConfig {
  readonly androidPackageId: string;
  readonly playStoreAppPublished: boolean;
  readonly playStoreUrl: string;
  readonly androidAppDeepLinkScheme: string;
  readonly webCheckoutEnabled: boolean;
  readonly playBillingEnabled: boolean;
  readonly cloudEntitlementSyncEnabled: boolean;
}

export const DISTRIBUTION_CONFIG: DistributionConfig = Object.freeze({
  androidPackageId: 'com.robvox.app',
  playStoreAppPublished: false,
  playStoreUrl: '',
  androidAppDeepLinkScheme: 'robvox://open',
  webCheckoutEnabled: false,
  playBillingEnabled: false,
  cloudEntitlementSyncEnabled: false,
});

export interface ChannelDetectionInput {
  ownerSimulatedChannel?: DistributionChannel | null;
  hasCapacitorNative?: boolean;
  referrer?: string;
  userAgent?: string;
}

/**
 * Resolves the active distribution channel (`'web'` | `'play_store'`).
 * - Owner simulation takes precedence for safe local testing.
 * - Detects Capacitor/Android wrapper or `android-app://com.robvox.app` Trusted Web Activity / Play container.
 * - Defaults cleanly to `'web'` in browsers and PWAs.
 */
export function resolveDistributionChannel(input?: ChannelDetectionInput): DistributionChannel {
  if (input?.ownerSimulatedChannel === 'web' || input?.ownerSimulatedChannel === 'play_store') {
    return input.ownerSimulatedChannel;
  }

  if (typeof input?.hasCapacitorNative === 'boolean') {
    if (input.hasCapacitorNative) return 'play_store';
  } else if (typeof window !== 'undefined') {
    const cap = (window as Window & {
      Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string };
    }).Capacitor;
    if (cap?.isNativePlatform?.() || cap?.getPlatform?.() === 'android') {
      return 'play_store';
    }
  }

  const ref =
    typeof input?.referrer === 'string'
      ? input.referrer
      : typeof document !== 'undefined'
        ? document.referrer
        : '';
  if (ref.includes(`android-app://${DISTRIBUTION_CONFIG.androidPackageId}`)) {
    return 'play_store';
  }

  return 'web';
}

/**
 * Strict Google Play Store compliance guard:
 * NEVER display external web checkout links, buttons, or guidance inside the Play Store build.
 */
export function shouldAllowExternalWebCheckout(channel: DistributionChannel): boolean {
  return channel === 'web';
}

export interface DesktopDetectionInput {
  userAgent?: string;
  maxTouchPoints?: number;
  platform?: string;
}

/**
 * Reliably detects desktop/laptop environments (Windows, macOS, Linux, ChromeOS)
 * across Chrome, Edge, Brave, Firefox, and Safari, while excluding phones & tablets
 * (including Android tablets and iPadOS 13+ reporting Macintosh with touch points).
 */
export function detectIsDesktopDevice(input?: DesktopDetectionInput): boolean {
  const ua = (
    input?.userAgent ??
    (typeof navigator !== 'undefined' ? navigator.userAgent : '')
  ).toLowerCase();
  const touchPoints =
    input?.maxTouchPoints ??
    (typeof navigator !== 'undefined' ? navigator.maxTouchPoints ?? 0 : 0);

  if (!ua) return true;

  // Exclude mobile & tablet operating systems explicitly
  if (/android|iphone|ipad|ipod|mobile|tablet|blackberry|iemobile|opera mini|webos/.test(ua)) {
    return false;
  }

  // Exclude iPadOS 13+ which reports Macintosh UA alongside multi-touch capability
  if (ua.includes('macintosh') && touchPoints > 1) {
    return false;
  }

  // Explicit desktop/laptop OS signatures (Windows, macOS, Linux desktop, ChromeOS)
  if (/windows nt|macintosh|mac os x|cros|x11|linux/.test(ua)) {
    return true;
  }

  return touchPoints === 0;
}

/**
 * Human-readable internal environment label for the Owner diagnostic panel.
 */
export function getDetectedEnvironmentLabel(
  isDesktop: boolean,
  userAgent?: string
): string {
  if (isDesktop) {
    return 'Computador/Notebook Web';
  }
  const ua = (
    userAgent ??
    (typeof navigator !== 'undefined' ? navigator.userAgent : '')
  ).toLowerCase();
  if (ua.includes('android')) {
    return 'Mobile Android/Web';
  }
  if (/iphone|ipad|ipod|macintosh/.test(ua)) {
    return 'Mobile iOS/Web';
  }
  return 'Mobile Android/Web';
}

/**
 * Returns whether the "Install app" button on Web should redirect to Google Play Store
 * instead of triggering a duplicate PWA home-screen shortcut.
 * Strictly suppressed on desktop/laptop devices.
 */
export function shouldRedirectWebInstallToPlayStore(
  channel: DistributionChannel,
  config: DistributionConfig = DISTRIBUTION_CONFIG,
  isDesktop = false
): boolean {
  if (isDesktop) return false;
  return (
    channel === 'web' &&
    config.playStoreAppPublished &&
    config.playStoreUrl.trim().startsWith('https://play.google.com/')
  );
}

/**
 * Builds the official Android deep link / intent URL to launch the Play Store app directly.
 */
export function buildAndroidOfficialAppIntentUrl(
  config: DistributionConfig = DISTRIBUTION_CONFIG
): string {
  const pkg = config.androidPackageId;
  return `intent://open#Intent;scheme=robvox;package=${pkg};end`;
}
