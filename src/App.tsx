/**
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 */

import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { LibraryView } from './components/LibraryView';
import { PublicLibraryView } from './components/PublicLibraryView';
import {
  PublicBookReaderView,
  PUBLIC_BOOK_SESSION_PREFIX,
} from './components/PublicBookReaderView';
import { ReaderView } from './components/ReaderView';
import {
  getAllDownloadedPublicBooks,
  type DownloadedPublicBook,
} from './services/publicLibraryStorage';
import { SettingsModal, type SelectiveCacheCounts } from './components/SettingsModal';
import { AppShellNav, type AppNavTab } from './components/AppShellNav';
import { AppUpdateToast } from './components/AppUpdateToast';
import { UpdateModal } from './components/UpdateModal';
import {
  checkForUnifiedAppUpdate,
  detectUpdatePlatform,
  subscribeOpenUpdateModal,
  type UnifiedUpdateInfo,
} from './services/updateService';
import { FloatingMiniPlayer } from './components/FloatingMiniPlayer';
import { InstallBanner } from './components/InstallBanner';
import { InteractiveTutorialModal } from './components/InteractiveTutorialModal';
import { ModuleUpgradeModal } from './components/ModuleUpgradeModal';
import { PermissionsConsentModal } from './components/PermissionsConsentModal';
import { ProfileModal } from './components/ProfileModal';
import { ScientificSearchModal } from './components/ScientificSearchModal';
import { SplashScreen } from './components/SplashScreen';
import { ToastHost, type ToastMessage } from './components/ToastHost';
import {
  requiresBasicEditionModuleAuthorization,
  type FullEditionModuleId,
} from './utils/appEdition';
import {
  readSeenFlag,
  TUTORIAL_SEEN_STORAGE_KEY,
  writeSeenFlag,
} from './utils/onboardingState';

// Strictly lazy-loaded so OCR / Camera engine never enters the lightweight Basic bundle on startup
const LazyCameraReaderModal = lazy(() =>
  import('./components/CameraReaderModal').then((m) => ({ default: m.CameraReaderModal }))
);
import { AppInstallProvider, useAppInstall } from './contexts/AppInstallContext';
import { AboutModalProvider } from './contexts/AboutModalContext';
import { LicenseProvider, useAppLicense } from './contexts/LicenseContext';
import {
  applyActivePaletteToDocument,
  persistThemeProfileHint,
  triggerSmoothThemeTransition,
} from './utils/themePalette';
import { usePagePaper } from './hooks/usePagePaper';
import { useHistoryBackClose } from './hooks/useHistoryBackClose';
import { I18nProvider, useI18n } from './contexts/I18nContext';
import { TranslationProvider } from './contexts/TranslationContext';
import { TTSProvider, useTTS } from './contexts/TTSContext';
import {
  clearAllGlossaryEntries,
  clearAllTranslationPacks,
  clearAllVoicePacks,
  clearTranslationCache,
  deleteBook,
  getAllBooks,
  getAllGlossaryEntries,
  getAllTranslationPacks,
  getAllVoicePacks,
  getBookBlob,
  getConsentRecord,
  getPreferences,
  getStorageSummary,
  getTranslationCacheCount,
  requestPersistentStorage,
  saveBookWithBlob,
  saveGlossaryEntry,
  savePreferences,
  updateBook,
} from './services/storage';
import {
  DebouncedCloudProgressSync,
  deleteBookFromCloud,
  pullCloudLibraryForLicense,
  uploadBookToCloudIfEligible,
} from './services/cloudSyncService';
import { inspectPdfForImport } from './services/pdfEngine';
import {
  consumeSharedPdfsFromCache,
  registerRobVoxServiceWorker,
} from './services/pwa';
import { subscribeAndroidSharePdf } from './reader3d/androidShareIntent';
import { clearStructuredPagesForBook } from './storage/structuredPageDb';
import { nativeCacheRepo } from './storage/nativeCacheRepo';
import { createStarterSamplePdfs } from './utils/samplePdfGenerator';
import {
  buildRobVoxBackupPayload,
  MAX_BACKUP_FILE_BYTES,
  parseAndValidateRobVoxBackup,
} from './utils/backupSchema';
import {
  computeSha256Hex,
  extractSafeTitle,
  sanitizeFileName,
  validateBackupJsonMeta,
  validatePdfExtension,
  validatePdfFileSize,
  validatePdfMagicBytes,
  validatePdfMimeType,
} from './utils/security';
import { calculateProgressPercent } from './utils/libraryFilters';
import { isConsentValid, type AppConsentRecord } from './utils/consentPolicy';
import {
  uiLanguageToTranslationTarget,
  type AppLanguagePreference,
  type SupportedUiLanguage,
} from './utils/i18n';
import {
  DEFAULT_PREFERENCES,
  type BookRecord,
  type StorageSummary,
  type UserPreferences,
} from './types/robvox';

function createBookId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `book-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function isAutostartBypassEnabled(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return new URLSearchParams(window.location.search).get('autostart') === '1';
  } catch {
    return false;
  }
}

interface RobVoxShellProps {
  preferences: UserPreferences;
  books: BookRecord[];
  loadingLibrary: boolean;
  importing: boolean;
  toast: ToastMessage | null;
  activeReader: { book: BookRecord; blob: Blob; autoPlay?: boolean } | null;
  settingsOpen: boolean;
  tutorialOpen: boolean;
  splashVisible: boolean;
  consentModalMode: 'onboarding' | 'install' | null;
  consentRecord: AppConsentRecord | null;
  storageSummary: StorageSummary;
  cacheCounts: SelectiveCacheCounts;
  onDismissToast: () => void;
  onShowToast: (type: ToastMessage['type'], message: string) => void;
  onImportFiles: (files: FileList | File[]) => Promise<string[]>;
  onOpenBook: (book: BookRecord, options?: { autoPlay?: boolean }) => Promise<void>;
  onCloseReader: () => void;
  onUpdateBook: (book: BookRecord) => Promise<void>;
  onDeleteBook: (bookId: string) => Promise<void>;
  onReaderProgressChange: (
    page: number,
    totalPages: number,
    hasTextLayer: boolean,
    sentenceIndex?: number
  ) => void;
  onReaderBookMetaUpdate: (patch: Partial<BookRecord>) => void;
  onUpdatePreferences: (patch: Partial<UserPreferences>) => void;
  onOpenSettings: () => void;
  onCloseSettings: () => void;
  onOpenTutorial: () => void;
  onCloseTutorial: () => void;
  onRefreshStorage: () => Promise<void>;
  onRequestPersistence: () => Promise<void>;
  onExportBackup: () => Promise<void>;
  onImportBackupFile: (file: File) => Promise<{ ok: boolean; message: string }>;
  onClearSelectiveCache: (
    target: 'translations' | 'translationPacks' | 'voicePacks' | 'glossary'
  ) => Promise<void>;
  onReplaceBooks: (nextBooks: BookRecord[]) => void;
}

function RobVoxShell({
  preferences,
  books,
  loadingLibrary,
  importing,
  toast,
  activeReader,
  settingsOpen,
  tutorialOpen,
  splashVisible,
  consentModalMode,
  consentRecord,
  storageSummary,
  cacheCounts,
  onDismissToast,
  onShowToast,
  onImportFiles,
  onOpenBook,
  onCloseReader,
  onUpdateBook,
  onDeleteBook,
  onReaderProgressChange,
  onReaderBookMetaUpdate,
  onUpdatePreferences,
  onOpenSettings,
  onCloseSettings,
  onOpenTutorial,
  onCloseTutorial,
  onRefreshStorage,
  onRequestPersistence,
  onExportBackup,
  onImportBackupFile,
  onClearSelectiveCache,
  onReplaceBooks,
}: RobVoxShellProps) {
  const tts = useTTS();
  const appInstall = useAppInstall();
  const license = useAppLicense();
  const { t } = useI18n();
  const canUseCustomAccent = license.canUse('custom_accent_color');

  // Apply persisted harmonic palette (built-in or Plus custom) on boot and whenever theme, sepia, or tier changes
  useEffect(() => {
    persistThemeProfileHint(
      preferences.theme,
      preferences.editorialSepia,
      canUseCustomAccent
    );
    applyActivePaletteToDocument(
      preferences.theme,
      preferences.editorialSepia,
      canUseCustomAccent
    );
  }, [canUseCustomAccent, preferences.theme, preferences.editorialSepia]);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cloudProgressSyncRef = useRef<DebouncedCloudProgressSync | null>(null);
  if (!cloudProgressSyncRef.current) {
    cloudProgressSyncRef.current = new DebouncedCloudProgressSync(2000);
  }
  const booksRef = useRef<BookRecord[]>(books);
  booksRef.current = books;
  const lastCloudPullKeyRef = useRef<string>('');
  const [profileOpen, setProfileOpen] = useState(false);
  const [libraryTabOpen, setLibraryTabOpen] = useState(false);
  const [downloadedPublicBooks, setDownloadedPublicBooks] = useState<DownloadedPublicBook[]>([]);
  const [activePublicReader, setActivePublicReader] = useState<{
    book: DownloadedPublicBook;
    autoPlay?: boolean;
  } | null>(null);
  const [cameraReaderOpen, setCameraReaderOpen] = useState(false);
  const [scientificSearchOpen, setScientificSearchOpen] = useState(false);
  const [cameraConsentAcknowledged, setCameraConsentAcknowledged] = useState(false);
  const [pendingModuleGate, setPendingModuleGate] = useState<{
    moduleId: FullEditionModuleId;
    onAuthorized?: () => void;
  } | null>(null);
  const [activeUpdateModal, setActiveUpdateModal] = useState<UnifiedUpdateInfo | null>(null);

  useEffect(() => {
    return subscribeOpenUpdateModal((info) => {
      setActiveUpdateModal(info);
    });
  }, []);

  // Silent, throttled automatic update check on Android APK startup (offline-first)
  useEffect(() => {
    if (splashVisible || consentModalMode !== null) return;
    if (detectUpdatePlatform() !== 'android-apk') return;

    let cancelled = false;
    const timer = window.setTimeout(() => {
      void checkForUnifiedAppUpdate({ force: false }).then((result) => {
        if (!cancelled && result.status === 'update-available' && result.update) {
          setActiveUpdateModal(result.update);
        }
      });
    }, 2500);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [splashVisible, consentModalMode]);

  const refreshDownloadedPublicBooks = useCallback(async () => {
    const list = await getAllDownloadedPublicBooks();
    setDownloadedPublicBooks(list);
  }, []);

  useEffect(() => {
    void refreshDownloadedPublicBooks();
  }, [refreshDownloadedPublicBooks]);

  const handleOpenPublicBook = useCallback(
    (book: DownloadedPublicBook, options?: { autoPlay?: boolean }) => {
      if (activeReader) {
        onCloseReader();
      }
      const allowAutoPlay = Boolean(options?.autoPlay) && license.canUse('public_library_tts');
      setActivePublicReader({ book, autoPlay: allowAutoPlay });
    },
    [activeReader, license, onCloseReader]
  );

  const handleClosePublicReader = useCallback(() => {
    setActivePublicReader(null);
    void refreshDownloadedPublicBooks();
  }, [refreshDownloadedPublicBooks]);

  const handlePublicBookUpdated = useCallback((updated: DownloadedPublicBook) => {
    setDownloadedPublicBooks((prev) =>
      prev.map((item) => (item.id === updated.id ? updated : item))
    );
    setActivePublicReader((prev) =>
      prev && prev.book.id === updated.id ? { ...prev, book: updated } : prev
    );
  }, []);

  const handleAuthorizeBasicModule = useCallback(
    (moduleId: FullEditionModuleId, onAuthorized?: () => void) => {
      if (!requiresBasicEditionModuleAuthorization(preferences.appEdition, moduleId)) {
        onAuthorized?.();
        return;
      }
      setPendingModuleGate({ moduleId, onAuthorized });
    },
    [preferences.appEdition]
  );

  // Keep Basic 10-slot shelf tracker aligned with books stored in the vault
  useEffect(() => {
    if (!loadingLibrary) {
      appInstall.syncShelfBooksToSlots(books.map((b) => b.id));
    }
  }, [books, loadingLibrary, appInstall.syncShelfBooksToSlots]);

  // Cancel any pending debounced cloud sync timers on unmount
  useEffect(() => {
    const syncer = cloudProgressSyncRef.current;
    return () => {
      syncer?.cancelAll();
    };
  }, []);

  // Automatic Cross-Device Sync when an online license is active and Shelf opens / reconnects
  const activeOnlineLicenseKey = appInstall.onlineLicense?.licenseKey ?? null;

  // Sync sheet-only paper preference on app startup & visibilitychange (online licenses only; no Realtime)
  usePagePaper({
    onlineLicense: appInstall.onlineLicense,
    syncOnMount: true,
    syncOnVisibilityChange: true,
  });
  useEffect(() => {
    if (loadingLibrary || activeReader || !activeOnlineLicenseKey || !appInstall.isOnline) return;
    const pullSignature = `${activeOnlineLicenseKey}:${appInstall.isOnline ? '1' : '0'}`;
    if (lastCloudPullKeyRef.current === pullSignature) return;
    lastCloudPullKeyRef.current = pullSignature;

    let active = true;
    void pullCloudLibraryForLicense(activeOnlineLicenseKey, booksRef.current).then((res) => {
      if (!active) return;
      if (res.downloadedCount > 0 || res.mergedCount > 0) {
        onReplaceBooks(res.updatedBooks);
        void onRefreshStorage();
        if (res.downloadedCount > 0) {
          onShowToast(
            'success',
            `${res.downloadedCount} livro(s) sincronizado(s) da nuvem.`
          );
        }
      }
    });
    return () => {
      active = false;
    };
  }, [
    activeOnlineLicenseKey,
    activeReader,
    appInstall.isOnline,
    loadingLibrary,
    onRefreshStorage,
    onReplaceBooks,
    onShowToast,
  ]);

  const handleRequestOpenCamera = useCallback(() => {
    if (!license.canUse('captures_camera')) {
      license.requestUpgrade('captures_camera');
      return;
    }
    handleAuthorizeBasicModule('camera', () => {
      setCameraReaderOpen(true);
    });
  }, [handleAuthorizeBasicModule, license]);

  const handleRequestOpenScientificSearch = useCallback(() => {
    if (!license.canUse('scientific_search')) {
      license.requestUpgrade('scientific_search');
      return;
    }
    setScientificSearchOpen(true);
  }, [license]);

  const handleOpenSupportFromShelf = useCallback(() => {
    void appInstall.openSupportModal({
      currentScreen: activeReader ? 'reader' : settingsOpen ? 'settings' : 'shelf',
      activeVoiceEngine: tts.activeVoiceLabel,
      appBundleEdition: preferences.appEdition,
    });
  }, [activeReader, appInstall, preferences.appEdition, settingsOpen, tts.activeVoiceLabel]);

  const handleRequestFullEditionUpgrade = useCallback(() => {
    setPendingModuleGate({ moduleId: 'full-bundle' });
  }, []);

  const handleDismissFullEditionInvite = useCallback(() => {
    onUpdatePreferences({ fullEditionInviteDismissed: true });
  }, [onUpdatePreferences]);

  const handleConfirmModuleUpgrade = useCallback(() => {
    const currentGate = pendingModuleGate;
    setPendingModuleGate(null);
    onUpdatePreferences({
      appEdition: 'full',
      fullEditionInviteDismissed: true,
    });
    if (currentGate?.onAuthorized) {
      currentGate.onAuthorized();
    } else {
      onShowToast('success', t('editionUpgradedToast'));
    }
  }, [onShowToast, onUpdatePreferences, pendingModuleGate, t]);

  // Floating Mini-Player shows on the Shelf / Biblioteca whenever a narration session is playing or paused
  const miniPlayerBook =
    !activeReader && !activePublicReader && tts.hasMiniPlayerSession && tts.sessionBook
      ? books.find((b) => b.id === tts.sessionBook?.id) ?? tts.sessionBook
      : null;

  const installBannerVisible =
    !activeReader &&
    !activePublicReader &&
    !libraryTabOpen &&
    !miniPlayerBook &&
    !settingsOpen &&
    !profileOpen &&
    !tutorialOpen &&
    !cameraReaderOpen &&
    !splashVisible &&
    !consentModalMode &&
    !loadingLibrary &&
    !appInstall.installGateOpen &&
    !appInstall.plusLimitOpen &&
    !appInstall.browserTrialSlotNoticeOpen &&
    appInstall.shouldShowBanner;

  const openGateForReason = (
    reason:
      | 'none'
      | 'install-required'
      | 'browser-trial-slot-occupied'
      | 'browser-trial-exhausted'
      | 'plus-limit-reached'
      | 'basic-slots-limit-reached'
  ) => {
    if (reason === 'browser-trial-slot-occupied') {
      appInstall.openBrowserTrialSlotNotice();
    } else if (reason === 'browser-trial-exhausted') {
      appInstall.openPlusLimitModal('pdf-import', 'browser-trial-exhausted');
    } else if (reason === 'install-required') {
      appInstall.openInstallGate();
    } else if (reason === 'plus-limit-reached' || reason === 'basic-slots-limit-reached') {
      appInstall.openPlusLimitModal('pdf-import');
    }
  };

  const currentAccess = appInstall.checkImportAccess(1, books.length);
  const allowMultiPicker =
    currentAccess.remainingSlots === null || currentAccess.remainingSlots > 1;

  const handleGuardedTriggerImport = () => {
    const access = appInstall.checkImportAccess(1, books.length);
    if (!access.allowed) {
      openGateForReason(access.gateReason);
      return;
    }
    fileInputRef.current?.click();
  };

  const handleGuardedImportFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    const access = appInstall.checkImportAccess(files.length, books.length);
    if (!access.allowed) {
      openGateForReason(access.gateReason);
      return;
    }

    const allowedFiles = files.slice(0, access.maxFilesToProcess);
    const importedIds = await onImportFiles(allowedFiles);
    const importedCount = importedIds.length;
    if (importedCount > 0) {
      appInstall.recordSuccessfulImport(importedCount, importedIds);

      // Auto-upload imported PDFs <= 25 MB to Supabase Storage when online license is active
      if (activeOnlineLicenseKey && appInstall.isOnline) {
        void (async () => {
          const allLocal = await getAllBooks();
          for (const id of importedIds) {
            const book = allLocal.find((b) => b.id === id);
            if (!book) continue;
            const blob = await getBookBlob(id);
            if (!blob) continue;
            await uploadBookToCloudIfEligible(activeOnlineLicenseKey, book, blob);
          }
        })();
      }
    }
    if (access.gateAfterBatch !== 'none' && importedCount > 0) {
      openGateForReason(access.gateAfterBatch);
    }
  };

  useHistoryBackClose(Boolean(activeReader), onCloseReader, 'reader');

  const activeNavTab: AppNavTab = settingsOpen
    ? 'settings'
    : profileOpen
      ? 'profile'
      : activeReader || activePublicReader
        ? 'reader'
        : libraryTabOpen
          ? 'library'
          : 'shelf';

  const handleReturnFromMiniPlayer = useCallback(() => {
    if (!miniPlayerBook) return;
    if (miniPlayerBook.id.startsWith(PUBLIC_BOOK_SESSION_PREFIX)) {
      const publicId = miniPlayerBook.id.slice(PUBLIC_BOOK_SESSION_PREFIX.length);
      const found = downloadedPublicBooks.find((b) => b.id === publicId);
      if (found) {
        setLibraryTabOpen(true);
        handleOpenPublicBook(found, { autoPlay: false });
        return;
      }
    }
    void onOpenBook(miniPlayerBook);
  }, [downloadedPublicBooks, handleOpenPublicBook, miniPlayerBook, onOpenBook]);

  const handleSelectNavTab = (tab: AppNavTab) => {
    if (tab === 'settings') {
      setProfileOpen(false);
      onOpenSettings();
      return;
    }
    if (tab === 'profile') {
      if (settingsOpen) onCloseSettings();
      setProfileOpen(true);
      return;
    }
    if (settingsOpen) {
      onCloseSettings();
    }
    if (profileOpen) {
      setProfileOpen(false);
    }
    if (tab === 'shelf') {
      setLibraryTabOpen(false);
      if (activePublicReader) {
        handleClosePublicReader();
      }
      if (activeReader) {
        onCloseReader();
      }
      return;
    }
    if (tab === 'library') {
      setLibraryTabOpen(true);
      if (activePublicReader) {
        handleClosePublicReader();
      }
      if (activeReader) {
        onCloseReader();
      }
      return;
    }
    if (tab === 'reader') {
      if (activeReader || activePublicReader) return;
      if (miniPlayerBook) {
        handleReturnFromMiniPlayer();
        return;
      }
      const targetBook =
        [...books].sort((a, b) => (b.lastReadAt ?? 0) - (a.lastReadAt ?? 0))[0] ??
        null;
      if (targetBook) {
        void onOpenBook(targetBook);
      } else if (downloadedPublicBooks.length > 0) {
        setLibraryTabOpen(true);
        handleOpenPublicBook(downloadedPublicBooks[0], { autoPlay: false });
      } else {
        onShowToast('info', 'Importe um PDF ou baixe um clássico na Biblioteca para abrir o leitor.');
      }
    }
  };

  const handleDeleteWithSessionCleanup = async (bookId: string) => {
    if (tts.sessionBook?.id === bookId) {
      tts.clearSession();
    }
    appInstall.recordDeletedBook(bookId);
    await onDeleteBook(bookId);
    if (activeOnlineLicenseKey && appInstall.isOnline) {
      void deleteBookFromCloud(activeOnlineLicenseKey, bookId);
    }
    onShowToast('info', 'PDF removido da estante.');
  };

  const handleUpdateBookWithSync = useCallback(
    async (updated: BookRecord) => {
      await onUpdateBook(updated);
      if (activeOnlineLicenseKey && appInstall.isOnline) {
        cloudProgressSyncRef.current?.schedule(activeOnlineLicenseKey, {
          ...updated,
          lastReadAt: Date.now(),
        });
      }
    },
    [activeOnlineLicenseKey, appInstall.isOnline, onUpdateBook]
  );

  const handleReaderProgressWithSync = useCallback(
    (page: number, totalPages: number, hasTextLayer: boolean, sentenceIndex?: number) => {
      onReaderProgressChange(page, totalPages, hasTextLayer, sentenceIndex);
      if (activeOnlineLicenseKey && appInstall.isOnline && activeReader) {
        cloudProgressSyncRef.current?.schedule(activeOnlineLicenseKey, {
          ...activeReader.book,
          currentPage: page,
          totalPages,
          progressPercent: calculateProgressPercent(page, totalPages),
          lastReadAt: Date.now(),
        });
      }
    },
    [activeOnlineLicenseKey, activeReader, appInstall.isOnline, onReaderProgressChange]
  );

  return (
    <div
      data-testid="app-root"
      className="h-full w-full flex flex-col overflow-hidden bg-rv-bg text-rv-text"
    >
      {/* Global hidden native PDF picker guarded by centralized 3-stage plan limits */}
      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,application/pdf"
        multiple={allowMultiPicker}
        aria-label="Selecionar arquivos PDF"
        data-testid="pdf-file-input"
        className="sr-only"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            void handleGuardedImportFiles(e.target.files);
            e.target.value = '';
          }
        }}
      />

      {activeReader ? (
        <ReaderView
          book={activeReader.book}
          blob={activeReader.blob}
          autoStartNarration={Boolean(activeReader.autoPlay)}
          preferences={preferences}
          tutorialOpen={tutorialOpen}
          onBack={onCloseReader}
          onProgressChange={handleReaderProgressWithSync}
          onUpdateBookMeta={onReaderBookMetaUpdate}
          onUpdatePreferences={onUpdatePreferences}
          onOpenSettings={onOpenSettings}
          onOpenTutorial={onOpenTutorial}
          onShowToast={onShowToast}
        />
      ) : activePublicReader ? (
        <PublicBookReaderView
          book={activePublicReader.book}
          autoStartNarration={Boolean(activePublicReader.autoPlay)}
          preferences={preferences}
          onBack={handleClosePublicReader}
          onBookUpdated={handlePublicBookUpdated}
          onOpenSettings={onOpenSettings}
          onShowToast={onShowToast}
        />
      ) : (
        <>
          {libraryTabOpen ? (
            <PublicLibraryView
              downloadedBooks={downloadedPublicBooks}
              hasMiniPlayer={Boolean(miniPlayerBook)}
              onRefreshDownloadedBooks={refreshDownloadedPublicBooks}
              onOpenDownloadedBook={handleOpenPublicBook}
              onOpenSettings={onOpenSettings}
              onShowToast={onShowToast}
            />
          ) : (
            <LibraryView
              books={books}
              loading={loadingLibrary}
              importing={importing}
              hasMiniPlayer={Boolean(miniPlayerBook)}
              preferences={preferences}
              onTriggerImport={handleGuardedTriggerImport}
              onImportFiles={(files) => void handleGuardedImportFiles(files)}
              onOpenBook={(book, opts) => void onOpenBook(book, opts)}
              onUpdateBook={(book) => void handleUpdateBookWithSync(book)}
              onDeleteBook={(bookId) => void handleDeleteWithSessionCleanup(bookId)}
              onChangeTheme={(theme) => onUpdatePreferences({ theme })}
              onToggleSepia={() =>
                onUpdatePreferences({ editorialSepia: !preferences.editorialSepia })
              }
              onChangeViewMode={(libraryView) => onUpdatePreferences({ libraryView })}
              onOpenTutorial={onOpenTutorial}
              onOpenSettings={onOpenSettings}
              onOpenCameraReader={handleRequestOpenCamera}
              onOpenScientificSearch={handleRequestOpenScientificSearch}
              onUpgradeToFullEdition={handleRequestFullEditionUpgrade}
              onDismissFullEditionInvite={handleDismissFullEditionInvite}
              onNotify={onShowToast}
            />
          )}

          {/* Spotify-style Floating Mini-Player when returning to Shelf / Biblioteca with active/paused audio */}
          {miniPlayerBook && (
            <FloatingMiniPlayer
              book={miniPlayerBook}
              currentPage={tts.sessionPage}
              totalPages={tts.sessionTotalPages}
              onReturnToReader={handleReturnFromMiniPlayer}
              onDismiss={() => tts.clearSession()}
            />
          )}

          {/* First-visit non-intrusive floating Install Banner (browser-only) */}
          <InstallBanner visible={installBannerVisible} />

          {/* Native App Shell Navigation (Mobile Bottom Bar + FAB / Desktop Navigation Rail) */}
          <AppShellNav
            activeTab={activeNavTab}
            hasReaderBook={books.length > 0 || downloadedPublicBooks.length > 0}
            hasMiniPlayer={Boolean(miniPlayerBook)}
            hasInstallBanner={installBannerVisible}
            importing={importing}
            theme={preferences.theme}
            editorialSepia={preferences.editorialSepia}
            onSelectTab={handleSelectNavTab}
            onTriggerImport={handleGuardedTriggerImport}
            onChangeTheme={(theme) => onUpdatePreferences({ theme })}
            onToggleSepia={() =>
              onUpdatePreferences({ editorialSepia: !preferences.editorialSepia })
            }
            onOpenSupport={handleOpenSupportFromShelf}
          />
        </>
      )}

      <SettingsModal
        open={settingsOpen}
        onClose={onCloseSettings}
        preferences={preferences}
        storage={storageSummary}
        booksCount={books.length}
        cacheCounts={cacheCounts}
        consentRecord={consentRecord}
        onUpdatePreferences={onUpdatePreferences}
        onRefreshStorage={() => void onRefreshStorage()}
        onRequestPersistence={() => void onRequestPersistence()}
        onExportBackup={onExportBackup}
        onImportBackupFile={onImportBackupFile}
        onClearSelectiveCache={onClearSelectiveCache}
        onOpenTutorial={() => {
          onCloseSettings();
          onOpenTutorial();
        }}
        onAuthorizeBasicModule={handleAuthorizeBasicModule}
        onRequestFullUpgrade={handleRequestFullEditionUpgrade}
      />

      <ProfileModal
        open={profileOpen}
        onClose={() => setProfileOpen(false)}
        onOpenSettings={onOpenSettings}
        onOpenSupport={handleOpenSupportFromShelf}
      />

      <InteractiveTutorialModal open={tutorialOpen} onClose={onCloseTutorial} />

      <ModuleUpgradeModal
        open={pendingModuleGate !== null}
        moduleId={pendingModuleGate?.moduleId ?? null}
        onConfirm={handleConfirmModuleUpgrade}
        onCancel={() => setPendingModuleGate(null)}
      />

      {cameraReaderOpen && (
        <Suspense fallback={null}>
          <LazyCameraReaderModal
            open={cameraReaderOpen}
            consentAcknowledged={cameraConsentAcknowledged}
            onAcknowledgeConsent={() => setCameraConsentAcknowledged(true)}
            onClose={() => setCameraReaderOpen(false)}
          />
        </Suspense>
      )}

      <ScientificSearchModal
        open={scientificSearchOpen}
        books={books}
        onClose={() => setScientificSearchOpen(false)}
        onVaultBookAdded={(book) => {
          onReplaceBooks([book, ...books]);
          void onRefreshStorage();
        }}
        onOpenVaultBook={(book, opts) => void onOpenBook(book, opts)}
        onShowToast={onShowToast}
      />

      {/* User-authorized single-deploy PWA version update toast (never forces reload automatically) */}
      <AppUpdateToast
        suppressed={
          splashVisible ||
          consentModalMode !== null ||
          settingsOpen ||
          scientificSearchOpen ||
          activeUpdateModal !== null
        }
      />

      {/* Unified Multi-Platform Update Modal (Android APK / OTA / PWA manual & auto checks) */}
      <UpdateModal
        open={activeUpdateModal !== null}
        update={activeUpdateModal}
        onClose={() => setActiveUpdateModal(null)}
      />

      <ToastHost
        toast={toast}
        onDismiss={onDismissToast}
        elevatedAboveMiniPlayer={
          Boolean(miniPlayerBook) || Boolean(activeReader) || Boolean(activePublicReader)
        }
      />
    </div>
  );
}

/**
 * Bridge inside I18nProvider so AppInstallProvider's `appinstalled` event re-runs device language detection.
 */
function InstallBridge({
  hasValidConsent,
  onRequestInstallConsent,
  children,
}: {
  hasValidConsent: boolean;
  onRequestInstallConsent: () => Promise<boolean>;
  children: React.ReactNode;
}) {
  const { refreshDeviceLanguage } = useI18n();
  return (
    <AppInstallProvider
      hasValidConsent={hasValidConsent}
      onRequestInstallConsent={onRequestInstallConsent}
      onAppInstalled={() => {
        refreshDeviceLanguage();
      }}
    >
      {children}
    </AppInstallProvider>
  );
}

function SplashBridge({ onFinish }: { onFinish: () => void }) {
  const { userRegistration } = useAppInstall();
  return (
    <SplashScreen
      onFinish={onFinish}
      userFirstName={userRegistration?.firstName ?? null}
    />
  );
}

export default function App() {
  const [preferences, setPreferences] = useState<UserPreferences>(DEFAULT_PREFERENCES);
  const [books, setBooks] = useState<BookRecord[]>([]);
  const [loadingLibrary, setLoadingLibrary] = useState(true);
  const [importing, setImporting] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const [splashVisible, setSplashVisible] = useState<boolean>(() => !isAutostartBypassEnabled());
  const [consentRecord, setConsentRecord] = useState<AppConsentRecord | null>(null);
  const [consentModalMode, setConsentModalMode] = useState<'onboarding' | 'install' | null>(null);
  const installConsentResolverRef = useRef<((confirmed: boolean) => void) | null>(null);

  const [activeReader, setActiveReader] = useState<{
    book: BookRecord;
    blob: Blob;
    autoPlay?: boolean;
  } | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [tutorialOpen, setTutorialOpen] = useState(false);
  const onboardingCheckedRef = useRef(false);
  const [storageSummary, setStorageSummary] = useState<StorageSummary>({
    usageBytes: 0,
    quotaBytes: 0,
    percentUsed: 0,
    persisted: false,
    supported: true,
  });
  const [cacheCounts, setCacheCounts] = useState<SelectiveCacheCounts>({
    translations: 0,
    translationPacks: 0,
    voicePacks: 0,
    glossary: 0,
  });

  const hasValidConsent = isConsentValid(consentRecord);

  // Strict first-visit sequence: SplashScreen -> Permissions/Consent (if needed) -> Tutorial (if needed) -> Estante
  useEffect(() => {
    if (splashVisible || loadingLibrary || onboardingCheckedRef.current) return;
    onboardingCheckedRef.current = true;

    if (isAutostartBypassEnabled()) {
      return;
    }

    if (!isConsentValid(consentRecord)) {
      setConsentModalMode('onboarding');
      return;
    }

    if (!readSeenFlag(TUTORIAL_SEEN_STORAGE_KEY)) {
      setTutorialOpen(true);
    }
  }, [splashVisible, loadingLibrary, consentRecord]);

  const handleRequestInstallConsent = useCallback((): Promise<boolean> => {
    if (isConsentValid(consentRecord)) {
      return Promise.resolve(true);
    }
    return new Promise<boolean>((resolve) => {
      installConsentResolverRef.current = resolve;
      setConsentModalMode('install');
    });
  }, [consentRecord]);

  const handleCloseTutorial = useCallback(() => {
    writeSeenFlag(TUTORIAL_SEEN_STORAGE_KEY, true);
    setTutorialOpen(false);
  }, []);

  const handleOpenTutorial = useCallback(() => {
    setTutorialOpen(true);
  }, []);

  const showToast = useCallback((type: ToastMessage['type'], message: string) => {
    setToast({ id: Date.now() + Math.random(), type, message });
  }, []);

  // Sync data-theme, data-sepia & zero-FOUC localStorage hint onto <html> with smooth cross-theme transitions
  const themeInitializedRef = useRef(false);
  useEffect(() => {
    const root = document.documentElement;
    if (themeInitializedRef.current) {
      triggerSmoothThemeTransition();
    } else {
      themeInitializedRef.current = true;
    }
    root.setAttribute('data-theme', preferences.theme);
    if (preferences.theme === 'editorial' && preferences.editorialSepia) {
      root.setAttribute('data-sepia', 'true');
    } else {
      root.removeAttribute('data-sepia');
    }
    persistThemeProfileHint(preferences.theme, preferences.editorialSepia);
  }, [preferences.theme, preferences.editorialSepia]);

  const refreshStorage = useCallback(async () => {
    const [summary, transCount, transPacks, voicePacks, glossaryEntries] = await Promise.all([
      getStorageSummary(),
      getTranslationCacheCount().catch(() => 0),
      getAllTranslationPacks().catch(() => []),
      getAllVoicePacks().catch(() => []),
      getAllGlossaryEntries().catch(() => []),
    ]);
    setStorageSummary(summary);
    setCacheCounts({
      translations: transCount,
      translationPacks: transPacks.length,
      voicePacks: voicePacks.length,
      glossary: glossaryEntries.length,
    });
  }, []);

  const handleUpdatePreferences = useCallback((patch: Partial<UserPreferences>) => {
    setPreferences((prev) => {
      const next = { ...prev, ...patch };
      void savePreferences(next);
      return next;
    });
  }, []);

  const handleConsentConfirmed = useCallback(
    (record: AppConsentRecord) => {
      const previousMode = consentModalMode;
      setConsentRecord(record);
      setConsentModalMode(null);
      void refreshStorage();

      if (installConsentResolverRef.current) {
        installConsentResolverRef.current(true);
        installConsentResolverRef.current = null;
      }

      if (
        previousMode === 'onboarding' &&
        !isAutostartBypassEnabled() &&
        !readSeenFlag(TUTORIAL_SEEN_STORAGE_KEY)
      ) {
        setTutorialOpen(true);
      }
    },
    [consentModalMode, refreshStorage]
  );

  const handleConsentCanceled = useCallback(() => {
    setConsentModalMode(null);
    if (installConsentResolverRef.current) {
      installConsentResolverRef.current(false);
      installConsentResolverRef.current = null;
    }
  }, []);

  const handleChangeUiLanguage = useCallback(
    (next: AppLanguagePreference) => {
      setPreferences((prev) => {
        const patch: Partial<UserPreferences> = { uiLanguage: next };
        if (next !== 'auto' && !prev.translationTargetManuallySet) {
          patch.translationTargetLang = uiLanguageToTranslationTarget(next);
        }
        const updated = { ...prev, ...patch };
        void savePreferences(updated);
        return updated;
      });
    },
    []
  );

  const handleDetectedDeviceLanguage = useCallback((detected: SupportedUiLanguage) => {
    setPreferences((prev) => {
      if (prev.uiLanguage !== 'auto' || prev.translationTargetManuallySet) {
        return prev;
      }
      const alignedTarget = uiLanguageToTranslationTarget(detected);
      if (prev.translationTargetLang === alignedTarget) {
        return prev;
      }
      const updated = { ...prev, translationTargetLang: alignedTarget };
      void savePreferences(updated);
      return updated;
    });
  }, []);

  const handleImportFiles = useCallback(
    async (fileList: FileList | File[]): Promise<string[]> => {
      const files = Array.from(fileList);
      if (files.length === 0) return [];

      setImporting(true);

      const importedIds: string[] = [];
      const rejectionReasons: string[] = [];

      for (const file of files) {
        const safeName = sanitizeFileName(file.name);

        // 1. Validate extension, declared MIME type, and configurable file size ceiling before reading bytes
        const extCheck = validatePdfExtension(file.name);
        if (!extCheck.valid) {
          rejectionReasons.push(`${safeName}: ${extCheck.reason}`);
          continue;
        }

        const mimeCheck = validatePdfMimeType(file.type);
        if (!mimeCheck.valid) {
          rejectionReasons.push(`${safeName}: ${mimeCheck.reason}`);
          continue;
        }

        const sizeCheck = validatePdfFileSize(file.size, preferences.maxPdfSizeMb);
        if (!sizeCheck.valid) {
          rejectionReasons.push(`${safeName}: ${sizeCheck.reason}`);
          continue;
        }

        // 2. Strictly validate PDF header
        try {
          const headerBuffer = await file.slice(0, 8).arrayBuffer();
          const headerBytes = new Uint8Array(headerBuffer);
          if (!validatePdfMagicBytes(headerBytes)) {
            rejectionReasons.push('Arquivo inválido — selecione um PDF.');
            continue;
          }

          // 3. Parse locally with PDF.js (isEvalSupported: false), compute hash & generate cover
          const fullBuffer = await file.arrayBuffer();
          const [pdfInfo, pdfHash] = await Promise.all([
            inspectPdfForImport(fullBuffer),
            computeSha256Hex(fullBuffer),
          ]);

          const blob = new Blob([fullBuffer], { type: 'application/pdf' });
          const record: BookRecord = {
            id: createBookId(),
            pdfHash,
            title: extractSafeTitle(file.name),
            originalFileName: safeName,
            fileSizeBytes: blob.size,
            totalPages: pdfInfo.totalPages,
            currentPage: 1,
            currentSentenceIndex: 0,
            progressPercent: 0,
            coverDataUrl: pdfInfo.coverDataUrl,
            folder: '',
            tags: [],
            isFavorite: false,
            hasTextLayer: pdfInfo.hasTextLayer,
            addedAt: Date.now(),
            lastReadAt: null,
          };

          await saveBookWithBlob(record, blob);
          setBooks((prev) => [record, ...prev]);
          importedIds.push(record.id);
        } catch {
          rejectionReasons.push(
            `${safeName}: não foi possível abrir este arquivo (pode estar danificado ou protegido por senha).`
          );
        }
      }

      await refreshStorage();
      setImporting(false);

      const importedCount = importedIds.length;
      if (rejectionReasons.length > 0 && importedCount === 0) {
        showToast('error', rejectionReasons[0]);
      } else if (rejectionReasons.length > 0 && importedCount > 0) {
        showToast(
          'error',
          `${importedCount} PDF(s) salvo(s) na estante. ${rejectionReasons[0]}`
        );
      } else if (importedCount > 0) {
        showToast(
          'success',
          importedCount === 1
            ? 'PDF salvo na estante.'
            : `${importedCount} PDFs salvos na estante.`
        );
      }
      return importedIds;
    },
    [preferences.maxPdfSizeMb, refreshStorage, showToast]
  );

  // Register offline-first Service Worker & consume any PDFs shared via Android Share Target / Share Intent
  useEffect(() => {
    void registerRobVoxServiceWorker();
    void consumeSharedPdfsFromCache().then((sharedFiles) => {
      if (sharedFiles.length > 0) {
        void handleImportFiles(sharedFiles);
      }
    });
    const unsubscribeAndroidShare = subscribeAndroidSharePdf((sharedFile) => {
      void handleImportFiles([sharedFile]);
    });
    return () => {
      unsubscribeAndroidShare();
    };
  }, [handleImportFiles]);

  // Bootstrap preferences, consent record, local library, and first-run starter sample PDFs
  useEffect(() => {
    let active = true;

    async function bootstrap() {
      try {
        const [loadedPrefs, loadedBooks, loadedConsent] = await Promise.all([
          getPreferences(),
          getAllBooks(),
          getConsentRecord(),
        ]);
        if (!active) return;

        setPreferences(loadedPrefs);
        setConsentRecord(loadedConsent);

        if (!loadedPrefs.seededSamples && loadedBooks.length === 0) {
          const samples = createStarterSamplePdfs();
          const seededRecords: BookRecord[] = [];
          const now = Date.now();

          for (let idx = 0; idx < samples.length; idx += 1) {
            const sample = samples[idx];
            try {
              const buffer = await sample.blob.arrayBuffer();
              const [info, pdfHash] = await Promise.all([
                inspectPdfForImport(buffer),
                computeSha256Hex(buffer),
              ]);
              const isEnglishSample =
                sample.title.toLowerCase().includes('deep focus') ||
                sample.fileName.toLowerCase().includes('deep') ||
                sample.tags.some((t) => t.toLowerCase().includes('ingl'));
              const record: BookRecord = {
                id: createBookId(),
                pdfHash,
                title: sample.title,
                originalFileName: sample.fileName,
                fileSizeBytes: sample.blob.size,
                totalPages: info.totalPages,
                currentPage: 1,
                currentSentenceIndex: 0,
                progressPercent: idx === 0 ? 33 : 0,
                coverDataUrl: info.coverDataUrl,
                folder: sample.folder,
                tags: sample.tags,
                isFavorite: sample.isFavorite,
                hasTextLayer: info.hasTextLayer,
                detectedLanguage: isEnglishSample ? 'en' : 'pt-BR',
                addedAt: now - idx * 1000,
                lastReadAt: idx === 0 ? now - 180000 : null,
              };
              await saveBookWithBlob(record, sample.blob);
              seededRecords.push(record);
            } catch {
              // Skip if sample inspection fails unexpectedly
            }
          }

          const updatedPrefs: UserPreferences = { ...loadedPrefs, seededSamples: true };
          await savePreferences(updatedPrefs);
          if (!active) return;

          setPreferences(updatedPrefs);
          setBooks(seededRecords);
        } else {
          setBooks(loadedBooks);
        }

        await refreshStorage();
      } finally {
        if (active) {
          setLoadingLibrary(false);
        }
      }
    }

    bootstrap();
    return () => {
      active = false;
    };
  }, [refreshStorage]);

  const handleOpenBook = useCallback(
    async (book: BookRecord, options?: { autoPlay?: boolean }) => {
      const blob = await getBookBlob(book.id);
      if (!blob) {
        showToast('error', 'Este arquivo não foi encontrado no armazenamento do aparelho.');
        return;
      }

      const updated: BookRecord = {
        ...book,
        lastReadAt: Date.now(),
        progressPercent:
          book.progressPercent > 0
            ? book.progressPercent
            : calculateProgressPercent(book.currentPage, book.totalPages),
      };

      await updateBook(updated);
      setBooks((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
      // Release any previous decrypted reader blob reference before mounting the next document
      setActiveReader(null);
      setActiveReader({ book: updated, blob, autoPlay: options?.autoPlay });
    },
    [showToast]
  );

  const handleUpdateBook = useCallback(async (updated: BookRecord) => {
    await updateBook(updated);
    setBooks((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
  }, []);

  const handleDeleteBook = useCallback(
    async (bookId: string) => {
      const targetBook = books.find((b) => b.id === bookId);
      await deleteBook(bookId);
      if (targetBook?.pdfHash) {
        void clearStructuredPagesForBook(targetBook.pdfHash);
        void nativeCacheRepo.deleteBookCache(targetBook.pdfHash);
      }
      setBooks((prev) => prev.filter((b) => b.id !== bookId));
      if (activeReader?.book.id === bookId) {
        setActiveReader(null);
      }
      await refreshStorage();
    },
    [activeReader, books, refreshStorage]
  );

  const handleReaderProgressChange = useCallback(
    (page: number, totalPages: number, hasTextLayer: boolean, sentenceIndex?: number) => {
      setActiveReader((current) => {
        if (!current) return null;
        const progressPercent = calculateProgressPercent(page, totalPages);
        const updated: BookRecord = {
          ...current.book,
          currentPage: page,
          totalPages,
          currentSentenceIndex:
            typeof sentenceIndex === 'number'
              ? sentenceIndex
              : current.book.currentSentenceIndex ?? 0,
          progressPercent,
          hasTextLayer,
          lastReadAt: Date.now(),
        };
        void updateBook(updated);
        setBooks((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
        return { ...current, book: updated };
      });
    },
    []
  );

  const handleReaderBookMetaUpdate = useCallback((patch: Partial<BookRecord>) => {
    setActiveReader((current) => {
      if (!current) return null;
      const updated: BookRecord = { ...current.book, ...patch };
      void updateBook(updated);
      setBooks((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
      return { ...current, book: updated };
    });
  }, []);

  const handleExportBackup = useCallback(async () => {
    const [allBooks, allGlossary] = await Promise.all([getAllBooks(), getAllGlossaryEntries()]);
    const payload = buildRobVoxBackupPayload(preferences, allBooks, allGlossary);
    const json = JSON.stringify(payload, null, 2);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const stamp = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `robvox-backup-${stamp}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast('success', 'Cópia das preferências e progresso salva.');
  }, [preferences, showToast]);

  const handleImportBackupFile = useCallback(
    async (file: File): Promise<{ ok: boolean; message: string }> => {
      const metaCheck = validateBackupJsonMeta({
        fileName: file.name,
        mimeType: file.type,
        sizeBytes: file.size,
        maxBytes: MAX_BACKUP_FILE_BYTES,
      });
      if (!metaCheck.valid) {
        return {
          ok: false,
          message: metaCheck.reason ?? 'Arquivo de cópia de segurança inválido.',
        };
      }

      const rawText = await file.text();
      const parsed = parseAndValidateRobVoxBackup(rawText);
      if (!parsed.valid || !parsed.payload) {
        return {
          ok: false,
          message: parsed.error ?? 'Arquivo de cópia de segurança inválido.',
        };
      }

      const { preferences: restoredPrefs, books: restoredBooks, glossary: restoredGlossary } =
        parsed.payload;

      const mergedPrefs: UserPreferences = {
        ...preferences,
        ...restoredPrefs,
        level3ApiKey: preferences.level3ApiKey,
      };
      await savePreferences(mergedPrefs);
      setPreferences(mergedPrefs);

      let matchedBooks = 0;
      const currentBooks = await getAllBooks();
      const updatedBooks = currentBooks.map((book) => {
        const match = restoredBooks.find(
          (rb) =>
            rb.id === book.id ||
            (rb.pdfHash && book.pdfHash && rb.pdfHash === book.pdfHash) ||
            rb.originalFileName === book.originalFileName
        );
        if (!match) return book;
        matchedBooks += 1;
        const safePage = Math.min(book.totalPages, Math.max(1, match.currentPage));
        const mergedBook: BookRecord = {
          ...book,
          title: match.title,
          currentPage: safePage,
          currentSentenceIndex: match.currentSentenceIndex,
          progressPercent: calculateProgressPercent(safePage, book.totalPages),
          folder: match.folder,
          tags: match.tags,
          isFavorite: match.isFavorite,
          detectedLanguage: match.detectedLanguage ?? book.detectedLanguage,
          languageOverride: match.languageOverride ?? null,
          lastReadAt: match.lastReadAt ?? book.lastReadAt,
        };
        void updateBook(mergedBook);
        return mergedBook;
      });
      setBooks(updatedBooks);

      for (const entry of restoredGlossary) {
        await saveGlossaryEntry(entry);
      }

      await refreshStorage();
      const msg = `Cópia restaurada: ${matchedBooks} livro(s) sincronizado(s) e ${restoredGlossary.length} anotação(ões).`;
      showToast('success', msg);
      return { ok: true, message: msg };
    },
    [preferences, refreshStorage, showToast]
  );

  const handleClearSelectiveCache = useCallback(
    async (target: 'translations' | 'translationPacks' | 'voicePacks' | 'glossary') => {
      if (target === 'translations') {
        await clearTranslationCache();
      } else if (target === 'translationPacks') {
        await clearAllTranslationPacks();
      } else if (target === 'voicePacks') {
        await clearAllVoicePacks();
      } else if (target === 'glossary') {
        await clearAllGlossaryEntries();
      }
      await refreshStorage();
    },
    [refreshStorage]
  );

  const handleRequestPersistence = useCallback(async () => {
    await requestPersistentStorage();
    await refreshStorage();
  }, [refreshStorage]);

  const handleOpenSettings = useCallback(() => {
    void refreshStorage();
    setSettingsOpen(true);
  }, [refreshStorage]);

  return (
    <I18nProvider
      languagePreference={preferences.uiLanguage}
      onChangeLanguagePreference={handleChangeUiLanguage}
      onDetectedLanguageChange={handleDetectedDeviceLanguage}
    >
      <AboutModalProvider>
      <InstallBridge
        hasValidConsent={hasValidConsent}
        onRequestInstallConsent={handleRequestInstallConsent}
      >
        <LicenseProvider>
        <TranslationProvider
          preferences={preferences}
          onUpdatePreferences={handleUpdatePreferences}
          onStorageChanged={() => void refreshStorage()}
        >
          <TTSProvider
            preferences={preferences}
            onUpdatePreferences={handleUpdatePreferences}
            onStorageChanged={() => void refreshStorage()}
          >
            <RobVoxShell
              preferences={preferences}
              books={books}
              loadingLibrary={loadingLibrary}
              importing={importing}
              toast={toast}
              activeReader={activeReader}
              settingsOpen={settingsOpen}
              tutorialOpen={tutorialOpen}
              splashVisible={splashVisible}
              consentModalMode={consentModalMode}
              consentRecord={consentRecord}
              storageSummary={storageSummary}
              cacheCounts={cacheCounts}
              onDismissToast={() => setToast(null)}
              onShowToast={showToast}
              onImportFiles={handleImportFiles}
              onOpenBook={handleOpenBook}
              onCloseReader={() => setActiveReader(null)}
              onUpdateBook={handleUpdateBook}
              onDeleteBook={handleDeleteBook}
              onReaderProgressChange={handleReaderProgressChange}
              onReaderBookMetaUpdate={handleReaderBookMetaUpdate}
              onUpdatePreferences={handleUpdatePreferences}
              onOpenSettings={handleOpenSettings}
              onCloseSettings={() => setSettingsOpen(false)}
              onOpenTutorial={handleOpenTutorial}
              onCloseTutorial={handleCloseTutorial}
              onRefreshStorage={refreshStorage}
              onRequestPersistence={handleRequestPersistence}
              onExportBackup={handleExportBackup}
              onImportBackupFile={handleImportBackupFile}
              onClearSelectiveCache={handleClearSelectiveCache}
              onReplaceBooks={setBooks}
            />

            {/* Step 1 of Launch Flow: Animated Splash Screen with dynamic time-of-day shimmer greeting */}
            {splashVisible && <SplashBridge onFinish={() => setSplashVisible(false)} />}

            {/* Step 2 of Launch Flow / Pre-Install Gate: Commercial Permissions & Legal Consent Modal */}
            <PermissionsConsentModal
              open={consentModalMode !== null}
              mode={consentModalMode ?? 'onboarding'}
              onConfirmed={handleConsentConfirmed}
              onCancel={consentModalMode === 'install' ? handleConsentCanceled : undefined}
            />
          </TTSProvider>
        </TranslationProvider>
        </LicenseProvider>
      </InstallBridge>
      </AboutModalProvider>
    </I18nProvider>
  );
}
