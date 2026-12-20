/**
 * RobVox — Aplicativo de Leitura e Narração
 * Desenvolvedor: RWSB Ecossistema de Soluções Inteligentes
 *
 * Platform channel detection for dual Web/PWA + Google Play Store codebase.
 * Defaults cleanly to `'web'`.
 */

export type PlatformChannel = 'web' | 'play_store';

export interface PlatformDetectionInput {
  /** Optional override from Owner simulation mode or tests */
  overrideChannel?: PlatformChannel | null;
  /** Optional explicit env value (defaults to import.meta.env.VITE_APP_CHANNEL) */
  envChannel?: string | null;
  /** Optional runtime native flag (defaults to Capacitor / Android WebView detection) */
  hasCapacitorNative?: boolean;
  /** Optional document referrer override (for TWA detection) */
  referrer?: string;
  /** Android package ID used for TWA referrer detection */
  androidPackageId?: string;
}

const DEFAULT_ANDROID_PACKAGE_ID = 'com.robvox.app';

/**
 * Parses an environment variable string into a validated PlatformChannel.
 * Only `'web'` and `'play_store'` are accepted; any other value returns `null`.
 */
export function parsePlatformChannelEnv(raw?: string | null): PlatformChannel | null {
  if (!raw || typeof raw !== 'string') return null;
  const normalized = raw.trim().toLowerCase();
  if (normalized === 'web') return 'web';
  if (normalized === 'play_store' || normalized === 'playstore' || normalized === 'android_play') {
    return 'play_store';
  }
  return null;
}

function readViteAppChannelEnv(): string | undefined {
  try {
    const metaEnv = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env;
    return metaEnv?.VITE_DISTRIBUTION_CHANNEL || metaEnv?.VITE_APP_CHANNEL;
  } catch {
    return undefined;
  }
}

/**
 * Identifies whether RobVox is running on Web/PWA (`'web'`) or inside
 * a native Android / Google Play Store container (`'play_store'`).
 *
 * Precedence:
 * 1. Explicit runtime override (Owner testing / unit tests)
 * 2. Environment variable `VITE_APP_CHANNEL` (`web` | `play_store`)
 * 3. Native Capacitor / Android Play container detection
 * 4. Default `'web'`
 */
export function getPlatformChannel(input?: PlatformDetectionInput): PlatformChannel {
  if (input?.overrideChannel === 'web' || input?.overrideChannel === 'play_store') {
    return input.overrideChannel;
  }

  const rawEnv =
    input && 'envChannel' in input ? input.envChannel : readViteAppChannelEnv();
  const parsedEnv = parsePlatformChannelEnv(rawEnv);
  if (parsedEnv) {
    return parsedEnv;
  }

  if (typeof input?.hasCapacitorNative === 'boolean') {
    if (input.hasCapacitorNative) return 'play_store';
  } else if (typeof window !== 'undefined') {
    const win = window as Window & {
      Capacitor?: { isNativePlatform?: () => boolean; getPlatform?: () => string };
      RobVoxPlayBilling?: unknown;
    };
    if (
      win.Capacitor?.isNativePlatform?.() ||
      win.Capacitor?.getPlatform?.() === 'android' ||
      Boolean(win.RobVoxPlayBilling)
    ) {
      return 'play_store';
    }
  }

  const pkgId = input?.androidPackageId ?? DEFAULT_ANDROID_PACKAGE_ID;
  const ref =
    typeof input?.referrer === 'string'
      ? input.referrer
      : typeof document !== 'undefined'
        ? document.referrer
        : '';
  if (ref.includes(`android-app://${pkgId}`)) {
    return 'play_store';
  }

  return 'web';
}

export function isPlayStoreChannel(channel: PlatformChannel = getPlatformChannel()): boolean {
  return channel === 'play_store';
}

export function isWebChannel(channel: PlatformChannel = getPlatformChannel()): boolean {
  return channel === 'web';
}
