/**
 * RobVox v2.0 — Geometric PDF Parser & Structured Reading Layer Types
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 */

export const PARSER_VERSION = '2.0.0' as const;

export interface PdfRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Normalized bounding box in 0..1 page coordinates (top-left origin for canvas cropping).
 */
export interface NormalizedRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface RawPdfTextItem {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  fontName?: string;
  isBold?: boolean;
  hasEOL?: boolean;
}

export interface RawPdfPageGeometry {
  pageNumber: number;
  pageWidth: number;
  pageHeight: number;
  items: RawPdfTextItem[];
  imageRects?: PdfRect[];
}

export type StructuredBlockType =
  | 'heading'
  | 'paragraph'
  | 'list-item'
  | 'caption'
  | 'table-excluded';

export type AcademicSectionKind =
  | 'abstract'
  | 'introduction'
  | 'methods'
  | 'results'
  | 'discussion'
  | 'conclusion'
  | 'references'
  | 'chapter'
  | 'other';

export interface FigureMentionChip {
  captionId: string;
  kind: 'figure' | 'table';
  label: string;
  targetPage: number;
}

export interface StructuredBlock {
  id: string;
  blockIndex: number;
  type: StructuredBlockType;
  column: 0 | 1 | 'full';
  /** Clean readable text rendered in Reader 3D */
  displayText: string;
  /** Speech-optimized text sent to TTS (citations stripped, acronyms expanded) */
  speechText: string;
  /** Original un-cleaned text when Clean Reading is toggled OFF */
  rawText: string;
  bbox: PdfRect;
  sectionKind?: AcademicSectionKind;
  captionId?: string;
  mentions?: FigureMentionChip[];
  continuesToNext?: boolean;
  continuedFromPrev?: boolean;
}

export interface DetectedSection {
  id: string;
  title: string;
  kind: AcademicSectionKind;
  pageNumber: number;
  blockIndex: number;
}

export interface DetectedFigureCaption {
  id: string;
  kind: 'figure' | 'table';
  /** Normalized display label such as "Figura 1" or "Tabela 2" */
  label: string;
  identifier: string;
  captionText: string;
  pageNumber: number;
  captionBbox: PdfRect;
  /** Normalized 0..1 top-left crop region for on-demand canvas export */
  cropRect: NormalizedRect;
  confidence: number;
}

export interface PageBandFingerprint {
  topTexts: string[];
  bottomTexts: string[];
}

export interface StructuredPageData {
  fileHash: string;
  parserVersion: string;
  pageNumber: number;
  forceSingleColumn: boolean;
  detectedColumns: 1 | 2;
  isScannedEmpty: boolean;
  strippedHeaderFooterCount: number;
  blocks: StructuredBlock[];
  sections: DetectedSection[];
  captions: DetectedFigureCaption[];
  bandFingerprint: PageBandFingerprint;
  updatedAt: number;
}

export interface GeometricParseOptions {
  fileHash: string;
  forceSingleColumn?: boolean;
  stripHeadersFooters?: boolean;
  cleanReadingEnabled?: boolean;
  neighborBands?: PageBandFingerprint[];
  customPronunciationMap?: Record<string, string>;
}
