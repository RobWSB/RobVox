import test from 'node:test';
import assert from 'node:assert/strict';
import {
  detectLanguageOfflineTrigrams,
  normalizeLanguageCode,
  pickBestWebSpeechVoiceForLanguage,
  scoreWebSpeechVoiceForLanguage,
  sortVoicesPrioritizingPtBr,
  type VoiceCandidate,
} from './languageDetector';

test('detectLanguageOfflineTrigrams distinguishes Portuguese, English, Spanish, French, German, and Italian', () => {
  const pt = detectLanguageOfflineTrigrams(
    'A leitura digital no seu dispositivo oferece conforto visual, tradução local e privacidade para seus documentos.'
  );
  assert.equal(pt.language, 'pt-BR');
  assert.equal(pt.method, 'offline-trigrams');

  const en = detectLanguageOfflineTrigrams(
    'Modern research shows that clean typography and generous line spacing improve reading comprehension on your device.'
  );
  assert.equal(en.language, 'en');

  const es = detectLanguageOfflineTrigrams(
    'La lectura digital en el dispositivo mejora la atención y la memoria también cuando estudiamos sin conexión.'
  );
  assert.equal(es.language, 'es');

  const fr = detectLanguageOfflineTrigrams(
    'La lecture numérique sur cet appareil protège la vie privée avec une mise en page claire pour tous les lecteurs.'
  );
  assert.equal(fr.language, 'fr');

  const de = detectLanguageOfflineTrigrams(
    'Digitales Lesen auf dem eigenen Gerät schützt den Datenschutz und verbessert das Verständnis komplexer Texte.'
  );
  assert.equal(de.language, 'de');

  const it = detectLanguageOfflineTrigrams(
    'La lettura digitale sul proprio dispositivo migliora la comprensione del testo anche durante lo studio quotidiano.'
  );
  assert.equal(it.language, 'it');
});

test('normalizeLanguageCode maps regional variants cleanly', () => {
  assert.equal(normalizeLanguageCode('pt-PT'), 'pt-BR');
  assert.equal(normalizeLanguageCode('en-GB'), 'en');
  assert.equal(normalizeLanguageCode('es-MX'), 'es');
  assert.equal(normalizeLanguageCode('fr-CA'), 'fr');
  assert.equal(normalizeLanguageCode('unknown'), 'pt-BR');
});

test('pickBestWebSpeechVoiceForLanguage prioritizes Natural/Google/Microsoft pt-BR voices', () => {
  const voices: VoiceCandidate[] = [
    { name: 'English US Default', lang: 'en-US', voiceURI: 'en-us', default: true, localService: true },
    { name: 'Joana', lang: 'pt-PT', voiceURI: 'pt-pt', localService: true },
    { name: 'Luciana', lang: 'pt-BR', voiceURI: 'pt-br-basic', localService: true },
    { name: 'Google português do Brasil', lang: 'pt-BR', voiceURI: 'google-pt-br', localService: false },
    { name: 'Microsoft Francisca Online (Natural)', lang: 'pt-BR', voiceURI: 'ms-francisca', localService: false },
  ];

  const pickedPt = pickBestWebSpeechVoiceForLanguage(voices, 'pt-BR');
  assert.equal(pickedPt?.voiceURI, 'ms-francisca');
  assert.ok(
    scoreWebSpeechVoiceForLanguage(voices[3], 'pt-BR') >
      scoreWebSpeechVoiceForLanguage(voices[2], 'pt-BR')
  );

  // Original English mode picks en-US voice
  const pickedEn = pickBestWebSpeechVoiceForLanguage(voices, 'en');
  assert.equal(pickedEn?.voiceURI, 'en-us');
});

test('pickBestWebSpeechVoiceForLanguage falls back cleanly to pt-PT or system default without crashing', () => {
  const onlyPtPt: VoiceCandidate[] = [
    { name: 'Alex', lang: 'en-US', voiceURI: 'alex', default: true },
    { name: 'Joana', lang: 'pt-PT', voiceURI: 'joana' },
  ];
  assert.equal(pickBestWebSpeechVoiceForLanguage(onlyPtPt, 'pt-BR')?.voiceURI, 'joana');

  const noPt: VoiceCandidate[] = [
    { name: 'Alex', lang: 'en-US', voiceURI: 'alex', default: true },
    { name: 'Diego', lang: 'es-AR', voiceURI: 'diego' },
  ];
  assert.equal(pickBestWebSpeechVoiceForLanguage(noPt, 'pt-BR')?.voiceURI, 'alex');
  assert.equal(pickBestWebSpeechVoiceForLanguage([], 'pt-BR'), null);

  const sorted = sortVoicesPrioritizingPtBr([
    { name: 'Alex', lang: 'en-US', voiceURI: 'alex' },
    { name: 'Google português do Brasil', lang: 'pt-BR', voiceURI: 'g-pt' },
    { name: 'Joana', lang: 'pt-PT', voiceURI: 'joana' },
  ]);
  assert.equal(sorted[0].voiceURI, 'g-pt');
  assert.equal(sorted[1].voiceURI, 'joana');
});

