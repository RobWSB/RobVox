/**
 * RobVox — Unified Multi-Platform Update Service (`src/services/updateService.ts`)
 *
 * Centralizes update discovery and installation across:
 * 1. Web / PWA: integrates with Service Worker update flow (`src/services/pwa.ts`).
 * 2. Android APK (Capacitor): checks GitHub Releases (`RobWBSB/RobVox` with fallback to
 *    `RobWSB/RobVox`) and optionally enriches/falls back via Supabase `app_versions`
 *    (`grlfkztrmeziycwzxvlk.supabase.co`).
 * 3. OTA (Over-The-Air) hook: ready for Capgo (`@capgo/capacitor-updater`) or custom
 *    JS/UI bundle endpoints via `ota_bundle_url`.
 *
 * Offline-first: background checks fail silently without blocking usage or showing errors.
 */

import { supabase } from '../supabaseClient.js';
import { CENTRAL_APP_VERSION } from '../utils/appVersion';
import { isCapacitorNativeEnvironment } from '../utils/apiConfig';
import {
  compareSemverVersions,
  selectBestApkAsset,
  type GitHubReleaseAsset,
} from './githubReleaseUpdater';

interface GitHubLatestReleaseJson {
  tag_name?: string;
  name?: string;
  body?: string;
  html_url?: string;
  published_at?: string;
  assets?: GitHubReleaseAsset[];
}

function normalizeVersionTag(tag: string): string {
  return tag.trim().replace(/^v/i, '').toLowerCase();
}
import {
  applyPendingAppUpdate,
  checkForAppUpdate,
  getAppUpdateSnapshot,
} from './pwa';
import { openNativeApkDownload } from './wakeLock';

export type UpdatePlatform = 'android-apk' | 'web-pwa';
export type UpdateSource =
  | 'github-releases'
  | 'supabase-app-versions'
  | 'pwa-service-worker'
  | 'ota-bundle';

export interface UnifiedUpdateInfo {
  platform: UpdatePlatform;
  source: UpdateSource;
  currentVersion: string;
  latestVersion: string;
  versionCode?: number | null;
  releaseNotes: string;
  downloadUrl: string | null;
  assetName: string;
  releasePageUrl: string | null;
  forceUpdate: boolean;
  otaBundleUrl: string | null;
  publishedAt: string | null;
}

export interface UnifiedUpdateCheckResult {
  status: 'update-available' | 'up-to-date' | 'offline' | 'error';
  platform: UpdatePlatform;
  update: UnifiedUpdateInfo | null;
  throttled?: boolean;
  message?: string;
}

export interface SupabaseAppVersionRow {
  version_name: string | null;
  version_code?: number | null;
  apk_url?: string | null;
  release_notes?: string | null;
  force_update?: boolean | null;
  ota_bundle_url?: string | null;
  created_at?: string | null;
}

export interface OtaUpdateAdapter {
  applyBundle: (options: {
    version: string;
    bundleUrl: string;
    onProgress?: (percent: number) => void;
  }) => Promise<{ applied: boolean; requiresReload?: boolean }>;
}

export interface CheckUnifiedUpdateOptions {
  /** Bypass cooldown throttle and previously dismissed optional version. */
  force?: boolean;
  /** Override current version (useful for tests). */
  currentVersion?: string;
  /** Override platform detection (useful for tests). */
  platformOverride?: UpdatePlatform;
  /** Custom GitHub repo list (`owner/repo`). */
  githubRepos?: string[];
  /** Custom fetch implementation (useful for unit tests). */
  fetchImpl?: typeof fetch;
  /** Custom Supabase `app_versions` loader (useful for unit tests). */
  fetchSupabaseVersion?: () => Promise<SupabaseAppVersionRow | null>;
  /** Custom PWA update checker (useful for unit tests). */
  checkPwaUpdate?: () => Promise<'update-available' | 'up-to-date' | 'unavailable'>;
  /** Current timestamp override (useful for unit tests). */
  nowMs?: number;
}

export const PRIMARY_GITHUB_UPDATE_REPO = 'RobWBSB/RobVox';
export const FALLBACK_GITHUB_UPDATE_REPO = 'RobWSB/RobVox';
export const DEFAULT_APK_ASSET_NAME = 'app-release.apk';
export const UPDATE_CHECK_COOLDOWN_MS = 30 * 60 * 1000; // 30 minutes

const LAST_CHECK_STORAGE_KEY = 'robvox_unified_update_last_check_v1';
const DISMISSED_VERSION_STORAGE_KEY = 'robvox_unified_update_dismissed_v1';
const UPDATE_MODAL_EVENT = 'robvox:open-update-modal';

let registeredOtaAdapter: OtaUpdateAdapter | null = null;

/**
 * Registers an OTA bundle adapter (e.g. `@capgo/capacitor-updater` or a custom
 * Capacitor plugin) to install UI/JS updates signaled via `ota_bundle_url`.
 */
export function registerOtaUpdateAdapter(adapter: OtaUpdateAdapter | null): void {
  registeredOtaAdapter = adapter;
}

export function getRegisteredOtaUpdateAdapter(): OtaUpdateAdapter | null {
  return registeredOtaAdapter;
}

export function detectUpdatePlatform(): UpdatePlatform {
  return isCapacitorNativeEnvironment() ? 'android-apk' : 'web-pwa';
}

/**
 * Strictly validates that an update/OTA URL uses HTTPS so untrusted schemes
 * (`javascript:`, `data:`, `file:`, `http:`) can never be opened or installed.
 */
export function isSafeHttpsUpdateUrl(rawUrl: string | null | undefined): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function readEnvGithubRepo(): string | null {
  try {
    const env = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env;
    const configured = env?.VITE_GITHUB_UPDATE_REPO?.trim();
    if (configured && configured.includes('/')) {
      return configured;
    }
  } catch {
    // Ignore non-Vite runtime
  }
  return null;
}

export function resolveCandidateGithubRepos(overrideRepos?: string[]): string[] {
  if (overrideRepos && overrideRepos.length > 0) {
    return overrideRepos.filter((entry) => entry.includes('/'));
  }
  const ordered: string[] = [];
  const envRepo = readEnvGithubRepo();
  for (const repo of [PRIMARY_GITHUB_UPDATE_REPO, envRepo, FALLBACK_GITHUB_UPDATE_REPO]) {
    if (repo && repo.includes('/') && !ordered.includes(repo)) {
      ordered.push(repo);
    }
  }
  return ordered;
}

function safeReadStorage(key: string): string | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeWriteStorage(key: string, value: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(key, value);
  } catch {
    // Storage unavailable in private mode
  }
}

export function shouldRunThrottledAutoCheck(nowMs: number = Date.now()): boolean {
  const raw = safeReadStorage(LAST_CHECK_STORAGE_KEY);
  if (!raw) return true;
  const lastTs = Number(raw);
  if (!Number.isFinite(lastTs) || lastTs <= 0) return true;
  return nowMs - lastTs >= UPDATE_CHECK_COOLDOWN_MS;
}

export function markAutoUpdateCheckTimestamp(nowMs: number = Date.now()): void {
  safeWriteStorage(LAST_CHECK_STORAGE_KEY, String(nowMs));
}

export function dismissOptionalUpdateVersion(version: string): void {
  const normalized = normalizeVersionTag(version);
  if (normalized) {
    safeWriteStorage(DISMISSED_VERSION_STORAGE_KEY, normalized);
  }
}

export function isUpdateVersionDismissed(version: string): boolean {
  const dismissed = safeReadStorage(DISMISSED_VERSION_STORAGE_KEY);
  if (!dismissed) return false;
  return normalizeVersionTag(dismissed) === normalizeVersionTag(version);
}

async function fetchLatestGitHubReleaseInfo(
  repos: string[],
  fetchImpl: typeof fetch
): Promise<{
  latestVersion: string;
  downloadUrl: string | null;
  assetName: string;
  releasePageUrl: string | null;
  releaseNotes: string;
  publishedAt: string | null;
} | null> {
  for (const repoPath of repos) {
    const [owner, repo] = repoPath.split('/');
    if (!owner || !repo) continue;
    const apiUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(
      repo
    )}/releases/latest`;

    try {
      const response = await fetchImpl(apiUrl, {
        headers: {
          Accept: 'application/vnd.github+json',
        },
        cache: 'no-store',
      });
      if (!response.ok) {
        // If 404 try the next fallback repo cleanly
        continue;
      }
      const payload = (await response.json()) as GitHubLatestReleaseJson;
      const latestTag = (payload.tag_name ?? payload.name ?? '').trim();
      if (!latestTag) continue;

      const bestAsset = selectBestApkAsset(payload.assets);
      const rawDownloadUrl =
        bestAsset?.browser_download_url ??
        `https://github.com/${owner}/${repo}/releases/latest/download/${DEFAULT_APK_ASSET_NAME}`;

      return {
        latestVersion: latestTag.startsWith('v') ? latestTag : `v${latestTag}`,
        downloadUrl: isSafeHttpsUpdateUrl(rawDownloadUrl) ? rawDownloadUrl : null,
        assetName: bestAsset?.name || DEFAULT_APK_ASSET_NAME,
        releasePageUrl: isSafeHttpsUpdateUrl(payload.html_url) ? payload.html_url ?? null : null,
        releaseNotes: (payload.body ?? '').trim(),
        publishedAt: payload.published_at ?? null,
      };
    } catch {
      // Offline or transient network error — try next or fail silently
    }
  }
  return null;
}

async function defaultFetchSupabaseAppVersion(): Promise<SupabaseAppVersionRow | null> {
  if (!supabase) return null;
  try {
    const { data, error } = await supabase
      .from('app_versions')
      .select(
        'version_name, version_code, apk_url, release_notes, force_update, ota_bundle_url, created_at'
      )
      .order('version_code', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error || !data) {
      return null;
    }
    return data as SupabaseAppVersionRow;
  } catch {
    return null;
  }
}

/**
 * Checks for updates across Android APK (GitHub Releases + optional Supabase `app_versions`)
 * or Web/PWA (Service Worker). Never throws on offline or network failure.
 */
export async function checkForUnifiedAppUpdate(
  options: CheckUnifiedUpdateOptions = {}
): Promise<UnifiedUpdateCheckResult> {
  const platform = options.platformOverride ?? detectUpdatePlatform();
  const currentVersion = options.currentVersion ?? CENTRAL_APP_VERSION;
  const nowMs = options.nowMs ?? Date.now();
  const force = Boolean(options.force);

  if (!force && !shouldRunThrottledAutoCheck(nowMs)) {
    return {
      status: 'up-to-date',
      platform,
      update: null,
      throttled: true,
    };
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return {
      status: 'offline',
      platform,
      update: null,
      message: 'Sem conexão com a internet no momento.',
    };
  }

  markAutoUpdateCheckTimestamp(nowMs);

  // 1. Web / PWA path via Service Worker
  if (platform === 'web-pwa') {
    try {
      const checker = options.checkPwaUpdate ?? checkForAppUpdate;
      const pwaStatus = await checker();
      const snapshot = getAppUpdateSnapshot();

      if (pwaStatus === 'update-available' || snapshot.updateAvailable) {
        return {
          status: 'update-available',
          platform: 'web-pwa',
          update: {
            platform: 'web-pwa',
            source: 'pwa-service-worker',
            currentVersion,
            latestVersion: 'Nova versão',
            releaseNotes:
              'Uma nova versão do RobVox já está pronta para carregar com melhorias de desempenho e correções.',
            downloadUrl: null,
            assetName: DEFAULT_APK_ASSET_NAME,
            releasePageUrl: null,
            forceUpdate: false,
            otaBundleUrl: null,
            publishedAt: null,
          },
        };
      }

      if (pwaStatus === 'unavailable') {
        return {
          status: 'up-to-date',
          platform: 'web-pwa',
          update: null,
          message: 'Você já está na versão mais recente.',
        };
      }

      return {
        status: 'up-to-date',
        platform: 'web-pwa',
        update: null,
        message: 'Você já está na versão mais recente.',
      };
    } catch {
      return {
        status: 'offline',
        platform: 'web-pwa',
        update: null,
      };
    }
  }

  // 2. Android APK (Capacitor) path: GitHub Releases + optional Supabase `app_versions`
  const fetchImpl = options.fetchImpl ?? fetch;
  const repos = resolveCandidateGithubRepos(options.githubRepos);
  const supabaseLoader = options.fetchSupabaseVersion ?? defaultFetchSupabaseAppVersion;

  const [githubRelease, supabaseRow] = await Promise.all([
    fetchLatestGitHubReleaseInfo(repos, fetchImpl),
    supabaseLoader().catch(() => null),
  ]);

  if (!githubRelease && !supabaseRow) {
    return {
      status: 'offline',
      platform: 'android-apk',
      update: null,
      message: 'Não foi possível verificar atualizações agora. Tente novamente quando estiver online.',
    };
  }

  // Determine the winning candidate (higher semantic version between GitHub and Supabase)
  let candidate: UnifiedUpdateInfo | null = null;

  if (githubRelease && compareSemverVersions(githubRelease.latestVersion, currentVersion) > 0) {
    candidate = {
      platform: 'android-apk',
      source: 'github-releases',
      currentVersion,
      latestVersion: githubRelease.latestVersion,
      releaseNotes:
        githubRelease.releaseNotes ||
        'Nova versão do RobVox com melhorias de leitura, narração e estabilidade.',
      downloadUrl: githubRelease.downloadUrl,
      assetName: githubRelease.assetName,
      releasePageUrl: githubRelease.releasePageUrl,
      forceUpdate: false,
      otaBundleUrl: null,
      publishedAt: githubRelease.publishedAt,
    };
  }

  if (supabaseRow?.version_name) {
    const sbVersion = supabaseRow.version_name.trim().startsWith('v')
      ? supabaseRow.version_name.trim()
      : `v${supabaseRow.version_name.trim()}`;
    const isSbNewerThanCurrent = compareSemverVersions(sbVersion, currentVersion) > 0;
    const safeSbApkUrl = isSafeHttpsUpdateUrl(supabaseRow.apk_url) ? supabaseRow.apk_url!.trim() : null;
    const safeOtaUrl = isSafeHttpsUpdateUrl(supabaseRow.ota_bundle_url)
      ? supabaseRow.ota_bundle_url!.trim()
      : null;

    if (isSbNewerThanCurrent) {
      const sbCmpCandidate = candidate
        ? compareSemverVersions(sbVersion, candidate.latestVersion)
        : 1;

      if (sbCmpCandidate > 0 || !candidate) {
        candidate = {
          platform: 'android-apk',
          source: safeOtaUrl && !safeSbApkUrl ? 'ota-bundle' : 'supabase-app-versions',
          currentVersion,
          latestVersion: sbVersion,
          versionCode: supabaseRow.version_code ?? null,
          releaseNotes:
            (supabaseRow.release_notes ?? '').trim() ||
            candidate?.releaseNotes ||
            'Nova versão do RobVox disponível para atualização.',
          downloadUrl: safeSbApkUrl ?? candidate?.downloadUrl ?? null,
          assetName: DEFAULT_APK_ASSET_NAME,
          releasePageUrl: candidate?.releasePageUrl ?? null,
          forceUpdate: Boolean(supabaseRow.force_update),
          otaBundleUrl: safeOtaUrl,
          publishedAt: supabaseRow.created_at ?? candidate?.publishedAt ?? null,
        };
      } else if (sbCmpCandidate === 0 && candidate) {
        // Enrich GitHub candidate with Supabase metadata (force_update / ota_bundle_url)
        candidate = {
          ...candidate,
          versionCode: supabaseRow.version_code ?? candidate.versionCode ?? null,
          forceUpdate: Boolean(supabaseRow.force_update),
          otaBundleUrl: safeOtaUrl ?? candidate.otaBundleUrl,
          releaseNotes:
            (supabaseRow.release_notes ?? '').trim() || candidate.releaseNotes,
          downloadUrl: candidate.downloadUrl ?? safeSbApkUrl,
        };
      }
    }
  }

  if (!candidate) {
    return {
      status: 'up-to-date',
      platform: 'android-apk',
      update: null,
      message: 'Você já está na versão mais recente.',
    };
  }

  // Respect dismissed optional version during background automatic checks
  if (!force && !candidate.forceUpdate && isUpdateVersionDismissed(candidate.latestVersion)) {
    return {
      status: 'up-to-date',
      platform: 'android-apk',
      update: null,
      throttled: true,
    };
  }

  return {
    status: 'update-available',
    platform: 'android-apk',
    update: candidate,
  };
}

/**
 * Executes the appropriate update action for the detected platform:
 * - Web/PWA: triggers Service Worker SKIP_WAITING + reload.
 * - Android OTA: uses registered Capgo/custom OTA adapter when `otaBundleUrl` is present.
 * - Android APK: triggers native bridge download or safe HTTPS browser download.
 */
export async function applyUnifiedAppUpdate(
  update: UnifiedUpdateInfo,
  options: {
    onProgress?: (percent: number) => void;
  } = {}
): Promise<{ ok: boolean; mode: 'pwa' | 'ota' | 'apk-native' | 'apk-link'; message?: string }> {
  if (update.platform === 'web-pwa') {
    applyPendingAppUpdate();
    return { ok: true, mode: 'pwa' };
  }

  // Try OTA bundle update first if configured and adapter is registered
  if (update.otaBundleUrl && isSafeHttpsUpdateUrl(update.otaBundleUrl) && registeredOtaAdapter) {
    try {
      const otaResult = await registeredOtaAdapter.applyBundle({
        version: update.latestVersion,
        bundleUrl: update.otaBundleUrl,
        onProgress: options.onProgress,
      });
      if (otaResult.applied) {
        if (otaResult.requiresReload && typeof window !== 'undefined') {
          window.location.reload();
        }
        return { ok: true, mode: 'ota' };
      }
    } catch {
      // Fall through to full APK download if OTA fails
    }
  }

  const targetUrl = isSafeHttpsUpdateUrl(update.downloadUrl)
    ? update.downloadUrl!
    : isSafeHttpsUpdateUrl(update.releasePageUrl)
      ? update.releasePageUrl!
      : null;

  if (!targetUrl) {
    return {
      ok: false,
      mode: 'apk-link',
      message: 'Link seguro de atualização indisponível.',
    };
  }

  // Try native Capacitor MainActivity bridge first
  if (openNativeApkDownload(targetUrl, update.assetName || DEFAULT_APK_ASSET_NAME)) {
    return { ok: true, mode: 'apk-native' };
  }

  // Safe DOM anchor fallback (no window.open popup blocker issues)
  if (typeof document !== 'undefined') {
    const anchor = document.createElement('a');
    anchor.href = targetUrl;
    anchor.target = '_blank';
    anchor.rel = 'noopener noreferrer';
    if (targetUrl.toLowerCase().endsWith('.apk')) {
      anchor.download = update.assetName || DEFAULT_APK_ASSET_NAME;
    }
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    return { ok: true, mode: 'apk-link' };
  }

  return { ok: false, mode: 'apk-link', message: 'Ambiente sem suporte a download direto.' };
}

/**
 * Broadcasts an update payload to open the global UpdateModal mounted in App.tsx.
 */
export function requestOpenUpdateModal(update: UnifiedUpdateInfo): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<UnifiedUpdateInfo>(UPDATE_MODAL_EVENT, { detail: update }));
}

export function subscribeOpenUpdateModal(
  listener: (update: UnifiedUpdateInfo) => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (event: Event) => {
    const detail = (event as CustomEvent<UnifiedUpdateInfo>).detail;
    if (detail) {
      listener(detail);
    }
  };
  window.addEventListener(UPDATE_MODAL_EVENT, handler);
  return () => window.removeEventListener(UPDATE_MODAL_EVENT, handler);
}
