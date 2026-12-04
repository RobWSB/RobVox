import {
  DEFAULT_PREFERENCES,
  type BookRecord,
  type GlossaryEntry,
  type LanguageCode,
  type LibraryViewMode,
  type NarrationLanguageMode,
  type ReaderMode,
  type ReflowMargin,
  type ThemeProfile,
  type TranslationLevelPreference,
  type TtsEnginePreference,
  type UserPreferences,
} from '../types/robvox';
import { clampMaxSizeMb, parseTagsInput, sanitizePlainLabel } from './security';
import { parseSleepTimerMode } from './sleepTimer';
import { parseAppEdition } from './appEdition';
import type { AppLanguagePreference } from './i18n';

export const BACKUP_SCHEMA_VERSION = 1;
export const MAX_BACKUP_FILE_BYTES = 5 * 1024 * 1024; // 5 MB safety limit

export interface BookBackupProgress {
  id: string;
  pdfHash?: string;
  originalFileName: string;
  title: string;
  currentPage: number;
  currentSentenceIndex: number;
  progressPercent: number;
  folder: string;
  tags: string[];
  isFavorite: boolean;
  detectedLanguage?: LanguageCode;
  languageOverride?: LanguageCode | null;
  lastReadAt: number | null;
}

export interface RobVoxBackupPayload {
  app: 'RobVox';
  schemaVersion: number;
  exportedAt: string;
  preferences: Omit<UserPreferences, 'level3ApiKey'>;
  books: BookBackupProgress[];
  glossary: GlossaryEntry[];
}

const VALID_THEMES = new Set<ThemeProfile>(['editorial', 'audio-dark', 'study']);
const VALID_VIEWS = new Set<LibraryViewMode>(['grid', 'list']);
const VALID_MARGINS = new Set<ReflowMargin>(['compact', 'comfortable', 'wide']);
const VALID_READER_MODES = new Set<ReaderMode>(['original', 'reflow']);
const VALID_TTS_PREFS = new Set<TtsEnginePreference>(['auto', 'neural-offline', 'web-speech']);
const VALID_LANGS = new Set<LanguageCode>(['pt-BR', 'en', 'es', 'fr', 'de', 'it']);
const VALID_TRANS_LEVELS = new Set<TranslationLevelPreference>([
  'auto',
  'native',
  'offline-worker',
  'quick-online',
  'custom-api',
]);
const VALID_NARRATION_MODES = new Set<NarrationLanguageMode>(['original', 'dubbed-pt-br']);
const VALID_UI_LANGS = new Set<AppLanguagePreference>(['auto', 'pt', 'en', 'es', 'fr', 'it', 'de']);

/**
 * Serializes RobVox user state (preferences, reading progress, favorites, glossary)
 * into a clean JSON backup. Intentionally omits `level3ApiKey` so user API keys are never leaked.
 */
export function buildRobVoxBackupPayload(
  preferences: UserPreferences,
  books: BookRecord[],
  glossary: GlossaryEntry[]
): RobVoxBackupPayload {
  const { level3ApiKey: _redactedApiKey, ...safePrefs } = preferences;

  return {
    app: 'RobVox',
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    preferences: {
      ...safePrefs,
      quickOnlineTranslationEnabled: false,
      quickOnlinePrivacyAccepted: false,
      level3Enabled: false, // Safety: restored devices must explicitly re-enable external translation
    },
    books: books.map((book) => ({
      id: book.id,
      pdfHash: book.pdfHash,
      originalFileName: book.originalFileName,
      title: book.title,
      currentPage: book.currentPage,
      currentSentenceIndex: book.currentSentenceIndex ?? 0,
      progressPercent: book.progressPercent,
      folder: book.folder,
      tags: [...book.tags],
      isFavorite: book.isFavorite,
      detectedLanguage: book.detectedLanguage,
      languageOverride: book.languageOverride ?? null,
      lastReadAt: book.lastReadAt,
    })),
    glossary: glossary.map((entry) => ({ ...entry })),
  };
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function safeLang(val: unknown, fallback: LanguageCode): LanguageCode {
  return typeof val === 'string' && VALID_LANGS.has(val as LanguageCode)
    ? (val as LanguageCode)
    : fallback;
}

export interface BackupParseResult {
  valid: boolean;
  payload?: RobVoxBackupPayload;
  error?: string;
}

/**
 * Strictly parses, validates, and sanitizes an imported RobVox JSON backup file.
 */
export function parseAndValidateRobVoxBackup(rawText: string): BackupParseResult {
  if (!rawText || rawText.length > MAX_BACKUP_FILE_BYTES) {
    return {
      valid: false,
      error: 'Arquivo de backup vazio ou maior que o limite permitido (5 MB).',
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      valid: false,
      error: 'O arquivo selecionado não é uma cópia de segurança válida.',
    };
  }

  if (!isPlainRecord(parsed) || parsed.app !== 'RobVox' || parsed.schemaVersion !== BACKUP_SCHEMA_VERSION) {
    return {
      valid: false,
      error: 'Formato incompatível. Selecione uma cópia de segurança salva pelo RobVox.',
    };
  }

  const rawPrefs = isPlainRecord(parsed.preferences) ? parsed.preferences : {};
  const safePrefs: Omit<UserPreferences, 'level3ApiKey'> = {
    uiLanguage: VALID_UI_LANGS.has(rawPrefs.uiLanguage as AppLanguagePreference)
      ? (rawPrefs.uiLanguage as AppLanguagePreference)
      : DEFAULT_PREFERENCES.uiLanguage,
    appEdition: parseAppEdition(rawPrefs.appEdition),
    fullEditionInviteDismissed: Boolean(rawPrefs.fullEditionInviteDismissed),
    theme: VALID_THEMES.has(rawPrefs.theme as ThemeProfile)
      ? (rawPrefs.theme as ThemeProfile)
      : DEFAULT_PREFERENCES.theme,
    editorialSepia: Boolean(rawPrefs.editorialSepia),
    libraryView: VALID_VIEWS.has(rawPrefs.libraryView as LibraryViewMode)
      ? (rawPrefs.libraryView as LibraryViewMode)
      : DEFAULT_PREFERENCES.libraryView,
    maxPdfSizeMb: clampMaxSizeMb(
      typeof rawPrefs.maxPdfSizeMb === 'number'
        ? rawPrefs.maxPdfSizeMb
        : DEFAULT_PREFERENCES.maxPdfSizeMb
    ),
    reflowFontSize:
      typeof rawPrefs.reflowFontSize === 'number' && Number.isFinite(rawPrefs.reflowFontSize)
        ? Math.min(28, Math.max(14, Math.round(rawPrefs.reflowFontSize)))
        : DEFAULT_PREFERENCES.reflowFontSize,
    reflowLineHeight:
      typeof rawPrefs.reflowLineHeight === 'number' && Number.isFinite(rawPrefs.reflowLineHeight)
        ? Math.min(2.2, Math.max(1.4, Math.round(rawPrefs.reflowLineHeight * 100) / 100))
        : DEFAULT_PREFERENCES.reflowLineHeight,
    reflowMargin: VALID_MARGINS.has(rawPrefs.reflowMargin as ReflowMargin)
      ? (rawPrefs.reflowMargin as ReflowMargin)
      : DEFAULT_PREFERENCES.reflowMargin,
    stripHeadersFooters:
      typeof rawPrefs.stripHeadersFooters === 'boolean'
        ? rawPrefs.stripHeadersFooters
        : DEFAULT_PREFERENCES.stripHeadersFooters,
    defaultReaderMode: VALID_READER_MODES.has(rawPrefs.defaultReaderMode as ReaderMode)
      ? (rawPrefs.defaultReaderMode as ReaderMode)
      : DEFAULT_PREFERENCES.defaultReaderMode,
    seededSamples: true,
    ttsEnginePreference: VALID_TTS_PREFS.has(rawPrefs.ttsEnginePreference as TtsEnginePreference)
      ? (rawPrefs.ttsEnginePreference as TtsEnginePreference)
      : DEFAULT_PREFERENCES.ttsEnginePreference,
    ttsRate:
      typeof rawPrefs.ttsRate === 'number' && Number.isFinite(rawPrefs.ttsRate)
        ? Math.min(2.5, Math.max(0.75, Math.round(rawPrefs.ttsRate * 100) / 100))
        : DEFAULT_PREFERENCES.ttsRate,
    ttsWebSpeechVoiceURI:
      typeof rawPrefs.ttsWebSpeechVoiceURI === 'string'
        ? sanitizePlainLabel(rawPrefs.ttsWebSpeechVoiceURI, 180)
        : '',
    ttsNeuralVoiceId:
      typeof rawPrefs.ttsNeuralVoiceId === 'string'
        ? sanitizePlainLabel(rawPrefs.ttsNeuralVoiceId, 120)
        : DEFAULT_PREFERENCES.ttsNeuralVoiceId,
    sleepTimerMode: parseSleepTimerMode(rawPrefs.sleepTimerMode),
    keepScreenAwake:
      typeof rawPrefs.keepScreenAwake === 'boolean'
        ? rawPrefs.keepScreenAwake
        : DEFAULT_PREFERENCES.keepScreenAwake,
    translationTargetLang: safeLang(rawPrefs.translationTargetLang, 'pt-BR'),
    translationLevelPreference: VALID_TRANS_LEVELS.has(
      rawPrefs.translationLevelPreference as TranslationLevelPreference
    )
      ? (rawPrefs.translationLevelPreference as TranslationLevelPreference)
      : DEFAULT_PREFERENCES.translationLevelPreference,
    narrationLanguageMode: VALID_NARRATION_MODES.has(
      rawPrefs.narrationLanguageMode as NarrationLanguageMode
    )
      ? (rawPrefs.narrationLanguageMode as NarrationLanguageMode)
      : DEFAULT_PREFERENCES.narrationLanguageMode,
    autoTranslateWhenOnline:
      typeof rawPrefs.autoTranslateWhenOnline === 'boolean'
        ? rawPrefs.autoTranslateWhenOnline
        : DEFAULT_PREFERENCES.autoTranslateWhenOnline,
    quickOnlineTranslationEnabled: false,
    quickOnlinePrivacyAccepted: false,
    level3Enabled: false,
    level3PrivacyAccepted: false,
    level3ProviderType:
      rawPrefs.level3ProviderType === 'custom-json' ? 'custom-json' : 'libretranslate',
    level3EndpointUrl: '',
  };

  const rawBooks = Array.isArray(parsed.books) ? parsed.books : [];
  const books: BookBackupProgress[] = [];
  for (const item of rawBooks.slice(0, 500)) {
    if (!isPlainRecord(item)) continue;
    const id = sanitizePlainLabel(String(item.id ?? ''), 80);
    const title = sanitizePlainLabel(String(item.title ?? ''), 120);
    if (!id || !title) continue;

    books.push({
      id,
      pdfHash:
        typeof item.pdfHash === 'string' ? sanitizePlainLabel(item.pdfHash, 96) : undefined,
      originalFileName: sanitizePlainLabel(String(item.originalFileName ?? `${title}.pdf`), 160),
      title,
      currentPage:
        typeof item.currentPage === 'number' && Number.isFinite(item.currentPage)
          ? Math.max(1, Math.round(item.currentPage))
          : 1,
      currentSentenceIndex:
        typeof item.currentSentenceIndex === 'number' && Number.isFinite(item.currentSentenceIndex)
          ? Math.max(0, Math.round(item.currentSentenceIndex))
          : 0,
      progressPercent:
        typeof item.progressPercent === 'number' && Number.isFinite(item.progressPercent)
          ? Math.min(100, Math.max(0, Math.round(item.progressPercent)))
          : 0,
      folder: sanitizePlainLabel(String(item.folder ?? ''), 40),
      tags: Array.isArray(item.tags)
        ? parseTagsInput(item.tags.map((t) => String(t)).join(','))
        : [],
      isFavorite: Boolean(item.isFavorite),
      detectedLanguage: item.detectedLanguage ? safeLang(item.detectedLanguage, 'pt-BR') : undefined,
      languageOverride:
        item.languageOverride === null
          ? null
          : item.languageOverride
            ? safeLang(item.languageOverride, 'pt-BR')
            : null,
      lastReadAt:
        typeof item.lastReadAt === 'number' && Number.isFinite(item.lastReadAt)
          ? item.lastReadAt
          : null,
    });
  }

  const rawGlossary = Array.isArray(parsed.glossary) ? parsed.glossary : [];
  const glossary: GlossaryEntry[] = [];
  for (const item of rawGlossary.slice(0, 2000)) {
    if (!isPlainRecord(item)) continue;
    const id = sanitizePlainLabel(String(item.id ?? ''), 80);
    const bookId = sanitizePlainLabel(String(item.bookId ?? ''), 80);
    const sourceText = sanitizePlainLabel(String(item.sourceText ?? ''), 500);
    const translatedText = sanitizePlainLabel(String(item.translatedText ?? ''), 600);
    if (!id || !bookId || !sourceText || !translatedText) continue;

    glossary.push({
      id,
      bookId,
      page:
        typeof item.page === 'number' && Number.isFinite(item.page)
          ? Math.max(1, Math.round(item.page))
          : 1,
      sourceText,
      translatedText,
      sourceLang: safeLang(item.sourceLang, 'en'),
      targetLang: safeLang(item.targetLang, 'pt-BR'),
      note: sanitizePlainLabel(String(item.note ?? ''), 400),
      createdAt:
        typeof item.createdAt === 'number' && Number.isFinite(item.createdAt)
          ? item.createdAt
          : Date.now(),
    });
  }

  return {
    valid: true,
    payload: {
      app: 'RobVox',
      schemaVersion: BACKUP_SCHEMA_VERSION,
      exportedAt:
        typeof parsed.exportedAt === 'string' ? parsed.exportedAt : new Date().toISOString(),
      preferences: safePrefs,
      books,
      glossary,
    },
  };
}
