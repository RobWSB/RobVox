/**
 * RobVox — Aplicativo de Leitura e Narração
 * Desenvolvedor: RWSB Ecossistema de Soluções Inteligentes
 *
 * Centralized App Version Metadata.
 * Reads `VITE_APP_VERSION` when configured on Vercel, falling back to `src/config.js` (`v6.0`).
 */

import { APP_VERSION as CONFIG_APP_VERSION, APP_VERSION_NUMBER as CONFIG_VERSION_NUMBER } from '../config.js';

export interface AppVersionInfo {
  /** Display version with `v` prefix (e.g. "v6.0" or "v6.1.0"). */
  displayVersion: string;
  /** Numeric version without `v` prefix (e.g. "6.0" or "6.1.0"). */
  rawVersion: string;
  /** True when overridden via VITE_APP_VERSION at build/deploy time. */
  fromEnv: boolean;
}

function readViteAppVersion(): string | undefined {
  try {
    const env = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env;
    return env?.VITE_APP_VERSION?.trim() || undefined;
  } catch {
    return undefined;
  }
}

export function getAppVersionInfo(overrideEnvVersion?: string): AppVersionInfo {
  const candidate = overrideEnvVersion?.trim() || readViteAppVersion();
  if (candidate) {
    const raw = candidate.replace(/^v/i, '');
    return {
      displayVersion: `v${raw}`,
      rawVersion: raw,
      fromEnv: true,
    };
  }
  return {
    displayVersion: CONFIG_APP_VERSION,
    rawVersion: CONFIG_VERSION_NUMBER,
    fromEnv: false,
  };
}

export const CENTRAL_APP_VERSION = getAppVersionInfo().displayVersion;
export const CENTRAL_APP_VERSION_NUMBER = getAppVersionInfo().rawVersion;
