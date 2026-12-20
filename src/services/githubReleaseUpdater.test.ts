import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compareSemverVersions,
  isSafeGitHubDownloadUrl,
  resolveGitHubUpdateRepoConfig,
  selectBestApkAsset,
  updateRobVoxFromGitHub,
} from './githubReleaseUpdater';

test('compareSemverVersions detects newer, equal, older, and prerelease tags cleanly', () => {
  assert.equal(compareSemverVersions('v6.0', 'v6.1'), -1);
  assert.equal(compareSemverVersions('6.0', 'v6.0.1'), -1);
  assert.equal(compareSemverVersions('v6.0', '6.0.0'), 0);
  assert.equal(compareSemverVersions('v6.2.0', 'v6.1.9'), 1);
  assert.equal(compareSemverVersions('v6.1.0-beta.1', 'v6.1.0'), -1);
});

test('isSafeGitHubDownloadUrl allows only official HTTPS GitHub release hosts', () => {
  assert.equal(
    isSafeGitHubDownloadUrl('https://github.com/RobWSB/RobVox/releases/download/v6.1/RobVox-v6.1.apk'),
    true
  );
  assert.equal(
    isSafeGitHubDownloadUrl('https://objects.githubusercontent.com/github-production-release-asset-123/app.apk'),
    true
  );
  assert.equal(
    isSafeGitHubDownloadUrl('http://github.com/RobWSB/RobVox/releases/download/v6.1/app.apk'),
    false
  );
  assert.equal(
    isSafeGitHubDownloadUrl('https://evil.example.com/RobVox.apk'),
    false
  );
  assert.equal(isSafeGitHubDownloadUrl('javascript:alert(1)'), false);
});

test('selectBestApkAsset prefers non-debug release APK and rejects unsafe URLs', () => {
  const picked = selectBestApkAsset([
    {
      name: 'RobVox-debug.apk',
      browser_download_url: 'https://github.com/RobWSB/RobVox/releases/download/v6.1/RobVox-debug.apk',
    },
    {
      name: 'RobVox-v6.1-release.apk',
      browser_download_url: 'https://github.com/RobWSB/RobVox/releases/download/v6.1/RobVox-v6.1-release.apk',
      size: 18_500_000,
    },
    {
      name: 'checksums.txt',
      browser_download_url: 'https://github.com/RobWSB/RobVox/releases/download/v6.1/checksums.txt',
    },
  ]);

  assert.equal(picked?.name, 'RobVox-v6.1-release.apk');
});

test('resolveGitHubUpdateRepoConfig parses owner/repo shorthand and full GitHub URLs', () => {
  assert.deepEqual(
    resolveGitHubUpdateRepoConfig({ repoSlug: 'https://github.com/rwsb/robvox-android.git' }),
    { owner: 'rwsb', repo: 'robvox-android' }
  );
  assert.deepEqual(
    resolveGitHubUpdateRepoConfig({ repoSlug: 'RobWSB/RobVox' }),
    { owner: 'RobWSB', repo: 'RobVox' }
  );
});

test('updateRobVoxFromGitHub returns APK download URL, releaseNotes, and hasUpdate=true for newer release', async () => {
  let requestedUrl = '';
  const mockFetch = (async (input: RequestInfo | URL) => {
    requestedUrl = String(input);
    return new Response(
      JSON.stringify({
        tag_name: 'v6.1.0',
        body: 'Melhorias na narração neural e busca ao vivo na Biblioteca.',
        html_url: 'https://github.com/RobWSB/RobVox/releases/tag/v6.1.0',
        published_at: '2026-12-20T12:00:00Z',
        assets: [
          {
            name: 'RobVox-v6.1.0-release.apk',
            browser_download_url:
              'https://github.com/RobWSB/RobVox/releases/download/v6.1.0/RobVox-v6.1.0-release.apk',
            size: 14_200_000,
          },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;

  const result = await updateRobVoxFromGitHub('RobWSB', 'RobVox', 'v6.0', {
    fetchImpl: mockFetch,
  });

  assert.equal(requestedUrl, 'https://api.github.com/repos/RobWSB/RobVox/releases/latest');
  assert.equal(result.latestVersion, 'v6.1.0');
  assert.equal(result.hasUpdate, true);
  assert.equal(
    result.downloadUrl,
    'https://github.com/RobWSB/RobVox/releases/download/v6.1.0/RobVox-v6.1.0-release.apk'
  );
  assert.equal(result.releaseNotes, 'Melhorias na narração neural e busca ao vivo na Biblioteca.');
});

test('updateRobVoxFromGitHub throws clear error when no APK asset exists in latest release', async () => {
  const mockFetch = (async () =>
    new Response(
      JSON.stringify({
        tag_name: 'v6.1.0',
        body: 'Source only release',
        assets: [
          {
            name: 'source.zip',
            browser_download_url: 'https://github.com/RobWSB/RobVox/releases/download/v6.1.0/source.zip',
          },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    )) as typeof fetch;

  await assert.rejects(
    () => updateRobVoxFromGitHub('RobWSB', 'RobVox', 'v6.0', { fetchImpl: mockFetch }),
    /Nenhum APK encontrado nos releases do GitHub/
  );
});
