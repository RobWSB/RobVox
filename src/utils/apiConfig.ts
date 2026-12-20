/**
 * RobVox — API Base URL & Proxy Resolution Helper (Web / Vercel / Capacitor Android)
 *
 * When RobVox runs packaged as a native Android APK via Capacitor (or outside a
 * Vercel / local Vite dev server that hosts `/api/library-proxy`), proxy requests
 * must point to the production Vercel Serverless Function (`https://robvox.vercel.app`).
 * On Vercel deployments and local Vite dev servers, relative `/api/library-proxy`
 * keeps requests same-origin with zero extra configuration.
 */

import { Capacitor } from '@capacitor/core';

export const PRODUCTION_API_ORIGIN = 'https://robvox.vercel.app';
export const LIBRARY_PROXY_PATH = '/api/library-proxy';

export interface ApiRuntimeContext {
  isNativePlatform?: boolean;
  protocol?: string;
  hostname?: string;
  port?: string;
  envApiBaseUrl?: string | null;
}

const NATIVE_SCHEMES = new Set(['capacitor:', 'ionic:', 'file:']);
const LOCAL_DEV_HOSTS = new Set(['localhost', '127.0.0.1', '0.0.0.0', '[::1]', '::1']);

function normalizeOrigin(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

function readEnvApiBaseUrl(): string | null {
  try {
    const metaEnv = (import.meta as unknown as { env?: Record<string, string | undefined> })?.env;
    return normalizeOrigin(metaEnv?.VITE_API_BASE_URL);
  } catch {
    return null;
  }
}

function detectCapacitorBridgeNative(): boolean {
  try {
    if (typeof Capacitor !== 'undefined' && typeof Capacitor.isNativePlatform === 'function') {
      if (Capacitor.isNativePlatform()) return true;
    }
  } catch {
    // Ignore bridge detection errors in non-browser runtimes
  }

  if (typeof window !== 'undefined') {
    const winCap = (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } })
      .Capacitor;
    try {
      if (winCap && typeof winCap.isNativePlatform === 'function' && winCap.isNativePlatform()) {
        return true;
      }
    } catch {
      // Ignore
    }
  }

  return false;
}

function resolveRuntimeContext(override?: ApiRuntimeContext): Required<Omit<ApiRuntimeContext, 'envApiBaseUrl'>> & {
  envApiBaseUrl: string | null;
} {
  const loc = typeof window !== 'undefined' ? window.location : undefined;
  const protocol = (override?.protocol ?? loc?.protocol ?? '').toLowerCase();
  const hostname = (override?.hostname ?? loc?.hostname ?? '').toLowerCase();
  const port = override?.port ?? loc?.port ?? '';
  const isNativePlatform =
    typeof override?.isNativePlatform === 'boolean'
      ? override.isNativePlatform
      : detectCapacitorBridgeNative();
  const envApiBaseUrl =
    override && 'envApiBaseUrl' in override
      ? normalizeOrigin(override.envApiBaseUrl)
      : readEnvApiBaseUrl();

  return {
    isNativePlatform,
    protocol,
    hostname,
    port,
    envApiBaseUrl,
  };
}

/**
 * Returns true when running inside a Capacitor native container (Android/iOS APK)
 * or a native WebView scheme (`capacitor:`, `ionic:`, `file:`, or Capacitor's
 * portless `https://localhost` Android WebView origin).
 */
export function isCapacitorNativeEnvironment(override?: ApiRuntimeContext): boolean {
  const ctx = resolveRuntimeContext(override);
  if (ctx.isNativePlatform) return true;
  if (NATIVE_SCHEMES.has(ctx.protocol)) return true;
  // Capacitor Android with `server.androidScheme: 'https'` serves at `https://localhost` (no port)
  if (ctx.protocol === 'https:' && ctx.hostname === 'localhost' && ctx.port === '') {
    return true;
  }
  return false;
}

/**
 * Returns true when the current browser origin hosts the `/api/library-proxy`
 * route locally (Vercel production/preview or local Vite / AI Studio dev server).
 */
export function hasLocalApiProxy(override?: ApiRuntimeContext): boolean {
  const ctx = resolveRuntimeContext(override);

  if (isCapacitorNativeEnvironment(ctx)) {
    return false;
  }

  if (!ctx.hostname) {
    return false;
  }

  // Vercel production & preview deployments
  if (ctx.hostname === 'robvox.vercel.app' || ctx.hostname.endsWith('.vercel.app')) {
    return true;
  }

  // Local Vite dev/preview server (e.g. http://localhost:3000)
  if (LOCAL_DEV_HOSTS.has(ctx.hostname)) {
    return true;
  }

  // Hosted preview environments running Vite middleware
  if (
    ctx.hostname.endsWith('.run.app') ||
    ctx.hostname.endsWith('.googleusercontent.com')
  ) {
    return true;
  }

  return false;
}

/**
 * Resolves the API base origin:
 * - `''` (relative path) when on Vercel or local Vite dev server.
 * - `'https://robvox.vercel.app'` (or `VITE_API_BASE_URL` if set) when running in
 *   Capacitor Android/iOS APK or any external origin outside Vercel.
 */
export function getApiBaseUrl(override?: ApiRuntimeContext): string {
  const ctx = resolveRuntimeContext(override);
  if (hasLocalApiProxy(ctx)) {
    return '';
  }
  return ctx.envApiBaseUrl || PRODUCTION_API_ORIGIN;
}

/**
 * Returns the full endpoint for `/api/library-proxy` (relative on web/Vercel,
 * absolute `https://robvox.vercel.app/api/library-proxy` inside Android APK).
 */
export function resolveLibraryProxyEndpoint(override?: ApiRuntimeContext): string {
  const baseUrl = getApiBaseUrl(override);
  return `${baseUrl}${LIBRARY_PROXY_PATH}`;
}

/**
 * Builds the complete `/api/library-proxy?url=...` request URL for the active runtime.
 */
export function buildLibraryProxyUrl(
  targetUrl: string,
  override?: ApiRuntimeContext
): string {
  return `${resolveLibraryProxyEndpoint(override)}?url=${encodeURIComponent(targetUrl)}`;
}
