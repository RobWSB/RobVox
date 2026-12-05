import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PAGE_PAPER_IVORY_HEX,
  PAGE_PAPER_STORAGE_KEY,
  PAGE_PAPER_TEXT_HEX,
  PAGE_PAPER_UPDATED_AT_STORAGE_KEY,
  PAGE_PAPER_WHITE_HEX,
  isOnlineLicenseEligibleForPaperSync,
  parsePagePaperColor,
  reconcilePagePaperState,
} from './pagePaper';

test('Page paper constants and parser default safely to white', () => {
  assert.equal(PAGE_PAPER_STORAGE_KEY, 'robvox_page_paper');
  assert.equal(PAGE_PAPER_UPDATED_AT_STORAGE_KEY, 'robvox_page_paper_updated_at');
  assert.equal(PAGE_PAPER_WHITE_HEX, '#FFFFFF');
  assert.equal(PAGE_PAPER_IVORY_HEX, '#F7F1E1');
  assert.equal(PAGE_PAPER_TEXT_HEX, '#1A1A1A');

  assert.equal(parsePagePaperColor('ivory'), 'ivory');
  assert.equal(parsePagePaperColor('white'), 'white');
  assert.equal(parsePagePaperColor(null), 'white');
  assert.equal(parsePagePaperColor('sepia'), 'white');
});

test('isOnlineLicenseEligibleForPaperSync allows active online basic/plus and excludes Free, expired, and offline Beta keys', () => {
  const now = Date.parse('2026-12-05T12:00:00.000Z');

  assert.equal(isOnlineLicenseEligibleForPaperSync(null, now), false);

  assert.equal(
    isOnlineLicenseEligibleForPaperSync(
      { licenseKey: 'RVX-BAS-1234-5678', plan: 'basic', expiresAt: null },
      now
    ),
    true
  );

  assert.equal(
    isOnlineLicenseEligibleForPaperSync(
      {
        licenseKey: 'RVX-PLS-9999-AAAA',
        plan: 'plus',
        expiresAt: '2027-01-01T00:00:00.000Z',
      },
      now
    ),
    true
  );

  // Expired online license -> not eligible
  assert.equal(
    isOnlineLicenseEligibleForPaperSync(
      {
        licenseKey: 'RVX-PLS-9999-AAAA',
        plan: 'plus',
        expiresAt: '2026-11-01T00:00:00.000Z',
      },
      now
    ),
    false
  );

  // Offline Beta prefixes MUST stay strictly local
  for (const betaKey of [
    'RVX-B15-ABCD-1234',
    'RVX-B30-ABCD-1234',
    'RVX-VIP-ABCD-1234',
    'RVX-DEV-ABCD-1234',
  ]) {
    assert.equal(
      isOnlineLicenseEligibleForPaperSync(
        { licenseKey: betaKey, plan: 'plus', expiresAt: null },
        now
      ),
      false,
      `${betaKey} must not sync with Supabase`
    );
  }
});

test('reconcilePagePaperState always keeps the newest ISO timestamp', () => {
  // Remote newer -> updates local
  const remoteWins = reconcilePagePaperState(
    { paper: 'white', updatedAt: '2026-12-05T10:00:00.000Z' },
    { page_paper: 'ivory', page_paper_updated_at: '2026-12-05T11:30:00.000Z' }
  );
  assert.equal(remoteWins.winner, 'remote');
  assert.equal(remoteWins.paper, 'ivory');
  assert.equal(remoteWins.shouldUpdateLocalFromRemote, true);
  assert.equal(remoteWins.shouldPushLocalToRemote, false);

  // Local newer -> pushes to Supabase
  const localWins = reconcilePagePaperState(
    { paper: 'ivory', updatedAt: '2026-12-05T14:00:00.000Z' },
    { page_paper: 'white', page_paper_updated_at: '2026-12-05T11:30:00.000Z' }
  );
  assert.equal(localWins.winner, 'local');
  assert.equal(localWins.paper, 'ivory');
  assert.equal(localWins.shouldUpdateLocalFromRemote, false);
  assert.equal(localWins.shouldPushLocalToRemote, true);

  // Equal timestamps -> no-op
  const tie = reconcilePagePaperState(
    { paper: 'ivory', updatedAt: '2026-12-05T12:00:00.000Z' },
    { page_paper: 'ivory', page_paper_updated_at: '2026-12-05T12:00:00.000Z' }
  );
  assert.equal(tie.winner, 'equal');
  assert.equal(tie.shouldUpdateLocalFromRemote, false);
  assert.equal(tie.shouldPushLocalToRemote, false);

  // Local unset, remote has timestamp -> pulls remote
  const pullOnFreshDevice = reconcilePagePaperState(
    { paper: 'white', updatedAt: null },
    { page_paper: 'ivory', page_paper_updated_at: '2026-12-05T09:00:00.000Z' }
  );
  assert.equal(pullOnFreshDevice.winner, 'remote');
  assert.equal(pullOnFreshDevice.paper, 'ivory');
  assert.equal(pullOnFreshDevice.shouldUpdateLocalFromRemote, true);

  // Local set, remote null -> pushes local
  const pushToBlankRemote = reconcilePagePaperState(
    { paper: 'ivory', updatedAt: '2026-12-05T09:00:00.000Z' },
    { page_paper: null, page_paper_updated_at: null }
  );
  assert.equal(pushToBlankRemote.winner, 'local');
  assert.equal(pushToBlankRemote.shouldPushLocalToRemote, true);
});
