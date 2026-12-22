import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyUnifiedAppUpdate,
  checkForUnifiedAppUpdate,
  isSafeHttpsUpdateUrl,
  PRIMARY_GITHUB_UPDATE_REPO,
  registerOtaUpdateAdapter,
  resolveCandidateGithubRepos,
  UPDATE_CHECK_COOLDOWN_MS,
  type UnifiedUpdateInfo,
} from './updateService';

test('isSafeHttpsUpdateUrl accepts only https URLs', () => {
  assert.equal(
    isSafeHttpsUpdateUrl('https://github.com/RobWBSB/RobVox/releases/latest/download/app-release.apk'),
    true
  );
  assert.equal(isSafeHttpsUpdateUrl('http://example.com/app.apk'), false);
  assert.equal(isSafeHttpsUpdateUrl('javascript:alert(1)'), false);
  assert.equal(isSafeHttpsUpdateUrl('data:text/html,hello'), false);
  assert.equal(isSafeHttpsUpdateUrl(''), false);
  assert.equal(isSafeHttpsUpdateUrl(null), false);
});

test('resolveCandidateGithubRepos prioritizes RobWBSB/RobVox with RobWSB/RobVox fallback', () => {
  const repos = resolveCandidateGithubRepos();
  assert.equal(repos[0], PRIMARY_GITHUB_UPDATE_REPO);
  assert.ok(repos.includes('RobWSB/RobVox'));
});

test('checkForUnifiedAppUpdate detects newer GitHub Releases APK for Android', async () => {
  const fakeFetch = (async () =>
    new Response(
      JSON.stringify({
        tag_name: 'v6.2.0',
        body: '- Modo tela cheia aprimorado\n- Narração contínua em segundo plano',
        html_url: 'https://github.com/RobWBSB/RobVox/releases/tag/v6.2.0',
        published_at: '2026-12-22T12:00:00Z',
        assets: [
          {
            name: 'app-release.apk',
            browser_download_url:
              'https://github.com/RobWBSB/RobVox/releases/download/v6.2.0/app-release.apk',
          },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    )) as unknown as typeof fetch;

  const result = await checkForUnifiedAppUpdate({
    force: true,
    platformOverride: 'android-apk',
    currentVersion: 'v6.0.0',
    githubRepos: ['RobWBSB/RobVox'],
    fetchImpl: fakeFetch,
    fetchSupabaseVersion: async () => null,
  });

  assert.equal(result.status, 'update-available');
  assert.equal(result.update?.latestVersion, 'v6.2.0');
  assert.equal(result.update?.source, 'github-releases');
  assert.equal(result.update?.forceUpdate, false);
  assert.equal(
    result.update?.downloadUrl,
    'https://github.com/RobWBSB/RobVox/releases/download/v6.2.0/app-release.apk'
  );
});

test('checkForUnifiedAppUpdate merges Supabase app_versions force_update and ota_bundle_url', async () => {
  const fakeFetch = (async () => new Response('', { status: 404 })) as unknown as typeof fetch;

  const result = await checkForUnifiedAppUpdate({
    force: true,
    platformOverride: 'android-apk',
    currentVersion: 'v6.0.0',
    githubRepos: ['RobWBSB/RobVox'],
    fetchImpl: fakeFetch,
    fetchSupabaseVersion: async () => ({
      version_name: '6.3.0',
      version_code: 630,
      apk_url: 'https://grlfkztrmeziycwzxvlk.supabase.co/storage/v1/object/public/releases/robvox-6.3.0.apk',
      release_notes: 'Correção crítica de sincronização.',
      force_update: true,
      ota_bundle_url: 'https://grlfkztrmeziycwzxvlk.supabase.co/storage/v1/object/public/ota/6.3.0.zip',
      created_at: '2026-12-23T10:00:00Z',
    }),
  });

  assert.equal(result.status, 'update-available');
  assert.equal(result.update?.latestVersion, 'v6.3.0');
  assert.equal(result.update?.versionCode, 630);
  assert.equal(result.update?.forceUpdate, true);
  assert.equal(
    result.update?.otaBundleUrl,
    'https://grlfkztrmeziycwzxvlk.supabase.co/storage/v1/object/public/ota/6.3.0.zip'
  );
});

test('checkForUnifiedAppUpdate returns up-to-date when remote version matches current', async () => {
  const fakeFetch = (async () =>
    new Response(
      JSON.stringify({
        tag_name: 'v6.0.0',
        body: 'Versão atual',
        assets: [],
      }),
      { status: 200 }
    )) as unknown as typeof fetch;

  const result = await checkForUnifiedAppUpdate({
    force: true,
    platformOverride: 'android-apk',
    currentVersion: 'v6.0.0',
    githubRepos: ['RobWBSB/RobVox'],
    fetchImpl: fakeFetch,
    fetchSupabaseVersion: async () => null,
  });

  assert.equal(result.status, 'up-to-date');
  assert.equal(result.update, null);
});

test('checkForUnifiedAppUpdate fails silently when offline or network errors occur', async () => {
  const failingFetch = (async () => {
    throw new Error('Network unreachable');
  }) as unknown as typeof fetch;

  const result = await checkForUnifiedAppUpdate({
    force: true,
    platformOverride: 'android-apk',
    currentVersion: 'v6.0.0',
    githubRepos: ['RobWBSB/RobVox'],
    fetchImpl: failingFetch,
    fetchSupabaseVersion: async () => null,
  });

  assert.equal(result.status, 'offline');
  assert.equal(result.update, null);
});

test('checkForUnifiedAppUpdate handles web-pwa update-available via Service Worker checker', async () => {
  const result = await checkForUnifiedAppUpdate({
    force: true,
    platformOverride: 'web-pwa',
    currentVersion: 'v6.0.0',
    checkPwaUpdate: async () => 'update-available',
  });

  assert.equal(result.status, 'update-available');
  assert.equal(result.update?.platform, 'web-pwa');
  assert.equal(result.update?.source, 'pwa-service-worker');
});

test('applyUnifiedAppUpdate invokes registered OTA adapter with progress before APK fallback', async () => {
  const progressValues: number[] = [];
  registerOtaUpdateAdapter({
    applyBundle: async ({ onProgress }) => {
      onProgress?.(50);
      onProgress?.(100);
      return { applied: true, requiresReload: false };
    },
  });

  try {
    const update: UnifiedUpdateInfo = {
      platform: 'android-apk',
      source: 'ota-bundle',
      currentVersion: 'v6.0.0',
      latestVersion: 'v6.1.0',
      releaseNotes: 'Melhorias de interface.',
      downloadUrl: null,
      assetName: 'app-release.apk',
      releasePageUrl: null,
      forceUpdate: false,
      otaBundleUrl: 'https://grlfkztrmeziycwzxvlk.supabase.co/storage/v1/object/public/ota/6.1.0.zip',
      publishedAt: null,
    };

    const applied = await applyUnifiedAppUpdate(update, {
      onProgress: (pct) => progressValues.push(pct),
    });

    assert.equal(applied.ok, true);
    assert.equal(applied.mode, 'ota');
    assert.deepEqual(progressValues, [50, 100]);
  } finally {
    registerOtaUpdateAdapter(null);
  }
});

test('throttled auto-check skips repeat network calls within cooldown window', async () => {
  const memoryStorage = new Map<string, string>();
  const prevWindow = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = {
    localStorage: {
      getItem: (k: string) => memoryStorage.get(k) ?? null,
      setItem: (k: string, v: string) => memoryStorage.set(k, v),
    },
  };

  try {
    let fetchCalls = 0;
    const countingFetch = (async () => {
      fetchCalls += 1;
      return new Response(JSON.stringify({ tag_name: 'v6.0.0', assets: [] }), { status: 200 });
    }) as unknown as typeof fetch;

    const t0 = 1_700_000_000_000;
    await checkForUnifiedAppUpdate({
      force: false,
      platformOverride: 'android-apk',
      currentVersion: 'v6.0.0',
      githubRepos: ['RobWBSB/RobVox'],
      fetchImpl: countingFetch,
      fetchSupabaseVersion: async () => null,
      nowMs: t0,
    });
    assert.equal(fetchCalls, 1);

    const second = await checkForUnifiedAppUpdate({
      force: false,
      platformOverride: 'android-apk',
      currentVersion: 'v6.0.0',
      githubRepos: ['RobWBSB/RobVox'],
      fetchImpl: countingFetch,
      fetchSupabaseVersion: async () => null,
      nowMs: t0 + UPDATE_CHECK_COOLDOWN_MS - 1000,
    });
    assert.equal(second.throttled, true);
    assert.equal(fetchCalls, 1);

    // Manual force bypasses throttle
    await checkForUnifiedAppUpdate({
      force: true,
      platformOverride: 'android-apk',
      currentVersion: 'v6.0.0',
      githubRepos: ['RobWBSB/RobVox'],
      fetchImpl: countingFetch,
      fetchSupabaseVersion: async () => null,
      nowMs: t0 + 5000,
    });
    assert.equal(fetchCalls, 2);
  } finally {
    (globalThis as { window?: unknown }).window = prevWindow;
  }
});
