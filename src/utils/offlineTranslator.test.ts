import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildTranslationCacheKey,
  formatTranslatedExport,
  hasInstalledModelsForPair,
  parseGoogleGtxPayload,
  parseMyMemoryPayload,
  resolveOpusModelPlan,
  toQuickOnlineLangCode,
} from './offlineTranslator';

test('resolveOpusModelPlan resolves direct and pivot OPUS-MT model chains accurately', () => {
  const enToPt = resolveOpusModelPlan('en', 'pt-BR');
  assert.equal(enToPt.length, 1);
  assert.equal(enToPt[0].modelId, 'Xenova/opus-mt-en-ROMANCE');
  assert.equal(enToPt[0].inputPrefix, '>>pt_br<< ');

  const esToPt = resolveOpusModelPlan('es', 'pt-BR');
  assert.equal(esToPt.length, 2);
  assert.equal(esToPt[0].modelId, 'Xenova/opus-mt-ROMANCE-en');
  assert.equal(esToPt[1].modelId, 'Xenova/opus-mt-en-ROMANCE');
  assert.equal(esToPt[1].inputPrefix, '>>pt_br<< ');

  const deToPt = resolveOpusModelPlan('de', 'pt-BR');
  assert.equal(deToPt.length, 2);
  assert.equal(deToPt[0].modelId, 'Xenova/opus-mt-de-en');
  assert.equal(deToPt[1].modelId, 'Xenova/opus-mt-en-ROMANCE');

  assert.deepEqual(resolveOpusModelPlan('pt-BR', 'pt-BR'), []);
});

test('hasInstalledModelsForPair validates all required models in multi-step pairs', () => {
  const onlyEnRomance = new Set(['Xenova/opus-mt-en-ROMANCE']);
  assert.equal(hasInstalledModelsForPair(onlyEnRomance, 'en', 'pt-BR'), true);
  assert.equal(hasInstalledModelsForPair(onlyEnRomance, 'es', 'pt-BR'), false);
  assert.equal(hasInstalledModelsForPair(onlyEnRomance, 'pt-BR', 'pt-BR'), true);

  const bothRomance = new Set(['Xenova/opus-mt-en-ROMANCE', 'Xenova/opus-mt-ROMANCE-en']);
  assert.equal(hasInstalledModelsForPair(bothRomance, 'es', 'pt-BR'), true);
  assert.equal(hasInstalledModelsForPair(bothRomance, 'fr', 'pt-BR'), true);
  assert.equal(hasInstalledModelsForPair(bothRomance, 'de', 'pt-BR'), false);
});

test('parseGoogleGtxPayload joins multi-segment translations and rejects invalid responses', () => {
  const payload = [
    [
      ['Foco profundo melhora a compreensão. ', 'Deep focus improves comprehension. ', null, null, 1],
      ['Leia com calma.', 'Read calmly.', null, null, 1],
    ],
    null,
    'en',
  ];
  assert.equal(
    parseGoogleGtxPayload(payload),
    'Foco profundo melhora a compreensão. Leia com calma.'
  );
  assert.equal(parseGoogleGtxPayload(null), null);
  assert.equal(parseGoogleGtxPayload([]), null);
  assert.equal(parseGoogleGtxPayload({ invalid: true }), null);
});

test('parseMyMemoryPayload extracts valid translation, decodes entities, and rejects rate-limit warnings', () => {
  assert.equal(
    parseMyMemoryPayload({
      responseStatus: 200,
      responseData: {
        translatedText: 'A leitura &quot;digital&quot; n&#39;est &amp; reduz o cansaço visual.',
      },
    }),
    'A leitura "digital" n\'est & reduz o cansaço visual.'
  );

  assert.equal(
    parseMyMemoryPayload({
      responseStatus: 200,
      responseData: { translatedText: 'MYMEMORY WARNING: YOU USED ALL AVAILABLE FREE TRANSLATIONS' },
    }),
    null
  );

  assert.equal(
    parseMyMemoryPayload({
      responseStatus: 429,
      responseData: { translatedText: 'Too many requests' },
    }),
    null
  );
});

test('toQuickOnlineLangCode maps pt-BR and preserves standard ISO codes', () => {
  assert.equal(toQuickOnlineLangCode('pt-BR'), 'pt');
  assert.equal(toQuickOnlineLangCode('en'), 'en');
  assert.equal(toQuickOnlineLangCode('es'), 'es');
});

test('buildTranslationCacheKey scopes translations deterministically by pdfHash and language pair', () => {
  const k1 = buildTranslationCacheKey('abc123', 'en', 'pt-BR', 'Hello world');
  const k2 = buildTranslationCacheKey('abc123', 'en', 'pt-BR', 'Hello   world');
  const k3 = buildTranslationCacheKey('def456', 'en', 'pt-BR', 'Hello world');
  assert.equal(k1, k2);
  assert.notEqual(k1, k3);
});

test('formatTranslatedExport generates clean TXT and Markdown without raw HTML injection', () => {
  const md = formatTranslatedExport(
    'Deep Focus <script>',
    'en',
    'pt-BR',
    [
      {
        pageNumber: 1,
        originalSentences: ['Deep focus helps memory.'],
        translatedSentences: ['Foco profundo ajuda a memória.'],
      },
    ],
    'md',
    true
  );
  assert.ok(md.startsWith('# Deep Focus  script'));
  assert.ok(!md.includes('<script>'));
  assert.ok(md.includes('## Página 1'));
  assert.ok(md.includes('**Original:** Deep focus helps memory.'));
  assert.ok(md.includes('**Tradução:** Foco profundo ajuda a memória.'));
});
