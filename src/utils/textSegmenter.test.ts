import test from 'node:test';
import assert from 'node:assert/strict';
import {
  attachTranslationsToSegments,
  buildSegmentId,
  getSegmentSpokenText,
  normalizePdfPageText,
  segmentPageText,
  splitSegmentForDeviceSpeech,
} from '../services/textSegmenter';

test('normalizePdfPageText joins PDF line-break hyphenations and preserves paragraph breaks', () => {
  const raw = 'Esta é uma palav-\nra dividida em linha.\nContinuação na mesma frase.\n\nNovo parágrafo com acen-\ntuação correta.';
  const normalized = normalizePdfPageText(raw);

  assert.equal(normalized.includes('palavra dividida'), true);
  assert.equal(normalized.includes('acentuação correta'), true);
  assert.equal(normalized.includes('\n\nNovo parágrafo'), true);
});

test('segmentPageText generates deterministic p{page}_s{index} IDs and 1-to-1 translations', () => {
  const segments = segmentPageText(
    4,
    'Primeira frase de teste. Segunda frase sincronizada! Terceira frase final?'
  );

  assert.equal(segments.length, 3);
  assert.equal(segments[0].id, buildSegmentId(4, 0));
  assert.equal(segments[1].id, 'p4_s1');
  assert.equal(segments[2].id, 'p4_s2');

  const withTranslations = attachTranslationsToSegments(segments, {
    0: 'First test sentence.',
    2: 'Third final sentence?',
  });

  assert.equal(getSegmentSpokenText(withTranslations[0], true), 'First test sentence.');
  assert.equal(getSegmentSpokenText(withTranslations[0], false), segments[0].originalText);
  // Missing translation gracefully falls back to originalText without shifting indices
  assert.equal(getSegmentSpokenText(withTranslations[1], true), segments[1].originalText);
  assert.equal(getSegmentSpokenText(withTranslations[2], true), 'Third final sentence?');
});

test('splitSegmentForDeviceSpeech chunks long sentences cleanly around ~180 chars without losing words', () => {
  const longSentence =
    'A leitura contínua em voz alta com destaque sincronizado ajuda estudantes e leitores a acompanharem livros extensos com clareza, conforto visual e total fluidez mesmo quando a tela do celular está bloqueada durante o trajeto diário.';
  const chunks = splitSegmentForDeviceSpeech(longSentence, 180);

  assert.ok(chunks.length >= 2);
  for (const chunk of chunks) {
    assert.ok(chunk.length <= 185);
    assert.ok(chunk.trim().length > 0);
  }
  assert.equal(chunks.join(' ').replace(/\s+/g, ' ').trim(), longSentence);
});
