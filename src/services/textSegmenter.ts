/**
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 *
 * Single Source of Truth for Audio <-> Text Synchronization.
 * Both Reading Mode UI and all TTS engines (Device Voice, Piper, Kokoro) consume the exact
 * same deterministic `PageSegment[]` list (`id: "p{pageIndex}_s{segmentIndex}"`).
 */

import { chunkLongSentence, splitTextIntoSentences, type NarrationSentence } from '../utils/sentenceSplitter';

export interface PageSegment {
  /** Deterministic unique segment identifier: `p{pageIndex}_s{segmentIndex}` */
  id: string;
  /** 1-based page number */
  pageIndex: number;
  /** 0-based segment index inside the page */
  segmentIndex: number;
  /** Clean normalized text in the document's original language */
  originalText: string;
  /** Optional 1-to-1 mapped translated text for this exact segment */
  translatedText?: string;
}

export function buildSegmentId(pageIndex: number, segmentIndex: number): string {
  return `p${pageIndex}_s${segmentIndex}`;
}

/**
 * Normalizes raw PDF text before segmentation:
 * - Joins hyphenated words split across artificial PDF line breaks (`palav-\nra` -> `palavra`)
 * - Preserves intentional paragraph breaks (`\n\n`) while collapsing artificial single newlines
 * - Normalizes whitespace and control characters cleanly
 */
export function normalizePdfPageText(rawText: string): string {
  if (!rawText) return '';

  return rawText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    // Rejoin hyphenated words across PDF line wraps (Portuguese & Latin scripts)
    .replace(/([A-Za-zÀ-ÖØ-öø-ÿ])-\s*\n\s*([a-zà-öø-ÿ])/g, '$1$2')
    // Preserve paragraph breaks as double newline sentinel
    .replace(/\n{2,}/g, '\n\n')
    // Collapse single line breaks inside paragraphs into spaces
    .replace(/(?<!\n)\n(?!\n)/g, ' ')
    // Collapse excess horizontal whitespace
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/ *\n\n */g, '\n\n')
    .trim();
}

/**
 * Segments a PDF page into deterministic, synchronized `PageSegment[]`.
 */
export function segmentPageText(pageIndex: number, rawText: string): PageSegment[] {
  const normalized = normalizePdfPageText(rawText);
  if (!normalized) return [];

  const sentences = splitTextIntoSentences(normalized);
  return sentences.map((sentence, idx) => ({
    id: buildSegmentId(pageIndex, idx),
    pageIndex,
    segmentIndex: idx,
    originalText: sentence,
  }));
}

/**
 * Converts `PageSegment[]` to `NarrationSentence[]` preserving identical indices and IDs.
 */
export function segmentsToNarrationSentences(
  segments: ReadonlyArray<PageSegment>
): Array<NarrationSentence & { pageIndex: number }> {
  return segments.map((seg) => ({
    id: seg.id,
    pageNumber: seg.pageIndex,
    pageIndex: seg.pageIndex,
    blockIndex: 0,
    sentenceIndexInPage: seg.segmentIndex,
    text: seg.originalText,
    blockType: 'paragraph',
  }));
}

/**
 * Splits a single segment into safe ~160-190 char sub-chunks for Web Speech (`speechSynthesis`)
 * so long sentences never silently stall on Chrome/Android, while remaining bound to ONE `segmentId`.
 */
export function splitSegmentForDeviceSpeech(
  segmentText: string,
  maxChars = 180
): string[] {
  return chunkLongSentence(segmentText, maxChars);
}

/**
 * Applies a 1-to-1 map of translated strings onto `PageSegment[]` without ever shifting indices.
 */
export function attachTranslationsToSegments(
  segments: ReadonlyArray<PageSegment>,
  translationsByIndex: Record<number, string>
): PageSegment[] {
  return segments.map((seg) => {
    const translated = translationsByIndex[seg.segmentIndex];
    return translated ? { ...seg, translatedText: translated } : seg;
  });
}

/**
 * Resolves the spoken text for a segment given translation state and active language mode.
 */
export function getSegmentSpokenText(
  segment: PageSegment,
  preferTranslated: boolean
): string {
  if (preferTranslated && segment.translatedText && segment.translatedText.trim().length > 0) {
    return segment.translatedText.trim();
  }
  return segment.originalText;
}
