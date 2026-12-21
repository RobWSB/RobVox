/**
 * RobVox — Detecção de Ambiente e Plataforma para Instalação (`src/utils/installPlatform.ts`)
 */

import { Capacitor } from '@capacitor/core';

export type InstallTargetPlatform = 'android' | 'ios' | 'desktop';

export interface PlatformProbeInput {
  userAgent?: string;
  platform?: string;
  maxTouchPoints?: number;
  isCapacitorNative?: boolean;
  displayModeStandalone?: boolean;
  navigatorStandalone?: boolean;
}

export function isInstalledOrNativeEnvironment(input?: PlatformProbeInput): boolean {
  if (typeof input?.isCapacitorNative === 'boolean') {
    if (input.isCapacitorNative) return true;
  } else {
    try {
      if (typeof Capacitor !== 'undefined' && typeof Capacitor.isNativePlatform === 'function') {
        if (Capacitor.isNativePlatform()) return true;
      }
    } catch {
      // ignore non-browser errors
    }
    if (typeof window !== 'undefined') {
      const winCap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } })
        .Capacitor;
      try {
        if (winCap?.isNativePlatform?.()) return true;
      } catch {
        // ignore
      }
    }
  }

  if (typeof input?.displayModeStandalone === 'boolean') {
    if (input.displayModeStandalone) return true;
  } else if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    if (window.matchMedia('(display-mode: standalone)').matches) return true;
  }

  if (typeof input?.navigatorStandalone === 'boolean') {
    if (input.navigatorStandalone) return true;
  } else if (typeof window !== 'undefined') {
    const nav = window.navigator as Navigator & { standalone?: boolean };
    if (nav.standalone === true) return true;
  }

  return false;
}

export function detectInstallPlatform(input?: PlatformProbeInput): InstallTargetPlatform {
  const ua =
    input?.userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '');
  const plat =
    input?.platform ?? (typeof navigator !== 'undefined' ? navigator.platform : '');
  const touchPoints =
    input?.maxTouchPoints ?? (typeof navigator !== 'undefined' ? navigator.maxTouchPoints ?? 0 : 0);

  if (/Android/i.test(ua)) {
    return 'android';
  }

  if (/iPad|iPhone|iPod/.test(ua) || (plat === 'MacIntel' && touchPoints > 1)) {
    return 'ios';
  }

  return 'desktop';
}

export function isSafariDesktopBrowser(userAgent?: string): boolean {
  const ua = userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '');
  return /Safari/i.test(ua) && !/Chrome|Chromium|Edg|OPR|Firefox|CriOS|FxiOS/i.test(ua);
}
