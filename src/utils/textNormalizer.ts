/**
 * RobVox — Aplicativo de Leitura e Narração
 * Desenvolvedor: RWSB Ecossistema de Soluções Inteligentes
 *
 * Scientific & Academic Text Preprocessor for Natural Brazilian Portuguese TTS.
 * IMPORTANT: Always keep original document text untouched in the UI; apply
 * `normalizeTextForTts()` exclusively right before speech synthesis.
 */

export type CitationReadingMode = 'omit' | 'soften' | 'keep';

export interface TextNormalizationOptions {
  /** Target spoken language BCP-47 tag (defaults to 'pt-BR'). */
  language?: string;
  /** How to handle numeric academic bracket citations such as [1,2] or [3–5]. */
  citationMode?: CitationReadingMode;
  /** Expand statistical notations (p < 0,05, IC 95%, DP, OR, RR, HR). */
  expandStatistics?: boolean;
  /** Expand academic abbreviations (et al., pág., fig., tab., vol., nº, Dr., Prof.). */
  expandAbbreviations?: boolean;
  /** Expand scientific/healthcare units, currency (R$), and percentages (%). */
  expandScientificUnits?: boolean;
  /** Strip PDF artifacts, broken hyphens, and robotic symbols while keeping natural punctuation. */
  stripRoboticSymbols?: boolean;
}

export interface TtsPauseConfig {
  /** Short natural pause after commas / clauses (ms). */
  clausePauseMs: number;
  /** Medium natural pause between consecutive sentences (ms). */
  sentencePauseMs: number;
  /** Longer natural pause at paragraph boundaries (ms). */
  paragraphPauseMs: number;
  /** Slightly emphasized pause after headings / section titles (ms). */
  headingPauseMs: number;
  /** Maximum characters per logical speech block to avoid Web Speech API cutoffs. */
  maxChunkChars: number;
}

export const DEFAULT_TTS_PAUSE_CONFIG: TtsPauseConfig = Object.freeze({
  clausePauseMs: 110,
  sentencePauseMs: 260,
  paragraphPauseMs: 520,
  headingPauseMs: 620,
  maxChunkChars: 220,
});

export interface NormalizedTtsBlock {
  index: number;
  /** Original visual text preserved for UI display & highlight sync. */
  originalText: string;
  /** Normalized natural speech string fed exclusively to the TTS engine. */
  spokenText: string;
  /** Structural role used to modulate natural pause timing. */
  kind: 'heading' | 'paragraph-end' | 'sentence';
  /** Suggested natural pause (in ms) after this block finishes speaking. */
  pauseAfterMs: number;
}

const UNITS_PT = [
  'zero',
  'um',
  'dois',
  'três',
  'quatro',
  'cinco',
  'seis',
  'sete',
  'oito',
  'nove',
];

const TEENS_PT = [
  'dez',
  'onze',
  'doze',
  'treze',
  'quatorze',
  'quinze',
  'dezesseis',
  'dezessete',
  'dezoito',
  'dezenove',
];

const TENS_PT = [
  '',
  '',
  'vinte',
  'trinta',
  'quarenta',
  'cinquenta',
  'sessenta',
  'setenta',
  'oitenta',
  'noventa',
];

const HUNDREDS_PT = [
  '',
  'cento',
  'duzentos',
  'trezentos',
  'quatrocentos',
  'quinhentos',
  'seiscentos',
  'setecentos',
  'oitocentos',
  'novecentos',
];

/**
 * Converts a non-negative integer (0..999999) into natural Brazilian Portuguese words.
 */
export function integerToPortugueseWords(n: number): string {
  const safe = Math.floor(Math.abs(n));
  if (!Number.isFinite(safe)) return String(n);
  if (safe < 10) return UNITS_PT[safe];
  if (safe < 20) return TEENS_PT[safe - 10];
  if (safe < 100) {
    const ten = Math.floor(safe / 10);
    const unit = safe % 10;
    return unit === 0 ? TENS_PT[ten] : `${TENS_PT[ten]} e ${UNITS_PT[unit]}`;
  }
  if (safe === 100) return 'cem';
  if (safe < 1000) {
    const hundred = Math.floor(safe / 100);
    const rest = safe % 100;
    return rest === 0
      ? HUNDREDS_PT[hundred]
      : `${HUNDREDS_PT[hundred]} e ${integerToPortugueseWords(rest)}`;
  }
  if (safe < 1_000_000) {
    const thousands = Math.floor(safe / 1000);
    const rest = safe % 1000;
    const thousandPrefix =
      thousands === 1 ? 'mil' : `${integerToPortugueseWords(thousands)} mil`;
    if (rest === 0) return thousandPrefix;
    const connector = rest < 100 || rest % 100 === 0 ? ' e ' : ' ';
    return `${thousandPrefix}${connector}${integerToPortugueseWords(rest)}`;
  }
  return String(safe);
}

/**
 * Converts a numeric token (integer or decimal with `,` or `.`) to natural PT-BR speech.
 * Preserves leading zeros after the decimal separator (e.g. "0,05" -> "zero vírgula zero cinco").
 */
export function numberTokenToPortugueseSpeech(raw: string): string {
  const cleaned = raw.trim();
  const isNegative = cleaned.startsWith('-');
  const unsigned = isNegative ? cleaned.slice(1) : cleaned;

  // Handle Brazilian thousands format like "1.250,50" vs simple decimal "0.05" or "0,05"
  let intPartStr = unsigned;
  let decPartStr = '';

  if (/^\d{1,3}(?:\.\d{3})+(?:,\d+)?$/.test(unsigned)) {
    const [intWithDots, dec] = unsigned.split(',');
    intPartStr = intWithDots.replace(/\./g, '');
    decPartStr = dec ?? '';
  } else if (unsigned.includes(',') || unsigned.includes('.')) {
    const sepIndex = unsigned.includes(',') ? unsigned.indexOf(',') : unsigned.indexOf('.');
    intPartStr = unsigned.slice(0, sepIndex);
    decPartStr = unsigned.slice(sepIndex + 1);
  }

  const intNum = Number.parseInt(intPartStr || '0', 10);
  const intWords = Number.isFinite(intNum) ? integerToPortugueseWords(intNum) : intPartStr;

  let result = intWords;
  if (decPartStr.length > 0) {
    const leadingZerosMatch = decPartStr.match(/^(0+)(\d*)$/);
    let decWords: string;
    if (leadingZerosMatch) {
      const zeroWords = Array.from({ length: leadingZerosMatch[1].length }, () => 'zero').join(' ');
      const tail = leadingZerosMatch[2];
      if (!tail) {
        decWords = zeroWords;
      } else if (tail.length <= 2) {
        decWords = `${zeroWords} ${integerToPortugueseWords(Number.parseInt(tail, 10))}`;
      } else {
        decWords = `${zeroWords} ${tail
          .split('')
          .map((d) => UNITS_PT[Number.parseInt(d, 10)] ?? d)
          .join(' ')}`;
      }
    } else if (decPartStr.length <= 2) {
      decWords = integerToPortugueseWords(Number.parseInt(decPartStr, 10));
    } else {
      decWords = decPartStr
        .split('')
        .map((d) => UNITS_PT[Number.parseInt(d, 10)] ?? d)
        .join(' ');
    }
    result = `${intWords} vírgula ${decWords}`;
  }

  return isNegative ? `menos ${result}` : result;
}

function formatCurrencyBrl(rawAmount: string): string {
  const cleaned = rawAmount.trim();
  let intPartStr = cleaned;
  let centsStr = '';

  if (/^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(cleaned)) {
    const [intWithDots, cents] = cleaned.split(',');
    intPartStr = intWithDots.replace(/\./g, '');
    centsStr = cents ?? '';
  } else if (cleaned.includes(',')) {
    const [i, c] = cleaned.split(',');
    intPartStr = i;
    centsStr = c ?? '';
  } else if (/^\d+\.\d{1,2}$/.test(cleaned)) {
    const [i, c] = cleaned.split('.');
    intPartStr = i;
    centsStr = c ?? '';
  }

  const reais = Number.parseInt(intPartStr || '0', 10);
  const cents = centsStr ? Number.parseInt(centsStr.padEnd(2, '0').slice(0, 2), 10) : 0;

  if (!Number.isFinite(reais)) return `${rawAmount} reais`;

  const reaisPart =
    reais === 0 && cents > 0
      ? ''
      : `${integerToPortugueseWords(reais)} ${reais === 1 ? 'real' : 'reais'}`;
  const centsPart =
    cents > 0
      ? `${integerToPortugueseWords(cents)} ${cents === 1 ? 'centavo' : 'centavos'}`
      : '';

  if (reaisPart && centsPart) return `${reaisPart} e ${centsPart}`;
  return reaisPart || centsPart || 'zero reais';
}

function isPortugueseLanguage(lang?: string): boolean {
  if (!lang) return true;
  return lang.trim().toLowerCase().startsWith('pt');
}

/**
 * Removes broken PDF line-break hyphens (e.g. "fisiote-\nrapia" -> "fisioterapia"),
 * repetitive separator lines, and stray robotic symbols while keeping punctuation intact.
 */
export function cleanPdfArtifactsForSpeech(rawText: string): string {
  if (!rawText) return '';

  return (
    rawText
      // Rejoin words broken across PDF line breaks with hyphen or soft hyphen
      .replace(/([A-Za-zÀ-ÖØ-öø-ÿ]{2,})[-\u00AD]\s*\r?\n\s*([a-zà-öø-ÿ]{2,})/g, '$1$2')
      // Remove invisible soft hyphens inside words
      .replace(/\u00AD/g, '')
      // Remove repetitive horizontal rules / decorative ASCII dividers
      .replace(/(?:^|\n)\s*[-_=*~•·]{4,}\s*(?=\n|$)/g, '\n')
      // Replace stray bullets with natural commas
      .replace(/[•▪●■□◆►▸➤➔➢❖]/g, ', ')
      // Strip academic footnote daggers / section noise that TTS reads robotically
      .replace(/[†‡§¶¤]/g, ' ')
      // Normalize smart quotes and typographic dashes
      .replace(/[“”«»]/g, '"')
      .replace(/[‘’]/g, "'")
      // Keep single spaces cleanly without collapsing double newlines used for paragraphs
      .replace(/[ \t\f\v]+/g, ' ')
      .replace(/ *\n */g, '\n')
      .trim()
  );
}

/**
 * Handles numeric academic citations like `[1]`, `[1,2]`, `[3–5]`, `[1, 4–6]`.
 */
function processAcademicCitations(text: string, mode: CitationReadingMode, isPt: boolean): string {
  if (mode === 'keep') return text;

  const citationPattern = /\s*\[\s*\d+(?:\s*(?:[-–—,;/]\s*\d+))*\s*\]/g;

  if (mode === 'omit') {
    return text.replace(citationPattern, '');
  }

  // 'soften' mode: converts [1,2] or [3–5] into a discreet spoken cue
  return text.replace(citationPattern, (match) => {
    const inner = match.replace(/[\[\]\s]/g, '');
    if (!isPt) {
      return `, reference ${inner.replace(/[–—-]/g, ' to ').replace(/,/g, ' and ')}`;
    }
    const isPlural = /[,;–—-]/.test(inner);
    const spokenInner = inner
      .replace(/[–—-]/g, ' a ')
      .replace(/,/g, ' e ');
    return isPlural ? `, referências ${spokenInner}` : `, referência ${spokenInner}`;
  });
}

function expandBrazilianStatistics(text: string): string {
  let out = text;

  // p-values: p < 0,05 | p <= 0.01 | p ≥ 0,05 | p > 0,05 | p = 0,03
  out = out.replace(
    /\b([pP])\s*(<=|>=|≤|≥|<|>|=)\s*(-?\d+(?:[.,]\d+)?)/g,
    (_m, _p, op: string, num: string) => {
      const opWord =
        op === '<'
          ? 'menor que'
          : op === '>'
            ? 'maior que'
            : op === '<=' || op === '≤'
              ? 'menor ou igual a'
              : op === '>=' || op === '≥'
                ? 'maior ou igual a'
                : 'igual a';
      return `p ${opWord} ${numberTokenToPortugueseSpeech(num)}`;
    }
  );

  // Confidence intervals: IC 95% | IC95% | IC de 95% | IC 95%:
  out = out.replace(
    /\bIC\s*(?:de\s*)?(\d+(?:[.,]\d+)?)\s*%/gi,
    (_m, pct: string) => `intervalo de confiança de ${numberTokenToPortugueseSpeech(pct)} por cento`
  );

  // Plus-minus symbol: ±
  out = out.replace(/\s*±\s*/g, ' mais ou menos ');

  // Statistical acronyms in methodological/scientific contexts (avoid breaking common words like English "or")
  out = out.replace(/\bDP\b(?=\s*[:=±(]|\s+\d|\s*[,.;)]|$)/g, 'desvio padrão');
  out = out.replace(/(?<=\(|\b)DP\b(?=\s*[:=±]|\s+de\b|\s*[,.;)])/g, 'desvio padrão');
  out = out.replace(/\bOR\b(?=\s*[:=]\s*\d|\s*\(\s*IC|\s+\d)/g, 'razão de chances');
  out = out.replace(/\bRR\b(?=\s*[:=]\s*\d|\s*\(\s*IC|\s+\d)/g, 'risco relativo');
  out = out.replace(/\bHR\b(?=\s*[:=]\s*\d|\s*\(\s*IC|\s+\d)/g, 'razão de risco');
  // Also expand parenthetical standalone labels like "(OR)" or "(DP)" or "(RR)" or "(HR)"
  out = out.replace(/\(\s*DP\s*\)/g, '(desvio padrão)');
  out = out.replace(/\(\s*OR\s*\)/g, '(razão de chances)');
  out = out.replace(/\(\s*RR\s*\)/g, '(risco relativo)');
  out = out.replace(/\(\s*HR\s*\)/g, '(razão de risco)');

  return out;
}

function expandBrazilianAbbreviations(text: string): string {
  let out = text;

  out = out.replace(/\bet\s+al\.(?=\s|[,;:)]|$)/gi, 'e colaboradores');
  out = out.replace(/\bpágs\.(?=\s|\d|$)/gi, 'páginas');
  out = out.replace(/\bpág\.(?=\s|\d|$)/gi, 'página');
  out = out.replace(/\bpp\.(?=\s*\d)/gi, 'páginas');
  out = out.replace(/\bfigs\.(?=\s|\d|$)/gi, 'figuras');
  out = out.replace(/\bfig\.(?=\s|\d|$)/gi, 'figura');
  out = out.replace(/\btabs\.(?=\s|\d|$)/gi, 'tabelas');
  out = out.replace(/\btab\.(?=\s|\d|$)/gi, 'tabela');
  out = out.replace(/\bvols\.(?=\s|\d|$)/gi, 'volumes');
  out = out.replace(/\bvol\.(?=\s|\d|$)/gi, 'volume');
  out = out.replace(/\bn\.?\s*[º°](?=\s|\d|$)/gi, 'número');
  out = out.replace(/\bDra\.(?=\s|$)/g, 'doutora');
  out = out.replace(/\bDrs\.(?=\s|$)/g, 'doutores');
  out = out.replace(/\bDr\.(?=\s|$)/g, 'doutor');
  out = out.replace(/\bProfa\.(?=\s|$)/g, 'professora');
  out = out.replace(/\bProf\.(?=\s|$)/g, 'professor');
  out = out.replace(/\baprox\.(?=\s|\d|$)/gi, 'aproximadamente');
  out = out.replace(/\bobs\.(?=\s|:|$)/gi, 'observação');
  out = out.replace(/\bcap\.(?=\s|\d|$)/gi, 'capítulo');
  out = out.replace(/\bart\.(?=\s|\d|$)/gi, 'artigo');

  return out;
}

function expandBrazilianUnitsAndValues(text: string): string {
  let out = text;

  // Brazilian Real currency: R$ 15 | R$ 15,50 | R$ 1.250,00
  out = out.replace(
    /R\$\s*(\d{1,3}(?:\.\d{3})*(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)/g,
    (_m, amount: string) => formatCurrencyBrl(amount)
  );

  // Healthcare / respiratory / clinical physiology units & symbols
  out = out.replace(/\bcm\s*H[2₂]O\b/gi, 'centímetros de água');
  out = out.replace(/\bmm\s*Hg\b/gi, 'milímetros de mercúrio');
  out = out.replace(/\bmg\s*\/\s*dL\b/gi, 'miligramas por decilitro');
  out = out.replace(/\bg\s*\/\s*dL\b/gi, 'gramas por decilitro');
  out = out.replace(/\bmmol\s*\/\s*L\b/gi, 'milimoles por litro');
  out = out.replace(/\bmL\s*\/\s*kg\b/gi, 'mililitros por quilo');
  out = out.replace(/\bmL\s*\/\s*min\b/gi, 'mililitros por minuto');
  out = out.replace(/\bmg\s*\/\s*kg\b/gi, 'miligramas por quilo');
  out = out.replace(/\bmcg\s*\/\s*kg\b/gi, 'microgramas por quilo');
  out = out.replace(/\bbpm\b/gi, 'batimentos por minuto');
  out = out.replace(/\birpm\b/gi, 'incursões respiratórias por minuto');
  out = out.replace(/\bSpO(?:2|₂)(?![A-Za-z0-9_])/g, 'saturação periférica de oxigênio');
  out = out.replace(/\bFiO(?:2|₂)(?![A-Za-z0-9_])/g, 'fração inspirada de oxigênio');
  out = out.replace(/\bPaO(?:2|₂)(?![A-Za-z0-9_])/g, 'pressão arterial de oxigênio');
  out = out.replace(/\bPaCO(?:2|₂)(?![A-Za-z0-9_])/g, 'pressão arterial de gás carbônico');
  out = out.replace(/\bPEEP\b/g, 'pressão positiva expiratória final');

  // Percentages: 50% -> "cinquenta por cento", 95,5% -> "noventa e cinco vírgula cinco por cento"
  out = out.replace(
    /(-?\d+(?:[.,]\d+)?)\s*%/g,
    (_m, num: string) => `${numberTokenToPortugueseSpeech(num)} por cento`
  );

  return out;
}

/**
 * Normalizes text strictly for natural TTS synthesis while keeping visual text untouched.
 */
export function normalizeTextForTts(
  rawText: string,
  options: TextNormalizationOptions = {}
): string {
  if (!rawText || !rawText.trim()) return '';

  const {
    language = 'pt-BR',
    citationMode = 'omit',
    expandStatistics = true,
    expandAbbreviations = true,
    expandScientificUnits = true,
    stripRoboticSymbols = true,
  } = options;

  const isPt = isPortugueseLanguage(language);

  let text = stripRoboticSymbols ? cleanPdfArtifactsForSpeech(rawText) : rawText;

  // Replace raw URLs with a brief spoken cue
  text = text.replace(/https?:\/\/\S+/gi, isPt ? 'link' : 'link');

  // Handle numeric bracket citations [1,2], [3–5]
  text = processAcademicCitations(text, citationMode, isPt);

  if (isPt) {
    if (expandStatistics) {
      text = expandBrazilianStatistics(text);
    }
    if (expandAbbreviations) {
      text = expandBrazilianAbbreviations(text);
    }
    if (expandScientificUnits) {
      text = expandBrazilianUnitsAndValues(text);
    }
  }

  // Final whitespace & punctuation polish preserving natural rhythm
  return text
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/([,;:])([^\s\d])/g, '$1 $2')
    .replace(/\(\s*\)/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function isLikelyHeading(paragraph: string): boolean {
  const trimmed = paragraph.trim();
  if (!trimmed || trimmed.length > 90) return false;
  if (/[.!?]$/.test(trimmed)) return false;
  // Numbered section titles (e.g. "1. Introdução", "2.1 Métodos") or short title-like lines
  if (/^\d+(?:\.\d+)*\.?\s+[A-ZÁÉÍÓÚÂÊÔÃÕÇ]/.test(trimmed)) return true;
  const words = trimmed.split(/\s+/);
  return words.length <= 10;
}

function splitLongTextSafely(text: string, maxChars: number): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  if (trimmed.length <= maxChars) return [trimmed];

  const chunks: string[] = [];
  let remaining = trimmed;

  while (remaining.length > maxChars) {
    const windowStr = remaining.slice(0, maxChars);
    // Prefer splitting at strong clause boundaries (, ; : —) before plain spaces
    let cutIdx = Math.max(
      windowStr.lastIndexOf('; '),
      windowStr.lastIndexOf(': '),
      windowStr.lastIndexOf(', '),
      windowStr.lastIndexOf(' — ')
    );
    if (cutIdx > Math.floor(maxChars * 0.45)) {
      cutIdx += 1;
    } else {
      cutIdx = windowStr.lastIndexOf(' ');
    }
    if (cutIdx <= 0) {
      cutIdx = maxChars;
    }
    chunks.push(remaining.slice(0, cutIdx).trim());
    remaining = remaining.slice(cutIdx).trim();
  }

  if (remaining) {
    chunks.push(remaining);
  }
  return chunks;
}

/**
 * Splits a document or page into logical blocks (headings, sentences, paragraph ends),
 * preserves `originalText` for UI highlighting, generates `spokenText` via `normalizeTextForTts`,
 * and assigns natural configurable pauses between blocks.
 */
export function segmentForTtsWithPauses(
  rawText: string,
  normOptions: TextNormalizationOptions = {},
  pauseConfig: Partial<TtsPauseConfig> = {}
): NormalizedTtsBlock[] {
  if (!rawText || !rawText.trim()) return [];

  const cfg: TtsPauseConfig = { ...DEFAULT_TTS_PAUSE_CONFIG, ...pauseConfig };
  const cleanedRaw = cleanPdfArtifactsForSpeech(rawText);
  const paragraphs = cleanedRaw
    .split(/\n{2,}/)
    .map((p) => p.replace(/\n+/g, ' ').trim())
    .filter(Boolean);

  const blocks: NormalizedTtsBlock[] = [];
  let blockIndex = 0;

  for (const paragraph of paragraphs) {
    if (isLikelyHeading(paragraph)) {
      const spoken = normalizeTextForTts(paragraph, normOptions);
      if (spoken) {
        blocks.push({
          index: blockIndex++,
          originalText: paragraph,
          spokenText: spoken,
          kind: 'heading',
          pauseAfterMs: cfg.headingPauseMs,
        });
      }
      continue;
    }

    // Split paragraph into logical sentences without breaking abbreviations like "et al." or "Dr."
    const protectedText = paragraph.replace(
      /\b(et\s+al|pág|págs|fig|figs|tab|tabs|vol|vols|Dr|Dra|Drs|Prof|Profa|aprox|obs|cap|art|pp)\./gi,
      '$1__DOT__'
    );

    const rawSentences = protectedText
      .split(/(?<=[.!?])\s+(?=[A-ZÁÉÍÓÚÂÊÔÃÕÇ0-9"'(])/)
      .map((s) => s.replace(/__DOT__/g, '.').trim())
      .filter(Boolean);

    rawSentences.forEach((sentence, sIdx) => {
      const isLastInParagraph = sIdx === rawSentences.length - 1;
      const subChunks = splitLongTextSafely(sentence, cfg.maxChunkChars);

      subChunks.forEach((chunk, cIdx) => {
        const isLastSubChunk = cIdx === subChunks.length - 1;
        const spoken = normalizeTextForTts(chunk, normOptions);
        if (!spoken) return;

        const kind: NormalizedTtsBlock['kind'] =
          isLastInParagraph && isLastSubChunk ? 'paragraph-end' : 'sentence';
        const pauseAfterMs = !isLastSubChunk
          ? cfg.clausePauseMs
          : isLastInParagraph
            ? cfg.paragraphPauseMs
            : cfg.sentencePauseMs;

        blocks.push({
          index: blockIndex++,
          originalText: chunk,
          spokenText: spoken,
          kind,
          pauseAfterMs,
        });
      });
    });
  }

  return blocks;
}

/**
 * Estimates a natural pause duration (in ms) after a sentence in the active reader session
 * based on whether it looks like a heading, ends a paragraph, or ends a normal sentence.
 */
export function computeNaturalPauseAfterSentence(
  text: string,
  options?: {
    isParagraphEnd?: boolean;
    isHeading?: boolean;
    rate?: number;
    pauseConfig?: Partial<TtsPauseConfig>;
  }
): number {
  const cfg: TtsPauseConfig = { ...DEFAULT_TTS_PAUSE_CONFIG, ...options?.pauseConfig };
  const rate = Math.max(0.75, Math.min(2.5, options?.rate ?? 1.0));
  const basePause =
    options?.isHeading || isLikelyHeading(text)
      ? cfg.headingPauseMs
      : options?.isParagraphEnd
        ? cfg.paragraphPauseMs
        : cfg.sentencePauseMs;

  // Scale pause gently with reading speed so fast speeds stay crisp without sounding rushed
  return Math.max(80, Math.round(basePause / Math.sqrt(rate)));
}
