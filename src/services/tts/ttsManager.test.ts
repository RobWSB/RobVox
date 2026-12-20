import test from 'node:test';
import assert from 'node:assert/strict';
import { HybridTtsManager } from './ttsManager';
import { sortAndDescribeNativeVoices } from './NativeTtsProvider';
import {
  canRunSilentVoicePackSync,
  resolveConfiguredNeuralModelUrl,
} from './voicePackManager';
import type { TtsProvider, TtsSpeakOptions } from './types';

function createFakeProvider(params: {
  id: 'native' | 'neural';
  ready: boolean;
  failOnSpeak?: boolean;
  spokenLog: string[];
  prefetchLog?: string[];
}): TtsProvider {
  return {
    id: params.id,
    displayName: params.id === 'native' ? 'Voz do Dispositivo (Rápida)' : 'Voz Neural Offline',
    isSupported: () => true,
    isReady: async () => params.ready,
    getVoices: async () => [],
    prefetch: params.prefetchLog
      ? async (text) => {
          params.prefetchLog?.push(text);
        }
      : undefined,
    speak: async (text: string, options?: TtsSpeakOptions) => {
      if (params.failOnSpeak) {
        throw new Error('Simulated synthesis failure');
      }
      params.spokenLog.push(text);
      options?.onStart?.();
      options?.onBoundary?.({ charIndex: 0, source: 'native-boundary' });
      options?.onEnd?.();
    },
    stop: () => undefined,
  };
}

test('HybridTtsManager normaliza texto científico antes de falar sem alterar originalText e faz lookahead de 2 frases', async () => {
  const nativeSpoken: string[] = [];
  const neuralSpoken: string[] = [];
  const prefetched: string[] = [];

  const manager = new HybridTtsManager({
    nativeProvider: createFakeProvider({ id: 'native', ready: true, spokenLog: nativeSpoken }),
    neuralProvider: createFakeProvider({
      id: 'neural',
      ready: true,
      spokenLog: neuralSpoken,
      prefetchLog: prefetched,
    }),
  });

  manager.setPreferredProvider('neural');
  manager.setPauseConfig({ sentencePauseMs: 5, paragraphPauseMs: 5, headingPauseMs: 5 });

  const originalSeen: string[] = [];
  await manager.speakDocument(
    'Silva et al. reportaram p < 0,05 [1,2]. A pressão foi 120 mmHg. O custo foi R$ 15.',
    {
      lookaheadCount: 2,
      onBlockStart: ({ block }) => originalSeen.push(block.originalText),
    }
  );

  // Original text kept intact for UI highlight
  assert.match(originalSeen[0], /et al\./);
  assert.match(originalSeen[0], /p < 0,05/);

  // Spoken text normalized for natural Brazilian Portuguese
  assert.equal(neuralSpoken.length, 3);
  assert.match(neuralSpoken[0], /e colaboradores/);
  assert.match(neuralSpoken[0], /p menor que zero vírgula zero cinco/);
  assert.doesNotMatch(neuralSpoken[0], /\[1,2\]/);
  assert.match(neuralSpoken[1], /milímetros de mercúrio/);
  assert.match(neuralSpoken[2], /quinze reais/);

  // Lookahead pre-buffered next 2 sentences asynchronously while block 0 played
  assert.ok(prefetched.some((t) => t.includes('milímetros de mercúrio')));
  assert.ok(prefetched.some((t) => t.includes('quinze reais')));
  assert.equal(nativeSpoken.length, 0);
});

test('HybridTtsManager faz fallback automático para NativeTtsProvider quando voz neural não está baixada ou falha', async () => {
  const nativeSpoken: string[] = [];
  const neuralSpoken: string[] = [];
  const fallbackNotices: string[] = [];

  const manager = new HybridTtsManager({
    nativeProvider: createFakeProvider({ id: 'native', ready: true, spokenLog: nativeSpoken }),
    neuralProvider: createFakeProvider({ id: 'neural', ready: false, spokenLog: neuralSpoken }),
  });

  manager.setPreferredProvider('neural');
  await manager.speakDocument('Teste de fallback com SpO2 de 98%.', {
    onFallbackToNative: (reason) => fallbackNotices.push(reason),
  });

  assert.equal(neuralSpoken.length, 0);
  assert.equal(nativeSpoken.length, 1);
  assert.match(nativeSpoken[0], /saturação periférica de oxigênio/);
  assert.equal(fallbackNotices.length, 1);
});

test('sortAndDescribeNativeVoices prioriza pt-BR com localService=true e marca selo 100% offline', () => {
  const ranked = sortAndDescribeNativeVoices([
    { voiceURI: 'en-cloud', name: 'English Cloud', lang: 'en-US', localService: false },
    { voiceURI: 'pt-cloud', name: 'Google Português Online', lang: 'pt-BR', localService: false },
    { voiceURI: 'pt-local', name: 'Luciana Local', lang: 'pt-BR', localService: true },
  ]);

  assert.equal(ranked[0].id, 'pt-local');
  assert.equal(ranked[0].offlineBadge, '100% offline');
  assert.equal(ranked[1].id, 'pt-cloud');
  assert.equal(ranked[1].offlineBadge, null);
});

test('política de sincronização silenciosa respeita offline, saveData e preferência por Wi-Fi', () => {
  assert.equal(
    canRunSilentVoicePackSync({ online: false, wifiOnly: true }).reason,
    'offline'
  );
  assert.equal(
    canRunSilentVoicePackSync({
      online: true,
      wifiOnly: true,
      connection: { saveData: true, type: 'wifi' },
    }).reason,
    'save-data'
  );
  assert.equal(
    canRunSilentVoicePackSync({
      online: true,
      wifiOnly: true,
      connection: { type: 'cellular', effectiveType: '4g' },
    }).reason,
    'cellular-deferred'
  );
  assert.equal(
    canRunSilentVoicePackSync({
      online: true,
      wifiOnly: true,
      connection: { type: 'wifi', effectiveType: '4g' },
    }).allowed,
    true
  );

  assert.equal(
    resolveConfiguredNeuralModelUrl({
      VITE_NEURAL_VOICE_MODEL_URL: 'https://cdn.robvox.app/voices/pt_BR-faber.onnx',
    }),
    'https://cdn.robvox.app/voices/pt_BR-faber.onnx'
  );
});
