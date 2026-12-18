import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  organizePageGeometry,
  stitchCrossPageParagraph,
  joinWrappedLineText,
} from './geometricLayout';
import {
  buildCleanSpeechText,
  classifyLineSpansForCitations,
  stripBracketNumericCitations,
  stripParentheticalAuthorDateCitations,
} from './cleanSpeechFilter';
import { applyPronunciationDictionary } from './pronunciationDict';
import { detectCaptionsOnPage, findCaptionMentionsInText } from './captionDetector';
import { sanitizeForSpeech, sliceSpeechTextForEngine } from '../tts/sentenceSlicer';
import {
  TtsChainedQueueController,
  enumerateAndroidVoicesWithRetry,
} from '../tts/ttsQueueController';
import {
  protectTechnicalTokens,
  restoreTechnicalTokens,
} from '../tts/futureContracts';
import { RamSlidingWindow } from '../storage/ramSlidingWindow';
import {
  DEFAULT_CACHE_LIMIT_BYTES,
  computeLruEvictionPlan,
  type BookCacheLruEntry,
} from '../storage/nativeCacheRepo';
import { buildStructuredPageNarrationUnits } from '../utils/sentenceSplitter';
import {
  canOpenNativeAndroidTtsSettings,
  detectRuntimePlatform,
  isNativeAndroidRuntime,
  isNativeCapacitorPlatform,
} from '../storage/platformRuntime';
import { isWakeLockSupported } from '../services/wakeLock';
import { subscribeAndroidSharePdf } from '../reader3d/androidShareIntent';
import type { RawPdfPageGeometry, RawPdfTextItem } from './types';

function makeItem(
  str: string,
  x: number,
  y: number,
  width = 120,
  fontSize = 11,
  opts?: { isBold?: boolean }
): RawPdfTextItem {
  return {
    str,
    x,
    y,
    width,
    height: fontSize,
    fontSize,
    isBold: opts?.isBold ?? false,
  };
}

describe('RobVox v2.0 — Geometric Parser, Clean Speech, TTS Slicer & 3-Layer Cache', () => {
  it('1. Detects 2-column articles preserving full-width title, reading left then right column, and obeys forceSingleColumn', () => {
    const items: RawPdfTextItem[] = [
      // Full-width title spanning across the gutter
      makeItem('Fisioterapia Respiratória em Pacientes Críticos', 70, 740, 460, 18, { isBold: true }),
      // Left column (x ~ 50..275)
      makeItem('Introdução', 50, 690, 90, 13, { isBold: true }),
      makeItem('O protocolo de FNP melhora a ventilação', 50, 670, 215, 11),
      makeItem('pulmonar de forma segura na UTI.', 50, 654, 210, 11),
      makeItem('Estudos clínicos demonstraram redu-', 50, 626, 215, 11),
      makeItem('ção expressiva do tempo de internação.', 50, 610, 215, 11),
      // Right column (x ~ 320..545)
      makeItem('Métodos', 320, 690, 80, 13, { isBold: true }),
      makeItem('Foram avaliados pacientes submetidos', 320, 670, 215, 11),
      makeItem('a sessões diárias de VNI controlada.', 320, 654, 215, 11),
      makeItem('A pressão arterial foi monitorada', 320, 626, 215, 11),
      makeItem('continuamente durante o ensaio.', 320, 610, 215, 11),
    ];

    const rawPage: RawPdfPageGeometry = {
      pageNumber: 1,
      pageWidth: 600,
      pageHeight: 800,
      items,
    };

    const twoCol = organizePageGeometry(rawPage, {
      fileHash: 'hash-2col',
      forceSingleColumn: false,
      cleanReadingEnabled: true,
    });

    assert.equal(twoCol.detectedColumns, 2);
    const joinedDisplay = twoCol.blocks.map((b) => b.displayText).join('\n');
    // Full-width title first, then left column ("Introdução" + hyphenation fixed), then right column ("Métodos")
    const titlePos = joinedDisplay.indexOf('Fisioterapia Respiratória');
    const introPos = joinedDisplay.indexOf('Introdução');
    const leftTailPos = joinedDisplay.indexOf('redução expressiva');
    const methodsPos = joinedDisplay.indexOf('Métodos');

    assert.ok(titlePos >= 0 && titlePos < introPos, 'Full-width title must precede left column');
    assert.ok(leftTailPos > introPos, 'Hyphenation across lines must be rejoined');
    assert.ok(methodsPos > leftTailPos, 'Right column must follow entire left column');
    assert.ok(twoCol.sections.some((s) => s.kind === 'introduction'));
    assert.ok(twoCol.sections.some((s) => s.kind === 'methods'));

    // Forcing 1 column overrides gutter split
    const forcedOneCol = organizePageGeometry(rawPage, {
      fileHash: 'hash-2col',
      forceSingleColumn: true,
      cleanReadingEnabled: true,
    });
    assert.equal(forcedOneCol.detectedColumns, 1);
    assert.equal(forcedOneCol.forceSingleColumn, true);
  });

  it('2. Strips repetitive top/bottom headers & footers ignoring variable page numbers', () => {
    const page1: RawPdfPageGeometry = {
      pageNumber: 1,
      pageWidth: 600,
      pageHeight: 800,
      items: [
        makeItem('Revista Brasileira de Reabilitação — 12', 60, 776, 300, 9),
        makeItem('O tratamento precoce favorece a recuperação motora.', 60, 680, 420, 11),
        makeItem('Página 12', 270, 24, 60, 9),
      ],
    };
    const parsed1 = organizePageGeometry(page1, {
      fileHash: 'hash-hf',
      stripHeadersFooters: true,
    });

    const page2: RawPdfPageGeometry = {
      pageNumber: 2,
      pageWidth: 600,
      pageHeight: 800,
      items: [
        makeItem('Revista Brasileira de Reabilitação — 13', 60, 776, 300, 9),
        makeItem('Os pacientes mantiveram ganho funcional após seis meses.', 60, 680, 420, 11),
        makeItem('Página 13', 270, 24, 60, 9),
      ],
    };
    const parsed2 = organizePageGeometry(page2, {
      fileHash: 'hash-hf',
      stripHeadersFooters: true,
      neighborBands: [parsed1.bandFingerprint],
    });

    assert.ok(parsed2.strippedHeaderFooterCount >= 2);
    const allText = parsed2.blocks.map((b) => b.displayText).join(' ');
    assert.ok(!allText.includes('Revista Brasileira de Reabilitação'));
    assert.ok(!allText.includes('Página 13'));
    assert.ok(allText.includes('ganho funcional'));
  });

  it('3. Rejoins hyphenated words and stitches paragraphs split across pages', () => {
    assert.equal(joinWrappedLineText('reabili-', 'tação motora'), 'reabilitação motora');
    assert.equal(joinWrappedLineText('anti-', 'inflamatório'), 'anti-inflamatório');

    const p1 = organizePageGeometry(
      {
        pageNumber: 1,
        pageWidth: 600,
        pageHeight: 800,
        items: [makeItem('A terapia intensiva apresentou evolução favorável durante todo o', 60, 120, 450, 11)],
      },
      { fileHash: 'hash-stitch' }
    );
    const p2 = organizePageGeometry(
      {
        pageNumber: 2,
        pageWidth: 600,
        pageHeight: 800,
        items: [makeItem('acompanhamento ambulatorial dos voluntários.', 60, 700, 400, 11)],
      },
      { fileHash: 'hash-stitch' }
    );

    const stitched = stitchCrossPageParagraph(p1, p2);
    const p1Last = stitched.prevPage.blocks[stitched.prevPage.blocks.length - 1];
    assert.ok(p1Last.displayText.includes('durante todo o acompanhamento ambulatorial'));
    assert.equal(stitched.nextPage.blocks.length, 0);
  });

  it('4. Clean Speech removes superscript & parenthetical citations while preserving scientific units, narrative citations, prepositions, stats, and expanding clinical acronyms', () => {
    // Superscript geometric classification: citation vs scientific power
    const lineSpans: RawPdfTextItem[] = [
      makeItem('Houve redução da dor.', 50, 600, 120, 11),
      makeItem('1,2', 171, 604, 14, 7.5), // superscript citation -> STRIP
      makeItem(' A área era de 12 cm', 186, 600, 95, 11),
      makeItem('2', 281, 604, 6, 7.5), // scientific power after cm -> PRESERVE
      makeItem(' e 10', 288, 600, 26, 11),
      makeItem('-6', 314, 604, 10, 7.5), // negative exponent -> PRESERVE
    ];

    const classified = classifyLineSpansForCitations(lineSpans, 11, 600);
    assert.equal(classified[1].isSuperscriptNumericCitation, true);
    assert.equal(classified[3].isSuperscriptNumericCitation, false);
    assert.equal(classified[5].isSuperscriptNumericCitation, false);

    // End-to-end geometric display vs speech separation for superscript citation
    const parsedSup = organizePageGeometry(
      { pageNumber: 1, pageWidth: 600, pageHeight: 800, items: lineSpans },
      { fileHash: 'hash-sup', cleanReadingEnabled: true }
    );
    assert.ok(parsedSup.blocks[0].displayText.includes('dor.¹˒²'));
    assert.ok(!parsedSup.blocks[0].speechText.includes('1,2'));
    assert.ok(!parsedSup.blocks[0].speechText.includes('¹'));

    // Bracket citations
    assert.equal(
      stripBracketNumericCitations('A técnica reduziu a fadiga [1–3] em adultos [4].'),
      'A técnica reduziu a fadiga em adultos.'
    );

    // Parenthetical author-date vs narrative vs stats vs preposition
    assert.equal(
      stripParentheticalAuthorDateCitations(
        'O treino aeróbico reduziu a dispneia (Silva et al., 2020; Lima, 2021).'
      ),
      'O treino aeróbico reduziu a dispneia.'
    );
    assert.equal(
      stripParentheticalAuthorDateCitations('John (2003) mostrou melhora significativa (n = 42).'),
      'John (2003) mostrou melhora significativa (n = 42).'
    );
    assert.equal(
      stripParentheticalAuthorDateCitations('Os achados foram confirmados segundo Silva, 2020.'),
      'Os achados foram confirmados segundo Silva, 2020.'
    );

    // Pronunciation dictionary
    const expanded = applyPronunciationDictionary(
      'Na UTI, a FNP associada à VNI manteve glicemia em 95 mg/dL, conforme Souza et al.'
    );
    assert.ok(expanded.includes('unidade de terapia intensiva'));
    assert.ok(expanded.includes('facilitação neuromuscular proprioceptiva'));
    assert.ok(expanded.includes('ventilação não invasiva'));
    assert.ok(expanded.includes('miligramas por decilitro'));
    assert.ok(expanded.includes('e colaboradores'));

    const fullSpeech = buildCleanSpeechText({
      textWithoutSuperscripts: 'Protocolo de FNP na UTI [1–3] (Silva, 2021) com 12 cm² (n = 42).',
      rawText: 'Protocolo de FNP na UTI [1–3] (Silva, 2021) com 12 cm² (n = 42).',
      cleanReadingEnabled: true,
    });
    assert.ok(!fullSpeech.includes('[1–3]'));
    assert.ok(!fullSpeech.includes('Silva, 2021'));
    assert.ok(fullSpeech.includes('12 cm²'));
    assert.ok(fullSpeech.includes('(n = 42)'));
  });

  it('5. Contextual caption detector accepts real captions and rejects TOC dot-leaders & prose mentions', () => {
    const result = detectCaptionsOnPage({
      pageNumber: 4,
      bodyFontSize: 11,
      pageWidth: 600,
      pageHeight: 800,
      lines: [
        {
          lineIndex: 0,
          text: 'Figura 1 — Fluxograma de seleção dos participantes do estudo.',
          x: 60,
          y: 420,
          width: 420,
          height: 10,
          fontSize: 9.5,
          isBoldPrefix: true,
          gapAbove: 14,
          gapBelow: 10,
          prevLineText: '',
        },
        {
          lineIndex: 1,
          text: 'Figura 2 ............ 18',
          x: 60,
          y: 380,
          width: 420,
          height: 11,
          fontSize: 11,
          isBoldPrefix: false,
          gapAbove: 10,
          gapBelow: 10,
          prevLineText: '',
        },
        {
          lineIndex: 2,
          text: 'Figura 2 mostra a evolução clínica no primeiro trimestre.',
          x: 60,
          y: 350,
          width: 420,
          height: 11,
          fontSize: 11,
          isBoldPrefix: false,
          gapAbove: 4,
          gapBelow: 4,
          prevLineText: '',
        },
        {
          lineIndex: 3,
          text: 'Figura 3 detalha os dados demográficos.',
          x: 60,
          y: 320,
          width: 420,
          height: 11,
          fontSize: 11,
          isBoldPrefix: false,
          gapAbove: 4,
          gapBelow: 4,
          prevLineText: 'Os resultados apresentados na',
        },
        {
          lineIndex: 4,
          text: 'Tabela 1: Características basais dos grupos avaliados.',
          x: 60,
          y: 260,
          width: 420,
          height: 10,
          fontSize: 9.5,
          isBoldPrefix: true,
          gapAbove: 12,
          gapBelow: 8,
          prevLineText: '',
        },
      ],
    });

    assert.equal(result.captions.length, 2);
    assert.equal(result.captions[0].label, 'Figura 1');
    assert.equal(result.captions[1].label, 'Tabela 1');

    const mentions = findCaptionMentionsInText(
      'Conforme apresentado na Figura 1 e resumido na Tabela 1.',
      result.captions,
      4
    );
    assert.equal(mentions.length, 2);
    assert.equal(mentions[0].captionId, result.captions[0].id);
    assert.equal(mentions[1].captionId, result.captions[1].id);
  });

  it('6. Protected TTS sentence slicer respects <=280 char cap, protects abbreviations/numbers, and breaks long clauses at commas/semicolons', () => {
    const academic =
      'Segundo Dr. Silva et al. (Fig. 2, p. 45), o custo total atingiu 1.250 reais por paciente; ' +
      'além disso, a avaliação longitudinal conduzida pela equipe multiprofissional em três centros hospitalares ' +
      'de referência no Brasil demonstrou ganhos sustentados de força muscular inspiratória, redução de readmissões ' +
      'hospitalares em noventa dias, e melhora consistente na qualidade de vida relatada pelos participantes.';

    const slices = sliceSpeechTextForEngine(academic, 260);
    assert.ok(slices.length >= 2);
    for (const slice of slices) {
      assert.ok(slice.length <= 260, `Slice exceeded cap (${slice.length}): ${slice}`);
    }
    // Abbreviations & numbers never split mid-token
    assert.ok(slices[0].includes('Dr. Silva et al.'));
    assert.ok(slices[0].includes('Fig. 2'));
    assert.ok(slices[0].includes('1.250'));

    // sanitizeForSpeech rejoins hyphenated line breaks and rebuilds split cedillas
    assert.equal(
      sanitizeForSpeech('A reabili-\ntação   em  aplica c, ão  e  solu -\n ções   clínicas.'),
      'A reabilitação em aplica ção e soluções clínicas.'
    );
    assert.equal(
      sanitizeForSpeech('informa c,ão e evolu-\nção'),
      'informa ção e evolução'
    );
  });

  it('7. Layer 1 RamSlidingWindow strictly retains [currentPage - 1, currentPage, currentPage + 1] and calls page.cleanup() on eviction', () => {
    const cleanedPages: number[] = [];
    const makeFakePdfPage = (pageNum: number) => ({
      cleanup: () => {
        cleanedPages.push(pageNum);
      },
    });

    const win = new RamSlidingWindow(20, 1);
    win.setPdfPage(1, makeFakePdfPage(1));
    win.setPdfPage(2, makeFakePdfPage(2));
    // Page 5 is outside window [1, 2] -> cleaned immediately
    win.setPdfPage(5, makeFakePdfPage(5));
    assert.deepEqual(cleanedPages, [5]);
    assert.deepEqual(win.getCachedPageNumbers(), [1, 2]);

    // Move to page 4 -> allowed [3, 4, 5], evicts 1 and 2
    const evicted = win.setActivePage(4);
    assert.deepEqual(evicted.sort((a, b) => a - b), [1, 2]);
    assert.deepEqual(cleanedPages, [5, 1, 2]);
    assert.equal(win.getEvictedCleanupCount(), 3);
  });

  it('8. Layer 3 LRU Eviction Planner enforces 200 MB cap and protects currently open book', () => {
    const mb = 1024 * 1024;
    const entries: BookCacheLruEntry[] = [
      { fileHash: 'book-oldest', lastAccessedAt: 100, totalBytes: 90 * mb, assetPaths: [] },
      { fileHash: 'book-middle', lastAccessedAt: 200, totalBytes: 80 * mb, assetPaths: [] },
      { fileHash: 'book-open', lastAccessedAt: 150, totalBytes: 70 * mb, assetPaths: [] },
    ];

    const plan = computeLruEvictionPlan(entries, DEFAULT_CACHE_LIMIT_BYTES, 'book-open');
    assert.deepEqual(plan.evictFileHashes, ['book-oldest']);
    assert.ok(plan.totalBytesAfter <= DEFAULT_CACHE_LIMIT_BYTES);
    assert.ok(plan.remainingEntries.some((e) => e.fileHash === 'book-open'));
  });

  it('9. Ref-isolated TtsChainedQueueController, Android voice retry & technical token protection work deterministically', async () => {
    const queue = new TtsChainedQueueController();
    const longText =
      'Primeira sentença completa do parágrafo acadêmico. Segunda sentença igualmente importante para o encadeamento sem cortes. ' +
      'Terceira sentença adicionada para ultrapassar o limite de fatia segura de duzentos e oitenta caracteres e garantir duas ou mais fatias encadeadas sem falhas.';
    const start = queue.startParagraph(0, longText, 120);
    assert.ok(start.firstSlice);
    assert.ok(start.totalSlices >= 2);

    // Stale callback with wrong sessionId is ignored
    const stale = queue.advanceOnEnd(start.sessionId - 1);
    assert.equal(stale.valid, false);

    // Walk through all valid slices until paragraph completes
    let completed = false;
    let steps = 0;
    while (!completed && steps < 10) {
      const step = queue.advanceOnEnd(start.sessionId);
      assert.equal(step.valid, true);
      completed = step.paragraphCompleted;
      steps += 1;
    }
    assert.equal(completed, true);

    // Retry enumeration for Android cold-start
    let calls = 0;
    const retried = await enumerateAndroidVoicesWithRetry(
      () => {
        calls += 1;
        if (calls < 3) return [];
        return [{ name: 'Google pt-BR', lang: 'pt-BR', localService: true }];
      },
      { maxAttempts: 4, retryDelayMs: 5 }
    );
    assert.equal(retried.hasLocalPtBr, true);
    assert.equal(retried.attemptsUsed, 3);

    // Technical token protection round-trip
    const original = 'Pacientes na UTI com 95 mg/dL em 12 cm² (Silva et al., 2021) atingiram (n = 42).';
    const { maskedText, tokens } = protectTechnicalTokens(original);
    assert.ok(tokens.length >= 4);
    assert.ok(maskedText.includes('[[RVX_0]]'));
    assert.equal(restoreTechnicalTokens(maskedText, tokens), original);

    // Table-excluded blocks are omitted from TTS narration units
    const units = buildStructuredPageNarrationUnits(
      1,
      [
        {
          id: 'p1-b0',
          blockIndex: 0,
          type: 'paragraph',
          column: 0,
          displayText: 'Texto introdutório.',
          speechText: 'Texto introdutório.',
          rawText: 'Texto introdutório.',
          bbox: { x: 0, y: 0, width: 100, height: 12 },
        },
        {
          id: 'p1-b1',
          blockIndex: 1,
          type: 'table-excluded',
          column: 'full',
          displayText: 'Col1   Col2   Col3   12.4   88.2',
          speechText: '',
          rawText: 'Col1   Col2   Col3   12.4   88.2',
          bbox: { x: 0, y: 20, width: 400, height: 12 },
        },
      ],
      true
    );
    assert.equal(units.sentences.length, 1);
    assert.equal(units.blocksWithSentences.length, 2);
    assert.equal(units.blocksWithSentences[1].excludedFromTts, true);
  });

  it('10. enforces Web/PWA/APK fallback guards without triggering missing native plugins', () => {
    const g = globalThis as unknown as { window?: Record<string, unknown> };
    const prevWindow = g.window;

    try {
      // 1) Pure Web environment (Capacitor stub present with isNativePlatform() === false)
      let capAppCalled = false;
      g.window = {
        Capacitor: {
          isNativePlatform: () => false,
          Plugins: {
            App: {
              getLaunchUrl: () => {
                capAppCalled = true;
                return Promise.resolve({ url: 'content://should-not-run.pdf' });
              },
              addListener: () => {
                capAppCalled = true;
                return { remove: () => undefined };
              },
            },
          },
        },
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      };

      assert.equal(isNativeCapacitorPlatform(), false);
      assert.equal(isNativeAndroidRuntime(), false);
      assert.equal(canOpenNativeAndroidTtsSettings(), false);
      assert.equal(detectRuntimePlatform(), 'web');

      const unsubWeb = subscribeAndroidSharePdf(() => undefined);
      assert.equal(capAppCalled, false, 'Capacitor App plugin must never run on Web/PWA');
      unsubWeb();

      // 2) Installed PWA standalone mode (still hides Android TTS_SETTINGS)
      g.window = {
        matchMedia: (q: string) => ({ matches: q.includes('standalone') }),
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      };
      assert.equal(detectRuntimePlatform(), 'pwa');
      assert.equal(canOpenNativeAndroidTtsSettings(), false);

      // 3) Native Android APK via Capacitor + AndroidTTS
      g.window = {
        Capacitor: {
          isNativePlatform: () => true,
        },
        AndroidTTS: {
          isAvailable: () => true,
          openTtsSettings: () => undefined,
        },
      };
      assert.equal(isNativeCapacitorPlatform(), true);
      assert.equal(isNativeAndroidRuntime(), true);
      assert.equal(canOpenNativeAndroidTtsSettings(), true);
      assert.equal(detectRuntimePlatform(), 'android-apk');

      // 4) WakeLock feature check never throws on runtimes without navigator.wakeLock
      assert.equal(typeof isWakeLockSupported(), 'boolean');
    } finally {
      g.window = prevWindow;
    }
  });
});
