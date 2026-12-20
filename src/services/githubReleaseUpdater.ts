/**
 * RobVox — GitHub Releases APK Updater (`src/services/githubReleaseUpdater.ts`)
 *
 * Consults the GitHub Releases API (`releases/latest`) to detect newer Android APK
 * builds packaged via Capacitor, compare semantic versions safely, validate the
 * HTTPS download origin, and return release metadata for the update banner & Settings UI.
 */

import { CENTRAL_APP_VERSION } from '../utils/appVersion';

export const DEFAULT_GITHUB_UPDATE_OWNER = 'RobWSB';
export const DEFAULT_GITHUB_UPDATE_REPO = 'RobVox';

const SAFE_SLUG_PATTERN = /^[A-Za-z0-9_.-]{1,100}$/;
const ALLOWED_GITHUB_DOWNLOAD_HOSTS = new Set([
  'github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
  'github-releases.githubusercontent.com',
]);

export interface GitHubReleaseAsset {
  name?: string;
  browser_download_url?: string;
  size?: number;
  content_type?: string;
}

export interface GitHubReleaseApiResponse {
  tag_name?: string;
  name?: string;
  body?: string;
  html_url?: string;
  published_at?: string;
  draft?: boolean;
  prerelease?: boolean;
  assets?: GitHubReleaseAsset[];
}

export interface GitHubApkUpdateResult {
  currentVersion: string;
  latestVersion: string;
  hasUpdate: boolean;
  downloadUrl: string;
  assetName: string;
  assetSizeBytes: number;
  releaseNotes: string;
  releaseUrl: string | null;
  publishedAt: string | null;
}

export interface GitHubRepoTarget {
  owner: string;
  repo: string;
}

export interface GitHubUpdateFetchOptions {
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

/**
 * Parses a GitHub repository target from `"owner/repo"`, a `https://github.com/owner/repo`
 * URL, or separate owner/repo env values, falling back to `RobWSB/RobVox`.
 */
export function resolveGitHubUpdateRepoConfig(override?: {
  repoSlug?: string | null;
  owner?: string | null;
  repo?: string | null;
}): GitHubRepoTarget {
  const metaEnv = (import.meta as unknown as { env?: Record<string, string | undefined> })?.env;
  const rawSlug =
    override && 'repoSlug' in override
      ? override.repoSlug
      : metaEnv?.VITE_GITHUB_UPDATE_REPO;

  if (typeof rawSlug === 'string' && rawSlug.trim()) {
    const cleaned = rawSlug
      .trim()
      .replace(/^https?:\/\/(www\.)?github\.com\//i, '')
      .replace(/\.git$/i, '')
      .replace(/^\/+|\/+$/g, '');
    const parts = cleaned.split('/').filter(Boolean);
    if (
      parts.length >= 2 &&
      SAFE_SLUG_PATTERN.test(parts[0]) &&
      SAFE_SLUG_PATTERN.test(parts[1])
    ) {
      return { owner: parts[0], repo: parts[1] };
    }
  }

  const rawOwner =
    (override && 'owner' in override ? override.owner : metaEnv?.VITE_GITHUB_UPDATE_OWNER)?.trim() ||
    DEFAULT_GITHUB_UPDATE_OWNER;
  const rawRepo =
    (override && 'repo' in override ? override.repo : metaEnv?.VITE_GITHUB_UPDATE_REPO_NAME)?.trim() ||
    DEFAULT_GITHUB_UPDATE_REPO;

  return {
    owner: SAFE_SLUG_PATTERN.test(rawOwner) ? rawOwner : DEFAULT_GITHUB_UPDATE_OWNER,
    repo: SAFE_SLUG_PATTERN.test(rawRepo) ? rawRepo : DEFAULT_GITHUB_UPDATE_REPO,
  };
}

/**
 * Parses a version string like `v6.0`, `6.1.2`, or `v6.2.0-rc.1` into numeric segments.
 */
function parseVersionSegments(version: string): { nums: number[]; isPrerelease: boolean } {
  const cleaned = String(version || '')
    .trim()
    .replace(/^v/i, '');
  const [corePart, prePart] = cleaned.split('-', 2);
  const nums = corePart
    .split('.')
    .map((segment) => {
      const match = segment.match(/^\d+/);
      return match ? Number.parseInt(match[0], 10) : 0;
    });
  while (nums.length < 3) {
    nums.push(0);
  }
  return { nums, isPrerelease: Boolean(prePart && prePart.trim().length > 0) };
}

/**
 * Compares `currentVersion` against `latestVersion`.
 * Returns:
 * - `-1` if `latestVersion` is newer than `currentVersion` (update available)
 * - `0`  if equal
 * - `1`  if `currentVersion` is newer than `latestVersion`
 */
export function compareSemverVersions(currentVersion: string, latestVersion: string): -1 | 0 | 1 {
  const a = parseVersionSegments(currentVersion);
  const b = parseVersionSegments(latestVersion);
  const maxLen = Math.max(a.nums.length, b.nums.length);

  for (let i = 0; i < maxLen; i += 1) {
    const left = a.nums[i] ?? 0;
    const right = b.nums[i] ?? 0;
    if (left < right) return -1;
    if (left > right) return 1;
  }

  // Stable release is newer than a prerelease of the same core version
  if (a.isPrerelease && !b.isPrerelease) return -1;
  if (!a.isPrerelease && b.isPrerelease) return 1;
  return 0;
}

/**
 * Strictly validates that an APK download or release URL uses HTTPS on an official GitHub domain.
 */
export function isSafeGitHubDownloadUrl(rawUrl: string | null | undefined): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return false;
    return ALLOWED_GITHUB_DOWNLOAD_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

/**
 * Selects the best `.apk` asset from a GitHub Release asset list, preferring
 * production/release/universal APKs over debug APKs if multiple exist.
 */
export function selectBestApkAsset(
  assets: GitHubReleaseAsset[] | undefined
): GitHubReleaseAsset | null {
  if (!Array.isArray(assets) || assets.length === 0) return null;

  const apkAssets = assets.filter(
    (asset) =>
      typeof asset?.name === 'string' &&
      asset.name.toLowerCase().endsWith('.apk') &&
      isSafeGitHubDownloadUrl(asset.browser_download_url)
  );

  if (apkAssets.length === 0) return null;

  const preferred =
    apkAssets.find((a) => /release|universal|signed/i.test(a.name || '') && !/debug/i.test(a.name || '')) ||
    apkAssets.find((a) => !/debug/i.test(a.name || '')) ||
    apkAssets[0];

  return preferred ?? null;
}

/**
 * Fetches the latest GitHub Release for `owner/repo`, extracts the `.apk` asset,
 * compares it with `currentVersion`, and returns structured update metadata.
 */
export async function updateRobVoxFromGitHub(
  owner: string,
  repo: string,
  currentVersion: string,
  options?: GitHubUpdateFetchOptions
): Promise<GitHubApkUpdateResult> {
  const safeOwner = owner.trim();
  const safeRepo = repo.trim();

  if (!SAFE_SLUG_PATTERN.test(safeOwner) || !SAFE_SLUG_PATTERN.test(safeRepo)) {
    throw new Error('Repositório GitHub inválido para verificação de atualização.');
  }

  const fetchImpl = options?.fetchImpl ?? fetch;
  const timeoutMs = options?.timeoutMs ?? 12_000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const forwardAbort = () => controller.abort();
  options?.signal?.addEventListener('abort', forwardAbort, { once: true });

  const url = `https://api.github.com/repos/${encodeURIComponent(safeOwner)}/${encodeURIComponent(safeRepo)}/releases/latest`;

  try {
    const response = await fetchImpl(url, {
      method: 'GET',
      signal: controller.signal,
      headers: {
        Accept: 'application/vnd.github+json',
      },
    });

    if (response.status === 404) {
      throw new Error('Nenhum lançamento publicado encontrado no GitHub.');
    }
    if (response.status === 403 || response.status === 429) {
      throw new Error('Limite temporário de consultas ao GitHub atingido. Tente novamente em instantes.');
    }
    if (!response.ok) {
      throw new Error(`Não foi possível consultar atualizações no GitHub (HTTP ${response.status}).`);
    }

    const releaseData = (await response.json()) as GitHubReleaseApiResponse;
    const apkAsset = selectBestApkAsset(releaseData.assets);

    if (!apkAsset || !apkAsset.browser_download_url || !apkAsset.name) {
      throw new Error('Nenhum APK encontrado nos releases do GitHub.');
    }

    const latestVersion = (releaseData.tag_name || releaseData.name || '').trim();
    if (!latestVersion) {
      throw new Error('A versão do release no GitHub não pôde ser identificada.');
    }

    const downloadUrl = apkAsset.browser_download_url.trim();
    const hasUpdate = compareSemverVersions(currentVersion, latestVersion) < 0;
    const releaseUrl = isSafeGitHubDownloadUrl(releaseData.html_url)
      ? releaseData.html_url!.trim()
      : null;

    return {
      currentVersion: currentVersion.trim(),
      latestVersion,
      hasUpdate,
      downloadUrl,
      assetName: apkAsset.name.trim(),
      assetSizeBytes: typeof apkAsset.size === 'number' && apkAsset.size > 0 ? apkAsset.size : 0,
      releaseNotes: typeof releaseData.body === 'string' ? releaseData.body.trim() : '',
      releaseUrl,
      publishedAt: typeof releaseData.published_at === 'string' ? releaseData.published_at : null,
    };
  } finally {
    clearTimeout(timer);
    options?.signal?.removeEventListener('abort', forwardAbort);
  }
}

/**
 * Convenience wrapper using the configured RobVox GitHub repository and central app version.
 */
export async function checkRobVoxGitHubApkUpdate(
  options?: GitHubUpdateFetchOptions & {
    owner?: string;
    repo?: string;
    currentVersion?: string;
  }
): Promise<GitHubApkUpdateResult> {
  const target = resolveGitHubUpdateRepoConfig({
    owner: options?.owner,
    repo: options?.repo,
  });
  return updateRobVoxFromGitHub(
    target.owner,
    target.repo,
    options?.currentVersion ?? CENTRAL_APP_VERSION,
    options
  );
}
