import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanPublicBookText,
  decodeHtmlEntities,
  normalizeSearchText,
  paginateParagraphs,
  sanitizeHttpsCoverUrl,
  stripGutenbergBoilerplate,
  stripHtmlToPlainText,
} from './publicBookTextCleaner.ts';

test('decodeHtmlEntities decodes Portuguese named and numeric entities', () => {
  const input = 'Mem&oacute;rias P&oacute;stumas &mdash; Jo&atilde;o &amp; Capitu &#8220;olhos&#x201D;';
  assert.equal(decodeHtmlEntities(input), 'Memórias Póstumas — João & Capitu “olhos”');
});

test('stripHtmlToPlainText removes scripts/styles/tags without losing paragraph structure', () => {
  const html = `
    <html>
      <head><title>Ignored</title><style>body { color: red; }</style></head>
      <body>
        <script>alert('xss')</script>
        <h1>Capítulo I<span class="mw-editsection">[editar]</span></h1>
        <p>Uma noite destas, vindo da cidade para o Engenho Novo.<sup class="reference">[1]</sup></p>
        <p>Encontrei no trem da Central um rapaz aqui do bairro.</p>
      </body>
    </html>
  `;
  const plain = stripHtmlToPlainText(html);
  assert.doesNotMatch(plain, /alert|color: red|\[editar\]|\[1\]|<h1>|<p>/i);
  assert.match(plain, /Capítulo I/);
  assert.match(plain, /Engenho Novo\./);
  assert.match(plain, /trem da Central/);
});

test('stripGutenbergBoilerplate removes Project Gutenberg header, preamble, and footer', () => {
  const raw = [
    'The Project Gutenberg eBook of Dom Casmurro',
    '*** START OF THE PROJECT GUTENBERG EBOOK DOM CASMURRO ***',
    '',
    'Produced by Laura Natal Rodrigues and Marc DHooghe.',
    '',
    'CAPÍTULO I',
    '',
    'Uma noite destas, vindo da cidade para o Engenho Novo, encontrei no trem da Central.',
    '',
    '*** END OF THE PROJECT GUTENBERG EBOOK DOM CASMURRO ***',
    'Full Project Gutenberg License text goes here.',
  ].join('\n');

  const cleaned = stripGutenbergBoilerplate(raw);
  assert.doesNotMatch(cleaned, /START OF THE PROJECT GUTENBERG/i);
  assert.doesNotMatch(cleaned, /Produced by Laura/i);
  assert.doesNotMatch(cleaned, /Full Project Gutenberg License/i);
  assert.match(cleaned, /CAPÍTULO I/);
  assert.match(cleaned, /Engenho Novo/);
});

test('cleanPublicBookText unwraps hard-wrapped Gutenberg lines and fixes hyphenation', () => {
  const raw = [
    '*** START OF THE PROJECT GUTENBERG EBOOK TEST ***',
    '',
    'Era uma vez uma histó-',
    'ria longa que continuava na linha seguinte com',
    'muita fluidez para a leitura em voz alta.',
    '',
    '---',
    '',
    'Segundo parágrafo limpo.',
    '',
    '*** END OF THE PROJECT GUTENBERG EBOOK TEST ***',
  ].join('\n');

  const res = cleanPublicBookText(raw, 'txt');
  assert.equal(res.paragraphs.length, 2);
  assert.equal(
    res.paragraphs[0],
    'Era uma vez uma história longa que continuava na linha seguinte com muita fluidez para a leitura em voz alta.'
  );
  assert.equal(res.paragraphs[1], 'Segundo parágrafo limpo.');
  assert.equal(res.pages.length, 1);
  assert.ok(res.wordCount >= 18);
});

test('paginateParagraphs splits long lists into balanced pages', () => {
  const paras = Array.from({ length: 30 }, (_, i) => `Parágrafo ${i + 1}: ${'texto '.repeat(40).trim()}.`);
  const pages = paginateParagraphs(paras, { maxCharsPerPage: 1000, maxParagraphsPerPage: 10 });
  assert.ok(pages.length >= 3);
  assert.equal(pages.flat().length, 30);
});

test('sanitizeHttpsCoverUrl allows only clean HTTPS URLs', () => {
  assert.equal(
    sanitizeHttpsCoverUrl('https://covers.openlibrary.org/b/id/12345-M.jpg'),
    'https://covers.openlibrary.org/b/id/12345-M.jpg'
  );
  assert.equal(sanitizeHttpsCoverUrl('http://covers.openlibrary.org/b/id/1.jpg'), null);
  assert.equal(sanitizeHttpsCoverUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeHttpsCoverUrl('data:image/svg+xml,<svg/>'), null);
  assert.equal(sanitizeHttpsCoverUrl(null), null);
});

test('normalizeSearchText strips Portuguese accents and punctuation', () => {
  assert.equal(normalizeSearchText('Memórias Póstumas de Brás Cubas!'), 'memorias postumas de bras cubas');
});
