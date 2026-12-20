import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanPdfArtifactsForSpeech,
  computeNaturalPauseAfterSentence,
  normalizeTextForTts,
  segmentForTtsWithPauses,
} from './textNormalizer';

test('desfaz hifenização quebrada de PDF preservando a palavra intacta', () => {
  const cleaned = cleanPdfArtifactsForSpeech('A fisiote-\nrapia respiratória reduz a hiper-\ntensão.');
  assert.equal(cleaned, 'A fisioterapia respiratória reduz a hipertensão.');
});

test('normaliza notações estatísticas em português natural (p < 0,05, IC 95%, DP, OR, RR, HR)', () => {
  const input =
    'A diferença foi significativa (p < 0,05; IC 95% de 1,2 a 2,8; DP = 0,4; OR = 1,8; RR = 0,7; HR = 0,6).';
  const spoken = normalizeTextForTts(input);

  assert.match(spoken, /p menor que zero vírgula zero cinco/i);
  assert.match(spoken, /intervalo de confiança de noventa e cinco por cento/i);
  assert.match(spoken, /desvio padrão/i);
  assert.match(spoken, /razão de chances/i);
  assert.match(spoken, /risco relativo/i);
  assert.match(spoken, /razão de risco/i);
});

test('normaliza p-valor com ponto decimal (p < 0.05) da mesma forma natural', () => {
  const spoken = normalizeTextForTts('Resultado significativo com p < 0.05 e p <= 0.01.');
  assert.match(spoken, /p menor que zero vírgula zero cinco/i);
  assert.match(spoken, /p menor ou igual a zero vírgula zero um/i);
});

test('omite ou suaviza citações numéricas acadêmicas conforme configuração', () => {
  const sample = 'O protocolo melhora a oxigenação [1,2] em pacientes críticos [3–5].';

  const omitted = normalizeTextForTts(sample, { citationMode: 'omit' });
  assert.equal(omitted, 'O protocolo melhora a oxigenação em pacientes críticos.');

  const softened = normalizeTextForTts(sample, { citationMode: 'soften' });
  assert.match(softened, /referências 1 e 2/i);
  assert.match(softened, /referências 3 a 5/i);

  const kept = normalizeTextForTts(sample, { citationMode: 'keep' });
  assert.match(kept, /\[1,2\]/);
});

test('expande abreviações acadêmicas e títulos corretamente', () => {
  const sample =
    'Segundo Silva et al., ver pág. 12, fig. 3, tab. 2, vol. 4, nº 8, com revisão do Dr. Carlos e da Prof. Ana.';
  const spoken = normalizeTextForTts(sample);

  assert.match(spoken, /Silva e colaboradores/);
  assert.match(spoken, /página 12/);
  assert.match(spoken, /figura 3/);
  assert.match(spoken, /tabela 2/);
  assert.match(spoken, /volume 4/);
  assert.match(spoken, /número 8/);
  assert.match(spoken, /doutor Carlos/);
  assert.match(spoken, /professor Ana/);
});

test('expande unidades científicas, saúde, moedas e percentuais naturalmente', () => {
  const sample =
    'Pressão de 120 mmHg, PEEP de 8 cmH2O, glicemia 95 mg/dL, volume 6 mL/kg, FC 80 bpm, FR 18 irpm, SpO₂ 98%, FiO2 50%, custo R$ 15.';
  const spoken = normalizeTextForTts(sample);

  assert.match(spoken, /milímetros de mercúrio/);
  assert.match(spoken, /pressão positiva expiratória final/);
  assert.match(spoken, /centímetros de água/);
  assert.match(spoken, /miligramas por decilitro/);
  assert.match(spoken, /mililitros por quilo/);
  assert.match(spoken, /batimentos por minuto/);
  assert.match(spoken, /incursões respiratórias por minuto/);
  assert.match(spoken, /saturação periférica de oxigênio/);
  assert.match(spoken, /fração inspirada de oxigênio/);
  assert.match(spoken, /cinquenta por cento/);
  assert.match(spoken, /quinze reais/);
});

test('segmenta títulos, frases e fins de parágrafo com pausas naturais sem alterar originalText', () => {
  const doc = [
    '1. Métodos Clínicos',
    '',
    'Silva et al. avaliaram 50% dos casos (p < 0,05) [1,2]. A pressão ficou em 120 mmHg.',
    '',
    'Conclusão final com SpO2 em 98%.',
  ].join('\n');

  const blocks = segmentForTtsWithPauses(doc);
  assert.ok(blocks.length >= 4);

  assert.equal(blocks[0].kind, 'heading');
  assert.equal(blocks[0].originalText, '1. Métodos Clínicos');
  assert.ok(blocks[0].pauseAfterMs > blocks[1].pauseAfterMs);

  // Original text retains scientific symbols; spokenText is normalized
  assert.match(blocks[1].originalText, /et al\./);
  assert.match(blocks[1].originalText, /p < 0,05/);
  assert.match(blocks[1].spokenText, /e colaboradores/);
  assert.match(blocks[1].spokenText, /p menor que zero vírgula zero cinco/);
  assert.doesNotMatch(blocks[1].spokenText, /\[1,2\]/);

  // Paragraph end has longer pause than mid-paragraph sentence
  assert.equal(blocks[2].kind, 'paragraph-end');
  assert.ok(blocks[2].pauseAfterMs > blocks[1].pauseAfterMs);
});

test('computeNaturalPauseAfterSentence diferencia títulos, parágrafos e escala com velocidade', () => {
  const normal = computeNaturalPauseAfterSentence('Esta é uma frase normal.', { rate: 1.0 });
  const paraEnd = computeNaturalPauseAfterSentence('Esta é uma frase final.', {
    isParagraphEnd: true,
    rate: 1.0,
  });
  const heading = computeNaturalPauseAfterSentence('2. Resultados Principais', { rate: 1.0 });
  const fast = computeNaturalPauseAfterSentence('Esta é uma frase normal.', { rate: 2.0 });

  assert.ok(paraEnd > normal);
  assert.ok(heading > paraEnd);
  assert.ok(fast < normal);
});
