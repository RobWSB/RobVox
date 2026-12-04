/**
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 */

import type { SupportedUiLanguage } from './i18n';
import { splitTextIntoSentences, type NarrationSentence } from './sentenceSplitter';

/**
 * Immutable privacy & volatility policy for Instant Camera Reading.
 * Nothing captured or transcribed from the camera is ever written to disk,
 * encrypted vault, IndexedDB, OPFS, localStorage, sessionStorage, or Cache Storage.
 */
export const CAMERA_VOLATILE_POLICY = Object.freeze({
  allowSaveToLibrary: false,
  allowDownload: false,
  allowExport: false,
  allowShare: false,
  persistToVault: false,
  persistToIndexedDb: false,
  persistToOpfs: false,
  persistToLocalStorage: false,
  persistToSessionStorage: false,
  persistToCacheStorage: false,
  consumesPdfImportLimit: false,
  requestCameraOnStartup: false,
  requestCameraOnInstall: false,
  stopCameraTracksImmediatelyAfterCapture: true,
} as const);

const TESSERACT_LANG_BY_UI: Record<SupportedUiLanguage, string> = {
  pt: 'por',
  en: 'eng',
  es: 'spa',
  fr: 'fra',
  it: 'ita',
  de: 'deu',
};

/**
 * Maps the active RobVox UI language to Tesseract.js language code(s).
 * Combines the active UI language with English (or Portuguese when English is active)
 * so bilingual pages and documents read accurately on the first capture.
 */
export function getTesseractLanguagesForUi(uiLang: SupportedUiLanguage): string {
  const primary = TESSERACT_LANG_BY_UI[uiLang] ?? 'eng';
  if (primary === 'eng') {
    return 'eng+por';
  }
  return `${primary}+eng`;
}

export function getPrimaryTesseractLang(uiLang: SupportedUiLanguage): string {
  return TESSERACT_LANG_BY_UI[uiLang] ?? 'eng';
}

/**
 * Enhances a copy of RGBA pixel data in RAM with luminance grayscale and gentle
 * contrast stretching to improve OCR readability on photographed book pages.
 */
export function preprocessImageDataForOcr(data: Uint8ClampedArray): Uint8ClampedArray {
  const contrastFactor = 1.28;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    const enhanced = Math.max(0, Math.min(255, Math.round((lum - 128) * contrastFactor + 128)));
    data[i] = enhanced;
    data[i + 1] = enhanced;
    data[i + 2] = enhanced;
  }
  return data;
}

/**
 * Normalizes raw OCR text by rejoining hyphenated line breaks, collapsing
 * noisy whitespace, and rejecting unreadable/garbage fragments.
 */
export function cleanOcrExtractedText(raw: string): string {
  if (!raw || typeof raw !== 'string') return '';

  const normalized = raw
    .replace(/\r\n?/g, '\n')
    // Rejoin words broken across lines with a trailing hyphen
    .replace(/([A-Za-zÀ-ÖØ-öø-ÿ])-\n([A-Za-zÀ-ÖØ-öø-ÿ])/g, '$1$2')
    // Collapse single line breaks inside paragraphs into spaces while keeping paragraph breaks
    .replace(/([^\n])\n(?!\n)/g, '$1 ')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();

  // Require at least 3 alphanumeric letters to count as readable text
  const alphaMatches = normalized.match(/[A-Za-zÀ-ÖØ-öø-ÿ0-9]/g);
  if (!alphaMatches || alphaMatches.length < 3) {
    return '';
  }

  return normalized;
}

/**
 * Builds sentence-indexed volatile narration units for the Camera Reader screen.
 */
export function buildVolatileCameraSentences(cleanedText: string): NarrationSentence[] {
  const trimmed = cleanedText.trim();
  if (!trimmed) return [];

  const paragraphs = trimmed
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  const units: NarrationSentence[] = [];
  let globalIndex = 0;

  paragraphs.forEach((paragraph, blockIndex) => {
    const sentences = splitTextIntoSentences(paragraph);
    for (const sentence of sentences) {
      const cleanSentence = sentence.trim();
      if (!cleanSentence) continue;
      units.push({
        id: `cam-p1-b${blockIndex}-s${globalIndex}`,
        pageNumber: 1,
        blockIndex,
        sentenceIndexInPage: globalIndex,
        text: cleanSentence,
        blockType: 'paragraph',
      });
      globalIndex += 1;
    }
  });

  return units;
}
