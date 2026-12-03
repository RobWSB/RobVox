export const INSTALL_DISMISS_STORAGE_KEY = 'robvox_install_banner_dismissed_until';
export const INSTALL_DISMISS_COOLDOWN_DAYS = 7;

export type InstallPlatform = 'ios-safari' | 'android' | 'desktop';
export type InstallClickAction = 'native-prompt' | 'ios-guide' | 'browser-guide';

/**
 * Detects whether the app is already running as an installed standalone application
 * across Android Chrome, Desktop Chromium/Edge, and iOS Safari.
 */
export function isRunningStandalone(options: {
  matchMediaStandalone: boolean;
  navigatorStandalone?: boolean;
  referrer?: string;
}): boolean {
  if (options.matchMediaStandalone) return true;
  if (options.navigatorStandalone === true) return true;
  if (typeof options.referrer === 'string' && options.referrer.startsWith('android-app://')) {
    return true;
  }
  return false;
}

/**
 * Classifies the current device/browser platform so the install action can show
 * tailored instructions when native beforeinstallprompt is unavailable.
 */
export function detectInstallPlatform(
  userAgent: string,
  maxTouchPoints = 0
): InstallPlatform {
  const ua = (userAgent || '').toLowerCase();

  // iPhone, iPad, iPod, or iPadOS 13+ reporting Macintosh with touch support
  const isClassicIOS = /iphone|ipad|ipod/.test(ua);
  const isIPadOSDesktopUA = ua.includes('macintosh') && maxTouchPoints > 1;
  if (isClassicIOS || isIPadOSDesktopUA) {
    return 'ios-safari';
  }

  if (ua.includes('android')) {
    return 'android';
  }

  return 'desktop';
}

/**
 * Computes the future timestamp (ms) until which the floating install banner
 * should remain dismissed after the user clicks "Agora não".
 */
export function computeDismissUntilTimestamp(
  nowMs: number,
  cooldownDays: number = INSTALL_DISMISS_COOLDOWN_DAYS
): number {
  const safeDays = Math.max(1, Math.floor(cooldownDays));
  return nowMs + safeDays * 24 * 60 * 60 * 1000;
}

/**
 * Safely parses a stored dismissal timestamp from localStorage.
 */
export function parseDismissedUntil(rawValue: string | null | undefined): number | null {
  if (!rawValue) return null;
  const parsed = Number(rawValue);
  if (!Number.isFinite(parsed) || parsed <= 0) return null;
  return parsed;
}

/**
 * Determines whether the first-visit floating install banner should be displayed.
 */
export function shouldShowInstallBanner(params: {
  isInstalled: boolean;
  dismissedUntilMs: number | null;
  nowMs: number;
}): boolean {
  if (params.isInstalled) return false;
  if (params.dismissedUntilMs !== null && params.nowMs < params.dismissedUntilMs) {
    return false;
  }
  return true;
}

/**
 * Decides what happens when the user clicks "Instalar aplicativo":
 * - Native prompt if the browser supplied beforeinstallprompt
 * - iOS 2-step Share guide on iPhone/iPad
 * - Friendly browser menu guide otherwise so the button never feels broken
 */
export function resolveInstallClickAction(params: {
  hasDeferredPrompt: boolean;
  platform: InstallPlatform;
}): InstallClickAction {
  if (params.hasDeferredPrompt) {
    return 'native-prompt';
  }
  if (params.platform === 'ios-safari') {
    return 'ios-guide';
  }
  return 'browser-guide';
}

export const BROWSER_IMPORT_COUNT_STORAGE_KEY = 'robvox_browser_user_imports_count';
export const MAX_FREE_BROWSER_IMPORTS = 1;

/**
 * Safely parses the persistent counter of user-imported PDFs made while running
 * in a regular browser tab (demo books preloaded in the shelf are never counted).
 */
export function parseBrowserImportCount(rawValue: string | null | undefined): number {
  if (!rawValue) return 0;
  const parsed = Number.parseInt(rawValue, 10);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return parsed;
}

export interface BrowserImportAccessResult {
  allowed: boolean;
  maxFilesToProcess: number;
  shouldShowGateAfter: boolean;
}

/**
 * Evaluates whether a PDF import action is allowed:
 * - Installed (standalone) mode: always unlimited.
 * - Browser mode with 0 user imports so far: allows 1 PDF file (and opens the
 *   install gate afterwards if the user attempted to drop multiple files at once).
 * - Browser mode with >= 1 prior user import: blocks and triggers the install modal.
 */
export function evaluateBrowserImportAccess(params: {
  isInstalled: boolean;
  browserImportCount: number;
  incomingFileCount?: number;
}): BrowserImportAccessResult {
  const incoming = Math.max(1, Math.floor(params.incomingFileCount ?? 1));

  if (params.isInstalled) {
    return {
      allowed: true,
      maxFilesToProcess: incoming,
      shouldShowGateAfter: false,
    };
  }

  const remaining = Math.max(0, MAX_FREE_BROWSER_IMPORTS - Math.max(0, params.browserImportCount));
  if (remaining <= 0) {
    return {
      allowed: false,
      maxFilesToProcess: 0,
      shouldShowGateAfter: true,
    };
  }

  return {
    allowed: true,
    maxFilesToProcess: Math.min(remaining, incoming),
    shouldShowGateAfter: incoming > remaining,
  };
}

