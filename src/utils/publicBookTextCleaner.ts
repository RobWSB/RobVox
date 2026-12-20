/**
 * RobVox — Public-Domain Book Text Cleaner & Page Chunker
 *
 * Pure, DOM-free cleaning utilities for preparing public-domain books
 * (Project Gutenberg, Wikisource PT, Portal Domínio Público / MEC)
 * for smooth editorial reading and fluent neural TTS playback.
 */

const NAMED_HTML_ENTITIES: Record<string, string> = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  '#39': "'",
  mdash: '—',
  ndash: '–',
  hellip: '…',
  laquo: '«',
  raquo: '»',
  ldquo: '“',
  rdquo: '”',
  lsquo: '‘',
  rsquo: '’',
  copy: '©',
  reg: '®',
  ordm: 'º',
  ordf: 'ª',
  sect: '§',
  para: '¶',
  aacute: 'á',
  Aacute: 'Á',
  agrave: 'à',
  Agrave: 'À',
  acirc: 'â',
  Acirc: 'Â',
  atilde: 'ã',
  Atilde: 'Ã',
  auml: 'ä',
  Auml: 'Ä',
  ccedil: 'ç',
  Ccedil: 'Ç',
  eacute: 'é',
  Eacute: 'É',
  egrave: 'è',
  Egrave: 'È',
  ecirc: 'ê',
  Ecirc: 'Ê',
  euml: 'ë',
  Euml: 'Ë',
  iacute: 'í',
  Iacute: 'Í',
  igrave: 'ì',
  Igrave: 'Ì',
  icirc: 'î',
  Icirc: 'Î',
  iuml: 'ï',
  Iuml: 'Ï',
  ntilde: 'ñ',
  Ntilde: 'Ñ',
  oacute: 'ó',
  Oacute: 'Ó',
  ograve: 'ò',
  Ograve: 'Ò',
  ocirc: 'ô',
  Ocirc: 'Ô',
  otilde: 'õ',
  Otilde: 'Õ',
  ouml: 'ö',
  Ouml: 'Ö',
  uacute: 'ú',
  Uacute: 'Ú',
  ugrave: 'ù',
  Ugrave: 'Ù',
  ucirc: 'û',
  Ucirc: 'Û',
  uuml: 'ü',
  Uuml: 'Ü',
};

export function decodeHtmlEntities(input: string): string {
  if (!input || !input.includes('&')) return input;
  return input.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z0-9]+);/g, (full, entity: string) => {
    if (entity.startsWith('#x') || entity.startsWith('#X')) {
      const code = Number.parseInt(entity.slice(2), 16);
      if (Number.isFinite(code) && code > 0 && code <= 0x10ffff) {
        try {
          return String.fromCodePoint(code);
        } catch {
          return full;
        }
      }
      return full;
    }
    if (entity.startsWith('#')) {
      const code = Number.parseInt(entity.slice(1), 10);
      if (Number.isFinite(code) && code > 0 && code <= 0x10ffff) {
        try {
          return String.fromCodePoint(code);
        } catch {
          return full;
        }
      }
      return full;
    }
    if (Object.prototype.hasOwnProperty.call(NAMED_HTML_ENTITIES, entity)) {
      return NAMED_HTML_ENTITIES[entity];
    }
    return full;
  });
}

/**
 * Strips HTML markup cleanly without using any browser DOM sink (`innerHTML`),
 * converting block elements to paragraph breaks so TTS narration stays natural.
 */
export function stripHtmlToPlainText(html: string): string {
  if (!html) return '';

  let text = html;

  // Remove non-content blocks completely
  text = text
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|head|noscript|svg|math|iframe|object|embed)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    // Remove Wikisource edit links & reference superscript brackets like [1], [editar]
    .replace(/<span\b[^>]*class=["'][^"']*mw-editsection[^"']*["'][^>]*>[\s\S]*?<\/span>/gi, ' ')
    .replace(/<sup\b[^>]*class=["'][^"']*reference[^"']*["'][^>]*>[\s\S]*?<\/sup>/gi, '');

  // Convert line-break and block-level boundaries into clean newlines
  text = text
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|section|article|blockquote|li|tr|h[1-6]|header|footer|pre)>/gi, '\n\n')
    .replace(/<(hr)\s*\/?>/gi, '\n\n')
    .replace(/<(h[1-6]|p|div|blockquote|li)\b[^>]*>/gi, '\n');

  // Remove remaining HTML tags
  text = text.replace(/<[^>]+>/g, '');

  // Decode entities after tag stripping
  text = decodeHtmlEntities(text);

  return text;
}

/**
 * Removes Project Gutenberg start/end license headers, footers, promotional blocks,
 * foundation notices, and transcriber preambles so offline text contains purely
 * title, author, and literary prose for fluent neural voice narration.
 */
export function stripGutenbergBoilerplate(raw: string): string {
  if (!raw) return '';
  let text = raw.replace(/\r\n?/g, '\n');

  // 1. Strip everything up to and including "*** START OF THE PROJECT GUTENBERG EBOOK ... ***"
  const startMatch = text.match(
    /\*{3}\s*START OF (?:THE|THIS) PROJECT GUTENBERG E(?:-?BOOK|TEXT)[^\n]*\*{3}/i
  );
  if (startMatch && startMatch.index !== undefined) {
    text = text.slice(startMatch.index + startMatch[0].length);
  }

  // 2. Strip everything starting from "*** END OF THE PROJECT GUTENBERG EBOOK ... ***"
  const endMatch = text.match(
    /\*{3}\s*END OF (?:THE|THIS) PROJECT GUTENBERG E(?:-?BOOK|TEXT)[^\n]*\*{3}/i
  );
  if (endMatch && endMatch.index !== undefined) {
    text = text.slice(0, endMatch.index);
  }

  // 3. Also trim legacy Gutenberg footer markers & full license appendices if present
  const legacyEndPatterns = [
    /^\s*End of (?:the )?Project Gutenberg(?:'s)? E(?:-?Book|text)/im,
    /^\s*START:\s*FULL LICENSE\b/im,
    /^\s*THE FULL PROJECT GUTENBERG LICENSE\b/im,
    /^\s*Section\s+1\.\s+General Terms of Use and Redistributing Project Gutenberg/im,
  ];
  for (const pattern of legacyEndPatterns) {
    const idx = text.search(pattern);
    if (idx > 120) {
      text = text.slice(0, idx);
    }
  }

  // 4. Remove leading Project Gutenberg preamble / donation / transcriber blocks even when *** markers are absent
  text = text
    .replace(
      /^\s*The Project Gutenberg e(?:-?Book|Text) of[^\n]*(?:\n[\s\S]{0,1200}?)?(?=\n\s*\n)/i,
      '\n'
    )
    .replace(
      /^\s*(?:This eBook is for the use of anyone anywhere|Produced by|Transcribed by|Prepared by|Nota de transcri[çc][ãa]o|E-text prepared by|Updated editions will replace the previous one)[\s\S]{0,900}?\n\s*\n/gi,
      '\n'
    );

  return text.trim();
}

const TRADEMARK_AND_LICENSE_NOISE_PATTERNS: RegExp[] = [
  /\bproject\s+gutenberg\b/i,
  /\bgutenberg\.org\b/i,
  /\bgutenberg\s+literary\s+archive\s+foundation\b/i,
  /\bdistributed\s+proofreaders\b/i,
  /\bpgdp\.net\b/i,
  /\bthis\s+ebook\s+is\s+for\s+the\s+use\s+of\s+anyone\s+anywhere\b/i,
  /\bupdated\s+editions\s+will\s+replace\s+the\s+previous\s+one\b/i,
  /\bcreating\s+the\s+works\s+from\s+print\s+editions\s+not\s+protected\s+by\s+u\.?s\.?\s+copyright\s+law\b/i,
  /\bmost\s+people\s+start\s+at\s+our\s+website\s+which\s+has\s+the\s+main\s+pg\s+search\b/i,
  /\bplease\s+check\s+the\s+project\s+gutenberg\s+web\s+pages\s+for\s+current\s+donation\b/i,
];

function isNoiseParagraph(paragraph: string): boolean {
  const trimmed = paragraph.trim();
  if (!trimmed) return true;
  if (/^[-_=*~•·\s]{3,}$/.test(trimmed)) return true;
  if (
    /^\[(?:Ilustra[çc][ãa]o|Illustration|Nota do revisor|Nota de rodap[ée]|editar)[^\]]*\]$/i.test(
      trimmed
    )
  ) {
    return true;
  }
  if (/^https?:\/\/\S+$/i.test(trimmed)) return true;
  if (TRADEMARK_AND_LICENSE_NOISE_PATTERNS.some((rx) => rx.test(trimmed))) {
    return true;
  }
  return false;
}

/**
 * Splits a list of cleaned paragraphs into balanced editorial pages suitable for
 * paginated reading and neural TTS lookahead.
 */
export function paginateParagraphs(
  paragraphs: string[],
  options?: { maxCharsPerPage?: number; maxParagraphsPerPage?: number }
): string[][] {
  const maxChars = options?.maxCharsPerPage ?? 1900;
  const maxParas = options?.maxParagraphsPerPage ?? 14;
  if (paragraphs.length === 0) return [];

  const pages: string[][] = [];
  let current: string[] = [];
  let currentChars = 0;

  for (const para of paragraphs) {
    const len = para.length;
    if (
      current.length > 0 &&
      (current.length >= maxParas || currentChars + len > maxChars)
    ) {
      pages.push(current);
      current = [];
      currentChars = 0;
    }
    current.push(para);
    currentChars += len;
  }

  if (current.length > 0) {
    pages.push(current);
  }

  return pages;
}

export interface CleanedPublicBookResult {
  cleanText: string;
  paragraphs: string[];
  pages: string[][];
  wordCount: number;
}

/**
 * Normalizes raw public-domain text or HTML into clean, fluent paragraphs and pages
 * ready for private offline storage and RobVox neural voice narration.
 */
export function cleanPublicBookText(
  raw: string,
  formatHint?: 'txt' | 'html'
): CleanedPublicBookResult {
  if (!raw || typeof raw !== 'string') {
    return { cleanText: '', paragraphs: [], pages: [], wordCount: 0 };
  }

  const looksLikeHtml =
    formatHint === 'html' ||
    /<(?:!doctype|html|body|p|div|h1|h2|br)\b/i.test(raw.slice(0, 2000));

  let working = raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');

  if (looksLikeHtml) {
    working = stripHtmlToPlainText(working);
  }

  working = stripGutenbergBoilerplate(working);

  // Remove inline Wikisource bracket markers like [editar] or [12]
  working = working
    .replace(/\[editar\]/gi, '')
    .replace(/\u00A0/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n[ \t]+/g, '\n');

  // Split into raw blocks separated by one or more blank lines
  const rawBlocks = working.split(/\n{2,}/);
  const paragraphs: string[] = [];

  for (const block of rawBlocks) {
    const trimmedBlock = block.trim();
    if (!trimmedBlock) continue;

    // Preserve short verse/chapter lines if almost every line is short poetry (< 52 chars)
    const lines = trimmedBlock
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) continue;

    const avgLineLen =
      lines.reduce((acc, l) => acc + l.length, 0) / lines.length;
    const hasHyphenWrap = lines.some((l) => /[a-zà-öø-ÿ]-$/i.test(l));
    const capitalizedLines = lines.filter((l) => /^[A-ZÀ-Ö“"«—–]/.test(l)).length;
    const isShortVerseStanza =
      !hasHyphenWrap &&
      lines.length >= 3 &&
      lines.length <= 12 &&
      avgLineLen < 42 &&
      capitalizedLines >= Math.ceil(lines.length * 0.7);

    let merged: string;
    if (isShortVerseStanza) {
      // Join verse lines with natural pause cues while preserving reading flow
      merged = lines.join(' — ');
    } else {
      // Unwrap hard-wrapped 72-char Gutenberg prose lines and repair hyphenated line breaks
      merged = lines.reduce((acc, line) => {
        if (!acc) return line;
        if (/[a-zà-öø-ÿ]-$/i.test(acc) && /^[a-zà-öø-ÿ]/i.test(line)) {
          return `${acc.slice(0, -1)}${line}`;
        }
        return `${acc} ${line}`;
      }, '');
    }

    const cleanedPara = merged
      .replace(/[ \t]{2,}/g, ' ')
      .replace(/\s+([,.;:!?])/g, '$1')
      .trim();

    if (!isNoiseParagraph(cleanedPara)) {
      paragraphs.push(cleanedPara);
    }
  }

  const cleanText = paragraphs.join('\n\n');
  const wordCount = cleanText ? cleanText.split(/\s+/).filter(Boolean).length : 0;
  const pages = paginateParagraphs(paragraphs);

  return {
    cleanText,
    paragraphs,
    pages,
    wordCount,
  };
}

/**
 * Validates book cover URLs strictly to HTTPS origins so untrusted markup
 * or `javascript:` / `data:` URLs can never be rendered.
 */
export function sanitizeHttpsCoverUrl(url: string | null | undefined): string | null {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Validates external attribution links (e.g. CC BY-SA sourceUrl) strictly to HTTPS.
 */
export function sanitizeHttpsExternalUrl(url: string | null | undefined): string | null {
  return sanitizeHttpsCoverUrl(url);
}

/**
 * Accent-insensitive search normalizer for Portuguese titles and authors.
 */
export function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
