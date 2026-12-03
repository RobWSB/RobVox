import type { LanguageCode } from '../types/robvox';

export interface LanguageOption {
  code: LanguageCode;
  label: string;
  shortLabel: string;
  bcp47: string;
}

export const SUPPORTED_LANGUAGES: LanguageOption[] = [
  { code: 'pt-BR', label: 'Português (Brasil)', shortLabel: 'PT-BR', bcp47: 'pt-BR' },
  { code: 'en', label: 'Inglês', shortLabel: 'EN', bcp47: 'en-US' },
  { code: 'es', label: 'Espanhol', shortLabel: 'ES', bcp47: 'es-ES' },
  { code: 'fr', label: 'Francês', shortLabel: 'FR', bcp47: 'fr-FR' },
  { code: 'de', label: 'Alemão', shortLabel: 'DE', bcp47: 'de-DE' },
  { code: 'it', label: 'Italiano', shortLabel: 'IT', bcp47: 'it-IT' },
];

export interface LanguageDetectionResult {
  language: LanguageCode;
  confidence: number;
  method: 'native-api' | 'offline-trigrams';
}

export function getLanguageLabel(code: LanguageCode): string {
  return SUPPORTED_LANGUAGES.find((item) => item.code === code)?.label ?? code;
}

export function getLanguageShortLabel(code: LanguageCode): string {
  return SUPPORTED_LANGUAGES.find((item) => item.code === code)?.shortLabel ?? code.toUpperCase();
}

export function getLanguageBcp47(code: LanguageCode): string {
  return SUPPORTED_LANGUAGES.find((item) => item.code === code)?.bcp47 ?? code;
}

export function normalizeLanguageCode(raw: string | null | undefined): LanguageCode {
  if (!raw) return 'pt-BR';
  const lower = raw.trim().toLowerCase();
  if (lower.startsWith('pt')) return 'pt-BR';
  if (lower.startsWith('en')) return 'en';
  if (lower.startsWith('es')) return 'es';
  if (lower.startsWith('fr')) return 'fr';
  if (lower.startsWith('de')) return 'de';
  if (lower.startsWith('it')) return 'it';
  return 'pt-BR';
}

// High-frequency function words and language-distinctive trigrams (100% offline, zero network)
const LANGUAGE_STOPWORDS: Record<LanguageCode, string[]> = {
  'pt-BR': [
    'de', 'da', 'do', 'dos', 'das', 'que', 'para', 'com', 'uma', 'um', 'nao', 'não',
    'por', 'mais', 'como', 'mas', 'tambem', 'também', 'seu', 'sua', 'seus', 'suas',
    'pelo', 'pela', 'entre', 'quando', 'sobre', 'leitura', 'texto', 'pagina', 'página',
    'estudo', 'dispositivo', 'voce', 'você', 'sao', 'são', 'esta', 'está', 'este',
  ],
  en: [
    'the', 'and', 'of', 'to', 'in', 'is', 'that', 'for', 'with', 'are', 'on', 'as',
    'this', 'from', 'by', 'be', 'or', 'an', 'not', 'have', 'which', 'can', 'will',
    'your', 'their', 'reading', 'through', 'between', 'without', 'local', 'device', 'when',
  ],
  es: [
    'el', 'la', 'los', 'las', 'de', 'del', 'que', 'en', 'con', 'por', 'para', 'una',
    'uno', 'como', 'pero', 'tambien', 'también', 'mas', 'más', 'sobre', 'este', 'esta',
    'entre', 'cuando', 'lectura', 'texto', 'página', 'dispositivo', 'sin', 'son', 'desde',
  ],
  fr: [
    'le', 'la', 'les', 'de', 'des', 'du', 'et', 'en', 'un', 'une', 'que', 'qui', 'dans',
    'pour', 'par', 'sur', 'avec', 'plus', 'est', 'sont', 'mais', 'nous', 'vous', 'cette',
    'tout', 'comme', 'aussi', 'lecture', 'texte', 'sans', 'entre',
  ],
  de: [
    'der', 'die', 'das', 'und', 'in', 'zu', 'den', 'von', 'mit', 'ist', 'des', 'auf',
    'für', 'fur', 'nicht', 'ein', 'eine', 'als', 'auch', 'es', 'an', 'werden', 'aus',
    'sind', 'bei', 'oder', 'über', 'uber', 'durch', 'lesen', 'text',
  ],
  it: [
    'il', 'lo', 'la', 'gli', 'le', 'di', 'del', 'della', 'che', 'in', 'per', 'con',
    'non', 'una', 'uno', 'sono', 'come', 'piu', 'più', 'anche', 'questo', 'questa',
    'tra', 'quando', 'lettura', 'testo', 'senza', 'dalla', 'nel', 'nella',
  ],
};

const LANGUAGE_TRIGRAMS: Record<LanguageCode, string[]> = {
  'pt-BR': ['ção', 'ões', 'ent', 'nte', 'ado', 'que', 'com', 'par', 'dos', 'das', 'nha', 'lho', 'ment'],
  en: ['the', 'and', 'ing', 'ion', 'tio', 'ent', 'for', 'her', 'tha', 'ith', 'ver', 'all', 'hat'],
  es: ['ión', 'que', 'los', 'las', 'ent', 'ado', 'con', 'par', 'est', 'del', 'por', 'cio', 'ien'],
  fr: ['les', 'ent', 'des', 'que', 'ion', 'ait', 'our', 'par', 'une', 'dan', 'pou', 'eur', 'aux'],
  de: ['der', 'die', 'sch', 'ich', 'ein', 'und', 'cht', 'den', 'ung', 'gen', 'ver', 'ber', 'ten'],
  it: ['che', 'ion', 'ell', 'per', 'del', 'ent', 'con', 'ato', 'tta', 'gli', 'zio', 'lla', 'ono'],
};

const LANGUAGE_DIACRITIC_HINTS: Record<LanguageCode, RegExp> = {
  'pt-BR': /[ãõçêôáéíóúâ]/g,
  en: /\b(?:the|and|with|through|without)\b/gi,
  es: /[ñ¿¡áéíóúü]/g,
  fr: /[àâçéèêëîïôùûüœ]/g,
  de: /[äöüß]/g,
  it: /[àèéìíîòóùú]/g,
};

/**
 * Pure offline heuristic + trigram language detector (zero external APIs).
 */
export function detectLanguageOfflineTrigrams(rawText: string): LanguageDetectionResult {
  const sample = rawText.replace(/https?:\/\/\S+/gi, ' ').trim().slice(0, 6000);
  if (sample.length < 12) {
    return { language: 'pt-BR', confidence: 0.4, method: 'offline-trigrams' };
  }

  const lower = sample.toLowerCase();
  const tokens = lower
    .replace(/[^a-zà-öø-ÿßœ]+/gi, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);

  const tokenCounts = new Map<string, number>();
  for (const tok of tokens) {
    tokenCounts.set(tok, (tokenCounts.get(tok) ?? 0) + 1);
  }

  const scores: Record<LanguageCode, number> = {
    'pt-BR': 0,
    en: 0,
    es: 0,
    fr: 0,
    de: 0,
    it: 0,
  };

  for (const lang of Object.keys(scores) as LanguageCode[]) {
    let score = 0;

    // 1. Stopword hits (highest precision)
    for (const sw of LANGUAGE_STOPWORDS[lang]) {
      const hit = tokenCounts.get(sw) ?? 0;
      if (hit > 0) {
        score += hit * 3.2;
      }
    }

    // 2. Character trigram hits
    for (const tri of LANGUAGE_TRIGRAMS[lang]) {
      let pos = lower.indexOf(tri);
      let count = 0;
      while (pos !== -1 && count < 25) {
        count += 1;
        pos = lower.indexOf(tri, pos + tri.length);
      }
      score += count * 1.1;
    }

    // 3. Language-specific diacritics / strong markers
    const matches = lower.match(LANGUAGE_DIACRITIC_HINTS[lang]);
    if (matches) {
      if (lang === 'pt-BR') {
        const ptExclusive = lower.match(/[ãõ]/g)?.length ?? 0;
        score += matches.length * 0.9 + ptExclusive * 6;
      } else if (lang === 'es') {
        const esExclusive = lower.match(/[ñ¿¡]/g)?.length ?? 0;
        score += matches.length * 0.7 + esExclusive * 8;
      } else if (lang === 'de') {
        score += matches.length * 3.5;
      } else if (lang === 'fr') {
        score += matches.length * 1.2;
      } else if (lang === 'en') {
        score += matches.length * 2.4;
      } else {
        score += matches.length * 0.8;
      }
    }

    scores[lang] = score;
  }

  const ranked = (Object.entries(scores) as Array<[LanguageCode, number]>).sort(
    (a, b) => b[1] - a[1]
  );

  const [bestLang, bestScore] = ranked[0];
  const secondScore = ranked[1]?.[1] ?? 0;
  const totalTop = bestScore + secondScore;
  const confidence =
    bestScore <= 0
      ? 0.35
      : Math.min(0.99, Math.max(0.5, Math.round((bestScore / Math.max(1, totalTop)) * 100) / 100));

  return {
    language: bestScore > 0 ? bestLang : 'pt-BR',
    confidence,
    method: 'offline-trigrams',
  };
}

interface NativeLanguageDetectorInstance {
  detect: (input: string) => Promise<Array<{ detectedLanguage: string; confidence: number }>>;
  destroy?: () => void;
}

interface NativeLanguageDetectorStatic {
  availability?: () => Promise<string>;
  create: () => Promise<NativeLanguageDetectorInstance>;
}

/**
 * Detects document language locally using Chrome's native LanguageDetector API when available,
 * transparently falling back to the lightweight offline trigram detector.
 */
export async function detectLanguageLocally(rawText: string): Promise<LanguageDetectionResult> {
  const sample = rawText.trim().slice(0, 4000);
  if (sample.length < 12) {
    return { language: 'pt-BR', confidence: 0.4, method: 'offline-trigrams' };
  }

  try {
    const globalObj = globalThis as unknown as {
      LanguageDetector?: NativeLanguageDetectorStatic;
      ai?: { languageDetector?: NativeLanguageDetectorStatic };
    };
    const detectorApi = globalObj.LanguageDetector ?? globalObj.ai?.languageDetector;

    if (detectorApi && typeof detectorApi.create === 'function') {
      const avail = detectorApi.availability ? await detectorApi.availability() : 'available';
      if (avail === 'available' || avail === 'readily') {
        const detector = await detectorApi.create();
        try {
          const results = await detector.detect(sample);
          const top = results?.[0];
          if (top && top.detectedLanguage) {
            return {
              language: normalizeLanguageCode(top.detectedLanguage),
              confidence: Math.round((top.confidence ?? 0.9) * 100) / 100,
              method: 'native-api',
            };
          }
        } finally {
          detector.destroy?.();
        }
      }
    }
  } catch {
    // Fallback silently to offline trigram detection
  }

  return detectLanguageOfflineTrigrams(sample);
}

export interface VoiceCandidate {
  name: string;
  lang: string;
  voiceURI: string;
  default?: boolean;
  localService?: boolean;
}

/**
 * Scores a browser SpeechSynthesisVoice for a target language code,
 * prioritizing exact region (e.g. pt-BR) and high-quality Google/Microsoft/Natural voices.
 */
export function scoreWebSpeechVoiceForLanguage(
  voice: VoiceCandidate,
  langCode: LanguageCode
): number {
  const vLang = (voice.lang || '').replace(/_/g, '-').toLowerCase();
  const vName = (voice.name || '').toLowerCase();
  const targetBcp47 = getLanguageBcp47(langCode).toLowerCase();
  const prefix = langCode.split('-')[0].toLowerCase();

  let score = 0;

  // Language match tier
  if (vLang === targetBcp47) {
    score += 1000;
  } else if (vLang.startsWith(targetBcp47)) {
    score += 900;
  } else if (vLang === prefix || vLang.startsWith(`${prefix}-`)) {
    score += 650;
  } else if (vLang.startsWith(prefix)) {
    score += 550;
  } else {
    // Non-matching language
    return voice.default ? 10 : 0;
  }

  // Natural / Neural / Google / Microsoft quality boosts
  if (/\b(natural|neural|online|wavenet|studio)\b/i.test(vName)) score += 180;
  if (/\b(google|microsoft)\b/i.test(vName)) score += 140;
  if (langCode === 'pt-BR' && /\b(brasil|brazil|francisca|ant[oô]nio|luciana|thalita|maria|daniel)\b/i.test(vName)) {
    score += 110;
  }
  if (/\b(espeak|festival|mbrola)\b/i.test(vName)) score -= 120;
  if (voice.default) score += 20;

  return score;
}

/**
 * Selects the best matching Web Speech API voice for a target language code.
 * Prioritizes Google/Microsoft/Natural voices in the requested locale (e.g. pt-BR),
 * falling back cleanly to any same-family voice (e.g. pt-PT) or the device default voice.
 */
export function pickBestWebSpeechVoiceForLanguage<T extends VoiceCandidate>(
  voices: T[],
  langCode: LanguageCode,
  preferredVoiceURI?: string
): T | null {
  if (!voices || voices.length === 0) return null;

  const prefix = langCode.split('-')[0].toLowerCase();

  // Respect user's explicit voice only if it matches the requested language family
  if (preferredVoiceURI) {
    const explicit = voices.find((v) => v.voiceURI === preferredVoiceURI);
    if (explicit) {
      const eLang = (explicit.lang || '').replace(/_/g, '-').toLowerCase();
      if (eLang === prefix || eLang.startsWith(`${prefix}-`) || eLang.startsWith(prefix)) {
        return explicit;
      }
    }
  }

  let best: T | null = null;
  let bestScore = -Infinity;

  for (const voice of voices) {
    const score = scoreWebSpeechVoiceForLanguage(voice, langCode);
    if (score > bestScore) {
      bestScore = score;
      best = voice;
    }
  }

  if (best && bestScore > 0) {
    return best;
  }

  return voices.find((v) => v.default) ?? voices[0] ?? null;
}

/**
 * Sorts system voices putting pt-BR (and highest quality natural voices) first.
 */
export function sortVoicesPrioritizingPtBr<T extends VoiceCandidate>(voices: T[]): T[] {
  return [...voices].sort((a, b) => {
    const scoreA = scoreWebSpeechVoiceForLanguage(a, 'pt-BR');
    const scoreB = scoreWebSpeechVoiceForLanguage(b, 'pt-BR');
    if (scoreA !== scoreB) return scoreB - scoreA;
    return a.name.localeCompare(b.name, 'pt-BR');
  });
}
