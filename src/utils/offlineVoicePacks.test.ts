import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ALL_OFFLINE_VOICES,
  KOKORO_ALEX_VOICE_ID,
  KOKORO_DORA_VOICE_ID,
  KOKORO_PACK_ID,
  OFFLINE_VOICE_PACKS,
  PIPER_FABER_VOICE_ID,
  PIPER_PACK_ID,
  computeDownloadPercent,
  computeOfflineAudioPrefetchPlan,
  resolveEffectiveVoiceSelection,
  resolveFallbackVoiceAfterError,
  resolveOfflineVoiceSpec,
  sanitizeTextForOfflineSpeech,
} from './offlineVoicePacks';

test('Offline voice catalog includes pt_BR-faber-medium, pf_dora, pm_alex and NEVER edresson', () => {
  assert.equal(OFFLINE_VOICE_PACKS.length, 2);
  const serialized = JSON.stringify(OFFLINE_VOICE_PACKS).toLowerCase();
  assert.equal(serialized.includes('edresson'), false);

  const faber = resolveOfflineVoiceSpec(PIPER_FABER_VOICE_ID);
  assert.ok(faber);
  assert.equal(faber.engine, 'piper');
  assert.equal(faber.modelVoiceId, 'pt_BR-faber-medium');
  assert.equal(faber.displayName, 'Faber (Português — Leve)');

  const dora = resolveOfflineVoiceSpec(KOKORO_DORA_VOICE_ID);
  assert.ok(dora);
  assert.equal(dora.engine, 'kokoro');
  assert.equal(dora.modelVoiceId, 'pf_dora');
  assert.equal(dora.displayName, 'Dora (Feminina • Plus)');

  const alex = resolveOfflineVoiceSpec(KOKORO_ALEX_VOICE_ID);
  assert.ok(alex);
  assert.equal(alex.engine, 'kokoro');
  assert.equal(alex.modelVoiceId, 'pm_alex');
  assert.equal(alex.displayName, 'Alex (Masculina • Plus)');

  assert.equal(ALL_OFFLINE_VOICES.length, 3);
});

test('resolveEffectiveVoiceSelection respects preference, installed packs, Plus gate, and falls back to device voice', () => {
  // No packs installed -> instant device voice
  const empty = resolveEffectiveVoiceSelection({
    enginePreference: 'auto',
    preferredOfflineVoiceId: PIPER_FABER_VOICE_ID,
    installedPackIds: [],
    allowPlusVoices: true,
  });
  assert.equal(empty.tier, 'device');
  assert.equal(empty.activeVoice, null);

  // Piper installed & selected
  const piper = resolveEffectiveVoiceSelection({
    enginePreference: 'auto',
    preferredOfflineVoiceId: PIPER_FABER_VOICE_ID,
    installedPackIds: [PIPER_PACK_ID],
    allowPlusVoices: true,
  });
  assert.equal(piper.tier, 'piper');
  assert.equal(piper.activeVoice?.modelVoiceId, 'pt_BR-faber-medium');

  // Kokoro installed & allowed via preview flag
  const kokoro = resolveEffectiveVoiceSelection({
    enginePreference: 'neural-offline',
    preferredOfflineVoiceId: KOKORO_DORA_VOICE_ID,
    installedPackIds: [PIPER_PACK_ID, KOKORO_PACK_ID],
    allowPlusVoices: true,
  });
  assert.equal(kokoro.tier, 'kokoro');
  assert.equal(kokoro.activeVoice?.modelVoiceId, 'pf_dora');

  // When Plus access is gated off, automatically falls back to installed Piper pack
  const gatedFallback = resolveEffectiveVoiceSelection({
    enginePreference: 'auto',
    preferredOfflineVoiceId: KOKORO_ALEX_VOICE_ID,
    installedPackIds: [PIPER_PACK_ID, KOKORO_PACK_ID],
    allowPlusVoices: false,
  });
  assert.equal(gatedFallback.tier, 'piper');
  assert.equal(gatedFallback.activeVoice?.id, PIPER_FABER_VOICE_ID);

  // Explicit web-speech always chooses device voice
  const forcedDevice = resolveEffectiveVoiceSelection({
    enginePreference: 'web-speech',
    preferredOfflineVoiceId: KOKORO_DORA_VOICE_ID,
    installedPackIds: [PIPER_PACK_ID, KOKORO_PACK_ID],
    allowPlusVoices: true,
  });
  assert.equal(forcedDevice.tier, 'device');
});

test('resolveFallbackVoiceAfterError falls back gracefully from Kokoro -> Piper -> Device', () => {
  const kokoroWithPiper = resolveFallbackVoiceAfterError({
    failedEngine: 'kokoro',
    installedPackIds: [PIPER_PACK_ID, KOKORO_PACK_ID],
  });
  assert.equal(kokoroWithPiper.nextTier, 'piper');
  assert.equal(kokoroWithPiper.nextVoice?.id, PIPER_FABER_VOICE_ID);

  const kokoroOnly = resolveFallbackVoiceAfterError({
    failedEngine: 'kokoro',
    installedPackIds: [KOKORO_PACK_ID],
  });
  assert.equal(kokoroOnly.nextTier, 'device');
  assert.equal(kokoroOnly.nextVoice, null);
  assert.ok(kokoroOnly.userNotice.includes('alternando para a voz padrão'));

  const piperFail = resolveFallbackVoiceAfterError({
    failedEngine: 'piper',
    installedPackIds: [PIPER_PACK_ID],
  });
  assert.equal(piperFail.nextTier, 'device');
  assert.equal(piperFail.nextVoice, null);
});

test('computeOfflineAudioPrefetchPlan buffers 2 sentences ahead and crosses into next page seamlessly', () => {
  // Middle of page
  assert.deepEqual(
    computeOfflineAudioPrefetchPlan({
      currentIndex: 2,
      currentPageSentenceCount: 6,
      nextPageSentenceCount: 5,
      lookahead: 2,
    }),
    { currentPageIndices: [3, 4], nextPageIndices: [] }
  );

  // Penultimate sentence -> 1 on current page + sentence 0 of next page
  assert.deepEqual(
    computeOfflineAudioPrefetchPlan({
      currentIndex: 4,
      currentPageSentenceCount: 6,
      nextPageSentenceCount: 5,
      lookahead: 2,
    }),
    { currentPageIndices: [5], nextPageIndices: [0] }
  );

  // Last sentence -> first 2 sentences of next page
  assert.deepEqual(
    computeOfflineAudioPrefetchPlan({
      currentIndex: 5,
      currentPageSentenceCount: 6,
      nextPageSentenceCount: 5,
      lookahead: 2,
    }),
    { currentPageIndices: [], nextPageIndices: [0, 1] }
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
