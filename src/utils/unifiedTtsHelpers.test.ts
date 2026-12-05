import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAndroidTtsSpeakArgs,
  normalizeVoiceLocale,
  parseAndroidTtsVoicesJson,
  pickBestUnifiedDeviceVoice,
} from './unifiedTtsHelpers.ts';

describe('unifiedTtsHelpers', () => {
  it('normalizes Android underscores and voice IDs into canonical BCP-47 locales', () => {
    assert.equal(normalizeVoiceLocale('pt_BR'), 'pt-BR');
    assert.equal(normalizeVoiceLocale('en_us'), 'en-US');
    assert.equal(normalizeVoiceLocale('', 'pt-br-x-afs-local'), 'pt-BR');
    assert.equal(normalizeVoiceLocale('', 'en-us-x-sfg-network'), 'en-US');
  });

  it('parses JSON array of objects from window.AndroidTTS.getVoices() and prioritizes pt-BR first', () => {
    const raw = JSON.stringify([
      { name: 'en-us-x-sfg-local', locale: 'en_US', isNetworkConnectionRequired: false },
      { name: 'pt-br-x-pte-network', locale: 'pt_BR', isNetworkConnectionRequired: true },
      { name: 'pt-br-x-afs-local', locale: 'pt_BR', isNetworkConnectionRequired: false },
      { name: 'es-es-x-ana-local', locale: 'es_ES', isNetworkConnectionRequired: false },
    ]);

    const voices = parseAndroidTtsVoicesJson(raw);
    assert.equal(voices.length, 4);
    assert.equal(voices[0].name, 'pt-br-x-afs-local');
    assert.equal(voices[0].lang, 'pt-BR');
    assert.equal(voices[0].localService, true);
    assert.equal(voices[1].name, 'pt-br-x-pte-network');
  });

  it('parses JSON array of string voice names safely and handles invalid JSON gracefully', () => {
    const raw = JSON.stringify(['en-us-x-tpf-local', 'pt-br-x-afs-local']);
    const voices = parseAndroidTtsVoicesJson(raw);
    assert.equal(voices.length, 2);
    assert.equal(voices[0].name, 'pt-br-x-afs-local');
    assert.equal(voices[0].lang, 'pt-BR');

    assert.deepEqual(parseAndroidTtsVoicesJson('not-valid-json'), []);
    assert.deepEqual(parseAndroidTtsVoicesJson('{}'), []);
  });

  it('picks preferred pt-BR voice for dubbing and matches foreign language voice when reading original', () => {
    const voices = parseAndroidTtsVoicesJson(
      JSON.stringify([
        { name: 'pt-br-x-afs-local', lang: 'pt-BR', localService: true },
        { name: 'pt-br-x-ptd-local', lang: 'pt-BR', localService: true },
        { name: 'en-us-x-sfg-local', lang: 'en-US', localService: true },
      ])
    );

    const preferredPt = pickBestUnifiedDeviceVoice(voices, 'pt-BR', 'pt-br-x-ptd-local');
    assert.equal(preferredPt?.name, 'pt-br-x-ptd-local');

    const english = pickBestUnifiedDeviceVoice(voices, 'en', 'pt-br-x-ptd-local');
    assert.equal(english?.name, 'en-us-x-sfg-local');
  });

  it('builds sanitized AndroidTTS.speak positional arguments defaulting lang to pt-BR', () => {
    const [text, lang, rate, pitch, voiceName] = buildAndroidTtsSpeakArgs({
      text: '  Olá leitor do RobVox!  ',
      lang: '',
      rate: 1.25,
      pitch: 1.0,
      voiceName: 'pt-br-x-afs-local',
    });

    assert.equal(text, 'Olá leitor do RobVox!');
    assert.equal(lang, 'pt-BR');
    assert.equal(rate, 1.25);
    assert.equal(pitch, 1.0);
    assert.equal(voiceName, 'pt-br-x-afs-local');
  });
});
