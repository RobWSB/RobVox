/**
 * RobVox v2.0 — Technical & Clinical Portuguese Pronunciation Dictionary
 * Applied exclusively to `speechText` (never alters visual `displayText`).
 */

export interface PronunciationRule {
  pattern: RegExp;
  replacement: string;
}

/**
 * Lightweight extensible map of clinical, academic, and scientific abbreviations/units in PT-BR.
 */
export const DEFAULT_TECHNICAL_PRONUNCIATION_MAP: Readonly<Record<string, string>> = Object.freeze({
  FNP: 'facilitação neuromuscular proprioceptiva',
  UTI: 'unidade de terapia intensiva',
  VNI: 'ventilação não invasiva',
  VM: 'ventilação mecânica',
  VMI: 'ventilação mecânica invasiva',
  DPOC: 'doença pulmonar obstrutiva crônica',
  AVC: 'acidente vascular cerebral',
  AVE: 'acidente vascular encefálico',
  IAM: 'infarto agudo do miocárdio',
  ICC: 'insuficiência cardíaca congestiva',
  IMC: 'índice de massa corporal',
  SUS: 'Sistema Único de Saúde',
  OMS: 'Organização Mundial da Saúde',
  ECG: 'eletrocardiograma',
  EEG: 'eletroencefalograma',
  RM: 'ressonância magnética',
  TC: 'tomografia computadorizada',
  FC: 'frequência cardíaca',
  FR: 'frequência respiratória',
  PA: 'pressão arterial',
  PAM: 'pressão arterial média',
  SpO2: 'saturação periférica de oxigênio',
  SaO2: 'saturação arterial de oxigênio',
  PaO2: 'pressão arterial de oxigênio',
  PaCO2: 'pressão arterial de gás carbônico',
  FiO2: 'fração inspirada de oxigênio',
  PEEP: 'pressão positiva expiratória final',
  ADM: 'amplitude de movimento',
  AVD: 'atividades de vida diária',
  AVDs: 'atividades de vida diária',
  EVA: 'escala visual analógica',
  TENS: 'estimulação elétrica nervosa transcutânea',
  FES: 'estimulação elétrica funcional',
  PCR: 'parada cardiorrespiratória',
  RCP: 'reanimação cardiopulmonar',
  TEP: 'tromboembolismo pulmonar',
  TVP: 'trombose venosa profunda',
});

const UNIT_AND_LATIN_RULES: readonly PronunciationRule[] = [
  { pattern: /\bmg\s*\/\s*dL\b/g, replacement: 'miligramas por decilitro' },
  { pattern: /\bmg\s*\/\s*kg\b/gi, replacement: 'miligramas por quilograma' },
  { pattern: /\bmL\s*\/\s*kg\b/g, replacement: 'mililitros por quilograma' },
  { pattern: /\bmL\s*\/\s*min\b/g, replacement: 'mililitros por minuto' },
  { pattern: /\bL\s*\/\s*min\b/g, replacement: 'litros por minuto' },
  { pattern: /\bkg\s*\/\s*m[²2]\b/gi, replacement: 'quilogramas por metro quadrado' },
  { pattern: /\bmmHg\b/g, replacement: 'milímetros de mercúrio' },
  { pattern: /\bcmH2O\b/gi, replacement: 'centímetros de água' },
  { pattern: /\bcmH₂O\b/gi, replacement: 'centímetros de água' },
  { pattern: /\bmmol\s*\/\s*L\b/gi, replacement: 'milimoles por litro' },
  { pattern: /\bmEq\s*\/\s*L\b/g, replacement: 'miliequivalentes por litro' },
  { pattern: /\bbpm\b/gi, replacement: 'batimentos por minuto' },
  { pattern: /\birpm\b/gi, replacement: 'incursões respiratórias por minuto' },
  { pattern: /\bet\s+al\.(?=\s|[,;:)]|$)/gi, replacement: 'e colaboradores' },
];

function escapeRegExp(literal: string): string {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Expands technical clinical/academic acronyms and units in `speechText` only.
 */
export function applyPronunciationDictionary(
  speechText: string,
  customOverrides?: Record<string, string>
): string {
  if (!speechText) return '';
  let result = speechText;

  for (const rule of UNIT_AND_LATIN_RULES) {
    result = result.replace(rule.pattern, rule.replacement);
  }

  const mergedMap: Record<string, string> = customOverrides
    ? { ...DEFAULT_TECHNICAL_PRONUNCIATION_MAP, ...customOverrides }
    : DEFAULT_TECHNICAL_PRONUNCIATION_MAP;

  for (const [acronym, spoken] of Object.entries(mergedMap)) {
    const cleanKey = acronym.trim();
    if (!cleanKey || !spoken.trim()) continue;
    // Match exact case for uppercase acronyms (e.g. FNP, UTI, VNI) to avoid colliding with common words like "pa", "tc", "rm"
    const isAllCapsOrMixedCode = /[A-Z]/.test(cleanKey);
    const flags = isAllCapsOrMixedCode ? 'g' : 'gi';
    const regex = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(cleanKey)}(?![\\p{L}\\p{N}])`, flags + 'u');
    result = result.replace(regex, spoken);
  }

  return result.replace(/\s{2,}/g, ' ').trim();
}
