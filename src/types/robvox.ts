import type { AppLanguagePreference } from '../utils/i18n';
import type { AppEdition } from '../utils/appEdition';

export type ThemeProfile = 'editorial' | 'audio-dark' | 'study';

export type ReaderMode = 'original' | 'reflow';

export type LibraryFilter = 'all' | 'recent' | 'reading' | 'completed' | 'favorites';

export type LibraryViewMode = 'grid' | 'list';

export type ReflowMargin = 'compact' | 'comfortable' | 'wide';

export type TtsEnginePreference = 'auto' | 'neural-offline' | 'web-speech';

export type ActiveTtsEngine = 'neural-offline' | 'web-speech';

export type SleepTimerMode = 'off' | '15' | '30' | '45' | '60' | 'end-of-page';

// Etapa 3: Language detection, 3-level Translation & Multi-language Narration
export type LanguageCode = 'pt-BR' | 'en' | 'es' | 'fr' | 'de' | 'it';

export type TranslationLevelPreference =
  | 'auto'
  | 'native'
  | 'offline-worker'
  | 'quick-online'
  | 'custom-api';

export type ActiveTranslationLevel =
  | 'native'
  | 'offline-worker'
  | 'quick-online'
  | 'custom-api';

export type TranslationViewMode = 'original' | 'translated' | 'bilingual';

export type NarrationLanguageMode = 'original' | 'dubbed-pt-br';

export type Level3ProviderType = 'libretranslate' | 'custom-json';

export interface UserPreferences {
  uiLanguage: AppLanguagePreference;
  translationTargetManuallySet?: boolean;
  appEdition: AppEdition;
  fullEditionInviteDismissed: boolean;
  theme: ThemeProfile;
  editorialSepia: boolean;
  libraryView: LibraryViewMode;
  maxPdfSizeMb: number;
  reflowFontSize: number;
  reflowLineHeight: number;
  reflowMargin: ReflowMargin;
  stripHeadersFooters: boolean;
  cleanReadingEnabled?: boolean;
  defaultReaderMode: ReaderMode;
  seededSamples: boolean;
  // Etapa 2: TTS, Background Audio & Wake Lock preferences
  ttsEnginePreference: TtsEnginePreference;
  ttsRate: number;
  ttsWebSpeechVoiceURI: string;
  ttsNeuralVoiceId: string;
  ttsScientificNormalizerEnabled?: boolean;
  ttsCitationMode?: 'omit' | 'soften' | 'keep';
  ttsNaturalPausesEnabled?: boolean;
  ttsSilentWifiSyncEnabled?: boolean;
  keepScreenAwake: boolean;
  sleepTimerMode: SleepTimerMode;
  // Etapa 3: Translation & Multi-language Narration preferences
  autoTranslateWhenOnline: boolean;
  translationTargetLang: LanguageCode;
  translationLevelPreference: TranslationLevelPreference;
  narrationLanguageMode: NarrationLanguageMode;
  quickOnlineTranslationEnabled: boolean;
  quickOnlinePrivacyAccepted: boolean;
  level3Enabled: boolean;
  level3PrivacyAccepted: boolean;
  level3ProviderType: Level3ProviderType;
  level3EndpointUrl: string;
  level3ApiKey: string;
}

export const DEFAULT_PREFERENCES: UserPreferences = {
  uiLanguage: 'auto',
  translationTargetManuallySet: false,
  appEdition: 'light',
  fullEditionInviteDismissed: false,
  theme: 'audio-dark',
  editorialSepia: false,
  libraryView: 'grid',
  maxPdfSizeMb: 50,
  reflowFontSize: 18,
  reflowLineHeight: 1.75,
  reflowMargin: 'comfortable',
  stripHeadersFooters: true,
  cleanReadingEnabled: true,
  defaultReaderMode: 'original',
  seededSamples: false,
  ttsEnginePreference: 'auto',
  ttsRate: 1,
  ttsWebSpeechVoiceURI: '',
  ttsNeuralVoiceId: 'piper-pt_BR-faber-medium',
  ttsScientificNormalizerEnabled: true,
  ttsCitationMode: 'omit',
  ttsNaturalPausesEnabled: true,
  ttsSilentWifiSyncEnabled: true,
  keepScreenAwake: true,
  sleepTimerMode: 'off',
  autoTranslateWhenOnline: true,
  translationTargetLang: 'pt-BR',
  translationLevelPreference: 'auto',
  narrationLanguageMode: 'original',
  quickOnlineTranslationEnabled: false,
  quickOnlinePrivacyAccepted: false,
  level3Enabled: false,
  level3PrivacyAccepted: false,
  level3ProviderType: 'libretranslate',
  level3EndpointUrl: '',
  level3ApiKey: '',
};

export interface BookRecord {
  id: string;
  title: string;
  originalFileName: string;
  fileSizeBytes: number;
  totalPages: number;
  currentPage: number;
  currentSentenceIndex?: number;
  progressPercent: number;
  coverDataUrl: string | null;
  folder: string;
  tags: string[];
  isFavorite: boolean;
  hasTextLayer: boolean;
  addedAt: number;
  lastReadAt: number | null;
  // Etapa 3: Hash for translation cache + local language detection & manual override
  pdfHash?: string;
  detectedLanguage?: LanguageCode;
  languageOverride?: LanguageCode | null;
}

export interface BookBlobRecord {
  id: string;
  blob: Blob;
}

export interface VoicePackRecord {
  id: string;
  name: string;
  language: string;
  quality: 'leve' | 'media' | 'alta';
  format: 'piper-web-opfs' | 'kokoro-web-cache' | 'piper-onnx-local' | 'robvox-neural-local';
  sampleRate: number;
  pitchHz: number;
  timbre: 'warm' | 'clear' | 'deep';
  sizeBytes: number;
  installedAt: number;
  modelBlob: Blob;
  configJson: string;
}

export interface TranslationCacheRecord {
  cacheKey: string;
  pdfHash: string;
  sourceLang: LanguageCode;
  targetLang: LanguageCode;
  sourceText: string;
  translatedText: string;
  engine: ActiveTranslationLevel;
  updatedAt: number;
}

export interface TranslationModelPackRecord {
  id: string;
  name: string;
  sourceLang: LanguageCode;
  targetLang: LanguageCode;
  description: string;
  sizeBytes: number;
  installedAt: number;
  modelBlob: Blob;
}

export interface GlossaryEntry {
  id: string;
  bookId: string;
  page: number;
  sourceText: string;
  translatedText: string;
  sourceLang: LanguageCode;
  targetLang: LanguageCode;
  note: string;
  createdAt: number;
}

export interface StorageSummary {
  usageBytes: number;
  quotaBytes: number;
  percentUsed: number;
  persisted: boolean;
  supported: boolean;
}

export interface PdfLinkAnnotation {
  id: string;
  rawUrl: string;
  rect: [number, number, number, number];
}
