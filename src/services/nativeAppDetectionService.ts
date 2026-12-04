/**
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 *
 * Pre-Configured Official Google Play Store App Detection & Deep-Link Transition Service.
 * Prevents duplicate icons on user home screens once the official Play Store app is installed.
 */

import {
  buildAndroidOfficialAppIntentUrl,
  DISTRIBUTION_CONFIG,
  type DistributionChannel,
  type DistributionConfig,
} from '../config/distributionConfig';

export interface RelatedAppInfo {
  id?: string;
  platform?: string;
  url?: string;
  version?: string;
}

export interface OfficialAppDetectionResult {
  detected: boolean;
  simulated: boolean;
  matchedAppId: string | null;
}

/**
 * Safely checks whether the official RobVox Android app (Play Store) is already installed
 * via the W3C `navigator.getInstalledRelatedApps()` API.
 *
 * Trigger conditions:
 * - Only runs when `channel === 'web'` AND (`config.playStoreAppPublished === true` OR `simulateInstalled === true`).
 * - Always wrapped in safe try/catch for unsupported browsers (iOS Safari, Firefox, desktop).
 */
export async function detectInstalledOfficialApp(params: {
  channel: DistributionChannel;
  simulateInstalled?: boolean;
  isDesktop?: boolean;
  config?: DistributionConfig;
}): Promise<OfficialAppDetectionResult> {
  const cfg = params.config ?? DISTRIBUTION_CONFIG;

  if (params.channel !== 'web') {
    return { detected: false, simulated: false, matchedAppId: null };
  }

  // Strictly suppress Play Store detection on desktop/laptop devices
  if (params.isDesktop && !params.simulateInstalled) {
    return { detected: false, simulated: false, matchedAppId: null };
  }

  if (params.simulateInstalled) {
    return {
      detected: true,
      simulated: true,
      matchedAppId: cfg.androidPackageId,
    };
  }

  if (!cfg.playStoreAppPublished) {
    return { detected: false, simulated: false, matchedAppId: null };
  }

  try {
    const nav = navigator as Navigator & {
      getInstalledRelatedApps?: () => Promise<RelatedAppInfo[]>;
    };
    if (typeof nav?.getInstalledRelatedApps !== 'function') {
      return { detected: false, simulated: false, matchedAppId: null };
    }

    const installedApps = await nav.getInstalledRelatedApps();
    const matched = installedApps.find(
      (app) =>
        app.platform === 'play' &&
        (app.id === cfg.androidPackageId ||
          (typeof app.url === 'string' && app.url.includes(cfg.androidPackageId)))
    );

    if (matched) {
      return {
        detected: true,
        simulated: false,
        matchedAppId: matched.id ?? cfg.androidPackageId,
      };
    }
  } catch {
    // Gracefully ignore restricted/unsupported browsers
  }

  return { detected: false, simulated: false, matchedAppId: null };
}

/**
 * Resolves the target URL to launch the official Play Store app cleanly.
 */
export function buildOfficialAppOpenTarget(
  config: DistributionConfig = DISTRIBUTION_CONFIG
): { mode: 'published' | 'simulation-preview'; url: string } {
  if (!config.playStoreAppPublished) {
    return {
      mode: 'simulation-preview',
      url: config.androidAppDeepLinkScheme,
    };
  }

  const isAndroid =
    typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);
  if (isAndroid) {
    return {
      mode: 'published',
      url: buildAndroidOfficialAppIntentUrl(config),
    };
  }

  return {
    mode: 'published',
    url: config.playStoreUrl || config.androidAppDeepLinkScheme,
  };
}
