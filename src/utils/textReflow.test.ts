import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mergeLineText,
  detectRepetitiveHeadersFooters,
  cleanAndReflowDocument,
  isImageOnlyDocument,
  type RawPageLines,
} from './textReflow';

test('mergeLineText reconnects hyphenated Portuguese words across lines', () => {
  assert.equal(mergeLineText('O desenvolvi-', 'mento local'), 'O desenvolvimento local');
  assert.equal(mergeLineText('comunica\u00AD', 'ção clara'), 'comunicação clara');
  assert.equal(mergeLineText('texto contínuo', 'na próxima linha'), 'texto contínuo na próxima linha');
});

test('cleanAndReflowDocument strips repetitive headers/footers when enabled and preserves them when disabled', () => {
  const pages: RawPageLines[] = [
    {
      pageNumber: 1,
      lines: [
        { text: 'RobVox Guia Editorial', x: 50, y: 780, fontSize: 9 },
        { text: 'Capítulo 1: Tipografia', x: 50, y: 720, fontSize: 18 },
        { text: 'A leitura confortável depende do espaça-', x: 50, y: 690, fontSize: 12 },
        { text: 'mento equilibrado entre linhas e margens.', x: 50, y: 672, fontSize: 12 },
        { text: 'Página 1', x: 280, y: 40, fontSize: 9 },
      ],
    },
    {
      pageNumber: 2,
      lines: [
        { text: 'RobVox Guia Editorial', x: 50, y: 780, fontSize: 9 },
        { text: 'Outro parágrafo iniciado na página dois', x: 50, y: 720, fontSize: 12 },
        { text: 'para validar a detecção de cabeçalhos.', x: 50, y: 702, fontSize: 12 },
        { text: 'Página 2', x: 280, y: 40, fontSize: 9 },
      ],
    },
  ];

  const repetitive = detectRepetitiveHeadersFooters(pages);
  assert.equal(repetitive.has('top:robvox guia editorial'), true);

  const stripped = cleanAndReflowDocument(pages, { stripHeadersFooters: true });
  assert.equal(stripped[0].strippedLinesCount, 2);
  assert.equal(stripped[0].blocks[0].type, 'heading');
  assert.equal(stripped[0].blocks[0].text, 'Capítulo 1: Tipografia');
  assert.equal(
    stripped[0].blocks[1].text,
    'A leitura confortável depende do espaçamento equilibrado entre linhas e margens.'
  );

  const preserved = cleanAndReflowDocument(pages, { stripHeadersFooters: false });
  assert.equal(preserved[0].strippedLinesCount, 0);
  assert.equal(
    preserved[0].blocks.some((b) => b.text.includes('RobVox Guia Editorial')),
    true
  );
});

test('cleanAndReflowDocument treats numbered titles with larger font size as headings', () => {
  const pages: RawPageLines[] = [
    {
      pageNumber: 1,
      lines: [
        { text: '1. Conforto visual em telas móveis', x: 56, y: 605, fontSize: 16 },
        { text: 'Corpo do texto normal da seção com mais detalhes.', x: 56, y: 575, fontSize: 12 },
        { text: 'Segunda linha do mesmo parágrafo de leitura contínua.', x: 56, y: 557, fontSize: 12 },
      ],
    },
  ];
  const result = cleanAndReflowDocument(pages, { stripHeadersFooters: true });
  assert.equal(result[0].blocks[0].type, 'heading');
  assert.equal(result[0].blocks[0].text, '1. Conforto visual em telas móveis');
});

test('isImageOnlyDocument identifies scanned PDFs with no text layer', () => {
  const scanned: RawPageLines[] = [
    { pageNumber: 1, lines: [] },
    { pageNumber: 2, lines: [{ text: '   ', x: 0, y: 0, fontSize: 12 }] },
  ];
  const withText: RawPageLines[] = [
    {
      pageNumber: 1,
      lines: [
        { text: 'Este documento possui uma camada de texto pesquisável.', x: 50, y: 700, fontSize: 12 },
      ],
    },
  ];

  assert.equal(isImageOnlyDocument(scanned), true);
  assert.equal(isImageOnlyDocument(withText), false);
});
