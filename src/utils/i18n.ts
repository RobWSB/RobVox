/**
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 */

import type { LanguageCode } from '../types/robvox';

export type SupportedUiLanguage = 'pt' | 'en' | 'es' | 'fr' | 'it' | 'de';
export type AppLanguagePreference = 'auto' | SupportedUiLanguage;
export type DayPeriod = 'morning' | 'afternoon' | 'evening';

export const SUPPORTED_UI_LANGUAGES: ReadonlyArray<{
  code: SupportedUiLanguage;
  nativeLabel: string;
  htmlLang: string;
  translationTarget: LanguageCode;
}> = Object.freeze([
  { code: 'pt', nativeLabel: 'Português', htmlLang: 'pt-BR', translationTarget: 'pt-BR' },
  { code: 'en', nativeLabel: 'English', htmlLang: 'en', translationTarget: 'en' },
  { code: 'es', nativeLabel: 'Español', htmlLang: 'es', translationTarget: 'es' },
  { code: 'fr', nativeLabel: 'Français', htmlLang: 'fr', translationTarget: 'fr' },
  { code: 'it', nativeLabel: 'Italiano', htmlLang: 'it', translationTarget: 'it' },
  { code: 'de', nativeLabel: 'Deutsch', htmlLang: 'de', translationTarget: 'de' },
]);

export function normalizePrimaryLanguageCode(raw?: string | null): SupportedUiLanguage | null {
  if (!raw || typeof raw !== 'string') return null;
  const primary = raw.trim().toLowerCase().split(/[-_]/)[0];
  if (
    primary === 'pt' ||
    primary === 'en' ||
    primary === 'es' ||
    primary === 'fr' ||
    primary === 'it' ||
    primary === 'de'
  ) {
    return primary;
  }
  return null;
}

/**
 * Detects the best supported UI language from device preferences (`navigator.languages` / `navigator.language`).
 * Falls back to English ('en') if the device language is not among the 6 natively supported languages.
 */
export function detectDeviceUiLanguage(
  languages?: readonly string[] | null,
  fallbackLanguage?: string | null
): SupportedUiLanguage {
  if (Array.isArray(languages)) {
    for (const candidate of languages) {
      const matched = normalizePrimaryLanguageCode(candidate);
      if (matched) return matched;
    }
  }
  const fallbackMatched = normalizePrimaryLanguageCode(fallbackLanguage);
  if (fallbackMatched) return fallbackMatched;
  return 'en';
}

export function resolveEffectiveUiLanguage(
  preference: AppLanguagePreference | undefined,
  detectedDeviceLang: SupportedUiLanguage
): SupportedUiLanguage {
  if (!preference || preference === 'auto') {
    return detectedDeviceLang;
  }
  return normalizePrimaryLanguageCode(preference) ?? detectedDeviceLang;
}

export function getHtmlLangForUiLanguage(lang: SupportedUiLanguage): string {
  return SUPPORTED_UI_LANGUAGES.find((item) => item.code === lang)?.htmlLang ?? 'en';
}

export function uiLanguageToTranslationTarget(lang: SupportedUiLanguage): LanguageCode {
  return SUPPORTED_UI_LANGUAGES.find((item) => item.code === lang)?.translationTarget ?? 'en';
}

/**
 * 05:00 - 11:59 -> morning
 * 12:00 - 17:59 -> afternoon
 * 18:00 - 04:59 -> evening
 */
export function getDayPeriodForHour(hour: number): DayPeriod {
  const normalized = ((Math.floor(hour) % 24) + 24) % 24;
  if (normalized >= 5 && normalized <= 11) return 'morning';
  if (normalized >= 12 && normalized <= 17) return 'afternoon';
  return 'evening';
}

export function formatI18nTemplate(
  template: string,
  params?: Record<string, string | number>
): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, key: string) =>
    key in params ? String(params[key]) : `{${key}}`
  );
}

export interface TranslationDictionary {
  // Splash
  splashWelcome: string;
  splashMorning: string;
  splashAfternoon: string;
  splashEvening: string;
  splashSkipHint: string;

  // Navigation
  navShelf: string;
  navReader: string;
  navSettings: string;
  navAddPdf: string;
  navVisualStyle: string;
  navHelp: string;

  // Estante / Library
  shelfTitle: string;
  shelfSubtitleEmpty: string;
  shelfBookCountOne: string;
  shelfBookCountMany: string;
  shelfSearchPlaceholder: string;
  shelfSearchClear: string;
  shelfViewGrid: string;
  shelfViewList: string;
  shelfViewModeAria: string;
  shelfFilterAll: string;
  shelfFilterRecent: string;
  shelfFilterReading: string;
  shelfFilterCompleted: string;
  shelfClearFilters: string;
  shelfLoading: string;
  shelfEmptyTitle: string;
  shelfEmptyDesc: string;
  shelfEmptyCta: string;
  shelfImporting: string;
  shelfEmptyDragHint: string;
  shelfNoMatchTitle: string;
  shelfNoMatchDesc: string;
  shelfContinueLabel: string;
  shelfPageOf: string;
  shelfCompletedPct: string;
  shelfListenNow: string;
  shelfPageShortOne: string;
  shelfPageShortMany: string;
  shelfImagePdfBadge: string;
  shelfDropTitle: string;
  shelfDropDesc: string;
  shelfOfflineBanner: string;

  // Card action menu & modals
  cardMenuSubtitle: string;
  cardActionRename: string;
  cardActionEdit: string;
  cardActionDelete: string;
  commonCancel: string;
  commonSave: string;
  commonClose: string;
  commonConfirm: string;
  commonUnderstood: string;
  renameModalTitle: string;
  renameModalSubtitle: string;
  renameInputLabel: string;
  renameSaveBtn: string;
  editModalTitle: string;
  editModalSubtitle: string;
  editNameLabel: string;
  editFavoriteTitle: string;
  editFavoriteDesc: string;
  editFavoriteActive: string;
  editFavoriteMark: string;
  editProgressLabel: string;
  editLangSizeLabel: string;
  deleteModalTitle: string;
  deleteConfirmQuestion: string;
  deleteConfirmSubtext: string;
  deleteConfirmSubmit: string;

  // Themes
  themeSheetTitle: string;
  themeSheetSubtitle: string;
  themeEditorial: string;
  themeEditorialDesc: string;
  themeAudioDark: string;
  themeAudioDarkDesc: string;
  themeStudy: string;
  themeStudyDesc: string;
  themeSepia: string;
  themeActive: string;
  themeOff: string;

  // Install & Plan limits
  installBannerTitle: string;
  installBannerDesc: string;
  installBtn: string;
  installBtnOpening: string;
  installLater: string;
  installInDevice: string;
  installGuideTitleIos: string;
  installGuideTitleBrowser: string;
  installGuideSubtitle: string;
  installGuideBannerDesc: string;
  installGuideIosStep1: string;
  installGuideIosStep2: string;
  installGuideBrowserStep1: string;
  installGuideBrowserStep2: string;
  installGuideFooter: string;
  installGateTitle: string;
  installGateHeadline: string;
  installGateBody: string;
  installGateContinue: string;
  plusBadgeSoon: string;
  plusLimitHeadline: string;
  plusLimitBody: string;
  plusBenefit1Title: string;
  plusBenefit1Desc: string;
  plusBenefit2Title: string;
  plusBenefit2Desc: string;
  plusBenefit3Title: string;
  plusBenefit3Desc: string;
  plusContinueBtn: string;
  usageRemainingOne: string;
  usageRemainingMany: string;
  usageFilesCount: string;

  // Reader & PDF Annotations
  readerBackToShelf: string;
  readerModePdf: string;
  readerModeReading: string;
  readerModePdfShort: string;
  readerModeReadingShort: string;
  readerTranslate: string;
  readerNotes: string;
  readerPages: string;
  readerAppearance: string;
  readerPreparing: string;
  readerLoadingPage: string;
  readerSelectionCopy: string;
  readerSelectionHighlight: string;
  readerSelectionNote: string;
  readerToastCopied: string;
  readerToastHighlighted: string;
  readerToastNoteSaved: string;
  readerToastHighlightRemoved: string;
  readerNoteModalTitleNew: string;
  readerNoteModalTitleEdit: string;
  readerNotePlaceholder: string;
  readerNoteSave: string;
  readerHighlightViewTitle: string;
  readerHighlightEditNote: string;
  readerHighlightAddNote: string;
  readerHighlightCopyExcerpt: string;
  readerHighlightRemove: string;
  readerHighlightNoNote: string;
  readerNotesPanelTitle: string;
  readerNotesPanelSubtitle: string;
  readerNotesEmptyTitle: string;
  readerNotesEmptyDesc: string;
  readerNotesPageBadge: string;

  // Settings
  settingsTitle: string;
  settingsSubtitle: string;
  settingsTabGeneral: string;
  settingsTabTranslation: string;
  settingsTabData: string;
  settingsTabAbout: string;
  settingsLanguageTitle: string;
  settingsLanguageDesc: string;
  settingsLanguageAuto: string;
  settingsReadingStyle: string;
  settingsScreenSection: string;
  settingsKeepAwakeTitle: string;
  settingsKeepAwakeDesc: string;
  settingsKeepAwakeOn: string;
  settingsKeepAwakeOff: string;
  settingsInstallTitle: string;
  settingsInstallDesc: string;
  settingsTutorialTitle: string;
  settingsTutorialDesc: string;
  settingsTutorialBtn: string;
  settingsShortcutsTitle: string;
  settingsPermissionsTitle: string;
  settingsPermissionsDesc: string;
  settingsStorageStatusLabel: string;
  settingsStorageProtected: string;
  settingsStorageStandard: string;
  settingsStorageRequestBtn: string;
  settingsConsentDateLabel: string;
  settingsConsentNotRecorded: string;
  settingsReadTermsBtn: string;
  settingsReadPrivacyBtn: string;
  settingsVoicesTitle: string;
  settingsManagePacks: string;
  settingsDeviceStorageTitle: string;
  settingsRefreshBtn: string;
  settingsStorageUsedLabel: string;
  settingsStorageUnavailable: string;
  settingsStorageSummary: string;
  settingsFileProtectionLabel: string;
  settingsFileProtectionPersisted: string;
  settingsFileProtectionDefault: string;
  settingsProtectLibraryBtn: string;
  settingsBackupTitle: string;
  settingsBackupDesc: string;
  settingsSaveBackupBtn: string;
  settingsRestoreBackupBtn: string;
  settingsFreeSpaceTitle: string;
  settingsClearBtn: string;
  settingsPrivacySectionTitle: string;
  settingsMaxPdfSizeLabel: string;

  // About (preserving brand RobVox & author Robert Wagner Santos Barbosa)
  aboutCardTitle: string;
  aboutTagline: string;
  aboutFieldApp: string;
  aboutFieldOwner: string;
  aboutFieldProducedIn: string;
  aboutProducedDate: string;
  aboutFieldNote: string;
  aboutAuthorshipNote: string;
  aboutFooterSignature: string;
  aboutPrinciple1Title: string;
  aboutPrinciple1Desc: string;
  aboutPrinciple2Title: string;
  aboutPrinciple2Desc: string;
  aboutPrinciple3Title: string;
  aboutPrinciple3Desc: string;

  // Permissions & Consent Modal
  consentTitle: string;
  consentInstallTitle: string;
  consentSubtitle: string;
  consentInstallSubtitle: string;
  consentPerm1Title: string;
  consentPerm1Desc: string;
  consentPerm2Title: string;
  consentPerm2Desc: string;
  consentPerm3Title: string;
  consentPerm3Desc: string;
  consentPerm4Title: string;
  consentPerm4Desc: string;
  consentCheckboxBefore: string;
  consentCheckboxTerms: string;
  consentCheckboxAnd: string;
  consentCheckboxPrivacy: string;
  consentCheckboxAfter: string;
  consentBtnContinue: string;
  consentBtnInstall: string;
  consentBtnProcessing: string;

  // Legal Modal
  legalTermsTitle: string;
  legalPrivacyTitle: string;
  legalUpdatedLabel: string;

  // Tutorial (5 steps)
  tutorialTitle: string;
  tutorialSkip: string;
  tutorialPrev: string;
  tutorialNext: string;
  tutorialFinish: string;
  tutorialStepCounter: string;
  tutorialStep1Title: string;
  tutorialStep1Desc: string;
  tutorialStep1Tip: string;
  tutorialStep2Title: string;
  tutorialStep2Desc: string;
  tutorialStep2Tip: string;
  tutorialStep3Title: string;
  tutorialStep3Desc: string;
  tutorialStep3Tip: string;
  tutorialStep4Title: string;
  tutorialStep4Desc: string;
  tutorialStep4Tip: string;
  tutorialStep5Title: string;
  tutorialStep5Desc: string;
  tutorialStep5Tip: string;

  // Language names
  langPt: string;
  langEn: string;
  langEs: string;
  langFr: string;
  langDe: string;
  langIt: string;

  // Permission #5 (Camera On-Demand) & Settings Privacy
  consentPerm5Title: string;
  consentPerm5Desc: string;
  settingsCameraPermissionLabel: string;
  settingsCameraPermissionValue: string;

  // Tutorial Step 6 (Camera Reading without saving)
  tutorialStep6Title: string;
  tutorialStep6Desc: string;
  tutorialStep6Tip: string;

  // Instant Camera Reading (Volatile & Zero-Save)
  cameraReadBtn: string;
  cameraConsentTitle: string;
  cameraConsentBody: string;
  cameraConsentAllow: string;
  cameraConsentNotNow: string;
  cameraVolatileBadge: string;
  cameraGuideHint: string;
  cameraCaptureBtn: string;
  cameraStarting: string;
  cameraReadingImage: string;
  cameraErrorTitle: string;
  cameraErrorDenied: string;
  cameraErrorRetry: string;
  cameraNoTextTitle: string;
  cameraNoTextDesc: string;
  cameraRetakeBtn: string;
  cameraNewPhotoBtn: string;
  cameraModeOriginal: string;
  cameraModeTranslated: string;
  cameraTranslatingNotice: string;
  cameraTranslateNeedsEngine: string;
  cameraEnableQuickTranslate: string;
  cameraPlay: string;
  cameraPause: string;
  cameraSentenceCounter: string;

  // Audio Narration Settings & Sleep Timer (Default Off)
  audioSettingsTitle: string;
  sleepTimerTitle: string;
  sleepTimerDesc: string;
  sleepTimerOff: string;
  sleepTimer15: string;
  sleepTimer30: string;
  sleepTimer45: string;
  sleepTimer60: string;
  sleepTimerEndOfPage: string;
  sleepTimerEndOfPageShort: string;
  sleepTimerActivePrefix: string;
  sleepTimerStatusOff: string;
  playerVoiceAndSleep: string;
  playerAudioSheetTitle: string;
  playerSpeechSpeed: string;
  playerNarrationLang: string;
  playerListening: string;
  playerPaused: string;

  // Offline Voice Center & Theme Switcher labels
  voiceCenterSubtitle: string;
  voiceActivePrefix: string;
  voiceDeviceTitle: string;
  voiceDeviceBadge: string;
  voiceDeviceDesc: string;
  voiceTestBtn: string;
  voiceTestingBtn: string;
  voiceActiveBtn: string;
  voiceUseBtn: string;
  voiceDownloadBtn: string;
  voiceRemoveBtn: string;
  voicePiperTitle: string;
  voicePiperBadge: string;
  voicePiperDesc: string;
  voicePlusTitle: string;
  voicePlusBadge: string;
  voicePlusDesc: string;
  themeSepiaDesc: string;
  themeSepiaUseBtn: string;

  // Lightweight Basic / Full Edition & User-Authorized Updates
  updateBannerTitle: string;
  updateBannerSubtitle: string;
  updateApplyNowBtn: string;
  updateApplyingBtn: string;
  updateKeepCurrentBtn: string;
  editionSectionTitle: string;
  editionCurrentLabel: string;
  editionBasicLabel: string;
  editionFullLabel: string;
  editionVersionLabel: string;
  editionInviteTitle: string;
  editionInviteBody: string;
  editionUpgradeBtn: string;
  editionKeepBasicBtn: string;
  editionUpgradedToast: string;
  editionCheckUpdatesBtn: string;
  editionCheckingUpdatesBtn: string;
  editionUpToDateMsg: string;
  editionUpdateReadyMsg: string;
  editionUpdateOfflineMsg: string;
  moduleGateCameraTitle: string;
  moduleGateCameraDesc: string;
  moduleGateVoiceTitle: string;
  moduleGateVoiceDesc: string;
  moduleGateTranslationTitle: string;
  moduleGateTranslationDesc: string;
  moduleGateReassurance: string;
  moduleGateConfirmActivate: string;
  moduleGateConfirmDownload: string;
  moduleGateNotNowBtn: string;

  // Official RobVox Plus Commercial Lock & 3-Plan System
  plusLockedBadge: string;
  plusLockedBtn: string;
  plusSubscriptionPreparing: string;
  plusBackBtn: string;
  plusSettingsCardTitle: string;
  plusSettingsCardDesc: string;
  plusSettingsCardBtn: string;
  commonBack: string;
  voicePreviewBtn: string;
  voiceTechDetailsBtn: string;
  planBasicOrPlusBadge: string;
  planUnlockBasicBtn: string;
  planCompareShortBtn: string;
  planPlusActiveSummary: string;
  basicSlotsCount: string;
  basicQuotaOffline: string;
  basicQuotaCamera: string;
  basicQuotaTranslation: string;
  basicDeleteSlotSwapWarning: string;
  batteryTipTitle: string;
  batteryTipDesc: string;
  autoTranslateOnlineTitle: string;
  autoTranslateOnlineDesc: string;
  settingsSupportTitle: string;
  settingsSupportReportTitle: string;
  settingsSupportReportDesc: string;
  settingsSupportReportBtn: string;

  // 3-Plan Comparison Modal
  plansModalTitle: string;
  plansModalSubtitle: string;
  plansHeroHeading: string;
  plansHeroSubheading: string;
  planFreeName: string;
  planFreeTagline: string;
  planFreeFeat1: string;
  planFreeFeat2: string;
  planFreeFeat3: string;
  planBasicName: string;
  planBasicTagline: string;
  planBasicFeat1: string;
  planBasicFeat2: string;
  planBasicFeat3: string;
  planBasicFeat4: string;
  planBasicFeat5: string;
  planPlusName: string;
  planPlusTagline: string;
  planPlusFeat1: string;
  planPlusFeat2: string;
  planPlusFeat3: string;
  planPlusFeat4: string;
  planCurrentBadge: string;
  planUnlocksHere: string;
  planCompleteBadge: string;
  plansComingSoonCta: string;

  // Support Report Modal
  supportModalTitle: string;
  supportModalSubtitle: string;
  supportCategoryLabel: string;
  supportCatAudio: string;
  supportCatVoice: string;
  supportCatReading: string;
  supportCatTranslation: string;
  supportCatCamera: string;
  supportCatOther: string;
  supportDescriptionLabel: string;
  supportDescriptionPlaceholder: string;
  supportScreenshotTitle: string;
  supportScreenshotRemove: string;
  supportScreenshotToggle: string;
  supportPrivacyNotice: string;
  supportChannelPreparing: string;
  supportSending: string;
  supportSendBtn: string;
}

const PT: TranslationDictionary = {
  splashWelcome: 'Seja bem-vindo',
  splashMorning: 'Bom dia',
  splashAfternoon: 'Boa tarde',
  splashEvening: 'Boa noite',
  splashSkipHint: 'Toque para continuar',

  navShelf: 'Estante',
  navReader: 'Leitor',
  navSettings: 'Ajustes',
  navAddPdf: 'Adicionar PDF',
  navVisualStyle: 'Estilo visual',
  navHelp: 'Como usar o RobVox',

  shelfTitle: 'Estante',
  shelfSubtitleEmpty: 'Seus PDFs salvos com privacidade direto no aparelho.',
  shelfBookCountOne: '1 livro na sua estante',
  shelfBookCountMany: '{count} livros na sua estante',
  shelfSearchPlaceholder: 'Buscar na estante...',
  shelfSearchClear: 'Limpar busca',
  shelfViewGrid: 'Grade',
  shelfViewList: 'Lista',
  shelfViewModeAria: 'Alternar visualização entre Grade e Lista',
  shelfFilterAll: 'Todos',
  shelfFilterRecent: 'Recentes',
  shelfFilterReading: 'Em leitura',
  shelfFilterCompleted: 'Concluídos',
  shelfClearFilters: 'Limpar filtros',
  shelfLoading: 'Preparando sua biblioteca local no aparelho...',
  shelfEmptyTitle: 'Sua biblioteca pessoal começa aqui',
  shelfEmptyDesc: 'Leia, ouça em segundo plano ou traduza seus PDFs diretamente no seu aparelho, com total privacidade.',
  shelfEmptyCta: 'Importar primeiro PDF',
  shelfImporting: 'Adicionando PDF...',
  shelfEmptyDragHint: 'Você também pode arrastar e soltar PDFs em qualquer lugar desta tela.',
  shelfNoMatchTitle: 'Nenhum livro encontrado com os filtros atuais',
  shelfNoMatchDesc: 'Tente buscar por outro termo ou limpe os filtros selecionados.',
  shelfContinueLabel: 'Continuar de onde parou',
  shelfPageOf: 'Página {page} de {total}',
  shelfCompletedPct: '{pct}% concluído',
  shelfListenNow: 'Ouvir agora',
  shelfPageShortOne: 'pág.',
  shelfPageShortMany: 'págs.',
  shelfImagePdfBadge: 'PDF em imagem',
  shelfDropTitle: 'Solte seus PDFs aqui',
  shelfDropDesc: 'Seus documentos serão adicionados diretamente à estante do seu aparelho.',
  shelfOfflineBanner: 'Sem conexão — usando arquivos do aparelho',

  cardMenuSubtitle: 'Escolha uma ação para este PDF',
  cardActionRename: 'Renomear',
  cardActionEdit: 'Editar',
  cardActionDelete: 'Excluir',
  commonCancel: 'Cancelar',
  commonSave: 'Salvar',
  commonClose: 'Fechar',
  commonConfirm: 'Confirmar',
  commonUnderstood: 'Entendi',
  renameModalTitle: 'Renomear livro',
  renameModalSubtitle: 'Altere o nome exibido na sua estante',
  renameInputLabel: 'Novo nome',
  renameSaveBtn: 'Salvar nome',
  editModalTitle: 'Editar livro',
  editModalSubtitle: 'Atualize o nome e os detalhes deste documento na sua estante',
  editNameLabel: 'Nome do livro',
  editFavoriteTitle: 'Destacar como favorito',
  editFavoriteDesc: 'Exibe a estrela de destaque neste cartão da estante.',
  editFavoriteActive: 'Favorito',
  editFavoriteMark: 'Marcar',
  editProgressLabel: 'Progresso',
  editLangSizeLabel: 'Idioma e tamanho',
  deleteModalTitle: 'Excluir PDF',
  deleteConfirmQuestion: 'Tem certeza que deseja excluir este PDF do aparelho?',
  deleteConfirmSubtext: '{title} ({size}) e seu progresso de leitura serão removidos permanentemente.',
  deleteConfirmSubmit: 'Excluir',

  themeSheetTitle: 'Estilo visual',
  themeSheetSubtitle: 'Escolha o visual mais confortável para ler ou ouvir',
  themeEditorial: 'Editorial',
  themeEditorialDesc: 'Papel quente confortável',
  themeAudioDark: 'Áudio Noturno',
  themeAudioDarkDesc: 'Escuro suave para ouvir',
  themeStudy: 'Estudo Nítido',
  themeStudyDesc: 'Caderno claro de alto contraste',
  themeSepia: 'Papel Sépia',
  themeActive: 'Ativo',
  themeOff: 'Desligado',

  installBannerTitle: 'Instale o RobVox',
  installBannerDesc: 'Acesse seus livros direto da tela inicial, mesmo sem internet.',
  installBtn: 'Instalar aplicativo',
  installBtnOpening: 'Abrindo...',
  installLater: 'Agora não',
  installInDevice: 'Instalar no aparelho',
  installGuideTitleIos: 'Instalar no iPhone ou iPad',
  installGuideTitleBrowser: 'Instalar o RobVox no aparelho',
  installGuideSubtitle: 'Acesso rápido direto da tela inicial, mesmo sem internet',
  installGuideBannerDesc: 'Abre em tela cheia com seus livros e áudios sempre à mão.',
  installGuideIosStep1: 'Toque no ícone Compartilhar na barra do Safari.',
  installGuideIosStep2: 'Escolha "Adicionar à Tela de Início".',
  installGuideBrowserStep1: 'Toque no menu do navegador (⋮) no canto da tela.',
  installGuideBrowserStep2: 'Escolha "Instalar aplicativo" ou "Adicionar à tela inicial".',
  installGuideFooter: 'Depois de instalado, o ícone oficial do RobVox fica na sua tela inicial e seus arquivos continuam disponíveis mesmo sem conexão.',
  installGateTitle: 'Instalar o RobVox',
  installGateHeadline: 'Instale o RobVox para liberar mais 5 arquivos',
  installGateBody: 'Você já testou o RobVox com seu primeiro arquivo pelo navegador. Instale o aplicativo gratuitamente no seu aparelho para desbloquear mais 5 arquivos em PDF e usar mesmo sem internet.',
  installGateContinue: 'Continuar lendo meu arquivo atual',
  plusBadgeSoon: 'RobVox Plus • Em breve',
  plusLimitHeadline: 'Recursos exclusivos do RobVox Plus',
  plusLimitBody: 'A assinatura RobVox Plus está em preparação para liberar PDFs ilimitados, vozes neurais expressivas offline e futuros recursos avançados.',
  plusBenefit1Title: 'PDFs ilimitados na Estante',
  plusBenefit1Desc: 'Importe quantos livros, apostilas e documentos quiser sem limite.',
  plusBenefit2Title: 'Vozes neurais expressivas (Dora e Alex) 100% offline',
  plusBenefit2Desc: 'Narração envolvente e natural com Dora e Alex mesmo sem internet.',
  plusBenefit3Title: 'Acesso prioritário a futuros recursos avançados',
  plusBenefit3Desc: 'Receba primeiro as próximas evoluções de leitura, áudio e tradução.',
  plusContinueBtn: 'Continuar com meus arquivos atuais',
  usageRemainingOne: '1 restante',
  usageRemainingMany: '{count} restantes',
  usageFilesCount: '{used} de {limit} arquivos gratuitos usados',

  readerBackToShelf: 'Voltar à Estante',
  readerModePdf: 'PDF Original',
  readerModeReading: 'Modo Leitura',
  readerModePdfShort: 'PDF',
  readerModeReadingShort: 'Leitura',
  readerTranslate: 'Traduzir',
  readerNotes: 'Notas',
  readerPages: 'Páginas',
  readerAppearance: 'Aparência',
  readerPreparing: 'Preparando sua leitura...',
  readerLoadingPage: 'Carregando página {page}...',
  readerSelectionCopy: 'Copiar',
  readerSelectionHighlight: 'Grifar',
  readerSelectionNote: 'Nota',
  readerToastCopied: 'Texto copiado',
  readerToastHighlighted: 'Trecho grifado na página',
  readerToastNoteSaved: 'Nota salva no documento',
  readerToastHighlightRemoved: 'Marcação removida',
  readerNoteModalTitleNew: 'Adicionar nota ao trecho',
  readerNoteModalTitleEdit: 'Editar nota',
  readerNotePlaceholder: 'Escreva sua observação ou resumo sobre este trecho...',
  readerNoteSave: 'Salvar nota',
  readerHighlightViewTitle: 'Marcação no documento',
  readerHighlightEditNote: 'Editar nota',
  readerHighlightAddNote: 'Adicionar nota',
  readerHighlightCopyExcerpt: 'Copiar trecho',
  readerHighlightRemove: 'Remover marcação',
  readerHighlightNoNote: 'Nenhuma nota adicionada a este grifo ainda.',
  readerNotesPanelTitle: 'Grifos e Notas',
  readerNotesPanelSubtitle: 'Toque em qualquer item para ir direto à página marcada',
  readerNotesEmptyTitle: 'Nenhum grifo ou nota neste PDF',
  readerNotesEmptyDesc: 'No Modo PDF, selecione qualquer trecho do texto para copiar, grifar em amarelo claro ou salvar uma nota.',
  readerNotesPageBadge: 'Página {page}',

  settingsTitle: 'Ajustes',
  settingsSubtitle: 'Idioma, aparência, vozes offline, permissões e dados no aparelho',
  settingsTabGeneral: 'Aparência',
  settingsTabTranslation: 'Tradução',
  settingsTabData: 'Dados',
  settingsTabAbout: 'Sobre',
  settingsLanguageTitle: 'Idioma',
  settingsLanguageDesc: 'Detectado automaticamente pelo aparelho ou escolhido manualmente.',
  settingsLanguageAuto: 'Automático (idioma do aparelho)',
  settingsReadingStyle: 'Estilo de leitura',
  settingsScreenSection: 'Tela, bateria e aplicativo',
  settingsKeepAwakeTitle: 'Manter tela acesa durante a leitura',
  settingsKeepAwakeDesc: 'Desative para bloquear a tela e economizar bateria ouvindo pelos fones ou controles de mídia.',
  settingsKeepAwakeOn: 'Tela acesa',
  settingsKeepAwakeOff: 'Bloquear livre',
  settingsInstallTitle: 'Instalar no aparelho',
  settingsInstallDesc: 'Acesse seus livros direto da tela inicial em tela cheia, mesmo sem internet.',
  settingsTutorialTitle: 'Guia rápido de uso',
  settingsTutorialDesc: 'Reveja o passo a passo de troca de páginas, grifos, narração e tradução.',
  settingsTutorialBtn: 'Ver tutorial de uso',
  settingsShortcutsTitle: 'Atalhos de teclado',
  settingsPermissionsTitle: 'Permissões e Privacidade',
  settingsPermissionsDesc: 'Controle a proteção do cofre interno e consulte os documentos legais do RobVox.',
  settingsStorageStatusLabel: 'Armazenamento Interno Protegido',
  settingsStorageProtected: 'Ativo e protegido',
  settingsStorageStandard: 'Ativo (proteção padrão)',
  settingsStorageRequestBtn: 'Solicitar proteção',
  settingsConsentDateLabel: 'Termos confirmados em',
  settingsConsentNotRecorded: 'Aguardando confirmação',
  settingsReadTermsBtn: 'Termos de Uso',
  settingsReadPrivacyBtn: 'Política de Privacidade',
  settingsVoicesTitle: 'Vozes e Pacotes Offline',
  settingsManagePacks: 'Gerenciar pacotes',
  settingsDeviceStorageTitle: 'Armazenamento no aparelho',
  settingsRefreshBtn: 'Atualizar',
  settingsStorageUsedLabel: '{used} usados',
  settingsStorageUnavailable: 'Indisponível',
  settingsStorageSummary: '{books} livros · {voices} vozes · {translations} traduções · limite: {quota}',
  settingsFileProtectionLabel: 'Proteção dos arquivos:',
  settingsFileProtectionPersisted: 'Protegido contra limpeza automática',
  settingsFileProtectionDefault: 'Padrão do aparelho',
  settingsProtectLibraryBtn: 'Proteger biblioteca',
  settingsBackupTitle: 'Cópia de segurança (Progresso, Favoritos e Glossário)',
  settingsBackupDesc: 'Salve apenas seu progresso de leitura, favoritos, glossário e preferências para restaurar quando trocar de aparelho. Nenhum arquivo PDF sai do dispositivo.',
  settingsSaveBackupBtn: 'Salvar cópia de segurança',
  settingsRestoreBackupBtn: 'Restaurar cópia',
  settingsFreeSpaceTitle: 'Liberar espaço',
  settingsClearBtn: 'Limpar',
  settingsPrivacySectionTitle: 'Privacidade e segurança',
  settingsMaxPdfSizeLabel: 'Tamanho máximo por PDF importado',

  aboutCardTitle: 'Sobre o RobVox',
  aboutTagline: 'Leitura confortável, narração em segundo plano e tradução de PDFs — 100% protegido no seu dispositivo.',
  aboutFieldApp: 'Aplicativo',
  aboutFieldOwner: 'Programador e Proprietário',
  aboutFieldProducedIn: 'Produzido em',
  aboutProducedDate: 'Dezembro de 2026',
  aboutFieldNote: 'Nota de Autoria',
  aboutAuthorshipNote: 'Aplicativo idealizado, programado e de propriedade exclusiva de Robert Wagner Santos Barbosa. © 2026 Todos os direitos reservados.',
  aboutFooterSignature: 'RobVox • Desenvolvido por Robert Wagner Santos Barbosa • © 2026',
  aboutPrinciple1Title: 'Privacidade local',
  aboutPrinciple1Desc: 'Seus arquivos, grifos, notas e progresso ficam protegidos diretamente no seu aparelho.',
  aboutPrinciple2Title: 'Leitura e áudio',
  aboutPrinciple2Desc: 'Acompanhe frase por frase com destaque sincronizado e vozes naturais.',
  aboutPrinciple3Title: 'Tradução flexível',
  aboutPrinciple3Desc: 'Use tradução integrada, pacotes offline baixados uma vez ou tradução rápida.',

  consentTitle: 'Permissões e Termos do RobVox',
  consentInstallTitle: 'Confirmar permissões para instalar',
  consentSubtitle: 'Antes de começar, confira com transparência o que o RobVox utiliza para proteger sua biblioteca no aparelho.',
  consentInstallSubtitle: 'Confirme as permissões abaixo para instalar o RobVox na tela inicial e proteger seus arquivos offline.',
  consentPerm1Title: 'Instalação no aparelho',
  consentPerm1Desc: 'Adiciona o RobVox à tela inicial para abertura em tela cheia e uso offline.',
  consentPerm2Title: 'Armazenamento interno protegido',
  consentPerm2Desc: 'Reserva um espaço privado e criptografado para PDFs, grifos, notas e vozes offline. O RobVox nunca acessa pastas pessoais — lê apenas arquivos escolhidos manualmente por você.',
  consentPerm3Title: 'Áudio e reprodução em segundo plano',
  consentPerm3Desc: 'Permite narrar textos, controlar o áudio pela tela de bloqueio e baixar pacotes de voz sob demanda.',
  consentPerm4Title: 'Detecção de idioma do dispositivo',
  consentPerm4Desc: 'Uso exclusivamente local para ajustar automaticamente o idioma da interface.',
  consentCheckboxBefore: 'Li e concordo com as permissões do aplicativo, os ',
  consentCheckboxTerms: 'Termos de Uso',
  consentCheckboxAnd: ' e a ',
  consentCheckboxPrivacy: 'Política de Privacidade',
  consentCheckboxAfter: ' do RobVox.',
  consentBtnContinue: 'Confirmar e continuar',
  consentBtnInstall: 'Permitir e instalar',
  consentBtnProcessing: 'Confirmando...',

  legalTermsTitle: 'Termos de Uso',
  legalPrivacyTitle: 'Política de Privacidade',
  legalUpdatedLabel: 'Versão 1.0 • Dezembro de 2026',

  tutorialTitle: 'Como usar o RobVox',
  tutorialSkip: 'Pular',
  tutorialPrev: 'Voltar',
  tutorialNext: 'Próximo',
  tutorialFinish: 'Começar a ler',
  tutorialStepCounter: 'Passo {step} de {total}',
  tutorialStep1Title: 'Sua Estante',
  tutorialStep1Desc: 'Toque no botão + para adicionar seus arquivos em PDF, use a busca no topo para encontrar qualquer livro e continue exatamente da página onde parou.',
  tutorialStep1Tip: 'Segure qualquer cartão de livro (ou clique com o botão direito no computador) para renomear, editar ou excluir.',
  tutorialStep2Title: 'Páginas, Grifos e Notas',
  tutorialStep2Desc: 'No Modo Leitura, deslize para virar as páginas como em um livro. No Modo PDF, selecione qualquer trecho do texto para copiar, grifar em amarelo claro ou salvar uma nota clicável.',
  tutorialStep2Tip: 'Toque no ícone Notas na barra superior do Modo PDF para rever todas as suas marcações e pular direto para a página.',
  tutorialStep3Title: 'Narração e Modo Dublado',
  tutorialStep3Desc: 'Aperte Play na barra inferior para ouvir o livro frase por frase — inclusive em segundo plano. Para livros em outro idioma, ative a tradução ou o Modo Dublado.',
  tutorialStep3Tip: 'No Modo Leitura, basta tocar em qualquer frase para começar a ouvir dali.',
  tutorialStep4Title: 'Seu Estilo e Idioma',
  tutorialStep4Desc: 'Alterne entre Editorial, Áudio Noturno e Estudo Nítido ou mude o idioma do aplicativo quando quiser em Ajustes.',
  tutorialStep4Tip: 'Cada perfil foi pensado para oferecer conforto visual de dia ou à noite.',
  tutorialStep5Title: 'Uso Offline e Privacidade',
  tutorialStep5Desc: 'Seus livros, grifos e notas ficam protegidos no cofre interno do aparelho para uso sem internet. Instale o RobVox para liberar mais 5 arquivos gratuitos.',
  tutorialStep5Tip: 'Você pode rever este guia sempre que quiser tocando no botão ? ou em Ajustes.',

  langPt: 'Português',
  langEn: 'Inglês',
  langEs: 'Espanhol',
  langFr: 'Francês',
  langDe: 'Alemão',
  langIt: 'Italiano',

  consentPerm5Title: 'Câmera (opcional e sob demanda)',
  consentPerm5Desc:
    'Não é ativada na instalação. Só será solicitada no primeiro uso da leitura rápida por foto, sem salvar imagens, transcrições ou traduções.',
  settingsCameraPermissionLabel: 'Câmera (leitura rápida)',
  settingsCameraPermissionValue: 'Sob demanda • Sem salvamento',

  tutorialStep6Title: 'Leitura Instantânea por Câmera',
  tutorialStep6Desc:
    'Aponte a câmera para qualquer folha ou página impressa para ouvir na hora, no idioma original ou traduzido. Tudo fica apenas na memória temporária.',
  tutorialStep6Tip: 'Nenhuma foto, transcrição ou tradução é salva e não consome seu limite de PDFs.',

  cameraReadBtn: 'Ler com câmera',
  cameraConsentTitle: 'Permitir acesso à câmera',
  cameraConsentBody:
    'O RobVox precisa acessar a câmera apenas para ler o texto da foto e narrar para você. Nenhuma foto, transcrição ou tradução é salva no aparelho.',
  cameraConsentAllow: 'Permitir câmera',
  cameraConsentNotNow: 'Agora não',
  cameraVolatileBadge: 'Leitura temporária • Nada será salvo',
  cameraGuideHint: 'Enquadre o texto dentro da moldura',
  cameraCaptureBtn: 'Capturar e ler',
  cameraStarting: 'Abrindo câmera...',
  cameraReadingImage: 'Lendo texto da imagem...',
  cameraErrorTitle: 'Não foi possível abrir a câmera',
  cameraErrorDenied:
    'O acesso à câmera foi negado ou não está disponível neste aparelho. Verifique as permissões do navegador e tente novamente.',
  cameraErrorRetry: 'Tentar novamente',
  cameraNoTextTitle: 'Nenhum texto legível encontrado',
  cameraNoTextDesc:
    'Aproxime um pouco mais a câmera, melhore a iluminação e mantenha a folha bem nítida.',
  cameraRetakeBtn: 'Tirar outra foto',
  cameraNewPhotoBtn: 'Nova foto',
  cameraModeOriginal: 'Original',
  cameraModeTranslated: 'Traduzido',
  cameraTranslatingNotice: 'Traduzindo texto capturado...',
  cameraTranslateNeedsEngine:
    'Para traduzir este texto, ative a tradução rápida ou baixe um pacote offline em Ajustes.',
  cameraEnableQuickTranslate: 'Ativar tradução rápida',
  cameraPlay: 'Ouvir',
  cameraPause: 'Pausar',
  cameraSentenceCounter: 'Frase {current} de {total}',

  audioSettingsTitle: 'Configurações de Narração em Áudio',
  sleepTimerTitle: 'Temporizador de Sono',
  sleepTimerDesc:
    'Desativado por padrão para leitura contínua. Quando ativado, conclui a frase atual antes de pausar suavemente.',
  sleepTimerOff: 'Desativado',
  sleepTimer15: '15 min',
  sleepTimer30: '30 min',
  sleepTimer45: '45 min',
  sleepTimer60: '60 min',
  sleepTimerEndOfPage: 'Fim da página atual',
  sleepTimerEndOfPageShort: 'Fim pág.',
  sleepTimerActivePrefix: 'Ativo',
  sleepTimerStatusOff: 'Leitura contínua (desativado)',
  playerVoiceAndSleep: 'Voz e Sono',
  playerAudioSheetTitle: 'Narração e Áudio',
  playerSpeechSpeed: 'Velocidade da fala',
  playerNarrationLang: 'Idioma da narração',
  playerListening: 'Ouvindo',
  playerPaused: 'Pausado',

  voiceCenterSubtitle:
    'Escolha entre a voz imediata do aparelho ou baixe um pacote para ouvir livros inteiros sem internet e com a tela bloqueada.',
  voiceActivePrefix: 'Ativa',
  voiceDeviceTitle: 'Voz Padrão do Aparelho',
  voiceDeviceBadge: 'Já inclusa • 0 MB • Reserva automática',
  voiceDeviceDesc:
    'Funciona imediatamente sem baixar nada e assume a narração automaticamente caso um pacote offline não esteja disponível.',
  voiceTestBtn: 'Testar voz',
  voiceTestingBtn: 'Testando...',
  voiceActiveBtn: 'Voz ativa',
  voiceUseBtn: 'Usar voz',
  voiceDownloadBtn: 'Baixar pacote',
  voiceRemoveBtn: 'Remover',
  voicePiperTitle: 'Pacote Voz Atualizada',
  voicePiperBadge: 'Narração Offline Leve • ~45 MB',
  voicePiperDesc:
    'Voz natural, leve e rápida para ouvir livros longos mesmo sem internet.',
  voicePlusTitle: 'Pacote Adicional Plus',
  voicePlusBadge: 'Vozes Expressivas Offline • ~115 MB',
  voicePlusDesc:
    'Inclui as vozes Dora e Alex para uma narração ainda mais expressiva sem internet.',
  themeSepiaDesc: 'Suaviza o brilho da tela para leituras mais longas.',
  themeSepiaUseBtn: 'Usar Sépia',

  updateBannerTitle: 'Nova atualização do RobVox disponível.',
  updateBannerSubtitle: 'Você decide quando aplicar a nova versão.',
  updateApplyNowBtn: 'Atualizar agora',
  updateApplyingBtn: 'Atualizando...',
  updateKeepCurrentBtn: 'Manter versão atual',
  editionSectionTitle: 'Versão e Atualizações',
  editionCurrentLabel: 'Instalação atual',
  editionBasicLabel: 'Instalação Leve',
  editionFullLabel: 'Instalação Completa',
  editionVersionLabel: 'Versão instalada',
  editionInviteTitle: 'Instalação Completa disponível',
  editionInviteBody:
    'Você está usando a Instalação Leve do RobVox. Deseja baixar os recursos completos (Voz Offline Atualizada, Leitura por Câmera e Tradução Avançada)?',
  editionUpgradeBtn: 'Atualizar para Instalação Completa',
  editionKeepBasicBtn: 'Continuar na Instalação Leve',
  editionUpgradedToast: 'Instalação Completa do RobVox ativada com sucesso.',
  editionCheckUpdatesBtn: 'Verificar atualizações',
  editionCheckingUpdatesBtn: 'Verificando...',
  editionUpToDateMsg: 'Você já está usando a versão mais recente do RobVox.',
  editionUpdateReadyMsg: 'Nova atualização pronta para aplicar quando você autorizar.',
  editionUpdateOfflineMsg: 'Conecte-se à internet para verificar se há uma nova atualização.',
  moduleGateCameraTitle: 'Ativar Leitura por Câmera',
  moduleGateCameraDesc:
    'Você está usando a Instalação Leve. Deseja autorizar e ativar a Leitura Instantânea por Câmera agora?',
  moduleGateVoiceTitle: 'Baixar Voz Offline Atualizada',
  moduleGateVoiceDesc:
    'Você está usando a Instalação Leve. Deseja autorizar o download do Pacote Voz Atualizada para ouvir sem internet?',
  moduleGateTranslationTitle: 'Baixar Tradução Offline',
  moduleGateTranslationDesc:
    'Você está usando a Instalação Leve. Deseja autorizar o download deste pacote de tradução offline agora?',
  moduleGateReassurance:
    'Seus livros e preferências continuam intactos e você pode remover pacotes baixados quando quiser.',
  moduleGateConfirmActivate: 'Autorizar e ativar',
  moduleGateConfirmDownload: 'Autorizar e baixar',
  moduleGateNotNowBtn: 'Continuar na Instalação Leve',

  plusLockedBadge: 'RobVox Plus',
  plusLockedBtn: 'RobVox Plus',
  plusSubscriptionPreparing: 'Em breve — Assinatura em preparação',
  plusBackBtn: 'Voltar',
  plusSettingsCardTitle: 'Planos RobVox (Free, Básico e Plus)',
  plusSettingsCardDesc:
    'Compare o Plano Free, o Plano Básico Mensal (10 vagas e voz Faber) e o RobVox Plus ilimitado com Dora e Alex.',
  plusSettingsCardBtn: 'Comparar planos',
  commonBack: 'Voltar',
  voicePreviewBtn: 'Ouvir prévia',
  voiceTechDetailsBtn: 'Ver detalhes técnicos',
  planBasicOrPlusBadge: 'Básico ou Plus',
  planUnlockBasicBtn: 'Básico / Plus',
  planCompareShortBtn: 'Ver planos',
  planPlusActiveSummary: 'PDFs, vozes, câmera, tradução e offline ilimitados',
  basicSlotsCount: '{used} de {total} vagas',
  basicQuotaOffline: 'Offline: {used}/{limit} págs',
  basicQuotaCamera: 'Fotos: {used}/{limit}',
  basicQuotaTranslation: 'Tradução: {used}/{limit} págs',
  basicDeleteSlotSwapWarning:
    'Esta vaga já usou todas as trocas deste mês. Se você excluir este arquivo agora, só poderá colocar outro no lugar na próxima renovação mensal (ou a qualquer momento no RobVox Plus).',
  batteryTipTitle: 'Áudio contínuo com tela bloqueada (Android)',
  batteryTipDesc:
    'Para evitar que o sistema interrompa a narração em segundo plano, abra as configurações do Android → Aplicativos → RobVox → Bateria e selecione "Sem restrições".',
  autoTranslateOnlineTitle: 'Tradução automática quando conectado',
  autoTranslateOnlineDesc:
    'Traduz automaticamente quando há internet e mantém a narração funcionando com as traduções salvas se a conexão cair.',
  settingsSupportTitle: 'Suporte e Ajuda',
  settingsSupportReportTitle: 'Encontrou algum problema?',
  settingsSupportReportDesc:
    'Envie um relato técnico seguro com captura opcional desta tela para ajudar a melhorar o RobVox.',
  settingsSupportReportBtn: 'Relatar problema',

  plansModalTitle: 'Planos do RobVox',
  plansModalSubtitle: 'Compare o Free, o Básico Mensal e o Plus Mensal',
  plansHeroHeading: 'Escolha o plano ideal para sua leitura',
  plansHeroSubheading:
    'Seus livros continuam protegidos no aparelho em qualquer plano. Assinaturas oficiais serão liberadas em breve.',
  planFreeName: 'Plano Free',
  planFreeTagline: 'Para experimentar o leitor',
  planFreeFeat1: '1 PDF no navegador ou até 5 PDFs no app instalado',
  planFreeFeat2: 'Degustação de narração em voz (2 páginas por PDF, online)',
  planFreeFeat3: 'Visual padrão do aplicativo',
  planBasicName: 'Plano Básico (Mensal)',
  planBasicTagline: 'Para leitura e estudo diários',
  planBasicFeat1: '10 vagas na Estante (até 2 trocas por vaga no mês)',
  planBasicFeat2: 'Todos os temas, modo Sépia, grifos amarelos e notas no PDF',
  planBasicFeat3: 'Narração contínua (Voz do Aparelho + Pacote Faber)',
  planBasicFeat4: '20 páginas narradas offline e 20 páginas traduzidas/mês',
  planBasicFeat5: '10 capturas por mês na Leitura por Câmera',
  planPlusName: 'RobVox Plus (Mensal)',
  planPlusTagline: 'Experiência completa e ilimitada',
  planPlusFeat1: 'PDFs ilimitados na Estante e sem limite de trocas',
  planPlusFeat2: 'Todas as vozes offline: Aparelho, Faber, Dora e Alex',
  planPlusFeat3: 'Tradução automática e Modo Dublado ilimitados',
  planPlusFeat4: 'Leitura por Câmera e narração 100% offline ilimitadas',
  planCurrentBadge: 'Plano atual',
  planUnlocksHere: 'Desbloqueado aqui',
  planCompleteBadge: 'Completo',
  plansComingSoonCta: 'Assinaturas em breve',

  supportModalTitle: 'Relatar problema',
  supportModalSubtitle: 'Ajude a melhorar a estabilidade do RobVox',
  supportCategoryLabel: 'Qual área apresentou problema?',
  supportCatAudio: 'Áudio e narração',
  supportCatVoice: 'Download de voz',
  supportCatReading: 'Leitura / PDF',
  supportCatTranslation: 'Tradução',
  supportCatCamera: 'Câmera',
  supportCatOther: 'Outro',
  supportDescriptionLabel: 'Descreva o que aconteceu',
  supportDescriptionPlaceholder: 'Ex.: ao tentar ouvir com a tela bloqueada, o áudio pausou...',
  supportScreenshotTitle: 'Captura automática da tela (temporária)',
  supportScreenshotRemove: 'Remover',
  supportScreenshotToggle: 'Incluir captura desta tela no relato',
  supportPrivacyNotice:
    'Privacidade garantida: nunca enviamos seus PDFs, textos, notas ou senhas. Apenas informações técnicas básicas do app e a imagem opcional acima.',
  supportChannelPreparing: 'Canal de suporte automático em preparação',
  supportSending: 'Preparando...',
  supportSendBtn: 'Enviar relato',
};

const EN: TranslationDictionary = {
  splashWelcome: 'Welcome',
  splashMorning: 'Good morning',
  splashAfternoon: 'Good afternoon',
  splashEvening: 'Good evening',
  splashSkipHint: 'Tap to continue',

  navShelf: 'Shelf',
  navReader: 'Reader',
  navSettings: 'Settings',
  navAddPdf: 'Add PDF',
  navVisualStyle: 'Visual style',
  navHelp: 'How to use RobVox',

  shelfTitle: 'Shelf',
  shelfSubtitleEmpty: 'Your PDFs stored privately right on your device.',
  shelfBookCountOne: '1 book on your shelf',
  shelfBookCountMany: '{count} books on your shelf',
  shelfSearchPlaceholder: 'Search shelf...',
  shelfSearchClear: 'Clear search',
  shelfViewGrid: 'Grid',
  shelfViewList: 'List',
  shelfViewModeAria: 'Switch shelf layout between Grid and List',
  shelfFilterAll: 'All',
  shelfFilterRecent: 'Recent',
  shelfFilterReading: 'Reading',
  shelfFilterCompleted: 'Completed',
  shelfClearFilters: 'Clear filters',
  shelfLoading: 'Preparing your local library on this device...',
  shelfEmptyTitle: 'Your personal library starts here',
  shelfEmptyDesc: 'Read, listen in the background, or translate your PDFs directly on your device with complete privacy.',
  shelfEmptyCta: 'Import first PDF',
  shelfImporting: 'Adding PDF...',
  shelfEmptyDragHint: 'You can also drag and drop PDF files anywhere on this screen.',
  shelfNoMatchTitle: 'No books match your current filters',
  shelfNoMatchDesc: 'Try a different search term or clear the selected filters.',
  shelfContinueLabel: 'Continue where you left off',
  shelfPageOf: 'Page {page} of {total}',
  shelfCompletedPct: '{pct}% completed',
  shelfListenNow: 'Listen now',
  shelfPageShortOne: 'page',
  shelfPageShortMany: 'pages',
  shelfImagePdfBadge: 'Scanned PDF',
  shelfDropTitle: 'Drop your PDFs here',
  shelfDropDesc: 'Your documents will be added directly to your private shelf.',
  shelfOfflineBanner: 'Offline — using files saved on this device',

  cardMenuSubtitle: 'Choose an action for this PDF',
  cardActionRename: 'Rename',
  cardActionEdit: 'Edit',
  cardActionDelete: 'Delete',
  commonCancel: 'Cancel',
  commonSave: 'Save',
  commonClose: 'Close',
  commonConfirm: 'Confirm',
  commonUnderstood: 'Got it',
  renameModalTitle: 'Rename book',
  renameModalSubtitle: 'Change the title shown on your shelf',
  renameInputLabel: 'New title',
  renameSaveBtn: 'Save title',
  editModalTitle: 'Edit book',
  editModalSubtitle: 'Update the name and details of this document on your shelf',
  editNameLabel: 'Book title',
  editFavoriteTitle: 'Highlight as favorite',
  editFavoriteDesc: 'Displays the favorite star on this shelf card.',
  editFavoriteActive: 'Favorite',
  editFavoriteMark: 'Mark',
  editProgressLabel: 'Progress',
  editLangSizeLabel: 'Language & size',
  deleteModalTitle: 'Delete PDF',
  deleteConfirmQuestion: 'Are you sure you want to delete this PDF from your device?',
  deleteConfirmSubtext: '{title} ({size}) and its reading progress will be permanently removed.',
  deleteConfirmSubmit: 'Delete',

  themeSheetTitle: 'Visual style',
  themeSheetSubtitle: 'Choose the most comfortable theme for reading or listening',
  themeEditorial: 'Editorial',
  themeEditorialDesc: 'Warm comfortable paper',
  themeAudioDark: 'Night Audio',
  themeAudioDarkDesc: 'Soft dark theme for listening',
  themeStudy: 'Crisp Study',
  themeStudyDesc: 'High-contrast light notebook',
  themeSepia: 'Sepia Paper',
  themeActive: 'On',
  themeOff: 'Off',

  installBannerTitle: 'Install RobVox',
  installBannerDesc: 'Open your books right from your home screen, even offline.',
  installBtn: 'Install app',
  installBtnOpening: 'Opening...',
  installLater: 'Not now',
  installInDevice: 'Install on device',
  installGuideTitleIos: 'Install on iPhone or iPad',
  installGuideTitleBrowser: 'Install RobVox on your device',
  installGuideSubtitle: 'Quick access from your home screen, even without internet',
  installGuideBannerDesc: 'Opens full-screen with your books and audio always ready.',
  installGuideIosStep1: 'Tap the Share icon in the Safari toolbar.',
  installGuideIosStep2: 'Choose "Add to Home Screen".',
  installGuideBrowserStep1: 'Tap the browser menu (⋮) in the corner of the screen.',
  installGuideBrowserStep2: 'Choose "Install app" or "Add to Home screen".',
  installGuideFooter: 'Once installed, the official RobVox icon appears on your home screen and your files remain available offline.',
  installGateTitle: 'Install RobVox',
  installGateHeadline: 'Install RobVox to unlock 5 more files',
  installGateBody: 'You already tested RobVox with your first file in the browser. Install the app for free on your device to unlock 5 more PDF files and use it offline.',
  installGateContinue: 'Keep reading my current file',
  plusBadgeSoon: 'RobVox Plus • Coming soon',
  plusLimitHeadline: 'Exclusive RobVox Plus features',
  plusLimitBody: 'The RobVox Plus subscription is being prepared to unlock unlimited PDFs, expressive offline neural voices, and upcoming advanced features.',
  plusBenefit1Title: 'Unlimited PDFs on your Shelf',
  plusBenefit1Desc: 'Import as many books, study guides, and documents as you need.',
  plusBenefit2Title: 'Expressive neural voices (Dora & Alex) 100% offline',
  plusBenefit2Desc: 'Rich, natural narration with Dora and Alex even without internet.',
  plusBenefit3Title: 'Priority access to future advanced features',
  plusBenefit3Desc: 'Be the first to receive upcoming reading, audio, and translation upgrades.',
  plusContinueBtn: 'Continue with my current files',
  usageRemainingOne: '1 left',
  usageRemainingMany: '{count} left',
  usageFilesCount: '{used} of {limit} free files used',

  readerBackToShelf: 'Back to Shelf',
  readerModePdf: 'Original PDF',
  readerModeReading: 'Reading Mode',
  readerModePdfShort: 'PDF',
  readerModeReadingShort: 'Read',
  readerTranslate: 'Translate',
  readerNotes: 'Notes',
  readerPages: 'Pages',
  readerAppearance: 'Appearance',
  readerPreparing: 'Preparing your reading...',
  readerLoadingPage: 'Loading page {page}...',
  readerSelectionCopy: 'Copy',
  readerSelectionHighlight: 'Highlight',
  readerSelectionNote: 'Note',
  readerToastCopied: 'Text copied',
  readerToastHighlighted: 'Passage highlighted on page',
  readerToastNoteSaved: 'Note saved to document',
  readerToastHighlightRemoved: 'Highlight removed',
  readerNoteModalTitleNew: 'Add note to excerpt',
  readerNoteModalTitleEdit: 'Edit note',
  readerNotePlaceholder: 'Write your note or summary for this passage...',
  readerNoteSave: 'Save note',
  readerHighlightViewTitle: 'Document highlight',
  readerHighlightEditNote: 'Edit note',
  readerHighlightAddNote: 'Add note',
  readerHighlightCopyExcerpt: 'Copy excerpt',
  readerHighlightRemove: 'Remove highlight',
  readerHighlightNoNote: 'No note added to this highlight yet.',
  readerNotesPanelTitle: 'Highlights & Notes',
  readerNotesPanelSubtitle: 'Tap any item to jump directly to its page',
  readerNotesEmptyTitle: 'No highlights or notes in this PDF',
  readerNotesEmptyDesc: 'In PDF Mode, select any text passage to copy, highlight in soft yellow, or save a clickable note.',
  readerNotesPageBadge: 'Page {page}',

  settingsTitle: 'Settings',
  settingsSubtitle: 'Language, appearance, offline voices, permissions, and device data',
  settingsTabGeneral: 'Appearance',
  settingsTabTranslation: 'Translation',
  settingsTabData: 'Data',
  settingsTabAbout: 'About',
  settingsLanguageTitle: 'Language',
  settingsLanguageDesc: 'Detected automatically from your device or selected manually.',
  settingsLanguageAuto: 'Automatic (device language)',
  settingsReadingStyle: 'Reading style',
  settingsScreenSection: 'Screen, battery & app',
  settingsKeepAwakeTitle: 'Keep screen awake while reading',
  settingsKeepAwakeDesc: 'Turn off to lock your screen and save battery while listening with headphones or media controls.',
  settingsKeepAwakeOn: 'Stay awake',
  settingsKeepAwakeOff: 'Allow lock',
  settingsInstallTitle: 'Install on device',
  settingsInstallDesc: 'Access your books right from your home screen in full-screen, even offline.',
  settingsTutorialTitle: 'Quick usage guide',
  settingsTutorialDesc: 'Review page turning, highlights, narration, and translation steps.',
  settingsTutorialBtn: 'View tutorial',
  settingsShortcutsTitle: 'Keyboard shortcuts',
  settingsPermissionsTitle: 'Permissions & Privacy',
  settingsPermissionsDesc: 'Manage your protected internal vault status and review RobVox legal documents.',
  settingsStorageStatusLabel: 'Protected Internal Storage',
  settingsStorageProtected: 'Active & protected',
  settingsStorageStandard: 'Active (standard protection)',
  settingsStorageRequestBtn: 'Request protection',
  settingsConsentDateLabel: 'Terms confirmed on',
  settingsConsentNotRecorded: 'Pending confirmation',
  settingsReadTermsBtn: 'Terms of Use',
  settingsReadPrivacyBtn: 'Privacy Policy',
  settingsVoicesTitle: 'Voices & Offline Packs',
  settingsManagePacks: 'Manage packs',
  settingsDeviceStorageTitle: 'Device storage',
  settingsRefreshBtn: 'Refresh',
  settingsStorageUsedLabel: '{used} used',
  settingsStorageUnavailable: 'Unavailable',
  settingsStorageSummary: '{books} books · {voices} voices · {translations} translations · limit: {quota}',
  settingsFileProtectionLabel: 'File protection:',
  settingsFileProtectionPersisted: 'Protected against automatic cleanup',
  settingsFileProtectionDefault: 'Device default',
  settingsProtectLibraryBtn: 'Protect library',
  settingsBackupTitle: 'Backup (Progress, Favorites & Glossary)',
  settingsBackupDesc: 'Save only your reading progress, favorites, glossary, and preferences to restore on another device. No PDF files leave your device.',
  settingsSaveBackupBtn: 'Save backup',
  settingsRestoreBackupBtn: 'Restore backup',
  settingsFreeSpaceTitle: 'Free up space',
  settingsClearBtn: 'Clear',
  settingsPrivacySectionTitle: 'Privacy & security',
  settingsMaxPdfSizeLabel: 'Maximum size per imported PDF',

  aboutCardTitle: 'About RobVox',
  aboutTagline: 'Comfortable reading, background narration, and PDF translation — 100% protected on your device.',
  aboutFieldApp: 'Application',
  aboutFieldOwner: 'Developer & Owner',
  aboutFieldProducedIn: 'Produced in',
  aboutProducedDate: 'December 2026',
  aboutFieldNote: 'Authorship Notice',
  aboutAuthorshipNote: 'Application conceived, developed, and exclusively owned by Robert Wagner Santos Barbosa. © 2026 All rights reserved.',
  aboutFooterSignature: 'RobVox • Developed by Robert Wagner Santos Barbosa • © 2026',
  aboutPrinciple1Title: 'Local privacy',
  aboutPrinciple1Desc: 'Your files, highlights, notes, and progress stay protected directly on your device.',
  aboutPrinciple2Title: 'Reading & audio',
  aboutPrinciple2Desc: 'Follow sentence by sentence with synchronized highlights and natural voices.',
  aboutPrinciple3Title: 'Flexible translation',
  aboutPrinciple3Desc: 'Use built-in translation, downloadable offline packs, or quick online translation.',

  consentTitle: 'RobVox Permissions & Terms',
  consentInstallTitle: 'Confirm permissions to install',
  consentSubtitle: 'Before getting started, review what RobVox uses to keep your private library safe on this device.',
  consentInstallSubtitle: 'Confirm the permissions below to install RobVox on your home screen and protect your offline files.',
  consentPerm1Title: 'Install on device',
  consentPerm1Desc: 'Adds RobVox to your home screen for full-screen launch and offline access.',
  consentPerm2Title: 'Protected internal storage',
  consentPerm2Desc: 'Reserves private encrypted space on your device for PDFs, highlights, notes, and offline voices. RobVox never accesses personal folders — it only reads files you manually select.',
  consentPerm3Title: 'Audio & background playback',
  consentPerm3Desc: 'Enables text narration, lock-screen media controls, and on-demand offline voice packs.',
  consentPerm4Title: 'Device language detection',
  consentPerm4Desc: 'Used locally only to automatically match the interface to your device language.',
  consentCheckboxBefore: 'I have read and agree to the app permissions, the ',
  consentCheckboxTerms: 'Terms of Use',
  consentCheckboxAnd: ' and the ',
  consentCheckboxPrivacy: 'Privacy Policy',
  consentCheckboxAfter: ' of RobVox.',
  consentBtnContinue: 'Confirm and continue',
  consentBtnInstall: 'Allow and install',
  consentBtnProcessing: 'Confirming...',

  legalTermsTitle: 'Terms of Use',
  legalPrivacyTitle: 'Privacy Policy',
  legalUpdatedLabel: 'Version 1.0 • December 2026',

  tutorialTitle: 'How to use RobVox',
  tutorialSkip: 'Skip',
  tutorialPrev: 'Back',
  tutorialNext: 'Next',
  tutorialFinish: 'Start reading',
  tutorialStepCounter: 'Step {step} of {total}',
  tutorialStep1Title: 'Your Shelf',
  tutorialStep1Desc: 'Tap the + button to add your PDF files, use the top search bar to find any book, and always resume from the exact page you left off.',
  tutorialStep1Tip: 'Press and hold any book card (or right-click on desktop) to rename, edit, or delete.',
  tutorialStep2Title: 'Pages, Highlights & Notes',
  tutorialStep2Desc: 'In Reading Mode, swipe to turn pages like a real book. In PDF Mode, select any text passage to copy, highlight in light yellow, or attach a clickable note.',
  tutorialStep2Tip: 'Tap the Notes icon in the PDF Mode top bar to browse all highlights and jump straight to their page.',
  tutorialStep3Title: 'Narration & Dubbed Mode',
  tutorialStep3Desc: 'Press Play on the bottom bar to listen sentence by sentence — even in the background. For foreign-language books, enable translation or Dubbed Mode.',
  tutorialStep3Tip: 'In Reading Mode, tap any sentence to start listening from there.',
  tutorialStep4Title: 'Your Style & Language',
  tutorialStep4Desc: 'Switch anytime between Editorial, Night Audio, and Crisp Study, or adjust the app language in Settings.',
  tutorialStep4Tip: 'Each visual profile is crafted for day or night reading comfort.',
  tutorialStep5Title: 'Offline Use & Privacy',
  tutorialStep5Desc: 'Your books, highlights, and notes remain protected inside your device vault for offline access. Install RobVox to unlock 5 more free files.',
  tutorialStep5Tip: 'You can reopen this guide anytime by tapping ? or in Settings.',

  langPt: 'Portuguese',
  langEn: 'English',
  langEs: 'Spanish',
  langFr: 'French',
  langDe: 'German',
  langIt: 'Italian',

  consentPerm5Title: 'Camera (optional & on demand)',
  consentPerm5Desc:
    'Not enabled during installation. Only requested the first time you use quick photo reading, without saving any images, transcriptions, or translations.',
  settingsCameraPermissionLabel: 'Camera (quick reading)',
  settingsCameraPermissionValue: 'On demand • Nothing saved',

  tutorialStep6Title: 'Instant Camera Reading',
  tutorialStep6Desc:
    'Point your camera at any printed page to listen right away in the original language or translated. Everything stays strictly in temporary memory.',
  tutorialStep6Tip: 'No photo, transcription, or translation is ever saved, and it does not count toward PDF limits.',

  cameraReadBtn: 'Read with camera',
  cameraConsentTitle: 'Allow camera access',
  cameraConsentBody:
    'RobVox needs camera access only to read the text in your photo and narrate it for you. No photo, transcription, or translation is saved on your device.',
  cameraConsentAllow: 'Allow camera',
  cameraConsentNotNow: 'Not now',
  cameraVolatileBadge: 'Temporary reading • Nothing is saved',
  cameraGuideHint: 'Align the page inside the frame',
  cameraCaptureBtn: 'Capture & read',
  cameraStarting: 'Opening camera...',
  cameraReadingImage: 'Reading text from image...',
  cameraErrorTitle: 'Could not open camera',
  cameraErrorDenied:
    'Camera access was denied or is unavailable on this device. Check your browser permissions and try again.',
  cameraErrorRetry: 'Try again',
  cameraNoTextTitle: 'No readable text found',
  cameraNoTextDesc:
    'Move a little closer, improve lighting, and keep the printed page sharp inside the frame.',
  cameraRetakeBtn: 'Take another photo',
  cameraNewPhotoBtn: 'New photo',
  cameraModeOriginal: 'Original',
  cameraModeTranslated: 'Translated',
  cameraTranslatingNotice: 'Translating captured text...',
  cameraTranslateNeedsEngine:
    'To translate this text, enable quick online translation or download an offline pack in Settings.',
  cameraEnableQuickTranslate: 'Enable quick translation',
  cameraPlay: 'Listen',
  cameraPause: 'Pause',
  cameraSentenceCounter: 'Sentence {current} of {total}',

  audioSettingsTitle: 'Audio Narration Settings',
  sleepTimerTitle: 'Sleep Timer',
  sleepTimerDesc:
    'Off by default for continuous reading. When enabled, finishes the active sentence before gently pausing.',
  sleepTimerOff: 'Off',
  sleepTimer15: '15 min',
  sleepTimer30: '30 min',
  sleepTimer45: '45 min',
  sleepTimer60: '60 min',
  sleepTimerEndOfPage: 'End of current page',
  sleepTimerEndOfPageShort: 'End page',
  sleepTimerActivePrefix: 'Active',
  sleepTimerStatusOff: 'Continuous reading (off)',
  playerVoiceAndSleep: 'Voice & Sleep',
  playerAudioSheetTitle: 'Narration & Audio',
  playerSpeechSpeed: 'Speech speed',
  playerNarrationLang: 'Narration language',
  playerListening: 'Playing',
  playerPaused: 'Paused',

  voiceCenterSubtitle:
    'Choose between your device’s instant built-in voice or download an offline voice pack to listen without internet.',
  voiceActivePrefix: 'Active',
  voiceDeviceTitle: 'Default Device Voice',
  voiceDeviceBadge: 'Included • 0 MB • Automatic fallback',
  voiceDeviceDesc:
    'Works immediately with no download required and automatically takes over if an offline pack is unavailable.',
  voiceTestBtn: 'Test voice',
  voiceTestingBtn: 'Testing...',
  voiceActiveBtn: 'Active voice',
  voiceUseBtn: 'Use voice',
  voiceDownloadBtn: 'Download pack',
  voiceRemoveBtn: 'Remove',
  voicePiperTitle: 'Updated Voice Pack',
  voicePiperBadge: 'Lightweight Offline Narration • ~45 MB',
  voicePiperDesc:
    'Natural, lightweight, and fast offline voice for long reading sessions without internet.',
  voicePlusTitle: 'Additional Plus Pack',
  voicePlusBadge: 'Expressive Offline Voices • ~115 MB',
  voicePlusDesc:
    'Includes expressive Dora and Alex voices for rich offline narration.',
  themeSepiaDesc: 'Softens screen brightness for longer reading sessions.',
  themeSepiaUseBtn: 'Use Sepia',

  updateBannerTitle: 'New RobVox update available.',
  updateBannerSubtitle: 'You choose when to apply the new version.',
  updateApplyNowBtn: 'Update now',
  updateApplyingBtn: 'Updating...',
  updateKeepCurrentBtn: 'Keep current version',
  editionSectionTitle: 'Version & Updates',
  editionCurrentLabel: 'Current installation',
  editionBasicLabel: 'Light Installation',
  editionFullLabel: 'Full Installation',
  editionVersionLabel: 'Installed version',
  editionInviteTitle: 'Full Installation available',
  editionInviteBody:
    'You are using the Light Installation of RobVox. Would you like to enable the full modules (Updated Offline Voice, Camera Reading, and Advanced Translation)?',
  editionUpgradeBtn: 'Upgrade to Full Installation',
  editionKeepBasicBtn: 'Continue with Light Installation',
  editionUpgradedToast: 'RobVox Full Installation activated successfully.',
  editionCheckUpdatesBtn: 'Check for updates',
  editionCheckingUpdatesBtn: 'Checking...',
  editionUpToDateMsg: 'You are already using the latest version of RobVox.',
  editionUpdateReadyMsg: 'A new update is ready whenever you choose to apply it.',
  editionUpdateOfflineMsg: 'Connect to the internet to check for a newer version.',
  moduleGateCameraTitle: 'Enable Camera Reading',
  moduleGateCameraDesc:
    'You are using the Light Installation. Would you like to authorize and enable Instant Camera Reading now?',
  moduleGateVoiceTitle: 'Download Updated Offline Voice',
  moduleGateVoiceDesc:
    'You are using the Light Installation. Would you like to authorize downloading the Updated Voice Pack for offline listening?',
  moduleGateTranslationTitle: 'Download Offline Translation',
  moduleGateTranslationDesc:
    'You are using the Light Installation. Would you like to authorize downloading this offline translation pack now?',
  moduleGateReassurance:
    'Your books and preferences remain untouched, and you can remove downloaded packs anytime.',
  moduleGateConfirmActivate: 'Authorize and enable',
  moduleGateConfirmDownload: 'Authorize and download',
  moduleGateNotNowBtn: 'Continue with Light Installation',

  plusLockedBadge: 'RobVox Plus',
  plusLockedBtn: 'RobVox Plus',
  plusSubscriptionPreparing: 'Coming soon — Subscription in preparation',
  plusBackBtn: 'Back',
  plusSettingsCardTitle: 'RobVox Plans (Free, Basic & Plus)',
  plusSettingsCardDesc:
    'Compare Free, Monthly Basic (10 shelf slots & Faber voice), and unlimited RobVox Plus with Dora & Alex.',
  plusSettingsCardBtn: 'Compare plans',
  commonBack: 'Back',
  voicePreviewBtn: 'Preview voice',
  voiceTechDetailsBtn: 'View technical details',
  planBasicOrPlusBadge: 'Basic or Plus',
  planUnlockBasicBtn: 'Basic / Plus',
  planCompareShortBtn: 'View plans',
  planPlusActiveSummary: 'Unlimited PDFs, voices, camera, translation & offline',
  basicSlotsCount: '{used} of {total} slots',
  basicQuotaOffline: 'Offline: {used}/{limit} pgs',
  basicQuotaCamera: 'Camera: {used}/{limit}',
  basicQuotaTranslation: 'Translation: {used}/{limit} pgs',
  basicDeleteSlotSwapWarning:
    'This shelf slot has used all monthly swaps. If you delete this file now, you can only place another file here on the next monthly renewal (or anytime on RobVox Plus).',
  batteryTipTitle: 'Continuous audio with locked screen (Android)',
  batteryTipDesc:
    'To prevent the system from pausing background audio, open Android Settings → Apps → RobVox → Battery and select "Unrestricted".',
  autoTranslateOnlineTitle: 'Auto-translate when online',
  autoTranslateOnlineDesc:
    'Translates automatically when connected and keeps narrating seamlessly using saved translations if you go offline.',
  settingsSupportTitle: 'Support & Help',
  settingsSupportReportTitle: 'Found an issue?',
  settingsSupportReportDesc:
    'Send a privacy-safe diagnostic report with an optional screen capture to help improve RobVox.',
  settingsSupportReportBtn: 'Report problem',

  plansModalTitle: 'RobVox Plans',
  plansModalSubtitle: 'Compare Free, Monthly Basic, and Monthly Plus',
  plansHeroHeading: 'Choose the right plan for your reading',
  plansHeroSubheading:
    'Your books stay protected on your device on any plan. Official subscriptions will open soon.',
  planFreeName: 'Free Plan',
  planFreeTagline: 'Try the reader',
  planFreeFeat1: '1 PDF in browser or up to 5 PDFs in installed app',
  planFreeFeat2: 'Voice narration sample (2 pages per PDF, online)',
  planFreeFeat3: 'Default app appearance',
  planBasicName: 'Basic Plan (Monthly)',
  planBasicTagline: 'For everyday reading and study',
  planBasicFeat1: '10 Shelf slots (up to 2 monthly swaps per slot)',
  planBasicFeat2: 'All themes, Sepia mode, PDF highlights & clickable notes',
  planBasicFeat3: 'Continuous narration (Device Voice + Faber Pack)',
  planBasicFeat4: '20 offline narrated pages & 20 translated pages/month',
  planBasicFeat5: '10 Instant Camera Reading captures/month',
  planPlusName: 'RobVox Plus (Monthly)',
  planPlusTagline: 'Complete unlimited experience',
  planPlusFeat1: 'Unlimited PDFs on Shelf with no swap limits',
  planPlusFeat2: 'All offline voices: Device, Faber, Dora & Alex',
  planPlusFeat3: 'Unlimited auto-translation & Dubbed narration',
  planPlusFeat4: 'Unlimited Camera Reading & 100% offline narration',
  planCurrentBadge: 'Current plan',
  planUnlocksHere: 'Unlocks here',
  planCompleteBadge: 'Complete',
  plansComingSoonCta: 'Subscriptions coming soon',

  supportModalTitle: 'Report a problem',
  supportModalSubtitle: 'Help improve RobVox reliability',
  supportCategoryLabel: 'Which area had an issue?',
  supportCatAudio: 'Audio & narration',
  supportCatVoice: 'Voice download',
  supportCatReading: 'Reading / PDF',
  supportCatTranslation: 'Translation',
  supportCatCamera: 'Camera',
  supportCatOther: 'Other',
  supportDescriptionLabel: 'Describe what happened',
  supportDescriptionPlaceholder: 'Example: audio paused when locking the phone screen...',
  supportScreenshotTitle: 'Automatic screen capture (temporary)',
  supportScreenshotRemove: 'Remove',
  supportScreenshotToggle: 'Include this screen capture in the report',
  supportPrivacyNotice:
    'Privacy guaranteed: we never send your PDFs, text, notes, or passwords. Only basic technical app info and the optional screenshot above.',
  supportChannelPreparing: 'Automated support channel in preparation',
  supportSending: 'Preparing...',
  supportSendBtn: 'Send report',
};

const ES: TranslationDictionary = {
  splashWelcome: 'Bienvenido',
  splashMorning: 'Buenos días',
  splashAfternoon: 'Buenas tardes',
  splashEvening: 'Buenas noches',
  splashSkipHint: 'Toca para continuar',

  navShelf: 'Estantería',
  navReader: 'Lector',
  navSettings: 'Ajustes',
  navAddPdf: 'Añadir PDF',
  navVisualStyle: 'Estilo visual',
  navHelp: 'Cómo usar RobVox',

  shelfTitle: 'Estantería',
  shelfSubtitleEmpty: 'Tus PDFs guardados con privacidad directamente en tu dispositivo.',
  shelfBookCountOne: '1 libro en tu estantería',
  shelfBookCountMany: '{count} libros en tu estantería',
  shelfSearchPlaceholder: 'Buscar en la estantería...',
  shelfSearchClear: 'Limpiar búsqueda',
  shelfViewGrid: 'Cuadrícula',
  shelfViewList: 'Lista',
  shelfViewModeAria: 'Cambiar vista entre Cuadrícula y Lista',
  shelfFilterAll: 'Todos',
  shelfFilterRecent: 'Recientes',
  shelfFilterReading: 'Leyendo',
  shelfFilterCompleted: 'Completados',
  shelfClearFilters: 'Limpiar filtros',
  shelfLoading: 'Preparando tu biblioteca local en el dispositivo...',
  shelfEmptyTitle: 'Tu biblioteca personal comienza aquí',
  shelfEmptyDesc: 'Lee, escucha en segundo plano o traduce tus PDFs directamente en tu dispositivo con total privacidad.',
  shelfEmptyCta: 'Importar primer PDF',
  shelfImporting: 'Añadiendo PDF...',
  shelfEmptyDragHint: 'También puedes arrastrar y soltar archivos PDF en cualquier parte de esta pantalla.',
  shelfNoMatchTitle: 'No se encontraron libros con los filtros actuales',
  shelfNoMatchDesc: 'Prueba con otro término o limpia los filtros seleccionados.',
  shelfContinueLabel: 'Continuar donde lo dejaste',
  shelfPageOf: 'Página {page} de {total}',
  shelfCompletedPct: '{pct}% completado',
  shelfListenNow: 'Escuchar ahora',
  shelfPageShortOne: 'pág.',
  shelfPageShortMany: 'págs.',
  shelfImagePdfBadge: 'PDF en imagen',
  shelfDropTitle: 'Suelta tus PDFs aquí',
  shelfDropDesc: 'Tus documentos se añadirán directamente a tu estantería privada.',
  shelfOfflineBanner: 'Sin conexión — usando archivos del dispositivo',

  cardMenuSubtitle: 'Elige una acción para este PDF',
  cardActionRename: 'Renombrar',
  cardActionEdit: 'Editar',
  cardActionDelete: 'Eliminar',
  commonCancel: 'Cancelar',
  commonSave: 'Guardar',
  commonClose: 'Cerrar',
  commonConfirm: 'Confirmar',
  commonUnderstood: 'Entendido',
  renameModalTitle: 'Renombrar libro',
  renameModalSubtitle: 'Cambia el nombre mostrado en tu estantería',
  renameInputLabel: 'Nuevo nombre',
  renameSaveBtn: 'Guardar nombre',
  editModalTitle: 'Editar libro',
  editModalSubtitle: 'Actualiza el nombre y detalles de este documento',
  editNameLabel: 'Nombre del libro',
  editFavoriteTitle: 'Destacar como favorito',
  editFavoriteDesc: 'Muestra la estrella de destacado en esta tarjeta.',
  editFavoriteActive: 'Favorito',
  editFavoriteMark: 'Marcar',
  editProgressLabel: 'Progreso',
  editLangSizeLabel: 'Idioma y tamaño',
  deleteModalTitle: 'Eliminar PDF',
  deleteConfirmQuestion: '¿Seguro que deseas eliminar este PDF del dispositivo?',
  deleteConfirmSubtext: '{title} ({size}) y su progreso de lectura se eliminarán permanentemente.',
  deleteConfirmSubmit: 'Eliminar',

  themeSheetTitle: 'Estilo visual',
  themeSheetSubtitle: 'Elige el estilo más cómodo para leer o escuchar',
  themeEditorial: 'Editorial',
  themeEditorialDesc: 'Papel cálido confortable',
  themeAudioDark: 'Audio Nocturno',
  themeAudioDarkDesc: 'Oscuro suave para escuchar',
  themeStudy: 'Estudio Nítido',
  themeStudyDesc: 'Cuaderno claro de alto contraste',
  themeSepia: 'Papel Sepia',
  themeActive: 'Activo',
  themeOff: 'Apagado',

  installBannerTitle: 'Instala RobVox',
  installBannerDesc: 'Accede a tus libros desde la pantalla de inicio, incluso sin internet.',
  installBtn: 'Instalar aplicación',
  installBtnOpening: 'Abriendo...',
  installLater: 'Ahora no',
  installInDevice: 'Instalar en el dispositivo',
  installGuideTitleIos: 'Instalar en iPhone o iPad',
  installGuideTitleBrowser: 'Instalar RobVox en tu dispositivo',
  installGuideSubtitle: 'Acceso rápido desde la pantalla de inicio, sin conexión',
  installGuideBannerDesc: 'Se abre a pantalla completa con tus libros y audios siempre listos.',
  installGuideIosStep1: 'Toca el icono Compartir en la barra de Safari.',
  installGuideIosStep2: 'Elige "Añadir a pantalla de inicio".',
  installGuideBrowserStep1: 'Toca el menú del navegador (⋮) en la esquina.',
  installGuideBrowserStep2: 'Elige "Instalar aplicación" o "Añadir a pantalla de inicio".',
  installGuideFooter: 'Una vez instalada, el icono oficial de RobVox aparecerá en tu pantalla de inicio.',
  installGateTitle: 'Instalar RobVox',
  installGateHeadline: 'Instala RobVox para liberar 5 archivos más',
  installGateBody: 'Ya probaste RobVox con tu primer archivo en el navegador. Instala la aplicación gratis en tu dispositivo para desbloquear 5 archivos PDF adicionales y usarla sin internet.',
  installGateContinue: 'Seguir leyendo mi archivo actual',
  plusBadgeSoon: 'RobVox Plus • Próximamente',
  plusLimitHeadline: 'Funciones exclusivas de RobVox Plus',
  plusLimitBody: 'La suscripción RobVox Plus está en preparación para desbloquear PDFs ilimitados, voces neuronales expresivas offline y futuras funciones avanzadas.',
  plusBenefit1Title: 'PDFs ilimitados en la Estantería',
  plusBenefit1Desc: 'Importa todos los libros, apuntes y documentos que necesites.',
  plusBenefit2Title: 'Voces neuronales expresivas (Dora y Alex) 100% offline',
  plusBenefit2Desc: 'Narración natural y expresiva con Dora y Alex incluso sin internet.',
  plusBenefit3Title: 'Acceso prioritario a futuras funciones avanzadas',
  plusBenefit3Desc: 'Recibe primero las próximas mejoras de lectura, audio y traducción.',
  plusContinueBtn: 'Continuar con mis archivos actuales',
  usageRemainingOne: '1 restante',
  usageRemainingMany: '{count} restantes',
  usageFilesCount: '{used} de {limit} archivos gratuitos usados',

  readerBackToShelf: 'Volver a Estantería',
  readerModePdf: 'PDF Original',
  readerModeReading: 'Modo Lectura',
  readerModePdfShort: 'PDF',
  readerModeReadingShort: 'Lectura',
  readerTranslate: 'Traducir',
  readerNotes: 'Notas',
  readerPages: 'Páginas',
  readerAppearance: 'Apariencia',
  readerPreparing: 'Preparando tu lectura...',
  readerLoadingPage: 'Cargando página {page}...',
  readerSelectionCopy: 'Copiar',
  readerSelectionHighlight: 'Subrayar',
  readerSelectionNote: 'Nota',
  readerToastCopied: 'Texto copiado',
  readerToastHighlighted: 'Fragmento subrayado en la página',
  readerToastNoteSaved: 'Nota guardada en el documento',
  readerToastHighlightRemoved: 'Marca eliminada',
  readerNoteModalTitleNew: 'Añadir nota al fragmento',
  readerNoteModalTitleEdit: 'Editar nota',
  readerNotePlaceholder: 'Escribe tu nota o comentario sobre este fragmento...',
  readerNoteSave: 'Guardar nota',
  readerHighlightViewTitle: 'Subrayado en el documento',
  readerHighlightEditNote: 'Editar nota',
  readerHighlightAddNote: 'Añadir nota',
  readerHighlightCopyExcerpt: 'Copiar fragmento',
  readerHighlightRemove: 'Eliminar marca',
  readerHighlightNoNote: 'Aún no hay nota en este subrayado.',
  readerNotesPanelTitle: 'Subrayados y Notas',
  readerNotesPanelSubtitle: 'Toca cualquier elemento para ir a la página marcada',
  readerNotesEmptyTitle: 'Sin subrayados ni notas en este PDF',
  readerNotesEmptyDesc: 'En Modo PDF, selecciona cualquier texto para copiarlo, subrayarlo en amarillo claro o guardar una nota.',
  readerNotesPageBadge: 'Página {page}',

  settingsTitle: 'Ajustes',
  settingsSubtitle: 'Idioma, apariencia, voces offline, permisos y datos en el dispositivo',
  settingsTabGeneral: 'Apariencia',
  settingsTabTranslation: 'Traducción',
  settingsTabData: 'Datos',
  settingsTabAbout: 'Acerca de',
  settingsLanguageTitle: 'Idioma',
  settingsLanguageDesc: 'Detectado automáticamente según tu dispositivo o elegido manualmente.',
  settingsLanguageAuto: 'Automático (idioma del dispositivo)',
  settingsReadingStyle: 'Estilo de lectura',
  settingsScreenSection: 'Pantalla, batería y aplicación',
  settingsKeepAwakeTitle: 'Mantener pantalla encendida al leer',
  settingsKeepAwakeDesc: 'Desactiva para bloquear la pantalla y ahorrar batería escuchando con auriculares.',
  settingsKeepAwakeOn: 'Pantalla activa',
  settingsKeepAwakeOff: 'Bloqueo libre',
  settingsInstallTitle: 'Instalar en el dispositivo',
  settingsInstallDesc: 'Abre tus libros desde la pantalla de inicio en pantalla completa, sin internet.',
  settingsTutorialTitle: 'Guía rápida de uso',
  settingsTutorialDesc: 'Revisa el paso a paso de páginas, subrayados, narración y traducción.',
  settingsTutorialBtn: 'Ver tutorial',
  settingsShortcutsTitle: 'Atajos de teclado',
  settingsPermissionsTitle: 'Permisos y Privacidad',
  settingsPermissionsDesc: 'Consulta la protección del almacenamiento interno y los documentos legales de RobVox.',
  settingsStorageStatusLabel: 'Almacenamiento Interno Protegido',
  settingsStorageProtected: 'Activo y protegido',
  settingsStorageStandard: 'Activo (protección estándar)',
  settingsStorageRequestBtn: 'Solicitar protección',
  settingsConsentDateLabel: 'Términos confirmados el',
  settingsConsentNotRecorded: 'Pendiente de confirmación',
  settingsReadTermsBtn: 'Términos de Uso',
  settingsReadPrivacyBtn: 'Política de Privacidad',
  settingsVoicesTitle: 'Voces y Paquetes Offline',
  settingsManagePacks: 'Gestionar paquetes',
  settingsDeviceStorageTitle: 'Almacenamiento en el dispositivo',
  settingsRefreshBtn: 'Actualizar',
  settingsStorageUsedLabel: '{used} usados',
  settingsStorageUnavailable: 'No disponible',
  settingsStorageSummary: '{books} libros · {voices} voces · {translations} traducciones · límite: {quota}',
  settingsFileProtectionLabel: 'Protección de archivos:',
  settingsFileProtectionPersisted: 'Protegido contra limpieza automática',
  settingsFileProtectionDefault: 'Estándar del dispositivo',
  settingsProtectLibraryBtn: 'Proteger biblioteca',
  settingsBackupTitle: 'Copia de seguridad (Progreso, Favoritos y Glosario)',
  settingsBackupDesc: 'Guarda solo tu progreso de lectura, favoritos, glosario y preferencias para restaurar en otro dispositivo. Ningún archivo PDF sale del dispositivo.',
  settingsSaveBackupBtn: 'Guardar copia',
  settingsRestoreBackupBtn: 'Restaurar copia',
  settingsFreeSpaceTitle: 'Liberar espacio',
  settingsClearBtn: 'Limpiar',
  settingsPrivacySectionTitle: 'Privacidad y seguridad',
  settingsMaxPdfSizeLabel: 'Tamaño máximo por PDF importado',

  aboutCardTitle: 'Acerca de RobVox',
  aboutTagline: 'Lectura cómoda, narración en segundo plano y traducción de PDFs — 100% protegido en tu dispositivo.',
  aboutFieldApp: 'Aplicación',
  aboutFieldOwner: 'Programador y Propietario',
  aboutFieldProducedIn: 'Producido en',
  aboutProducedDate: 'Diciembre de 2026',
  aboutFieldNote: 'Nota de Autoría',
  aboutAuthorshipNote: 'Aplicación ideada, programada y de propiedad exclusiva de Robert Wagner Santos Barbosa. © 2026 Todos los derechos reservados.',
  aboutFooterSignature: 'RobVox • Desarrollado por Robert Wagner Santos Barbosa • © 2026',
  aboutPrinciple1Title: 'Privacidad local',
  aboutPrinciple1Desc: 'Tus archivos, subrayados y notas quedan protegidos en tu dispositivo.',
  aboutPrinciple2Title: 'Lectura y audio',
  aboutPrinciple2Desc: 'Sigue frase por frase con resaltado sincronizado y voces naturales.',
  aboutPrinciple3Title: 'Traducción flexible',
  aboutPrinciple3Desc: 'Usa traducción integrada, paquetes offline o traducción rápida.',

  consentTitle: 'Permisos y Términos de RobVox',
  consentInstallTitle: 'Confirmar permisos para instalar',
  consentSubtitle: 'Antes de empezar, revisa con claridad qué utiliza RobVox para proteger tu biblioteca en el dispositivo.',
  consentInstallSubtitle: 'Confirma los permisos para instalar RobVox en tu pantalla de inicio y proteger tus archivos offline.',
  consentPerm1Title: 'Instalación en el dispositivo',
  consentPerm1Desc: 'Añade RobVox a la pantalla de inicio para acceso directo y uso sin conexión.',
  consentPerm2Title: 'Almacenamiento interno protegido',
  consentPerm2Desc: 'Reserva un espacio privado y cifrado para PDFs, subrayados, notas y voces offline. RobVox nunca accede a carpetas personales — solo lee archivos que tú selecciones.',
  consentPerm3Title: 'Audio y reproducción en segundo plano',
  consentPerm3Desc: 'Permite narrar textos, controlar el audio desde la pantalla bloqueada y descargar paquetes de voz bajo demanda.',
  consentPerm4Title: 'Detección de idioma del dispositivo',
  consentPerm4Desc: 'Uso exclusivamente local para ajustar el idioma de la interfaz automáticamente.',
  consentCheckboxBefore: 'He leído y acepto los permisos de la aplicación, los ',
  consentCheckboxTerms: 'Términos de Uso',
  consentCheckboxAnd: ' y la ',
  consentCheckboxPrivacy: 'Política de Privacidad',
  consentCheckboxAfter: ' de RobVox.',
  consentBtnContinue: 'Confirmar y continuar',
  consentBtnInstall: 'Permitir e instalar',
  consentBtnProcessing: 'Confirmando...',

  legalTermsTitle: 'Términos de Uso',
  legalPrivacyTitle: 'Política de Privacidad',
  legalUpdatedLabel: 'Versión 1.0 • Diciembre de 2026',

  tutorialTitle: 'Cómo usar RobVox',
  tutorialSkip: 'Saltar',
  tutorialPrev: 'Atrás',
  tutorialNext: 'Siguiente',
  tutorialFinish: 'Empezar a leer',
  tutorialStepCounter: 'Paso {step} de {total}',
  tutorialStep1Title: 'Tu Estantería',
  tutorialStep1Desc: 'Toca + para añadir tus archivos PDF, usa la búsqueda superior para encontrar cualquier libro y continúa exactamente donde lo dejaste.',
  tutorialStep1Tip: 'Mantén pulsada cualquier tarjeta (o clic derecho en ordenador) para renombrar, editar o eliminar.',
  tutorialStep2Title: 'Páginas, Subrayados y Notas',
  tutorialStep2Desc: 'En Modo Lectura, desliza para pasar páginas como un libro. En Modo PDF, selecciona cualquier texto para copiar, subrayar en amarillo claro o guardar una nota.',
  tutorialStep2Tip: 'Toca el icono Notas en la barra superior del Modo PDF para ver todas tus marcas.',
  tutorialStep3Title: 'Narración y Modo Doblado',
  tutorialStep3Desc: 'Pulsa Reproducir para escuchar frase por frase, incluso en segundo plano. Para libros en otro idioma, activa la traducción o el Modo Doblado.',
  tutorialStep3Tip: 'En Modo Lectura, toca cualquier frase para empezar a escuchar desde allí.',
  tutorialStep4Title: 'Tu Estilo e Idioma',
  tutorialStep4Desc: 'Alterna entre Editorial, Audio Nocturno y Estudio Nítido o cambia el idioma en Ajustes.',
  tutorialStep4Tip: 'Cada estilo ofrece máximo confort visual de día o de noche.',
  tutorialStep5Title: 'Uso Offline y Privacidad',
  tutorialStep5Desc: 'Tus libros, subrayados y notas quedan protegidos en tu dispositivo para usar sin internet. Instala RobVox para liberar 5 archivos gratuitos más.',
  tutorialStep5Tip: 'Puedes volver a ver esta guía cuando quieras tocando ? o en Ajustes.',

  langPt: 'Portugués',
  langEn: 'Inglés',
  langEs: 'Español',
  langFr: 'Francés',
  langDe: 'Alemán',
  langIt: 'Italiano',

  consentPerm5Title: 'Cámara (opcional y bajo demanda)',
  consentPerm5Desc:
    'No se activa al instalar. Solo se solicita la primera vez que usas la lectura rápida por foto, sin guardar imágenes, transcripciones ni traducciones.',
  settingsCameraPermissionLabel: 'Cámara (lectura rápida)',
  settingsCameraPermissionValue: 'Bajo demanda • Sin guardado',

  tutorialStep6Title: 'Lectura Instantánea por Cámara',
  tutorialStep6Desc:
    'Apunta la cámara a cualquier página impresa para escucharla al instante en idioma original o traducido. Todo permanece solo en memoria temporal.',
  tutorialStep6Tip: 'No se guarda ninguna foto ni texto y no descuenta de tu límite de PDFs.',

  cameraReadBtn: 'Leer con cámara',
  cameraConsentTitle: 'Permitir acceso a la cámara',
  cameraConsentBody:
    'RobVox necesita acceder a la cámara solo para leer el texto de la foto y narrarlo para ti. No se guarda ninguna foto, transcripción ni traducción en el dispositivo.',
  cameraConsentAllow: 'Permitir cámara',
  cameraConsentNotNow: 'Ahora no',
  cameraVolatileBadge: 'Lectura temporal • Nada se guardará',
  cameraGuideHint: 'Encuadra el texto dentro del marco',
  cameraCaptureBtn: 'Capturar y leer',
  cameraStarting: 'Abriendo cámara...',
  cameraReadingImage: 'Leyendo texto de la imagen...',
  cameraErrorTitle: 'No se pudo abrir la cámara',
  cameraErrorDenied:
    'El acceso a la cámara fue denegado o no está disponible en este dispositivo. Revisa los permisos del navegador e inténtalo de nuevo.',
  cameraErrorRetry: 'Intentar de nuevo',
  cameraNoTextTitle: 'No se encontró texto legible',
  cameraNoTextDesc:
    'Acerca un poco más la cámara, mejora la iluminación y mantén la página nítida.',
  cameraRetakeBtn: 'Tomar otra foto',
  cameraNewPhotoBtn: 'Nueva foto',
  cameraModeOriginal: 'Original',
  cameraModeTranslated: 'Traducido',
  cameraTranslatingNotice: 'Traduciendo texto capturado...',
  cameraTranslateNeedsEngine:
    'Para traducir este texto, activa la traducción rápida o descarga un paquete offline en Ajustes.',
  cameraEnableQuickTranslate: 'Activar traducción rápida',
  cameraPlay: 'Escuchar',
  cameraPause: 'Pausar',
  cameraSentenceCounter: 'Frase {current} de {total}',

  audioSettingsTitle: 'Configuración de Narración de Audio',
  sleepTimerTitle: 'Temporizador de Sueño',
  sleepTimerDesc:
    'Desactivado por defecto para lectura continua. Al activarlo, termina la frase actual antes de pausar suavemente.',
  sleepTimerOff: 'Desactivado',
  sleepTimer15: '15 min',
  sleepTimer30: '30 min',
  sleepTimer45: '45 min',
  sleepTimer60: '60 min',
  sleepTimerEndOfPage: 'Fin de la página actual',
  sleepTimerEndOfPageShort: 'Fin pág.',
  sleepTimerActivePrefix: 'Activo',
  sleepTimerStatusOff: 'Lectura continua (desactivado)',
  playerVoiceAndSleep: 'Voz y Sueño',
  playerAudioSheetTitle: 'Narración y Audio',
  playerSpeechSpeed: 'Velocidad de voz',
  playerNarrationLang: 'Idioma de narración',
  playerListening: 'Escuchando',
  playerPaused: 'Pausado',

  voiceCenterSubtitle:
    'Elige entre la voz inmediata del dispositivo o descarga un paquete para escuchar libros completos sin internet.',
  voiceActivePrefix: 'Activa',
  voiceDeviceTitle: 'Voz Predeterminada del Dispositivo',
  voiceDeviceBadge: 'Incluida • 0 MB • Respaldo automático',
  voiceDeviceDesc:
    'Funciona de inmediato sin descargas y toma el control automáticamente si falta un paquete offline.',
  voiceTestBtn: 'Probar voz',
  voiceTestingBtn: 'Probando...',
  voiceActiveBtn: 'Voz activa',
  voiceUseBtn: 'Usar voz',
  voiceDownloadBtn: 'Descargar paquete',
  voiceRemoveBtn: 'Eliminar',
  voicePiperTitle: 'Paquete Voz Actualizada',
  voicePiperBadge: 'Narración Offline Ligera • ~45 MB',
  voicePiperDesc: 'Voz natural, ligera y rápida para sesiones largas sin internet.',
  voicePlusTitle: 'Paquete Adicional Plus',
  voicePlusBadge: 'Voces Expresivas Offline • ~115 MB',
  voicePlusDesc: 'Incluye las voces expresivas Dora y Alex para narración offline.',
  themeSepiaDesc: 'Suaviza el brillo de la pantalla para lecturas largas.',
  themeSepiaUseBtn: 'Usar Sepia',

  updateBannerTitle: 'Nueva actualización de RobVox disponible.',
  updateBannerSubtitle: 'Tú decides cuándo aplicar la nueva versión.',
  updateApplyNowBtn: 'Actualizar ahora',
  updateApplyingBtn: 'Actualizando...',
  updateKeepCurrentBtn: 'Mantener versión actual',
  editionSectionTitle: 'Versión y Actualizaciones',
  editionCurrentLabel: 'Instalación actual',
  editionBasicLabel: 'Instalación Ligera',
  editionFullLabel: 'Instalación Completa',
  editionVersionLabel: 'Versión instalada',
  editionInviteTitle: 'Instalación Completa disponible',
  editionInviteBody:
    'Estás usando la Instalación Ligera de RobVox. ¿Deseas activar las funciones completas (Voz Offline Actualizada, Lectura por Cámara y Traducción Avanzada)?',
  editionUpgradeBtn: 'Actualizar a Instalación Completa',
  editionKeepBasicBtn: 'Continuar en Instalación Ligera',
  editionUpgradedToast: 'Instalación Completa de RobVox activada correctamente.',
  editionCheckUpdatesBtn: 'Buscar actualizaciones',
  editionCheckingUpdatesBtn: 'Buscando...',
  editionUpToDateMsg: 'Ya estás usando la versión más reciente de RobVox.',
  editionUpdateReadyMsg: 'Hay una nueva actualización lista para aplicar cuando autorices.',
  editionUpdateOfflineMsg: 'Conéctate a internet para comprobar si hay una actualización.',
  moduleGateCameraTitle: 'Activar Lectura por Cámara',
  moduleGateCameraDesc:
    'Estás usando la Instalación Ligera. ¿Deseas autorizar y activar la Lectura Instantánea por Cámara ahora?',
  moduleGateVoiceTitle: 'Descargar Voz Offline Actualizada',
  moduleGateVoiceDesc:
    'Estás usando la Instalación Ligera. ¿Deseas autorizar la descarga del Paquete Voz Actualizada para escuchar sin internet?',
  moduleGateTranslationTitle: 'Descargar Traducción Offline',
  moduleGateTranslationDesc:
    'Estás usando la Instalación Ligera. ¿Deseas autorizar la descarga de este paquete de traducción offline ahora?',
  moduleGateReassurance:
    'Tus libros y preferencias siguen intactos y puedes eliminar paquetes descargados cuando quieras.',
  moduleGateConfirmActivate: 'Autorizar y activar',
  moduleGateConfirmDownload: 'Autorizar y descargar',
  moduleGateNotNowBtn: 'Continuar en Instalación Ligera',

  plusLockedBadge: 'RobVox Plus',
  plusLockedBtn: 'RobVox Plus',
  plusSubscriptionPreparing: 'Próximamente — Suscripción en preparación',
  plusBackBtn: 'Volver',
  plusSettingsCardTitle: 'Planes RobVox (Free, Básico y Plus)',
  plusSettingsCardDesc:
    'Compara el Plan Free, el Básico Mensual (10 espacios y voz Faber) y RobVox Plus ilimitado con Dora y Alex.',
  plusSettingsCardBtn: 'Comparar planes',
  commonBack: 'Volver',
  voicePreviewBtn: 'Escuchar muestra',
  voiceTechDetailsBtn: 'Ver detalles técnicos',
  planBasicOrPlusBadge: 'Básico o Plus',
  planUnlockBasicBtn: 'Básico / Plus',
  planCompareShortBtn: 'Ver planes',
  planPlusActiveSummary: 'PDFs, voces, cámara, traducción y offline ilimitados',
  basicSlotsCount: '{used} de {total} espacios',
  basicQuotaOffline: 'Offline: {used}/{limit} págs',
  basicQuotaCamera: 'Fotos: {used}/{limit}',
  basicQuotaTranslation: 'Traducción: {used}/{limit} págs',
  basicDeleteSlotSwapWarning:
    'Este espacio ya usó todos los cambios de este mes. Si eliminas este archivo ahora, solo podrás colocar otro en la próxima renovación mensual (o en cualquier momento en RobVox Plus).',
  batteryTipTitle: 'Audio continuo con pantalla bloqueada (Android)',
  batteryTipDesc:
    'Para evitar que el sistema pause la narración en segundo plano, abre Ajustes de Android → Aplicaciones → RobVox → Batería y elige "Sin restricciones".',
  autoTranslateOnlineTitle: 'Traducción automática al estar conectado',
  autoTranslateOnlineDesc:
    'Traduce automáticamente con internet y mantiene la narración continua con las traducciones guardadas si pierdes conexión.',
  settingsSupportTitle: 'Soporte y Ayuda',
  settingsSupportReportTitle: '¿Encontraste un problema?',
  settingsSupportReportDesc:
    'Envía un informe técnico seguro con captura opcional de esta pantalla para mejorar RobVox.',
  settingsSupportReportBtn: 'Reportar problema',

  plansModalTitle: 'Planes de RobVox',
  plansModalSubtitle: 'Compara Free, Básico Mensual y Plus Mensual',
  plansHeroHeading: 'Elige el plan ideal para tu lectura',
  plansHeroSubheading:
    'Tus libros siguen protegidos en tu dispositivo en cualquier plan. Las suscripciones oficiales llegarán pronto.',
  planFreeName: 'Plan Free',
  planFreeTagline: 'Para probar el lector',
  planFreeFeat1: '1 PDF en navegador o hasta 5 PDFs en la app instalada',
  planFreeFeat2: 'Muestra de narración en voz (2 páginas por PDF, online)',
  planFreeFeat3: 'Estilo visual predeterminado',
  planBasicName: 'Plan Básico (Mensual)',
  planBasicTagline: 'Para lectura y estudio diarios',
  planBasicFeat1: '10 espacios en Estantería (hasta 2 cambios al mes por espacio)',
  planBasicFeat2: 'Todos los temas, modo Sepia, resaltados amarillos y notas en PDF',
  planBasicFeat3: 'Narración continua (Voz del Dispositivo + Paquete Faber)',
  planBasicFeat4: '20 páginas narradas offline y 20 páginas traducidas al mes',
  planBasicFeat5: '10 capturas al mes en Lectura por Cámara',
  planPlusName: 'RobVox Plus (Mensual)',
  planPlusTagline: 'Experiencia completa e ilimitada',
  planPlusFeat1: 'PDFs ilimitados en la Estantería sin límite de cambios',
  planPlusFeat2: 'Todas las voces offline: Dispositivo, Faber, Dora y Alex',
  planPlusFeat3: 'Traducción automática y Modo Doblado ilimitados',
  planPlusFeat4: 'Lectura por Cámara y narración 100 % offline ilimitadas',
  planCurrentBadge: 'Plan actual',
  planUnlocksHere: 'Se desbloquea aquí',
  planCompleteBadge: 'Completo',
  plansComingSoonCta: 'Suscripciones próximamente',

  supportModalTitle: 'Reportar problema',
  supportModalSubtitle: 'Ayuda a mejorar la estabilidad de RobVox',
  supportCategoryLabel: '¿En qué área ocurrió el problema?',
  supportCatAudio: 'Audio y narración',
  supportCatVoice: 'Descarga de voz',
  supportCatReading: 'Lectura / PDF',
  supportCatTranslation: 'Traducción',
  supportCatCamera: 'Cámara',
  supportCatOther: 'Otro',
  supportDescriptionLabel: 'Describe lo ocurrido',
  supportDescriptionPlaceholder: 'Ej.: al bloquear la pantalla el audio se pausó...',
  supportScreenshotTitle: 'Captura automática de pantalla (temporal)',
  supportScreenshotRemove: 'Quitar',
  supportScreenshotToggle: 'Incluir captura de esta pantalla en el informe',
  supportPrivacyNotice:
    'Privacidad garantizada: nunca enviamos tus PDFs, textos, notas ni contraseñas. Solo datos técnicos básicos y la captura opcional.',
  supportChannelPreparing: 'Canal de soporte automático en preparación',
  supportSending: 'Preparando...',
  supportSendBtn: 'Enviar informe',
};

const FR: TranslationDictionary = {
  ...EN,
  splashWelcome: 'Bienvenue',
  splashMorning: 'Bonjour',
  splashAfternoon: 'Bon après-midi',
  splashEvening: 'Bonsoir',
  splashSkipHint: 'Touchez pour continuer',

  navShelf: 'Bibliothèque',
  navReader: 'Lecteur',
  navSettings: 'Réglages',
  navAddPdf: 'Ajouter un PDF',
  navVisualStyle: 'Style visuel',
  navHelp: 'Comment utiliser RobVox',

  shelfTitle: 'Bibliothèque',
  shelfSubtitleEmpty: 'Vos PDF enregistrés en toute confidentialité sur votre appareil.',
  shelfBookCountOne: '1 livre dans votre bibliothèque',
  shelfBookCountMany: '{count} livres dans votre bibliothèque',
  shelfSearchPlaceholder: 'Rechercher dans la bibliothèque...',
  shelfSearchClear: 'Effacer la recherche',
  shelfViewGrid: 'Grille',
  shelfViewList: 'Liste',
  shelfFilterAll: 'Tous',
  shelfFilterRecent: 'Récents',
  shelfFilterReading: 'En lecture',
  shelfFilterCompleted: 'Terminés',
  shelfClearFilters: 'Effacer les filtres',
  shelfEmptyTitle: 'Votre bibliothèque personnelle commence ici',
  shelfEmptyCta: 'Importer un premier PDF',
  shelfContinueLabel: 'Reprendre la lecture',
  shelfPageOf: 'Page {page} sur {total}',
  shelfCompletedPct: '{pct}% terminé',
  shelfListenNow: 'Écouter maintenant',
  shelfOfflineBanner: 'Hors ligne — fichiers de votre appareil',

  cardMenuSubtitle: 'Choisissez une action pour ce PDF',
  cardActionRename: 'Renommer',
  cardActionEdit: 'Modifier',
  cardActionDelete: 'Supprimer',
  commonCancel: 'Annuler',
  commonSave: 'Enregistrer',
  commonClose: 'Fermer',
  commonConfirm: 'Confirmer',
  commonUnderstood: 'Compris',
  renameModalTitle: 'Renommer le livre',
  renameInputLabel: 'Nouveau nom',
  renameSaveBtn: 'Enregistrer le nom',
  editModalTitle: 'Modifier le livre',
  editNameLabel: 'Titre du livre',
  deleteModalTitle: 'Supprimer le PDF',
  deleteConfirmQuestion: 'Voulez-vous vraiment supprimer ce PDF de votre appareil ?',
  deleteConfirmSubmit: 'Supprimer',

  installBannerTitle: 'Installer RobVox',
  installBannerDesc: 'Accédez à vos livres depuis l’écran d’accueil, même hors ligne.',
  installBtn: 'Installer l’application',
  installLater: 'Plus tard',
  installInDevice: 'Installer sur l’appareil',

  readerBackToShelf: 'Retour à la bibliothèque',
  readerModePdf: 'PDF Original',
  readerModeReading: 'Mode Lecture',
  readerModeReadingShort: 'Lecture',
  readerTranslate: 'Traduire',
  readerNotes: 'Notes',
  readerPages: 'Pages',
  readerAppearance: 'Apparence',
  readerSelectionCopy: 'Copier',
  readerSelectionHighlight: 'Surligner',
  readerSelectionNote: 'Note',
  readerToastCopied: 'Texte copié',
  readerToastHighlighted: 'Passage surligné',
  readerToastNoteSaved: 'Note enregistrée',
  readerToastHighlightRemoved: 'Surlignage supprimé',
  readerNoteModalTitleNew: 'Ajouter une note',
  readerNoteModalTitleEdit: 'Modifier la note',
  readerNotePlaceholder: 'Écrivez votre note sur ce passage...',
  readerNoteSave: 'Enregistrer la note',
  readerHighlightViewTitle: 'Passage surligné',
  readerHighlightEditNote: 'Modifier la note',
  readerHighlightAddNote: 'Ajouter une note',
  readerHighlightCopyExcerpt: 'Copier le passage',
  readerHighlightRemove: 'Supprimer le surlignage',
  readerHighlightNoNote: 'Aucune note ajoutée à ce passage.',
  readerNotesPanelTitle: 'Surlignages et Notes',
  readerNotesPanelSubtitle: 'Touchez un élément pour aller directement à sa page',
  readerNotesEmptyTitle: 'Aucun surlignage ni note dans ce PDF',
  readerNotesEmptyDesc: 'En Mode PDF, sélectionnez du texte pour copier, surligner en jaune clair ou ajouter une note.',
  readerNotesPageBadge: 'Page {page}',

  settingsTitle: 'Réglages',
  settingsSubtitle: 'Langue, apparence, voix hors ligne, autorisations et données',
  settingsTabGeneral: 'Apparence',
  settingsTabTranslation: 'Traduction',
  settingsTabData: 'Données',
  settingsTabAbout: 'À propos',
  settingsLanguageTitle: 'Langue',
  settingsLanguageDesc: 'Détectée automatiquement ou choisie manuellement.',
  settingsLanguageAuto: 'Automatique (langue de l’appareil)',
  settingsPermissionsTitle: 'Autorisations et Confidentialité',
  settingsPermissionsDesc: 'Consultez la protection du stockage interne et les documents légaux de RobVox.',
  settingsStorageStatusLabel: 'Stockage Interne Protégé',
  settingsStorageProtected: 'Actif et protégé',
  settingsStorageStandard: 'Actif (protection standard)',
  settingsStorageRequestBtn: 'Activer la protection',
  settingsConsentDateLabel: 'Conditions acceptées le',
  settingsReadTermsBtn: 'Conditions d’utilisation',
  settingsReadPrivacyBtn: 'Politique de confidentialité',
  settingsDeviceStorageTitle: 'Stockage de l’appareil',
  settingsRefreshBtn: 'Actualiser',
  settingsStorageUsedLabel: '{used} utilisés',
  settingsBackupTitle: 'Sauvegarde (Progression, Favoris et Glossaire)',
  settingsSaveBackupBtn: 'Enregistrer la sauvegarde',
  settingsRestoreBackupBtn: 'Restaurer',
  settingsFreeSpaceTitle: 'Libérer de l’espace',
  settingsClearBtn: 'Effacer',
  settingsPrivacySectionTitle: 'Confidentialité et sécurité',

  aboutCardTitle: 'À propos de RobVox',
  aboutFieldApp: 'Application',
  aboutFieldOwner: 'Développeur et Propriétaire',
  aboutFieldProducedIn: 'Produit en',
  aboutProducedDate: 'Décembre 2026',
  aboutFieldNote: 'Mention d’auteur',
  aboutAuthorshipNote: 'Application conçue, programmée et propriété exclusive de Robert Wagner Santos Barbosa. © 2026 Tous droits réservés.',
  aboutFooterSignature: 'RobVox • Développé par Robert Wagner Santos Barbosa • © 2026',

  consentTitle: 'Autorisations et Conditions de RobVox',
  consentInstallTitle: 'Confirmer les autorisations pour installer',
  consentSubtitle: 'Avant de commencer, découvrez ce que RobVox utilise pour protéger votre bibliothèque sur l’appareil.',
  consentInstallSubtitle: 'Confirmez les autorisations ci-dessous pour installer RobVox et protéger vos fichiers hors ligne.',
  consentPerm1Title: 'Installation sur l’appareil',
  consentPerm1Desc: 'Ajoute RobVox à l’écran d’accueil pour un accès plein écran et hors ligne.',
  consentPerm2Title: 'Stockage interne protégé',
  consentPerm2Desc: 'Réserve un espace privé et chiffré pour vos PDF, surlignages, notes et voix hors ligne. RobVox n’accède jamais à vos dossiers personnels.',
  consentPerm3Title: 'Audio et lecture en arrière-plan',
  consentPerm3Desc: 'Permet la narration, le contrôle depuis l’écran verrouillé et le téléchargement des voix hors ligne.',
  consentPerm4Title: 'Détection de la langue de l’appareil',
  consentPerm4Desc: 'Usage strictement local pour adapter automatiquement la langue de l’interface.',
  consentCheckboxBefore: 'J’ai lu et j’accepte les autorisations, les ',
  consentCheckboxTerms: 'Conditions d’utilisation',
  consentCheckboxAnd: ' et la ',
  consentCheckboxPrivacy: 'Politique de confidentialité',
  consentCheckboxAfter: ' de RobVox.',
  consentBtnContinue: 'Confirmer et continuer',
  consentBtnInstall: 'Autoriser et installer',
  consentBtnProcessing: 'Confirmation...',

  legalTermsTitle: 'Conditions d’utilisation',
  legalPrivacyTitle: 'Politique de confidentialité',
  legalUpdatedLabel: 'Version 1.0 • Décembre 2026',

  tutorialTitle: 'Comment utiliser RobVox',
  tutorialSkip: 'Passer',
  tutorialPrev: 'Précédent',
  tutorialNext: 'Suivant',
  tutorialFinish: 'Commencer à lire',
  tutorialStepCounter: 'Étape {step} sur {total}',
  tutorialStep1Title: 'Votre Bibliothèque',
  tutorialStep2Title: 'Pages, Surlignages et Notes',
  tutorialStep3Title: 'Narration et Mode Doublé',
  tutorialStep4Title: 'Style et Langue',
  tutorialStep5Title: 'Hors ligne et Confidentialité',

  consentPerm5Title: 'Caméra (optionnelle et à la demande)',
  consentPerm5Desc:
    'Non activée à l’installation. Demandée uniquement lors du premier usage de la lecture par photo, sans enregistrer d’images ni de texte.',
  settingsCameraPermissionLabel: 'Caméra (lecture rapide)',
  settingsCameraPermissionValue: 'À la demande • Aucun enregistrement',

  tutorialStep6Title: 'Lecture Instantanée par Caméra',
  tutorialStep6Desc:
    'Pointez la caméra sur une page imprimée pour l’écouter immédiatement en version originale ou traduite, uniquement en mémoire temporaire.',
  tutorialStep6Tip: 'Aucune photo ni transcription n’est enregistrée et cela ne consomme pas vos limites PDF.',

  cameraReadBtn: 'Lire par caméra',
  cameraConsentTitle: 'Autoriser l’accès à la caméra',
  cameraConsentBody:
    'RobVox a besoin d’accéder à la caméra uniquement pour lire le texte de la photo et vous le narrer. Aucune photo, transcription ou traduction n’est enregistrée.',
  cameraConsentAllow: 'Autoriser la caméra',
  cameraConsentNotNow: 'Pas maintenant',
  cameraVolatileBadge: 'Lecture temporaire • Rien ne sera enregistré',
  cameraGuideHint: 'Alignez la page dans le cadre',
  cameraCaptureBtn: 'Capturer et lire',
  cameraStarting: 'Ouverture de la caméra...',
  cameraReadingImage: 'Lecture du texte de l’image...',
  cameraErrorTitle: 'Impossible d’ouvrir la caméra',
  cameraErrorDenied:
    'L’accès à la caméra a été refusé ou n’est pas disponible sur cet appareil. Vérifiez les autorisations du navigateur et réessayez.',
  cameraErrorRetry: 'Réessayer',
  cameraNoTextTitle: 'Aucun texte lisible trouvé',
  cameraNoTextDesc:
    'Rapprochez légèrement la caméra, améliorez l’éclairage et gardez la page nette.',
  cameraRetakeBtn: 'Prendre une autre photo',
  cameraNewPhotoBtn: 'Nouvelle photo',
  cameraModeOriginal: 'Original',
  cameraModeTranslated: 'Traduit',
  cameraTranslatingNotice: 'Traduction du texte capturé...',
  cameraTranslateNeedsEngine:
    'Pour traduire ce texte, activez la traduction rapide ou téléchargez un pack hors ligne dans les Réglages.',
  cameraEnableQuickTranslate: 'Activer la traduction rapide',
  cameraPlay: 'Écouter',
  cameraPause: 'Pause',
  cameraSentenceCounter: 'Phrase {current} sur {total}',

  audioSettingsTitle: 'Paramètres de Narration Audio',
  sleepTimerTitle: 'Minuteur de Sommeil',
  sleepTimerDesc:
    'Désactivé par défaut pour une lecture continue. Une fois activé, il termine la phrase en cours avant de mettre en pause.',
  sleepTimerOff: 'Désactivé',
  sleepTimer15: '15 min',
  sleepTimer30: '30 min',
  sleepTimer45: '45 min',
  sleepTimer60: '60 min',
  sleepTimerEndOfPage: 'Fin de la page actuelle',
  sleepTimerEndOfPageShort: 'Fin page',
  sleepTimerActivePrefix: 'Actif',
  sleepTimerStatusOff: 'Lecture continue (désactivé)',
  playerVoiceAndSleep: 'Voix & Sommeil',
  playerAudioSheetTitle: 'Narration & Audio',
  playerSpeechSpeed: 'Vitesse de lecture',
  playerNarrationLang: 'Langue de narration',
  playerListening: 'Lecture',
  playerPaused: 'En pause',

  voiceCenterSubtitle:
    'Choisissez la voix intégrée de l’appareil ou téléchargez un pack hors ligne pour écouter sans internet.',
  voiceActivePrefix: 'Active',
  voiceDeviceTitle: 'Voix par Défaut de l’Appareil',
  voiceDeviceBadge: 'Incluse • 0 Mo • Secours automatique',
  voiceDeviceDesc:
    'Fonctionne immédiatement sans téléchargement et prend le relais automatiquement si nécessaire.',
  voiceTestBtn: 'Tester la voix',
  voiceTestingBtn: 'Test en cours...',
  voiceActiveBtn: 'Voix active',
  voiceUseBtn: 'Utiliser',
  voiceDownloadBtn: 'Télécharger',
  voiceRemoveBtn: 'Supprimer',
  voicePiperTitle: 'Pack Voix Actualisée',
  voicePiperBadge: 'Narration Hors Ligne Légère • ~45 Mo',
  voicePiperDesc: 'Voix naturelle, légère et rapide pour écouter sans internet.',
  voicePlusTitle: 'Pack Additionnel Plus',
  voicePlusBadge: 'Voix Expressives Hors Ligne • ~115 Mo',
  voicePlusDesc: 'Inclut les voix Dora et Alex pour une narration hors ligne expressive.',
  themeSepiaDesc: 'Adoucit la luminosité pour des lectures prolongées.',
  themeSepiaUseBtn: 'Utiliser Sépia',

  plusBadgeSoon: 'RobVox Plus • Bientôt',
  plusLimitHeadline: 'Fonctionnalités exclusives RobVox Plus',
  plusLimitBody:
    'L’abonnement RobVox Plus est en préparation pour débloquer des PDF illimités, des voix neurales expressives hors ligne et de futures fonctionnalités avancées.',
  plusBenefit1Title: 'PDF illimités dans votre Bibliothèque',
  plusBenefit1Desc: 'Importez autant de livres, cours et documents que vous souhaitez.',
  plusBenefit2Title: 'Voix neurales expressives (Dora et Alex) 100 % hors ligne',
  plusBenefit2Desc: 'Narration riche et naturelle avec Dora et Alex même sans internet.',
  plusBenefit3Title: 'Accès prioritaire aux futures fonctionnalités avancées',
  plusBenefit3Desc: 'Découvrez en avant-première les prochaines évolutions de lecture et d’audio.',
  updateBannerTitle: 'Nouvelle mise à jour de RobVox disponible.',
  updateBannerSubtitle: 'Vous décidez quand appliquer la nouvelle version.',
  updateApplyNowBtn: 'Mettre à jour',
  updateApplyingBtn: 'Mise à jour...',
  updateKeepCurrentBtn: 'Garder la version actuelle',
  editionSectionTitle: 'Version et Mises à jour',
  editionCurrentLabel: 'Installation actuelle',
  editionBasicLabel: 'Installation Légère',
  editionFullLabel: 'Installation Complète',
  editionVersionLabel: 'Version installée',
  editionInviteTitle: 'Installation Complète disponible',
  editionInviteBody:
    'Vous utilisez l’Installation Légère de RobVox. Souhaitez-vous activer les fonctions complètes (Voix Hors Ligne Actualisée, Lecture Caméra et Traduction Avancée) ?',
  editionUpgradeBtn: 'Passer à l’Installation Complète',
  editionKeepBasicBtn: 'Continuer en Installation Légère',
  editionUpgradedToast: 'Installation Complète de RobVox activée avec succès.',
  editionCheckUpdatesBtn: 'Vérifier les mises à jour',
  editionCheckingUpdatesBtn: 'Vérification...',
  editionUpToDateMsg: 'Vous utilisez déjà la dernière version de RobVox.',
  editionUpdateReadyMsg: 'Une mise à jour est prête à être appliquée dès votre accord.',
  editionUpdateOfflineMsg: 'Connectez-vous à internet pour rechercher des mises à jour.',
  moduleGateCameraTitle: 'Activer la Lecture par Caméra',
  moduleGateCameraDesc:
    'Vous utilisez l’Installation Légère. Souhaitez-vous autoriser et activer la Lecture Instantanée par Caméra maintenant ?',
  moduleGateVoiceTitle: 'Télécharger la Voix Hors Ligne Actualisée',
  moduleGateVoiceDesc:
    'Vous utilisez l’Installation Légère. Souhaitez-vous autoriser le téléchargement du Pack Voix Actualisée ?',
  moduleGateTranslationTitle: 'Télécharger la Traduction Hors Ligne',
  moduleGateTranslationDesc:
    'Vous utilisez l’Installation Légère. Souhaitez-vous autoriser le téléchargement de ce pack de traduction hors ligne ?',
  moduleGateReassurance:
    'Vos livres et réglages restent intacts et vous pouvez supprimer les packs à tout moment.',
  moduleGateConfirmActivate: 'Autoriser et activer',
  moduleGateConfirmDownload: 'Autoriser et télécharger',
  moduleGateNotNowBtn: 'Continuer en Installation Légère',
  plusLockedBadge: 'RobVox Plus',
  plusLockedBtn: 'RobVox Plus',
  plusSubscriptionPreparing: 'Bientôt — Abonnement en préparation',
  plusBackBtn: 'Retour',
  plusSettingsCardTitle: 'Offres RobVox (Free, Basique et Plus)',
  plusSettingsCardDesc:
    'Comparez Free, Basique Mensuel (10 emplacements et voix Faber) et RobVox Plus illimité avec Dora et Alex.',
  plusSettingsCardBtn: 'Comparer les offres',
  commonBack: 'Retour',
  voicePreviewBtn: 'Écouter un extrait',
  voiceTechDetailsBtn: 'Voir les détails techniques',
  planBasicOrPlusBadge: 'Basique ou Plus',
  planUnlockBasicBtn: 'Basique / Plus',
  planCompareShortBtn: 'Voir les offres',
  planPlusActiveSummary: 'PDF, voix, caméra, traduction et hors-ligne illimités',
  basicSlotsCount: '{used} sur {total} emplacements',
  basicQuotaOffline: 'Hors ligne : {used}/{limit} p.',
  basicQuotaCamera: 'Caméra : {used}/{limit}',
  basicQuotaTranslation: 'Traduction : {used}/{limit} p.',
  basicDeleteSlotSwapWarning:
    'Cet emplacement a utilisé tous ses remplacements ce mois-ci. Si vous supprimez ce fichier maintenant, vous ne pourrez en placer un autre qu’au prochain renouvellement mensuel (ou à tout moment avec RobVox Plus).',
  batteryTipTitle: 'Audio continu écran verrouillé (Android)',
  batteryTipDesc:
    'Pour éviter que le système mette en pause la narration en arrière-plan, ouvrez Paramètres Android → Applications → RobVox → Batterie et choisissez « Non restreinte ».',
  autoTranslateOnlineTitle: 'Traduction automatique en ligne',
  autoTranslateOnlineDesc:
    'Traduit automatiquement lorsque vous êtes connecté et poursuit la narration avec les traductions enregistrées hors ligne.',
  settingsSupportTitle: 'Support et Aide',
  settingsSupportReportTitle: 'Un problème rencontré ?',
  settingsSupportReportDesc:
    'Envoyez un rapport technique sécurisé avec capture d’écran facultative pour améliorer RobVox.',
  settingsSupportReportBtn: 'Signaler un problème',

  plansModalTitle: 'Offres RobVox',
  plansModalSubtitle: 'Comparez Free, Basique Mensuel et Plus Mensuel',
  plansHeroHeading: 'Choisissez l’offre adaptée à votre lecture',
  plansHeroSubheading:
    'Vos livres restent protégés sur votre appareil. Les abonnements officiels seront bientôt disponibles.',
  planFreeName: 'Offre Free',
  planFreeTagline: 'Pour découvrir le lecteur',
  planFreeFeat1: '1 PDF sur navigateur ou jusqu’à 5 PDF dans l’app installée',
  planFreeFeat2: 'Aperçu narration vocale (2 pages par PDF, en ligne)',
  planFreeFeat3: 'Style visuel par défaut',
  planBasicName: 'Offre Basique (Mensuel)',
  planBasicTagline: 'Pour la lecture quotidienne',
  planBasicFeat1: '10 emplacements en Bibliothèque (2 remplacements/mois par emplacement)',
  planBasicFeat2: 'Tous les thèmes, mode Sépia, surlignages jaunes et notes PDF',
  planBasicFeat3: 'Narration continue (Voix de l’appareil + Pack Faber)',
  planBasicFeat4: '20 pages narrées hors ligne et 20 pages traduites/mois',
  planBasicFeat5: '10 captures/mois en Lecture par Caméra',
  planPlusName: 'RobVox Plus (Mensuel)',
  planPlusTagline: 'Expérience complète et illimitée',
  planPlusFeat1: 'PDF illimités en Bibliothèque sans limite de remplacements',
  planPlusFeat2: 'Toutes les voix hors ligne : Appareil, Faber, Dora et Alex',
  planPlusFeat3: 'Traduction automatique et Mode Doublé illimités',
  planPlusFeat4: 'Lecture par Caméra et narration 100 % hors ligne illimitées',
  planCurrentBadge: 'Offre actuelle',
  planUnlocksHere: 'Débloqué ici',
  planCompleteBadge: 'Complet',
  plansComingSoonCta: 'Abonnements bientôt disponibles',

  supportModalTitle: 'Signaler un problème',
  supportModalSubtitle: 'Aidez-nous à améliorer la stabilité de RobVox',
  supportCategoryLabel: 'Quelle section a posé problème ?',
  supportCatAudio: 'Audio et narration',
  supportCatVoice: 'Téléchargement de voix',
  supportCatReading: 'Lecture / PDF',
  supportCatTranslation: 'Traduction',
  supportCatCamera: 'Caméra',
  supportCatOther: 'Autre',
  supportDescriptionLabel: 'Décrivez ce qui s’est passé',
  supportDescriptionPlaceholder: 'Ex. : la narration s’est mise en pause écran verrouillé...',
  supportScreenshotTitle: 'Capture d’écran automatique (temporaire)',
  supportScreenshotRemove: 'Supprimer',
  supportScreenshotToggle: 'Inclure cette capture dans le rapport',
  supportPrivacyNotice:
    'Confidentialité garantie : nous n’envoyons jamais vos PDF, textes, notes ou mots de passe.',
  supportChannelPreparing: 'Canal de support automatique en préparation',
  supportSending: 'Préparation...',
  supportSendBtn: 'Envoyer le rapport',
};

const IT: TranslationDictionary = {
  ...EN,
  splashWelcome: 'Benvenuto',
  splashMorning: 'Buongiorno',
  splashAfternoon: 'Buon pomeriggio',
  splashEvening: 'Buonasera',
  splashSkipHint: 'Tocca per continuare',

  navShelf: 'Libreria',
  navReader: 'Lettore',
  navSettings: 'Impostazioni',
  navAddPdf: 'Aggiungi PDF',
  navVisualStyle: 'Stile visivo',
  navHelp: 'Come usare RobVox',

  shelfTitle: 'Libreria',
  shelfSubtitleEmpty: 'I tuoi PDF salvati in modo privato direttamente sul dispositivo.',
  shelfBookCountOne: '1 libro nella tua libreria',
  shelfBookCountMany: '{count} libri nella tua libreria',
  shelfSearchPlaceholder: 'Cerca nella libreria...',
  shelfSearchClear: 'Cancella ricerca',
  shelfViewGrid: 'Griglia',
  shelfViewList: 'Elenco',
  shelfFilterAll: 'Tutti',
  shelfFilterRecent: 'Recenti',
  shelfFilterReading: 'In lettura',
  shelfFilterCompleted: 'Completati',
  shelfClearFilters: 'Cancella filtri',
  shelfEmptyTitle: 'La tua libreria personale inizia qui',
  shelfEmptyCta: 'Importa il primo PDF',
  shelfContinueLabel: 'Riprendi da dove avevi lasciato',
  shelfPageOf: 'Pagina {page} di {total}',
  shelfCompletedPct: '{pct}% completato',
  shelfListenNow: 'Ascolta ora',
  shelfOfflineBanner: 'Offline — file salvati sul dispositivo',

  cardMenuSubtitle: 'Scegli un’azione per questo PDF',
  cardActionRename: 'Rinomina',
  cardActionEdit: 'Modifica',
  cardActionDelete: 'Elimina',
  commonCancel: 'Annulla',
  commonSave: 'Salva',
  commonClose: 'Chiudi',
  commonConfirm: 'Conferma',
  commonUnderstood: 'Ho capito',
  renameModalTitle: 'Rinomina libro',
  renameInputLabel: 'Nuovo nome',
  renameSaveBtn: 'Salva nome',
  editModalTitle: 'Modifica libro',
  editNameLabel: 'Titolo del libro',
  deleteModalTitle: 'Elimina PDF',
  deleteConfirmQuestion: 'Sei sicuro di voler eliminare questo PDF dal dispositivo?',
  deleteConfirmSubmit: 'Elimina',

  installBannerTitle: 'Installa RobVox',
  installBannerDesc: 'Accedi ai tuoi libri dalla schermata iniziale, anche senza internet.',
  installBtn: 'Installa app',
  installLater: 'Non ora',
  installInDevice: 'Installa sul dispositivo',

  readerBackToShelf: 'Torna alla Libreria',
  readerModePdf: 'PDF Originale',
  readerModeReading: 'Modalità Lettura',
  readerModeReadingShort: 'Lettura',
  readerTranslate: 'Traduci',
  readerNotes: 'Note',
  readerPages: 'Pagine',
  readerAppearance: 'Aspetto',
  readerSelectionCopy: 'Copia',
  readerSelectionHighlight: 'Evidenzia',
  readerSelectionNote: 'Nota',
  readerToastCopied: 'Testo copiato',
  readerToastHighlighted: 'Passaggio evidenziato',
  readerToastNoteSaved: 'Nota salvata nel documento',
  readerToastHighlightRemoved: 'Evidenziazione rimossa',
  readerNoteModalTitleNew: 'Aggiungi nota',
  readerNoteModalTitleEdit: 'Modifica nota',
  readerNotePlaceholder: 'Scrivi una nota per questo passaggio...',
  readerNoteSave: 'Salva nota',
  readerHighlightViewTitle: 'Evidenziazione',
  readerHighlightEditNote: 'Modifica nota',
  readerHighlightAddNote: 'Aggiungi nota',
  readerHighlightCopyExcerpt: 'Copia estratto',
  readerHighlightRemove: 'Rimuovi evidenziazione',
  readerHighlightNoNote: 'Nessuna nota aggiunta a questa evidenziazione.',
  readerNotesPanelTitle: 'Evidenziazioni e Note',
  readerNotesPanelSubtitle: 'Tocca un elemento per andare alla pagina corrispondente',
  readerNotesEmptyTitle: 'Nessuna evidenziazione o nota in questo PDF',
  readerNotesEmptyDesc: 'In Modalità PDF, seleziona un testo per copiare, evidenziare in giallo chiaro o salvare una nota.',
  readerNotesPageBadge: 'Pagina {page}',

  settingsTitle: 'Impostazioni',
  settingsSubtitle: 'Lingua, aspetto, voci offline, permessi e dati del dispositivo',
  settingsTabGeneral: 'Aspetto',
  settingsTabTranslation: 'Traduzione',
  settingsTabData: 'Dati',
  settingsTabAbout: 'Info',
  settingsLanguageTitle: 'Lingua',
  settingsLanguageDesc: 'Rilevata automaticamente dal dispositivo o scelta manualmente.',
  settingsLanguageAuto: 'Automatico (lingua del dispositivo)',
  settingsPermissionsTitle: 'Permessi e Privacy',
  settingsPermissionsDesc: 'Controlla la protezione dello spazio interno e consulta i documenti legali di RobVox.',
  settingsStorageStatusLabel: 'Archiviazione Interna Protetta',
  settingsStorageProtected: 'Attiva e protetta',
  settingsStorageStandard: 'Attiva (protezione standard)',
  settingsStorageRequestBtn: 'Richiedi protezione',
  settingsConsentDateLabel: 'Termini confermati il',
  settingsReadTermsBtn: 'Termini di Utilizzo',
  settingsReadPrivacyBtn: 'Informativa sulla Privacy',
  settingsDeviceStorageTitle: 'Spazio sul dispositivo',
  settingsRefreshBtn: 'Aggiorna',
  settingsStorageUsedLabel: '{used} utilizzati',
  settingsBackupTitle: 'Backup (Progressi, Preferiti e Glossario)',
  settingsSaveBackupBtn: 'Salva backup',
  settingsRestoreBackupBtn: 'Ripristina',
  settingsFreeSpaceTitle: 'Libera spazio',
  settingsClearBtn: 'Pulisci',
  settingsPrivacySectionTitle: 'Privacy e sicurezza',

  aboutCardTitle: 'Informazioni su RobVox',
  aboutFieldApp: 'Applicazione',
  aboutFieldOwner: 'Sviluppatore e Proprietario',
  aboutFieldProducedIn: 'Prodotto nel',
  aboutProducedDate: 'Dicembre 2026',
  aboutFieldNote: 'Nota d’Autore',
  aboutAuthorshipNote: 'Applicazione ideata, sviluppata e di proprietà esclusiva di Robert Wagner Santos Barbosa. © 2026 Tutti i diritti riservati.',
  aboutFooterSignature: 'RobVox • Sviluppato da Robert Wagner Santos Barbosa • © 2026',

  consentTitle: 'Permessi e Termini di RobVox',
  consentInstallTitle: 'Conferma i permessi per installare',
  consentSubtitle: 'Prima di iniziare, verifica in modo trasparente cosa utilizza RobVox per proteggere la tua libreria.',
  consentInstallSubtitle: 'Conferma i permessi per installare RobVox nella schermata iniziale e proteggere i tuoi file offline.',
  consentPerm1Title: 'Installazione sul dispositivo',
  consentPerm1Desc: 'Aggiunge RobVox alla schermata iniziale per accesso diretto e uso offline.',
  consentPerm2Title: 'Archiviazione interna protetta',
  consentPerm2Desc: 'Riserva spazio privato e crittografato per PDF, evidenziazioni, note e voci offline. RobVox non accede mai alle tue cartelle personali.',
  consentPerm3Title: 'Audio e riproduzione in background',
  consentPerm3Desc: 'Consente la narrazione, i controlli dalla schermata di blocco e i pacchetti voce offline.',
  consentPerm4Title: 'Rilevamento lingua del dispositivo',
  consentPerm4Desc: 'Usato solo localmente per adattare automaticamente la lingua dell’interfaccia.',
  consentCheckboxBefore: 'Ho letto e accetto i permessi dell’app, i ',
  consentCheckboxTerms: 'Termini di Utilizzo',
  consentCheckboxAnd: ' e l’',
  consentCheckboxPrivacy: 'Informativa sulla Privacy',
  consentCheckboxAfter: ' di RobVox.',
  consentBtnContinue: 'Conferma e continua',
  consentBtnInstall: 'Consenti e installa',
  consentBtnProcessing: 'Conferma in corso...',

  legalTermsTitle: 'Termini di Utilizzo',
  legalPrivacyTitle: 'Informativa sulla Privacy',
  legalUpdatedLabel: 'Versione 1.0 • Dicembre 2026',

  tutorialTitle: 'Come usare RobVox',
  tutorialSkip: 'Salta',
  tutorialPrev: 'Indietro',
  tutorialNext: 'Avanti',
  tutorialFinish: 'Inizia a leggere',
  tutorialStepCounter: 'Passo {step} di {total}',
  tutorialStep1Title: 'La tua Libreria',
  tutorialStep2Title: 'Pagine, Evidenziazioni e Note',
  tutorialStep3Title: 'Narrazione e Modalità Doppiata',
  tutorialStep4Title: 'Stile e Lingua',
  tutorialStep5Title: 'Offline e Privacy',

  consentPerm5Title: 'Fotocamera (opzionale e su richiesta)',
  consentPerm5Desc:
    'Non attivata durante l’installazione. Richiesta solo al primo utilizzo della lettura rapida da foto, senza salvare immagini o testi.',
  settingsCameraPermissionLabel: 'Fotocamera (lettura rapida)',
  settingsCameraPermissionValue: 'Su richiesta • Nessun salvataggio',

  tutorialStep6Title: 'Lettura Istantanea da Fotocamera',
  tutorialStep6Desc:
    'Inquadra qualsiasi pagina stampata per ascoltarla subito in lingua originale o tradotta, esclusivamente in memoria temporanea.',
  tutorialStep6Tip: 'Nessuna foto o trascrizione viene salvata e non riduce il limite di PDF.',

  cameraReadBtn: 'Leggi con fotocamera',
  cameraConsentTitle: 'Consenti accesso alla fotocamera',
  cameraConsentBody:
    'RobVox richiede la fotocamera solo per leggere il testo della foto e narrarlo per te. Nessuna foto, trascrizione o traduzione viene salvata sul dispositivo.',
  cameraConsentAllow: 'Consenti fotocamera',
  cameraConsentNotNow: 'Non ora',
  cameraVolatileBadge: 'Lettura temporanea • Nulla verrà salvato',
  cameraGuideHint: 'Inquadra il testo dentro la cornice',
  cameraCaptureBtn: 'Scatta e leggi',
  cameraStarting: 'Apertura fotocamera...',
  cameraReadingImage: 'Lettura del testo dall’immagine...',
  cameraErrorTitle: 'Impossibile aprire la fotocamera',
  cameraErrorDenied:
    'L’accesso alla fotocamera è stato negato o non è disponibile su questo dispositivo. Controlla i permessi del browser e riprova.',
  cameraErrorRetry: 'Riprova',
  cameraNoTextTitle: 'Nessun testo leggibile trovato',
  cameraNoTextDesc:
    'Avvicina leggermente la fotocamera, migliora l’illuminazione e tieni la pagina nitida.',
  cameraRetakeBtn: 'Scatta un’altra foto',
  cameraNewPhotoBtn: 'Nuova foto',
  cameraModeOriginal: 'Originale',
  cameraModeTranslated: 'Tradotto',
  cameraTranslatingNotice: 'Traduzione del testo acquisito...',
  cameraTranslateNeedsEngine:
    'Per tradurre questo testo, attiva la traduzione rapida o scarica un pacchetto offline nelle Impostazioni.',
  cameraEnableQuickTranslate: 'Attiva traduzione rapida',
  cameraPlay: 'Ascolta',
  cameraPause: 'Pausa',
  cameraSentenceCounter: 'Frase {current} di {total}',

  audioSettingsTitle: 'Impostazioni Narrazione Audio',
  sleepTimerTitle: 'Timer di Spegnimento',
  sleepTimerDesc:
    'Disattivato per impostazione predefinita per lettura continua. Se attivato, conclude la frase corrente prima di mettere in pausa.',
  sleepTimerOff: 'Disattivato',
  sleepTimer15: '15 min',
  sleepTimer30: '30 min',
  sleepTimer45: '45 min',
  sleepTimer60: '60 min',
  sleepTimerEndOfPage: 'Fine pagina corrente',
  sleepTimerEndOfPageShort: 'Fine pag.',
  sleepTimerActivePrefix: 'Attivo',
  sleepTimerStatusOff: 'Lettura continua (disattivato)',
  playerVoiceAndSleep: 'Voce e Timer',
  playerAudioSheetTitle: 'Narrazione e Audio',
  playerSpeechSpeed: 'Velocità voce',
  playerNarrationLang: 'Lingua di narrazione',
  playerListening: 'In riproduzione',
  playerPaused: 'In pausa',

  voiceCenterSubtitle:
    'Scegli la voce immediata del dispositivo o scarica un pacchetto offline per ascoltare senza internet.',
  voiceActivePrefix: 'Attiva',
  voiceDeviceTitle: 'Voce Predefinita del Dispositivo',
  voiceDeviceBadge: 'Inclusa • 0 MB • Riserva automatica',
  voiceDeviceDesc:
    'Funziona subito senza download e subentra automaticamente se un pacchetto offline non è disponibile.',
  voiceTestBtn: 'Prova voce',
  voiceTestingBtn: 'Test in corso...',
  voiceActiveBtn: 'Voce attiva',
  voiceUseBtn: 'Usa voce',
  voiceDownloadBtn: 'Scarica pacchetto',
  voiceRemoveBtn: 'Rimuovi',
  voicePiperTitle: 'Pacchetto Voce Aggiornata',
  voicePiperBadge: 'Narrazione Offline Leggera • ~45 MB',
  voicePiperDesc: 'Voce naturale, leggera e veloce per ascoltare senza internet.',
  voicePlusTitle: 'Pacchetto Aggiuntivo Plus',
  voicePlusBadge: 'Voci Espressive Offline • ~115 MB',
  voicePlusDesc: 'Include le voci Dora e Alex per una narrazione espressiva offline.',
  themeSepiaDesc: 'Attenua la luminosità dello schermo per letture prolungate.',
  themeSepiaUseBtn: 'Usa Seppia',

  plusBadgeSoon: 'RobVox Plus • In arrivo',
  plusLimitHeadline: 'Funzioni esclusive di RobVox Plus',
  plusLimitBody:
    'L’abbonamento RobVox Plus è in preparazione per sbloccare PDF illimitati, voci neurali espressive offline e future funzioni avanzate.',
  plusBenefit1Title: 'PDF illimitati nella Libreria',
  plusBenefit1Desc: 'Importa tutti i libri, dispense e documenti che desideri.',
  plusBenefit2Title: 'Voci neurali espressive (Dora e Alex) 100% offline',
  plusBenefit2Desc: 'Narrazione naturale ed espressiva con Dora e Alex anche senza internet.',
  plusBenefit3Title: 'Accesso prioritario alle future funzioni avanzate',
  plusBenefit3Desc: 'Prova per primo le prossime novità di lettura, audio e traduzione.',
  updateBannerTitle: 'Nuovo aggiornamento di RobVox disponibile.',
  updateBannerSubtitle: 'Decidi tu quando applicare la nuova versione.',
  updateApplyNowBtn: 'Aggiorna ora',
  updateApplyingBtn: 'Aggiornamento...',
  updateKeepCurrentBtn: 'Mantieni versione attuale',
  editionSectionTitle: 'Versione e Aggiornamenti',
  editionCurrentLabel: 'Installazione attuale',
  editionBasicLabel: 'Installazione Leggera',
  editionFullLabel: 'Installazione Completa',
  editionVersionLabel: 'Versione installata',
  editionInviteTitle: 'Installazione Completa disponibile',
  editionInviteBody:
    'Stai usando l’Installazione Leggera di RobVox. Vuoi attivare le funzioni complete (Voce Offline Aggiornata, Lettura da Fotocamera e Traduzione Avanzata)?',
  editionUpgradeBtn: 'Passa a Installazione Completa',
  editionKeepBasicBtn: 'Continua con Installazione Leggera',
  editionUpgradedToast: 'Installazione Completa di RobVox attivata con successo.',
  editionCheckUpdatesBtn: 'Verifica aggiornamenti',
  editionCheckingUpdatesBtn: 'Verifica in corso...',
  editionUpToDateMsg: 'Stai già usando la versione più recente di RobVox.',
  editionUpdateReadyMsg: 'Un nuovo aggiornamento è pronto quando vuoi applicarlo.',
  editionUpdateOfflineMsg: 'Connettiti a internet per cercare nuovi aggiornamenti.',
  moduleGateCameraTitle: 'Attiva Lettura da Fotocamera',
  moduleGateCameraDesc:
    'Stai usando l’Installazione Leggera. Vuoi autorizzare e attivare la Lettura Istantanea da Fotocamera ora?',
  moduleGateVoiceTitle: 'Scarica Voce Offline Aggiornata',
  moduleGateVoiceDesc:
    'Stai usando l’Installazione Leggera. Vuoi autorizzare il download del Pacchetto Voce Aggiornata?',
  moduleGateTranslationTitle: 'Scarica Traduzione Offline',
  moduleGateTranslationDesc:
    'Stai usando l’Installazione Leggera. Vuoi autorizzare il download di questo pacchetto di traduzione offline?',
  moduleGateReassurance:
    'I tuoi libri e preferenze restano intatti e puoi rimuovere i pacchetti scaricati quando vuoi.',
  moduleGateConfirmActivate: 'Autorizza e attiva',
  moduleGateConfirmDownload: 'Autorizza e scarica',
  moduleGateNotNowBtn: 'Continua con Installazione Leggera',
  plusLockedBadge: 'RobVox Plus',
  plusLockedBtn: 'RobVox Plus',
  plusSubscriptionPreparing: 'In arrivo — Abbonamento in preparazione',
  plusBackBtn: 'Indietro',
  plusSettingsCardTitle: 'Piani RobVox (Free, Base e Plus)',
  plusSettingsCardDesc:
    'Confronta Free, Base Mensile (10 slot e voce Faber) e RobVox Plus illimitato con Dora e Alex.',
  plusSettingsCardBtn: 'Confronta piani',
  commonBack: 'Indietro',
  voicePreviewBtn: 'Ascolta anteprima',
  voiceTechDetailsBtn: 'Mostra dettagli tecnici',
  planBasicOrPlusBadge: 'Base o Plus',
  planUnlockBasicBtn: 'Base / Plus',
  planCompareShortBtn: 'Vedi piani',
  planPlusActiveSummary: 'PDF, voci, fotocamera, traduzione e offline illimitati',
  basicSlotsCount: '{used} di {total} slot',
  basicQuotaOffline: 'Offline: {used}/{limit} pag.',
  basicQuotaCamera: 'Foto: {used}/{limit}',
  basicQuotaTranslation: 'Traduzione: {used}/{limit} pag.',
  basicDeleteSlotSwapWarning:
    'Questo slot ha esaurito i cambi mensili. Se elimini questo file ora, potrai inserirne un altro solo al prossimo rinnovo mensile (o in qualsiasi momento con RobVox Plus).',
  batteryTipTitle: 'Audio continuo a schermo bloccato (Android)',
  batteryTipDesc:
    'Per evitare che il sistema metta in pausa la narrazione in background, apri Impostazioni Android → App → RobVox → Batteria e scegli "Senza restrizioni".',
  autoTranslateOnlineTitle: 'Traduzione automatica quando connesso',
  autoTranslateOnlineDesc:
    'Traduce automaticamente con internet e continua a narrare con le traduzioni salvate se la connessione si interrompe.',
  settingsSupportTitle: 'Supporto e Aiuto',
  settingsSupportReportTitle: 'Hai riscontrato un problema?',
  settingsSupportReportDesc:
    'Invia una segnalazione tecnica sicura con cattura schermo facoltativa per migliorare RobVox.',
  settingsSupportReportBtn: 'Segnala problema',

  plansModalTitle: 'Piani RobVox',
  plansModalSubtitle: 'Confronta Free, Base Mensile e Plus Mensile',
  plansHeroHeading: 'Scegli il piano ideale per la tua lettura',
  plansHeroSubheading:
    'I tuoi libri restano protetti sul dispositivo. Gli abbonamenti ufficiali arriveranno presto.',
  planFreeName: 'Piano Free',
  planFreeTagline: 'Per provare il lettore',
  planFreeFeat1: '1 PDF nel browser o fino a 5 PDF nell’app installata',
  planFreeFeat2: 'Anteprima narrazione vocale (2 pagine per PDF, online)',
  planFreeFeat3: 'Stile visivo predefinito',
  planBasicName: 'Piano Base (Mensile)',
  planBasicTagline: 'Per lettura e studio quotidiani',
  planBasicFeat1: '10 slot in Libreria (fino a 2 cambi al mese per slot)',
  planBasicFeat2: 'Tutti i temi, modalità Seppia, evidenziazioni gialle e note PDF',
  planBasicFeat3: 'Narrazione continua (Voce dispositivo + Pacchetto Faber)',
  planBasicFeat4: '20 pagine narrate offline e 20 pagine tradotte al mese',
  planBasicFeat5: '10 acquisizioni/mese in Lettura da Fotocamera',
  planPlusName: 'RobVox Plus (Mensile)',
  planPlusTagline: 'Esperienza completa e illimitata',
  planPlusFeat1: 'PDF illimitati in Libreria senza limiti di cambio',
  planPlusFeat2: 'Tutte le voci offline: Dispositivo, Faber, Dora e Alex',
  planPlusFeat3: 'Traduzione automatica e Modalità Doppiata illimitate',
  planPlusFeat4: 'Lettura da Fotocamera e narrazione 100% offline illimitate',
  planCurrentBadge: 'Piano attuale',
  planUnlocksHere: 'Sbloccato qui',
  planCompleteBadge: 'Completo',
  plansComingSoonCta: 'Abbonamenti in arrivo',

  supportModalTitle: 'Segnala un problema',
  supportModalSubtitle: 'Aiutaci a migliorare la stabilità di RobVox',
  supportCategoryLabel: 'In quale sezione si è verificato il problema?',
  supportCatAudio: 'Audio e narrazione',
  supportCatVoice: 'Download voce',
  supportCatReading: 'Lettura / PDF',
  supportCatTranslation: 'Traduzione',
  supportCatCamera: 'Fotocamera',
  supportCatOther: 'Altro',
  supportDescriptionLabel: 'Descrivi cosa è successo',
  supportDescriptionPlaceholder: 'Es.: l’audio si è messo in pausa bloccando lo schermo...',
  supportScreenshotTitle: 'Cattura schermo automatica (temporanea)',
  supportScreenshotRemove: 'Rimuovi',
  supportScreenshotToggle: 'Includi questa cattura nella segnalazione',
  supportPrivacyNotice:
    'Privacy garantita: non inviamo mai i tuoi PDF, testi, note o password.',
  supportChannelPreparing: 'Canale di supporto automatico in preparazione',
  supportSending: 'Preparazione...',
  supportSendBtn: 'Invia segnalazione',
};

const DE: TranslationDictionary = {
  ...EN,
  splashWelcome: 'Willkommen',
  splashMorning: 'Guten Morgen',
  splashAfternoon: 'Guten Tag',
  splashEvening: 'Guten Abend',
  splashSkipHint: 'Tippen zum Fortfahren',

  navShelf: 'Regal',
  navReader: 'Leser',
  navSettings: 'Einstellungen',
  navAddPdf: 'PDF hinzufügen',
  navVisualStyle: 'Darstellung',
  navHelp: 'RobVox Anleitung',

  shelfTitle: 'Regal',
  shelfSubtitleEmpty: 'Deine PDFs privat direkt auf deinem Gerät gespeichert.',
  shelfBookCountOne: '1 Buch in deinem Regal',
  shelfBookCountMany: '{count} Bücher in deinem Regal',
  shelfSearchPlaceholder: 'Im Regal suchen...',
  shelfSearchClear: 'Suche löschen',
  shelfViewGrid: 'Raster',
  shelfViewList: 'Liste',
  shelfFilterAll: 'Alle',
  shelfFilterRecent: 'Zuletzt',
  shelfFilterReading: 'Am Lesen',
  shelfFilterCompleted: 'Fertig',
  shelfClearFilters: 'Filter zurücksetzen',
  shelfEmptyTitle: 'Deine persönliche Bibliothek beginnt hier',
  shelfEmptyCta: 'Erstes PDF importieren',
  shelfContinueLabel: 'Weiterlesen',
  shelfPageOf: 'Seite {page} von {total}',
  shelfCompletedPct: '{pct}% gelesen',
  shelfListenNow: 'Jetzt anhören',
  shelfOfflineBanner: 'Offline — Dateien auf diesem Gerät',

  cardMenuSubtitle: 'Wähle eine Aktion für dieses PDF',
  cardActionRename: 'Umbenennen',
  cardActionEdit: 'Bearbeiten',
  cardActionDelete: 'Löschen',
  commonCancel: 'Abbrechen',
  commonSave: 'Speichern',
  commonClose: 'Schließen',
  commonConfirm: 'Bestätigen',
  commonUnderstood: 'Verstanden',
  renameModalTitle: 'Buch umbenennen',
  renameInputLabel: 'Neuer Name',
  renameSaveBtn: 'Namen speichern',
  editModalTitle: 'Buch bearbeiten',
  editNameLabel: 'Buchtitel',
  deleteModalTitle: 'PDF löschen',
  deleteConfirmQuestion: 'Möchtest du dieses PDF wirklich von deinem Gerät löschen?',
  deleteConfirmSubmit: 'Löschen',

  installBannerTitle: 'RobVox installieren',
  installBannerDesc: 'Öffne deine Bücher direkt vom Startbildschirm, auch offline.',
  installBtn: 'App installieren',
  installLater: 'Später',
  installInDevice: 'Auf Gerät installieren',

  readerBackToShelf: 'Zurück zum Regal',
  readerModePdf: 'Original-PDF',
  readerModeReading: 'Lesemodus',
  readerModeReadingShort: 'Lesen',
  readerTranslate: 'Übersetzen',
  readerNotes: 'Notizen',
  readerPages: 'Seiten',
  readerAppearance: 'Darstellung',
  readerSelectionCopy: 'Kopieren',
  readerSelectionHighlight: 'Markieren',
  readerSelectionNote: 'Notiz',
  readerToastCopied: 'Text kopiert',
  readerToastHighlighted: 'Textstelle markiert',
  readerToastNoteSaved: 'Notiz gespeichert',
  readerToastHighlightRemoved: 'Markierung entfernt',
  readerNoteModalTitleNew: 'Notiz hinzufügen',
  readerNoteModalTitleEdit: 'Notiz bearbeiten',
  readerNotePlaceholder: 'Schreibe deine Notiz zu dieser Textstelle...',
  readerNoteSave: 'Notiz speichern',
  readerHighlightViewTitle: 'Markierung im Dokument',
  readerHighlightEditNote: 'Notiz bearbeiten',
  readerHighlightAddNote: 'Notiz hinzufügen',
  readerHighlightCopyExcerpt: 'Auszug kopieren',
  readerHighlightRemove: 'Markierung entfernen',
  readerHighlightNoNote: 'Noch keine Notiz zu dieser Markierung.',
  readerNotesPanelTitle: 'Markierungen & Notizen',
  readerNotesPanelSubtitle: 'Tippe auf einen Eintrag, um direkt zur Seite zu springen',
  readerNotesEmptyTitle: 'Keine Markierungen oder Notizen in diesem PDF',
  readerNotesEmptyDesc: 'Wähle im PDF-Modus beliebigen Text aus, um ihn zu kopieren, hellgelb zu markieren oder eine Notiz zu speichern.',
  readerNotesPageBadge: 'Seite {page}',

  settingsTitle: 'Einstellungen',
  settingsSubtitle: 'Sprache, Design, Offline-Stimmen, Berechtigungen und Speicher',
  settingsTabGeneral: 'Design',
  settingsTabTranslation: 'Übersetzung',
  settingsTabData: 'Daten',
  settingsTabAbout: 'Über',
  settingsLanguageTitle: 'Sprache',
  settingsLanguageDesc: 'Automatisch vom Gerät erkannt oder manuell gewählt.',
  settingsLanguageAuto: 'Automatisch (Gerätesprache)',
  settingsPermissionsTitle: 'Berechtigungen & Datenschutz',
  settingsPermissionsDesc: 'Prüfe den Schutz des internen Speichers und lies die rechtlichen Hinweise von RobVox.',
  settingsStorageStatusLabel: 'Geschützter Interner Speicher',
  settingsStorageProtected: 'Aktiv & geschützt',
  settingsStorageStandard: 'Aktiv (Standardschutz)',
  settingsStorageRequestBtn: 'Schutz anfordern',
  settingsConsentDateLabel: 'Bedingungen bestätigt am',
  settingsReadTermsBtn: 'Nutzungsbedingungen',
  settingsReadPrivacyBtn: 'Datenschutzerklärung',
  settingsDeviceStorageTitle: 'Gerätespeicher',
  settingsRefreshBtn: 'Aktualisieren',
  settingsStorageUsedLabel: '{used} belegt',
  settingsBackupTitle: 'Sicherung (Fortschritt, Favoriten & Glossar)',
  settingsSaveBackupBtn: 'Sicherung speichern',
  settingsRestoreBackupBtn: 'Wiederherstellen',
  settingsFreeSpaceTitle: 'Speicher freigeben',
  settingsClearBtn: 'Leeren',
  settingsPrivacySectionTitle: 'Datenschutz & Sicherheit',

  aboutCardTitle: 'Über RobVox',
  aboutFieldApp: 'Anwendung',
  aboutFieldOwner: 'Entwickler & Eigentümer',
  aboutFieldProducedIn: 'Erstellt im',
  aboutProducedDate: 'Dezember 2026',
  aboutFieldNote: 'Urheberrechtshinweis',
  aboutAuthorshipNote: 'Anwendung konzipiert, programmiert und im Alleineigentum von Robert Wagner Santos Barbosa. © 2026 Alle Rechte vorbehalten.',
  aboutFooterSignature: 'RobVox • Entwickelt von Robert Wagner Santos Barbosa • © 2026',

  consentTitle: 'RobVox Berechtigungen & Bedingungen',
  consentInstallTitle: 'Berechtigungen zum Installieren bestätigen',
  consentSubtitle: 'Prüfe vor dem Start transparent, was RobVox zum Schutz deiner Bibliothek benötigt.',
  consentInstallSubtitle: 'Bestätige die Berechtigungen, um RobVox auf deinem Startbildschirm zu installieren.',
  consentPerm1Title: 'Installation auf dem Gerät',
  consentPerm1Desc: 'Fügt RobVox zum Startbildschirm für Vollbild- und Offline-Nutzung hinzu.',
  consentPerm2Title: 'Geschützter interner Speicher',
  consentPerm2Desc: 'Reserviert privaten, verschlüsselten Speicher für PDFs, Markierungen, Notizen und Offline-Stimmen. RobVox greift niemals auf persönliche Ordner zu.',
  consentPerm3Title: 'Audio & Hintergrundwiedergabe',
  consentPerm3Desc: 'Ermöglicht Vorlesen, Sperrbildschirm-Steuerung und Offline-Stimmpakete.',
  consentPerm4Title: 'Gerätesprache erkennen',
  consentPerm4Desc: 'Rein lokale Nutzung zur automatischen Anpassung der Sprache.',
  consentCheckboxBefore: 'Ich habe die App-Berechtigungen, die ',
  consentCheckboxTerms: 'Nutzungsbedingungen',
  consentCheckboxAnd: ' und die ',
  consentCheckboxPrivacy: 'Datenschutzerklärung',
  consentCheckboxAfter: ' von RobVox gelesen und stimme zu.',
  consentBtnContinue: 'Bestätigen und fortfahren',
  consentBtnInstall: 'Zulassen und installieren',
  consentBtnProcessing: 'Wird bestätigt...',

  legalTermsTitle: 'Nutzungsbedingungen',
  legalPrivacyTitle: 'Datenschutzerklärung',
  legalUpdatedLabel: 'Version 1.0 • Dezember 2026',

  tutorialTitle: 'RobVox Anleitung',
  tutorialSkip: 'Überspringen',
  tutorialPrev: 'Zurück',
  tutorialNext: 'Weiter',
  tutorialFinish: 'Jetzt lesen',
  tutorialStepCounter: 'Schritt {step} von {total}',
  tutorialStep1Title: 'Dein Regal',
  tutorialStep2Title: 'Seiten, Markierungen & Notizen',
  tutorialStep3Title: 'Vorlesen & Übersetzungsmodus',
  tutorialStep4Title: 'Design & Sprache',
  tutorialStep5Title: 'Offline & Datenschutz',

  consentPerm5Title: 'Kamera (optional & auf Abruf)',
  consentPerm5Desc:
    'Wird bei der Installation nicht aktiviert. Erst bei der ersten Nutzung des schnellen Fotolesens angefragt, ohne Bilder oder Texte zu speichern.',
  settingsCameraPermissionLabel: 'Kamera (Schnelllesen)',
  settingsCameraPermissionValue: 'Auf Abruf • Keine Speicherung',

  tutorialStep6Title: 'Sofortiges Lesen per Kamera',
  tutorialStep6Desc:
    'Richte die Kamera auf eine gedruckte Seite, um sie sofort im Original oder übersetzt anzuhören – ausschließlich im temporären Speicher.',
  tutorialStep6Tip: 'Weder Fotos noch Texte werden gespeichert und es zählt nicht gegen das PDF-Limit.',

  cameraReadBtn: 'Mit Kamera lesen',
  cameraConsentTitle: 'Kamerazugriff erlauben',
  cameraConsentBody:
    'RobVox benötigt den Kamerazugriff nur, um Text auf dem Foto zu erkennen und vorzulesen. Weder Fotos noch Transkriptionen oder Übersetzungen werden gespeichert.',
  cameraConsentAllow: 'Kamera erlauben',
  cameraConsentNotNow: 'Nicht jetzt',
  cameraVolatileBadge: 'Temporäres Lesen • Nichts wird gespeichert',
  cameraGuideHint: 'Seite im Rahmen ausrichten',
  cameraCaptureBtn: 'Aufnehmen & lesen',
  cameraStarting: 'Kamera wird geöffnet...',
  cameraReadingImage: 'Text im Bild wird erkannt...',
  cameraErrorTitle: 'Kamera konnte nicht geöffnet werden',
  cameraErrorDenied:
    'Der Kamerazugriff wurde verweigert oder ist auf diesem Gerät nicht verfügbar. Prüfe die Browser-Berechtigungen und versuche es erneut.',
  cameraErrorRetry: 'Erneut versuchen',
  cameraNoTextTitle: 'Kein lesbarer Text gefunden',
  cameraNoTextDesc:
    'Halte die Kamera etwas näher, sorge für gutes Licht und eine scharfe Aufnahme.',
  cameraRetakeBtn: 'Neues Foto aufnehmen',
  cameraNewPhotoBtn: 'Neues Foto',
  cameraModeOriginal: 'Original',
  cameraModeTranslated: 'Übersetzt',
  cameraTranslatingNotice: 'Erkannter Text wird übersetzt...',
  cameraTranslateNeedsEngine:
    'Aktiviere die schnelle Online-Übersetzung oder lade ein Offline-Paket in den Einstellungen.',
  cameraEnableQuickTranslate: 'Schnellübersetzung aktivieren',
  cameraPlay: 'Anhören',
  cameraPause: 'Pause',
  cameraSentenceCounter: 'Satz {current} von {total}',

  audioSettingsTitle: 'Audio-Vorleseeinstellungen',
  sleepTimerTitle: 'Schlaf-Timer',
  sleepTimerDesc:
    'Standardmäßig deaktiviert für durchgehendes Vorlesen. Wenn aktiv, wird der aktuelle Satz vor dem Pausieren sauber beendet.',
  sleepTimerOff: 'Deaktiviert',
  sleepTimer15: '15 Min.',
  sleepTimer30: '30 Min.',
  sleepTimer45: '45 Min.',
  sleepTimer60: '60 Min.',
  sleepTimerEndOfPage: 'Ende der aktuellen Seite',
  sleepTimerEndOfPageShort: 'Seitenende',
  sleepTimerActivePrefix: 'Aktiv',
  sleepTimerStatusOff: 'Durchgehendes Lesen (aus)',
  playerVoiceAndSleep: 'Stimme & Timer',
  playerAudioSheetTitle: 'Vorlesen & Audio',
  playerSpeechSpeed: 'Sprechgeschwindigkeit',
  playerNarrationLang: 'Vorlesesprache',
  playerListening: 'Wiedergabe',
  playerPaused: 'Pausiert',

  voiceCenterSubtitle:
    'Wähle die sofort verfügbare Gerätestimme oder lade ein Offline-Paket zum Hören ohne Internet.',
  voiceActivePrefix: 'Aktiv',
  voiceDeviceTitle: 'Standard-Gerätestimme',
  voiceDeviceBadge: 'Enthalten • 0 MB • Automatischer Ersatz',
  voiceDeviceDesc:
    'Funktioniert sofort ohne Download und springt automatisch ein, falls ein Offline-Paket nicht verfügbar ist.',
  voiceTestBtn: 'Stimme testen',
  voiceTestingBtn: 'Testet...',
  voiceActiveBtn: 'Aktive Stimme',
  voiceUseBtn: 'Stimme nutzen',
  voiceDownloadBtn: 'Paket laden',
  voiceRemoveBtn: 'Entfernen',
  voicePiperTitle: 'Aktualisiertes Stimmpaket',
  voicePiperBadge: 'Leichtes Offline-Vorlesen • ~45 MB',
  voicePiperDesc: 'Natürliche, leichte und schnelle Stimme für langes Hören ohne Internet.',
  voicePlusTitle: 'Zusatzpaket Plus',
  voicePlusBadge: 'Ausdrucksstarke Offline-Stimmen • ~115 MB',
  voicePlusDesc: 'Enthält die ausdrucksstarken Stimmen Dora und Alex für Offline-Narration.',
  themeSepiaDesc: 'Reduziert die Bildschirmhelligkeit für längeres Lesen.',
  themeSepiaUseBtn: 'Sepia nutzen',

  plusBadgeSoon: 'RobVox Plus • Demnächst',
  plusLimitHeadline: 'Exklusive RobVox Plus Funktionen',
  plusLimitBody:
    'Das RobVox Plus Abo wird vorbereitet, um unbegrenzte PDFs, ausdrucksstarke Offline-Stimmen und künftige Profi-Funktionen freizuschalten.',
  plusBenefit1Title: 'Unbegrenzte PDFs im Regal',
  plusBenefit1Desc: 'Importiere so viele Bücher, Skripte und Dokumente wie du möchtest.',
  plusBenefit2Title: 'Ausdrucksstarke neuronale Stimmen (Dora & Alex) 100 % offline',
  plusBenefit2Desc: 'Lebendige, natürliche Sprachausgabe mit Dora und Alex auch ohne Internet.',
  plusBenefit3Title: 'Bevorzugter Zugang zu künftigen Funktionen',
  plusBenefit3Desc: 'Erhalte neue Lese-, Audio- und Übersetzungsfunktionen zuerst.',
  updateBannerTitle: 'Neues RobVox Update verfügbar.',
  updateBannerSubtitle: 'Du entscheidest, wann die neue Version aktiviert wird.',
  updateApplyNowBtn: 'Jetzt aktualisieren',
  updateApplyingBtn: 'Wird aktualisiert...',
  updateKeepCurrentBtn: 'Aktuelle Version behalten',
  editionSectionTitle: 'Version & Updates',
  editionCurrentLabel: 'Aktuelle Installation',
  editionBasicLabel: 'Leichte Installation',
  editionFullLabel: 'Vollständige Installation',
  editionVersionLabel: 'Installierte Version',
  editionInviteTitle: 'Vollständige Installation verfügbar',
  editionInviteBody:
    'Du nutzt die Leichte Installation von RobVox. Möchtest du die vollständigen Module aktivieren (Aktualisierte Offline-Stimme, Kamera-Lesen und Erweiterte Übersetzung)?',
  editionUpgradeBtn: 'Auf Vollständige Installation aktualisieren',
  editionKeepBasicBtn: 'Bei Leichter Installation bleiben',
  editionUpgradedToast: 'Vollständige Installation von RobVox erfolgreich aktiviert.',
  editionCheckUpdatesBtn: 'Nach Updates suchen',
  editionCheckingUpdatesBtn: 'Suche läuft...',
  editionUpToDateMsg: 'Du verwendest bereits die neueste Version von RobVox.',
  editionUpdateReadyMsg: 'Ein neues Update steht bereit, sobald du es bestätigst.',
  editionUpdateOfflineMsg: 'Verbinde dich mit dem Internet, um nach Updates zu suchen.',
  moduleGateCameraTitle: 'Kamera-Lesen aktivieren',
  moduleGateCameraDesc:
    'Du nutzt die Leichte Installation. Möchtest du das sofortige Kamera-Lesen jetzt autorisieren und aktivieren?',
  moduleGateVoiceTitle: 'Aktualisierte Offline-Stimme laden',
  moduleGateVoiceDesc:
    'Du nutzt die Leichte Installation. Möchtest du den Download des aktualisierten Stimmpakets jetzt autorisieren?',
  moduleGateTranslationTitle: 'Offline-Übersetzung laden',
  moduleGateTranslationDesc:
    'Du nutzt die Leichte Installation. Möchtest du den Download dieses Offline-Übersetzungspakets jetzt autorisieren?',
  moduleGateReassurance:
    'Deine Bücher und Einstellungen bleiben erhalten und geladene Pakete lassen sich jederzeit entfernen.',
  moduleGateConfirmActivate: 'Autorisieren & aktivieren',
  moduleGateConfirmDownload: 'Autorisieren & laden',
  moduleGateNotNowBtn: 'Bei Leichter Installation bleiben',
  plusLockedBadge: 'RobVox Plus',
  plusLockedBtn: 'RobVox Plus',
  plusSubscriptionPreparing: 'Demnächst — Abo in Vorbereitung',
  plusBackBtn: 'Zurück',
  plusSettingsCardTitle: 'RobVox Tarife (Free, Basis & Plus)',
  plusSettingsCardDesc:
    'Vergleiche Free, Monatlich Basis (10 Plätze & Faber-Stimme) und unbegrenztes RobVox Plus mit Dora & Alex.',
  plusSettingsCardBtn: 'Tarife vergleichen',
  commonBack: 'Zurück',
  voicePreviewBtn: 'Hörprobe',
  voiceTechDetailsBtn: 'Technische Details anzeigen',
  planBasicOrPlusBadge: 'Basis oder Plus',
  planUnlockBasicBtn: 'Basis / Plus',
  planCompareShortBtn: 'Tarife ansehen',
  planPlusActiveSummary: 'Unbegrenzte PDFs, Stimmen, Kamera, Übersetzung & Offline',
  basicSlotsCount: '{used} von {total} Plätzen',
  basicQuotaOffline: 'Offline: {used}/{limit} S.',
  basicQuotaCamera: 'Kamera: {used}/{limit}',
  basicQuotaTranslation: 'Übersetzung: {used}/{limit} S.',
  basicDeleteSlotSwapWarning:
    'Dieser Platz hat alle monatlichen Wechsel verbraucht. Wenn du diese Datei jetzt löschst, kannst du erst bei der nächsten monatlichen Verlängerung eine neue einsetzen (oder jederzeit mit RobVox Plus).',
  batteryTipTitle: 'Wiedergabe bei gesperrtem Bildschirm (Android)',
  batteryTipDesc:
    'Damit das System die Wiedergabe im Hintergrund nicht pausiert, öffne Android-Einstellungen → Apps → RobVox → Akku und wähle „Nicht eingeschränkt“.',
  autoTranslateOnlineTitle: 'Automatisch übersetzen wenn online',
  autoTranslateOnlineDesc:
    'Übersetzt automatisch bei Internetverbindung und liest mit gespeicherten Übersetzungen nahtlos weiter, wenn die Verbindung abbricht.',
  settingsSupportTitle: 'Support & Hilfe',
  settingsSupportReportTitle: 'Problem gefunden?',
  settingsSupportReportDesc:
    'Sende einen sicheren Diagnosebericht mit optionalem Screenshot, um RobVox zu verbessern.',
  settingsSupportReportBtn: 'Problem melden',

  plansModalTitle: 'RobVox Tarife',
  plansModalSubtitle: 'Vergleiche Free, Monatlich Basis und Monatlich Plus',
  plansHeroHeading: 'Wähle den passenden Tarif für dein Lesen',
  plansHeroSubheading:
    'Deine Bücher bleiben auf deinem Gerät geschützt. Offizielle Abos starten in Kürze.',
  planFreeName: 'Free-Tarif',
  planFreeTagline: 'Zum Ausprobieren',
  planFreeFeat1: '1 PDF im Browser oder bis zu 5 PDFs in der installierten App',
  planFreeFeat2: 'Hörprobe der Vorlesefunktion (2 Seiten pro PDF, online)',
  planFreeFeat3: 'Standard-Erscheinungsbild',
  planBasicName: 'Basis-Tarif (Monatlich)',
  planBasicTagline: 'Für tägliches Lesen und Lernen',
  planBasicFeat1: '10 Regalplätze (bis zu 2 Wechsel pro Platz im Monat)',
  planBasicFeat2: 'Alle Designs, Sepia-Modus, PDF-Markierungen und Notizen',
  planBasicFeat3: 'Kontinuierliches Vorlesen (Gerätestimme + Faber-Paket)',
  planBasicFeat4: '20 Offline-Vorleseseiten und 20 übersetzte Seiten/Monat',
  planBasicFeat5: '10 Kamera-Aufnahmen/Monat',
  planPlusName: 'RobVox Plus (Monatlich)',
  planPlusTagline: 'Komplett und unbegrenzt',
  planPlusFeat1: 'Unbegrenzte PDFs im Regal ohne Wechsellimit',
  planPlusFeat2: 'Alle Offline-Stimmen: Gerät, Faber, Dora & Alex',
  planPlusFeat3: 'Unbegrenzte Auto-Übersetzung & Synchron-Modus',
  planPlusFeat4: 'Unbegrenztes Kamera-Lesen & 100 % Offline-Vorlesen',
  planCurrentBadge: 'Aktueller Tarif',
  planUnlocksHere: 'Hier freigeschaltet',
  planCompleteBadge: 'Komplett',
  plansComingSoonCta: 'Abos bald verfügbar',

  supportModalTitle: 'Problem melden',
  supportModalSubtitle: 'Hilf mit, RobVox noch stabiler zu machen',
  supportCategoryLabel: 'In welchem Bereich trat das Problem auf?',
  supportCatAudio: 'Audio & Vorlesen',
  supportCatVoice: 'Stimm-Download',
  supportCatReading: 'Lesen / PDF',
  supportCatTranslation: 'Übersetzung',
  supportCatCamera: 'Kamera',
  supportCatOther: 'Sonstiges',
  supportDescriptionLabel: 'Beschreibe kurz, was passiert ist',
  supportDescriptionPlaceholder: 'z. B. beim Sperren des Bildschirms wurde das Audio pausiert...',
  supportScreenshotTitle: 'Automatischer Screenshot (temporär)',
  supportScreenshotRemove: 'Entfernen',
  supportScreenshotToggle: 'Screenshot diesem Bericht beifügen',
  supportPrivacyNotice:
    'Datenschutz garantiert: Wir senden niemals PDFs, Texte, Notizen oder Passwörter.',
  supportChannelPreparing: 'Automatischer Support-Kanal in Vorbereitung',
  supportSending: 'Wird vorbereitet...',
  supportSendBtn: 'Bericht senden',
};

export const I18N_DICTIONARIES: Record<SupportedUiLanguage, TranslationDictionary> = {
  pt: PT,
  en: EN,
  es: ES,
  fr: FR,
  it: IT,
  de: DE,
};

export function getDictionary(lang: SupportedUiLanguage): TranslationDictionary {
  return I18N_DICTIONARIES[lang] ?? EN;
}

export function getTimeOfDayGreeting(lang: SupportedUiLanguage, hour: number): {
  welcome: string;
  greeting: string;
  period: DayPeriod;
} {
  const dict = getDictionary(lang);
  const period = getDayPeriodForHour(hour);
  const greeting =
    period === 'morning'
      ? dict.splashMorning
      : period === 'afternoon'
        ? dict.splashAfternoon
        : dict.splashEvening;
  return {
    welcome: dict.splashWelcome,
    greeting,
    period,
  };
}
