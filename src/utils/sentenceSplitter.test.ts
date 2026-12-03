import test from 'node:test';
import assert from 'node:assert/strict';
import {
  splitTextIntoSentences,
  chunkLongSentence,
  buildPageNarrationUnits,
  estimateRemainingSeconds,
  formatRemainingTimePt,
  formatCountdownMmSs,
} from './sentenceSplitter';

test('splitTextIntoSentences preserves Portuguese abbreviations, decimals, and HTTPS URLs', () => {
  const input =
    'O Dr. Silva citou a pág. 12 com nota 9.5 e o link https://www.w3.org/WAI/ como referência. Depois disso, continuou a leitura! Tudo certo?';
  const result = splitTextIntoSentences(input);

  assert.equal(result.length, 3);
  assert.equal(
    result[0],
    'O Dr. Silva citou a pág. 12 com nota 9.5 e o link https://www.w3.org/WAI/ como referência.'
  );
  assert.equal(result[1], 'Depois disso, continuou a leitura!');
  assert.equal(result[2], 'Tudo certo?');

  const numberedHeading = splitTextIntoSentences('1. Conforto visual em telas móveis');
  assert.deepEqual(numberedHeading, ['1. Conforto visual em telas móveis']);
});

test('chunkLongSentence splits overly long sentences cleanly for Chrome Android stability', () => {
  const longSentence =
    'A leitura em voz alta no navegador exige segmentação inteligente, evitando frases extensas demais que podem ser interrompidas pelo motor do sistema, preservando pausas naturais na vírgula e garantindo continuidade mesmo em textos acadêmicos muito densos e detalhados.';
  const chunks = chunkLongSentence(longSentence, 120);

  assert.ok(chunks.length >= 2);
  for (const chunk of chunks) {
    assert.ok(chunk.length <= 120, `Chunk exceeded max length: ${chunk.length}`);
  }
});

test('buildPageNarrationUnits indexes sentences sequentially across blocks', () => {
  const { blocksWithSentences, sentences } = buildPageNarrationUnits(2, [
    { type: 'heading', text: 'Capítulo 2' },
    { type: 'paragraph', text: 'Primeira frase. Segunda frase.' },
  ]);

  assert.equal(blocksWithSentences.length, 2);
  assert.equal(sentences.length, 3);
  assert.equal(sentences[0].id, 'p2-s0');
  assert.equal(sentences[2].sentenceIndexInPage, 2);
});

test('estimateRemainingSeconds scales inversely with speech rate and formats Portuguese durations', () => {
  const sentences = [
    { id: '1', pageNumber: 1, blockIndex: 0, sentenceIndexInPage: 0, text: 'palavra '.repeat(155).trim(), blockType: 'paragraph' as const },
  ];
  const at1x = estimateRemainingSeconds(sentences, 0, 1.0);
  const at2x = estimateRemainingSeconds(sentences, 0, 2.0);

  assert.equal(at1x, 60);
  assert.equal(at2x, 30);
  assert.equal(formatRemainingTimePt(45), '45 s');
  assert.equal(formatRemainingTimePt(125), '3 min');
  assert.equal(formatCountdownMmSs(95), '01:35');
});
