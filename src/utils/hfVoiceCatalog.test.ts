import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_HF_VOICE_REPO,
  fetchHuggingFaceOnnxVoiceCatalog,
  getCuratedFallbackHfOnnxVoices,
  hydrateOfflineVoiceSpecFromConfigJson,
  parseHuggingFaceRepoInput,
  parseHuggingFaceTreeToOnnxVoices,
  resolveActiveHfVoiceRepoTarget,
} from './hfVoiceCatalog';
import {
  FABER_VOICE_PACK_ID,
  OFFLINE_VOICE_PACKS,
  registerDynamicOfflineVoices,
  resolveEffectiveVoiceSelection,
  resolveOfflineVoiceSpec,
  resolveStrictVoicePlaybackRoute,
} from './offlineVoicePacks';

test('parseHuggingFaceRepoInput extracts owner/repo from shorthand, repo URL, or direct .onnx file URL', () => {
  const fromShort = parseHuggingFaceRepoInput('meu-user/robvox-vozes');
  assert.equal(fromShort?.repoId, 'meu-user/robvox-vozes');
  assert.equal(fromShort?.revision, 'main');
  assert.equal(fromShort?.isOfficialPiperRepo, false);

  const fromOnnxUrl = parseHuggingFaceRepoInput(
    'https://huggingface.co/meu-user/robvox-vozes/resolve/v2/pt_BR-clara-medium.onnx'
  );
  assert.equal(fromOnnxUrl?.repoId, 'meu-user/robvox-vozes');
  assert.equal(fromOnnxUrl?.revision, 'v2');

  const fromOfficial = parseHuggingFaceRepoInput(
    'https://huggingface.co/rhasspy/piper-voices/resolve/main/pt/pt_BR/faber/medium/pt_BR-faber-medium.onnx'
  );
  assert.equal(fromOfficial?.repoId, DEFAULT_HF_VOICE_REPO);
  assert.equal(fromOfficial?.isOfficialPiperRepo, true);

  assert.equal(parseHuggingFaceRepoInput('https://example.com/not-hf.onnx'), null);
});

test('resolveActiveHfVoiceRepoTarget does not require env var and prioritizes user override > VITE_HF_VOICE_REPO > VITE_NEURAL_VOICE_MODEL_URL > default', () => {
  const defaultTarget = resolveActiveHfVoiceRepoTarget({ env: {} });
  assert.equal(defaultTarget.repoId, DEFAULT_HF_VOICE_REPO);

  const fromModelEnv = resolveActiveHfVoiceRepoTarget({
    env: {
      VITE_NEURAL_VOICE_MODEL_URL:
        'https://huggingface.co/equipe/vozes-onnx/resolve/main/narrador.onnx',
    },
  });
  assert.equal(fromModelEnv.repoId, 'equipe/vozes-onnx');

  const fromRepoEnv = resolveActiveHfVoiceRepoTarget({
    env: {
      VITE_HF_VOICE_REPO: 'equipe/catalogo-oficial',
      VITE_NEURAL_VOICE_MODEL_URL:
        'https://huggingface.co/equipe/vozes-onnx/resolve/main/narrador.onnx',
    },
  });
  assert.equal(fromRepoEnv.repoId, 'equipe/catalogo-oficial');

  const fromUser = resolveActiveHfVoiceRepoTarget({
    savedRepoOverride: 'usuario/minhas-vozes',
    env: { VITE_HF_VOICE_REPO: 'equipe/catalogo-oficial' },
  });
  assert.equal(fromUser.repoId, 'usuario/minhas-vozes');
});

test('parseHuggingFaceTreeToOnnxVoices pairs .onnx with .onnx.json, sorts PT-BR first, and preserves canonical faber ID', () => {
  const parsed = parseHuggingFaceTreeToOnnxVoices({
    repoId: DEFAULT_HF_VOICE_REPO,
    revision: 'main',
    entries: [
      { type: 'file', path: 'en/en_US/amy/medium/en_US-amy-medium.onnx', lfs: { size: 61_000_000 } },
      { type: 'file', path: 'en/en_US/amy/medium/en_US-amy-medium.onnx.json', size: 4800 },
      { type: 'file', path: 'pt/pt_BR/cadu/medium/pt_BR-cadu-medium.onnx', lfs: { size: 63_200_000 } },
      { type: 'file', path: 'pt/pt_BR/cadu/medium/pt_BR-cadu-medium.onnx.json', size: 4880 },
      { type: 'file', path: 'pt/pt_BR/faber/medium/pt_BR-faber-medium.onnx', lfs: { size: 63_200_000 } },
      { type: 'file', path: 'pt/pt_BR/faber/medium/pt_BR-faber-medium.onnx.json', size: 4880 },
      { type: 'file', path: 'README.md', size: 1200 },
      { type: 'directory', path: 'pt/pt_BR' },
    ],
  });

  assert.equal(parsed.length, 3);
  assert.equal(parsed[0].canonicalId, FABER_VOICE_PACK_ID);
  assert.equal(parsed[1].shortName, 'Cadu');
  assert.equal(parsed[1].language, 'pt-BR');
  assert.equal(parsed[1].modelVoiceId, 'pt_BR-cadu-medium');
  assert.equal(
    parsed[1].modelUrl,
    'https://huggingface.co/rhasspy/piper-voices/resolve/main/pt/pt_BR/cadu/medium/pt_BR-cadu-medium.onnx'
  );
  assert.equal(
    parsed[1].configUrl,
    'https://huggingface.co/rhasspy/piper-voices/resolve/main/pt/pt_BR/cadu/medium/pt_BR-cadu-medium.onnx.json'
  );
  assert.equal(parsed[2].shortName, 'Amy');
  assert.equal(parsed[2].language, 'en-US');
});

test('Dynamic Hugging Face voices integrate into offlineVoicePacks registry & routing without mutating built-in OFFLINE_VOICE_PACKS', () => {
  const customVoices = parseHuggingFaceTreeToOnnxVoices({
    repoId: 'rwsb/robvox-voices',
    entries: [
      { type: 'file', path: 'pt_BR-clara-medium.onnx', lfs: { size: 52_000_000 } },
      { type: 'file', path: 'pt_BR-clara-medium.onnx.json', size: 4200 },
      { type: 'file', path: 'pt_BR-lucas-high.onnx', lfs: { size: 78_000_000 } },
      { type: 'file', path: 'pt_BR-lucas-high.onnx.json', size: 4300 },
    ],
  });

  registerDynamicOfflineVoices(customVoices);

  // Built-in static array stays untouched (length 3)
  assert.equal(OFFLINE_VOICE_PACKS.length, 3);

  const clara = customVoices.find((v) => v.shortName === 'Clara');
  assert.ok(clara);
  const resolved = resolveOfflineVoiceSpec(clara.id);
  assert.equal(resolved?.canonicalId, clara.canonicalId);
  assert.equal(resolved?.modelVoiceId, 'pt_BR-clara-medium');

  // Effective voice selection and strict playback route work for discovered HF voice
  const selected = resolveEffectiveVoiceSelection({
    enginePreference: 'neural-offline',
    preferredOfflineVoiceId: clara.id,
    installedPackIds: [clara.canonicalId],
    allowPlusVoices: false,
  });
  assert.equal(selected.tier, 'piper');
  assert.equal(selected.activeVoice?.canonicalId, clara.canonicalId);

  const route = resolveStrictVoicePlaybackRoute({
    activePlan: 'basic',
    enginePreference: 'neural-offline',
    selectedOfflineVoiceId: clara.id,
    verifiedInstalledVoiceIds: [clara.canonicalId],
    allowPlusVoices: false,
  });
  assert.equal(route.route, 'offline-worker');
  if (route.route === 'offline-worker') {
    assert.equal(route.voiceSpec.modelUrl, clara.modelUrl);
  }
});

test('fetchHuggingFaceOnnxVoiceCatalog parses live API response and falls back gracefully on network error', async () => {
  const mockFetch = (async () =>
    new Response(
      JSON.stringify([
        { type: 'file', path: 'voz_ana.onnx', lfs: { size: 44_000_000 } },
        { type: 'file', path: 'voz_ana.onnx.json', size: 3900 },
        { type: 'file', path: 'voz_bruno.onnx', lfs: { size: 51_000_000 } },
        { type: 'file', path: 'voz_bruno.onnx.json', size: 3900 },
      ]),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    )) as unknown as typeof fetch;

  const live = await fetchHuggingFaceOnnxVoiceCatalog({
    repoInput: 'rwsb/custom-onnx-voices',
    forceRefresh: true,
    fetchImpl: mockFetch,
  });

  assert.equal(live.source, 'huggingface-live');
  assert.equal(live.voices.length, 2);
  assert.ok(live.voices.some((v) => v.modelVoiceId === 'voz_ana'));
  assert.ok(live.voices.some((v) => v.modelVoiceId === 'voz_bruno'));

  const failingFetch = (async () => {
    throw new Error('Network offline');
  }) as unknown as typeof fetch;

  const fallback = await fetchHuggingFaceOnnxVoiceCatalog({
    repoInput: DEFAULT_HF_VOICE_REPO,
    forceRefresh: true,
    fetchImpl: failingFetch,
  });
  assert.equal(fallback.source, 'curated-fallback');
  assert.ok(fallback.voices.length >= getCuratedFallbackHfOnnxVoices().length);
});

test('hydrateOfflineVoiceSpecFromConfigJson reconstructs downloaded HF voice spec offline', () => {
  const hydrated = hydrateOfflineVoiceSpecFromConfigJson(
    JSON.stringify({
      canonicalId: 'hf-rhasspy-piper-voices--pt_br-cadu-medium',
      modelVoiceId: 'pt_BR-cadu-medium',
      repoId: 'rhasspy/piper-voices',
      filePath: 'pt/pt_BR/cadu/medium/pt_BR-cadu-medium.onnx',
      engine: 'piper',
      verifiedBytes: 63_200_000,
    })
  );
  assert.ok(hydrated);
  assert.equal(hydrated.shortName, 'Cadu');
  assert.equal(hydrated.modelVoiceId, 'pt_BR-cadu-medium');
  assert.equal(
    hydrated.modelUrl,
    'https://huggingface.co/rhasspy/piper-voices/resolve/main/pt/pt_BR/cadu/medium/pt_BR-cadu-medium.onnx'
  );
});
