import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALEX_VOICE_PACK_ID,
  ALL_OFFLINE_VOICES,
  DORA_VOICE_PACK_ID,
  FABER_VOICE_PACK_ID,
  KOKORO_ALEX_VOICE_ID,
  KOKORO_DORA_VOICE_ID,
  MIN_VALID_VOICE_BYTES,
  OFFLINE_VOICE_PACKS,
  PIPER_FABER_VOICE_ID,
  computeDownloadPercent,
  computeOfflineAudioPrefetchPlan,
  resolveEffectiveVoiceSelection,
  resolveFallbackVoiceAfterError,
  resolveOfflineVoiceSpec,
  resolveStrictVoicePlaybackRoute,
  sanitizeTextForOfflineSpeech,
} from './offlineVoicePacks';

test('Offline voice catalog declares separate entries for faber, dora, alex with distinct modelIds and >100KB exclusive assets', () => {
  assert.equal(OFFLINE_VOICE_PACKS.length, 3);
  assert.equal(ALL_OFFLINE_VOICES.length, 3);

  const serialized = JSON.stringify(OFFLINE_VOICE_PACKS).toLowerCase();
  assert.equal(serialized.includes('edresson'), false);

  const faber = resolveOfflineVoiceSpec(PIPER_FABER_VOICE_ID);
  const dora = resolveOfflineVoiceSpec(KOKORO_DORA_VOICE_ID);
  const alex = resolveOfflineVoiceSpec(KOKORO_ALEX_VOICE_ID);

  assert.ok(faber && dora && alex);
  assert.equal(faber.canonicalId, FABER_VOICE_PACK_ID);
  assert.equal(dora.canonicalId, DORA_VOICE_PACK_ID);
  assert.equal(alex.canonicalId, ALEX_VOICE_PACK_ID);

  // Unique model IDs & exclusive voice URLs (never reusing same voice file across voices)
  const modelIds = new Set([faber.modelId, dora.modelId, alex.modelId]);
  assert.equal(modelIds.size, 3);

  const exclusiveBinaryUrls = new Set(
    ALL_OFFLINE_VOICES.map((v) => {
      const bin = v.assets.find((a) => a.exclusiveToVoice && a.minValidBytes >= MIN_VALID_VOICE_BYTES);
      assert.ok(bin, `${v.canonicalId} must declare an exclusive binary >= 100 KB`);
      return bin.url;
    })
  );
  assert.equal(exclusiveBinaryUrls.size, 3);
});

test('resolveStrictVoicePlaybackRoute enforces strict Basic/Plus local-worker-only routing and NEVER falls back to native voice', () => {
  // Free plan ALWAYS routes to native-device
  const freeRoute = resolveStrictVoicePlaybackRoute({
    activePlan: 'free',
    enginePreference: 'neural-offline',
    selectedOfflineVoiceId: PIPER_FABER_VOICE_ID,
    verifiedInstalledVoiceIds: [FABER_VOICE_PACK_ID],
    allowPlusVoices: false,
  });
  assert.equal(freeRoute.route, 'native-device');

  // Basic/Plus when user explicitly selects native system voice -> native-device
  const explicitNative = resolveStrictVoicePlaybackRoute({
    activePlan: 'plus',
    enginePreference: 'web-speech',
    selectedOfflineVoiceId: KOKORO_DORA_VOICE_ID,
    verifiedInstalledVoiceIds: [DORA_VOICE_PACK_ID],
    allowPlusVoices: true,
  });
  assert.equal(explicitNative.route, 'native-device');

  // Plus with Dora selected and bytes verified -> offline-worker exclusively
  const doraReady = resolveStrictVoicePlaybackRoute({
    activePlan: 'plus',
    enginePreference: 'neural-offline',
    selectedOfflineVoiceId: KOKORO_DORA_VOICE_ID,
    verifiedInstalledVoiceIds: [DORA_VOICE_PACK_ID],
    allowPlusVoices: true,
  });
  assert.equal(doraReady.route, 'offline-worker');
  if (doraReady.route === 'offline-worker') {
    assert.equal(doraReady.voiceSpec.canonicalId, 'dora');
  }

  // Plus with Dora selected but NOT downloaded -> BLOCKS playback (NEVER falls back to native)
  const doraMissing = resolveStrictVoicePlaybackRoute({
    activePlan: 'plus',
    enginePreference: 'neural-offline',
    selectedOfflineVoiceId: KOKORO_DORA_VOICE_ID,
    verifiedInstalledVoiceIds: [FABER_VOICE_PACK_ID],
    allowPlusVoices: true,
  });
  assert.equal(doraMissing.route, 'blocked-download-required');
  if (doraMissing.route === 'blocked-download-required') {
    assert.equal(doraMissing.voiceSpec.canonicalId, 'dora');
    assert.ok(doraMissing.message.toLowerCase().includes('baixe'));
  }

  // Basic with Faber selected but NOT downloaded -> BLOCKS playback (NEVER falls back to native)
  const faberMissing = resolveStrictVoicePlaybackRoute({
    activePlan: 'basic',
    enginePreference: 'auto',
    selectedOfflineVoiceId: PIPER_FABER_VOICE_ID,
    verifiedInstalledVoiceIds: [],
    allowPlusVoices: false,
  });
  assert.equal(faberMissing.route, 'blocked-download-required');
});

test('resolveEffectiveVoiceSelection & resolveFallbackVoiceAfterError respect independent packs and never redirect offline errors to device', () => {
  const onlyDora = resolveEffectiveVoiceSelection({
    enginePreference: 'neural-offline',
    preferredOfflineVoiceId: KOKORO_DORA_VOICE_ID,
    installedPackIds: [DORA_VOICE_PACK_ID],
    allowPlusVoices: true,
  });
  assert.equal(onlyDora.tier, 'kokoro');
  assert.equal(onlyDora.activeVoice?.canonicalId, 'dora');

  // Auto mode when Alex is NOT installed falls back to installed Dora, NOT Alex
  const alexAutoNotInstalled = resolveEffectiveVoiceSelection({
    enginePreference: 'auto',
    preferredOfflineVoiceId: KOKORO_ALEX_VOICE_ID,
    installedPackIds: [DORA_VOICE_PACK_ID],
    allowPlusVoices: true,
  });
  assert.equal(alexAutoNotInstalled.activeVoice?.canonicalId, 'dora');

  // Error fallback never returns device tier
  const errRes = resolveFallbackVoiceAfterError({
    failedEngine: 'kokoro',
    installedPackIds: [DORA_VOICE_PACK_ID],
  });
  assert.notEqual(errRes.nextTier, 'device');
  assert.equal(errRes.nextVoice, null);
});

test('computeOfflineAudioPrefetchPlan buffers 2 sentences ahead and crosses into next page seamlessly', () => {
  assert.deepEqual(
    computeOfflineAudioPrefetchPlan({
      currentIndex: 2,
      currentPageSentenceCount: 6,
      nextPageSentenceCount: 5,
      lookahead: 2,
    }),
    { currentPageIndices: [3, 4], nextPageIndices: [] }
  );

  assert.deepEqual(
    computeOfflineAudioPrefetchPlan({
      currentIndex: 4,
      currentPageSentenceCount: 6,
      nextPageSentenceCount: 5,
      lookahead: 2,
    }),
    { currentPageIndices: [5], nextPageIndices: [0] }
  );
});

test('computeDownloadPercent and sanitizeTextForOfflineSpeech handle edge cases cleanly', () => {
  assert.equal(computeDownloadPercent(22, 45), 49);
  assert.equal(computeDownloadPercent(120, 100), 100);
  assert.equal(computeDownloadPercent(undefined, undefined, 73.4), 73);
  assert.equal(computeDownloadPercent(undefined, undefined, undefined), 0);

  assert.equal(
    sanitizeTextForOfflineSpeech('Veja https://exemplo.com/pdf  •  “Olá”   mundo!'),
    'Veja link , "Olá" mundo!'
  );
});
