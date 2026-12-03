import { useRef, useState } from 'react';
import {
  HardDrive,
  ShieldCheck,
  Keyboard,
  RefreshCw,
  Headphones,
  Download,
  Trash2,
  CheckCircle2,
  Upload,
  Smartphone,
  Languages,
  AlertTriangle,
  DatabaseBackup,
  FileDown,
  Eraser,
  Volume2,
  Globe,
  HelpCircle,
} from 'lucide-react';
import { BottomSheet } from './BottomSheet';
import { ThemeSwitcher } from './ThemeSwitcher';
import { FreePlanUsageCard } from './FreePlanUsageCard';
import { PWAInstallButton } from './PWAInstallButton';
import { RobVoxLogo } from './RobVoxLogo';
import { useAppInstall } from '../contexts/AppInstallContext';
import { useTTS } from '../contexts/TTSContext';
import { useTranslation } from '../contexts/TranslationContext';
import { OFFLINE_VOICE_CATALOG } from '../services/voicePackManager';
import { OFFLINE_TRANSLATION_CATALOG } from '../services/translationPackManager';
import { formatBytesPt } from '../utils/libraryFilters';
import {
  MAX_MAX_SIZE_MB,
  MIN_MAX_SIZE_MB,
  clampMaxSizeMb,
  validateTranslationEndpointUrl,
} from '../utils/security';
import type {
  Level3ProviderType,
  StorageSummary,
  ThemeProfile,
  TranslationLevelPreference,
  UserPreferences,
} from '../types/robvox';

export interface SelectiveCacheCounts {
  translations: number;
  translationPacks: number;
  voicePacks: number;
  glossary: number;
}

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
  preferences: UserPreferences;
  storage: StorageSummary;
  booksCount: number;
  cacheCounts: SelectiveCacheCounts;
  onUpdatePreferences: (patch: Partial<UserPreferences>) => void;
  onRefreshStorage: () => void;
  onRequestPersistence: () => void;
  onExportBackup: () => Promise<void>;
  onImportBackupFile: (file: File) => Promise<{ ok: boolean; message: string }>;
  onClearSelectiveCache: (
    target: 'translations' | 'translationPacks' | 'voicePacks' | 'glossary'
  ) => Promise<void>;
  onOpenTutorial: () => void;
}

type SettingsTab = 'general' | 'translation' | 'storage' | 'about';

export function SettingsModal({
  open,
  onClose,
  preferences,
  storage,
  booksCount,
  cacheCounts,
  onUpdatePreferences,
  onRefreshStorage,
  onRequestPersistence,
  onExportBackup,
  onImportBackupFile,
  onClearSelectiveCache,
  onOpenTutorial,
}: SettingsModalProps) {
  const tts = useTTS();
  const translation = useTranslation();
  const { isInstalled } = useAppInstall();

  const [activeTab, setActiveTab] = useState<SettingsTab>('general');
  const [voiceFeedback, setVoiceFeedback] = useState<string | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [translationFeedback, setTranslationFeedback] = useState<string | null>(null);
  const [backupFeedback, setBackupFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const customVoiceInputRef = useRef<HTMLInputElement | null>(null);
  const customVoiceConfigRef = useRef<HTMLInputElement | null>(null);
  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingVoiceFile, setPendingVoiceFile] = useState<File | null>(null);

  const handleThemeChange = (theme: ThemeProfile) => {
    onUpdatePreferences({ theme });
  };

  const handleInstallCatalog = async (catalogId: string) => {
    setVoiceError(null);
    setVoiceFeedback(null);
    try {
      await tts.installVoicePack(catalogId);
      setVoiceFeedback(
        'Voz natural salva no aparelho e ativada para ouvir mesmo com a tela bloqueada.'
      );
    } catch (err) {
      setVoiceError(err instanceof Error ? err.message : 'Não foi possível baixar o pacote de voz.');
    }
  };

  const handleRemovePack = async (id: string) => {
    setVoiceError(null);
    setVoiceFeedback(null);
    await tts.removeVoicePack(id);
    setVoiceFeedback('Pacote de voz removido do aparelho.');
  };

  const handleImportVoiceFile = async (voiceFile: File, configFile: File | null) => {
    setVoiceError(null);
    setVoiceFeedback(null);
    try {
      await tts.importPiperOnnx(voiceFile, configFile);
      setPendingVoiceFile(null);
      setVoiceFeedback('Voz personalizada salva no aparelho com sucesso.');
    } catch (err) {
      setVoiceError(
        err instanceof Error ? err.message : 'Não foi possível importar o arquivo de voz.'
      );
    }
  };

  const [translationError, setTranslationError] = useState<string | null>(null);

  const handleInstallTranslationPack = async (catalogId: string) => {
    setTranslationFeedback(null);
    setTranslationError(null);
    try {
      await translation.installOfflinePack(catalogId);
      setTranslationFeedback('Pacote de idioma baixado e salvo no aparelho para uso offline.');
    } catch (err) {
      setTranslationError(
        err instanceof Error
          ? err.message
          : 'Não foi possível baixar o pacote de idioma. Verifique sua conexão com a internet.'
      );
    }
  };

  const endpointValidation = preferences.level3EndpointUrl.trim()
    ? validateTranslationEndpointUrl(preferences.level3EndpointUrl)
    : null;

  const handleExportClick = async () => {
    setBackupFeedback(null);
    await onExportBackup();
    setBackupFeedback({
      type: 'success',
      message:
        'Cópia de segurança salva com seu progresso, favoritos, glossário e preferências. Suas chaves pessoais não são incluídas.',
    });
  };

  const handleImportBackupChange = async (file: File) => {
    setBackupFeedback(null);
    const result = await onImportBackupFile(file);
    setBackupFeedback({
      type: result.ok ? 'success' : 'error',
      message: result.message,
    });
  };

  const handleSelectiveClear = async (
    target: 'translations' | 'translationPacks' | 'voicePacks' | 'glossary',
    label: string
  ) => {
    setBackupFeedback(null);
    if (target === 'translations') {
      await translation.clearCache();
    } else if (target === 'translationPacks') {
      for (const pack of translation.installedPacks) {
        await translation.removeOfflinePack(pack.id);
      }
    } else if (target === 'voicePacks') {
      for (const pack of tts.installedVoicePacks) {
        await tts.removeVoicePack(pack.id);
      }
    }
    await onClearSelectiveCache(target);
    setBackupFeedback({
      type: 'success',
      message: `${label} removidos do aparelho.`,
    });
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Ajustes"
      subtitle="Aparência, vozes offline, tradução e armazenamento no aparelho"
      maxWidthClass="md:max-w-2xl"
    >
      {/* Discreet Installed Free-Plan Usage Indicator */}
      <FreePlanUsageCard variant="settings" />

      {/* Clean 4-Tab Navigation */}
      <div
        className="grid grid-cols-4 gap-1 p-1 rounded-2xl bg-rv-surface border border-rv-border"
        role="tablist"
        aria-label="Seções de ajustes"
      >
        {(
          [
            ['general', 'Aparência'],
            ['translation', 'Tradução'],
            ['storage', 'Dados'],
            ['about', 'Sobre'],
          ] as Array<[SettingsTab, string]>
        ).map(([tabId, label]) => (
          <button
            key={tabId}
            type="button"
            role="tab"
            aria-selected={activeTab === tabId}
            data-testid={`settings-tab-${tabId}`}
            onClick={() => setActiveTab(tabId)}
            className={`min-h-[42px] px-1.5 sm:px-2 rounded-xl text-xs font-semibold cursor-pointer active:scale-95 transition-transform truncate ${
              activeTab === tabId
                ? 'rv-brand-cta shadow-sm'
                : 'text-rv-muted hover:text-rv-text hover:bg-rv-hover/60'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* TAB 1: APARÊNCIA & VOZES */}
      {activeTab === 'general' && (
        <div className="space-y-6 pt-1">
          {/* Visual Profiles */}
          <section className="space-y-3">
            <h3 className="text-sm font-semibold text-rv-text">Estilo de leitura</h3>
            <ThemeSwitcher
              theme={preferences.theme}
              editorialSepia={preferences.editorialSepia}
              onChangeTheme={handleThemeChange}
              onToggleSepia={() =>
                onUpdatePreferences({ editorialSepia: !preferences.editorialSepia })
              }
              variant="cards"
            />
          </section>

          {/* Offline Natural Voices */}
          <section
            className="space-y-3 pt-5 border-t border-rv-border"
            aria-label="Vozes offline"
          >
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2">
                <Headphones className="w-4 h-4 text-rv-accent" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-rv-text">Voz e narração</h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-testid="settings-test-voice-btn"
                  onClick={() => void tts.testVoice()}
                  disabled={tts.isTestingVoice}
                  className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-xl border border-rv-accent/40 bg-rv-accent-soft/70 hover:bg-rv-accent-soft text-rv-accent text-xs font-semibold active:scale-95 transition-transform cursor-pointer disabled:opacity-60"
                >
                  <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{tts.isTestingVoice ? 'Testando...' : 'Testar voz'}</span>
                </button>
              </div>
            </div>

            <p className="text-xs text-rv-muted leading-relaxed">
              {tts.activeEngine === 'neural-offline'
                ? 'Usando voz natural offline salva no aparelho.'
                : 'Usando voz do dispositivo (pronta para uso imediato). Baixe uma voz offline abaixo se quiser ouvir com a tela bloqueada.'}
            </p>

            {tts.statusNotice && (
              <p
                role="status"
                className="text-xs px-3.5 py-2.5 rounded-2xl bg-rv-accent-soft text-rv-text border border-rv-accent/30"
              >
                {tts.statusNotice}
              </p>
            )}

            {voiceFeedback && (
              <p
                role="status"
                className="text-xs px-3.5 py-2.5 rounded-2xl bg-rv-accent-soft text-rv-text border border-rv-accent/30"
              >
                {voiceFeedback}
              </p>
            )}
            {voiceError && (
              <p
                role="alert"
                className="text-xs px-3.5 py-2.5 rounded-2xl bg-rv-danger-soft text-rv-danger border border-rv-danger/30"
              >
                {voiceError}
              </p>
            )}

            <div className="space-y-2.5">
              {OFFLINE_VOICE_CATALOG.map((item) => {
                const installed = tts.installedVoicePacks.find((p) => p.id === item.id);
                const isActive = installed && tts.activeNeuralVoiceId === item.id;
                const isInstalling = tts.installingVoiceId === item.id;

                return (
                  <div
                    key={item.id}
                    data-testid={`voice-pack-${item.id}`}
                    className="p-3.5 rounded-2xl bg-rv-surface border border-rv-border flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold text-rv-text">{item.name}</p>
                        {installed && (
                          <CheckCircle2
                            className="w-4 h-4 text-rv-accent shrink-0"
                            aria-hidden="true"
                          />
                        )}
                      </div>
                      <p className="text-xs text-rv-muted leading-snug">{item.description}</p>
                      <p className="text-[11px] text-rv-muted tabular-nums">
                        {installed
                          ? `Salvo no aparelho · ${formatBytesPt(installed.sizeBytes)}`
                          : item.estimatedSizeLabel}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {installed ? (
                        <>
                          <button
                            type="button"
                            onClick={() => tts.selectNeuralVoice(installed.id)}
                            aria-pressed={Boolean(isActive)}
                            className={`min-h-[44px] px-4 rounded-xl border text-xs font-semibold cursor-pointer whitespace-nowrap active:scale-95 transition-transform ${
                              isActive
                                ? 'bg-rv-accent text-rv-accent-contrast border-rv-accent'
                                : 'bg-rv-elevated text-rv-text border-rv-border hover:bg-rv-hover'
                            }`}
                          >
                            {isActive ? 'Voz ativa' : 'Usar voz'}
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleRemovePack(installed.id)}
                            aria-label={`Remover voz ${item.name}`}
                            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-rv-border bg-rv-elevated text-rv-muted hover:text-rv-danger hover:bg-rv-danger-soft/60 cursor-pointer active:scale-95 transition-transform"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          disabled={tts.installingVoiceId !== null}
                          onClick={() => void handleInstallCatalog(item.id)}
                          className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl bg-rv-accent hover:bg-rv-accent-hover text-rv-accent-contrast text-xs font-semibold cursor-pointer disabled:opacity-60 whitespace-nowrap active:scale-95 transition-transform"
                        >
                          <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span>
                            {isInstalling ? `Baixando ${tts.installProgress}%...` : 'Baixar voz'}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Custom local voice file import */}
            <div className="p-3.5 rounded-2xl bg-rv-surface/70 border border-dashed border-rv-border space-y-2.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold text-rv-text">
                    Adicionar arquivo de voz personalizado
                  </p>
                  <p className="text-[11px] text-rv-muted">
                    Importe um pacote de voz salvo no seu aparelho para ouvir offline.
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <input
                    ref={customVoiceInputRef}
                    type="file"
                    accept=".onnx"
                    className="sr-only"
                    aria-label="Selecionar arquivo de voz offline"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        setPendingVoiceFile(file);
                        void handleImportVoiceFile(file, null);
                        e.target.value = '';
                      }
                    }}
                  />
                  <input
                    ref={customVoiceConfigRef}
                    type="file"
                    accept=".json"
                    className="sr-only"
                    aria-label="Selecionar arquivo de ajuste da voz"
                    onChange={(e) => {
                      const configFile = e.target.files?.[0] ?? null;
                      if (pendingVoiceFile && configFile) {
                        void handleImportVoiceFile(pendingVoiceFile, configFile);
                        e.target.value = '';
                      }
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => customVoiceInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 rounded-xl border border-rv-border bg-rv-elevated text-xs font-medium text-rv-text hover:bg-rv-hover cursor-pointer whitespace-nowrap active:scale-95 transition-transform"
                  >
                    <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Importar voz</span>
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* Screen & App Install */}
          <section className="space-y-3 pt-5 border-t border-rv-border">
            <div className="flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-rv-accent" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-rv-text">Tela, bateria e aplicativo</h3>
            </div>

            <div className="flex items-center justify-between gap-4 p-4 rounded-2xl bg-rv-surface border border-rv-border">
              <div className="space-y-0.5">
                <p className="text-sm font-medium text-rv-text">
                  Manter tela acesa durante a leitura
                </p>
                <p className="text-xs text-rv-muted leading-snug">
                  Desative para bloquear a tela e economizar bateria ouvindo pelos fones ou controles
                  de mídia.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={preferences.keepScreenAwake}
                aria-label="Manter tela acesa durante a leitura"
                onClick={() =>
                  onUpdatePreferences({ keepScreenAwake: !preferences.keepScreenAwake })
                }
                className={`min-h-[44px] px-4 rounded-xl border text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer active:scale-95 transition-transform ${
                  preferences.keepScreenAwake
                    ? 'bg-rv-accent text-rv-accent-contrast border-rv-accent'
                    : 'bg-rv-elevated text-rv-text border-rv-border hover:bg-rv-hover'
                }`}
              >
                {preferences.keepScreenAwake ? 'Tela acesa' : 'Bloquear livre'}
              </button>
            </div>

            {!isInstalled && (
              <div
                data-testid="settings-install-shortcut"
                className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-rv-surface border border-rv-border"
              >
                <div className="space-y-0.5 min-w-0 flex-1">
                  <p className="text-sm font-medium text-rv-text">Instalar no aparelho</p>
                  <p className="text-xs text-rv-muted leading-snug">
                    Acesse seus livros direto da tela inicial em tela cheia, mesmo sem internet.
                  </p>
                </div>
                <PWAInstallButton variant="settings" />
              </div>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-2xl bg-rv-surface border border-rv-border">
              <div className="space-y-0.5 min-w-0 flex-1">
                <p className="text-sm font-medium text-rv-text">Guia rápido de uso</p>
                <p className="text-xs text-rv-muted leading-snug">
                  Reveja o passo a passo de troca de páginas, Modo Foco, narração e tradução.
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenTutorial}
                data-testid="settings-open-tutorial-btn"
                className="inline-flex items-center gap-1.5 min-h-[42px] px-4 rounded-xl border border-rv-border bg-rv-elevated hover:bg-rv-hover text-xs font-semibold text-rv-text active:scale-95 transition-transform cursor-pointer whitespace-nowrap shrink-0"
              >
                <HelpCircle className="w-4 h-4 text-rv-accent" aria-hidden="true" />
                <span>Ver tutorial de uso</span>
              </button>
            </div>
          </section>

          {/* Keyboard Shortcuts */}
          <section className="space-y-2.5 pt-5 border-t border-rv-border">
            <div className="flex items-center gap-2">
              <Keyboard className="w-4 h-4 text-rv-accent" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-rv-text">Atalhos de teclado</h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              {[
                ['Espaço', 'Ouvir ou pausar'],
                ['← / →', 'Trocar de página (ou frase ouvindo)'],
                ['+ / −', 'Ajustar velocidade'],
                ['T', 'Abrir tradução'],
                ['R', 'Alternar PDF Original / Modo Leitura'],
                ['F', 'Ativar ou sair do Modo Foco'],
              ].map(([keyLabel, desc]) => (
                <div
                  key={keyLabel}
                  className="flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl bg-rv-surface border border-rv-border"
                >
                  <span className="text-rv-muted">{desc}</span>
                  <kbd className="font-mono text-[11px] font-semibold text-rv-text px-2 py-0.5 rounded-lg bg-rv-elevated border border-rv-border shrink-0">
                    {keyLabel}
                  </kbd>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: TRADUÇÃO */}
      {activeTab === 'translation' && (
        <div className="space-y-5 pt-1" data-testid="settings-translation-panel">
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Languages className="w-4 h-4 text-rv-accent" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-rv-text">Modo de tradução</h3>
              </div>
              <span className="text-xs font-medium text-rv-accent">
                {translation.activeLevel === 'native'
                  ? 'Tradutor do navegador'
                  : translation.activeLevel === 'quick-online'
                    ? 'Online rápida'
                    : translation.activeLevel === 'custom-api'
                      ? 'Serviço externo'
                      : 'Offline no aparelho'}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {(
                [
                  ['auto', 'Automático', 'Melhor disponível'],
                  ['native', 'Integrado', 'Do navegador'],
                  ['offline-worker', 'Offline', 'Pacote baixado'],
                  ['quick-online', 'Online rápida', 'Sem baixar nada'],
                  ['custom-api', 'Externo', 'Chave própria'],
                ] as Array<[TranslationLevelPreference, string, string]>
              ).map(([prefId, title, desc]) => {
                const selected = preferences.translationLevelPreference === prefId;
                const disabled =
                  (prefId === 'custom-api' && !translation.level3Ready) ||
                  (prefId === 'quick-online' && !translation.quickOnlineEnabled);
                return (
                  <button
                    key={prefId}
                    type="button"
                    disabled={disabled}
                    aria-pressed={selected}
                    onClick={() => onUpdatePreferences({ translationLevelPreference: prefId })}
                    className={`text-left p-3 rounded-2xl border min-h-[48px] cursor-pointer disabled:opacity-45 active:scale-95 transition-transform ${
                      selected
                        ? 'border-rv-accent bg-rv-accent-soft/70'
                        : 'border-rv-border bg-rv-surface hover:bg-rv-hover'
                    }`}
                  >
                    <p className="text-xs font-semibold text-rv-text">{title}</p>
                    <p className="text-[11px] text-rv-muted mt-0.5">{desc}</p>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Practical Opt-in Quick Online Translation (OFF by default) */}
          <section
            className="p-4 rounded-2xl bg-rv-surface border border-rv-border space-y-3"
            data-testid="quick-online-section"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2">
                  <Globe className="w-4 h-4 text-rv-accent shrink-0" aria-hidden="true" />
                  <h4 className="text-sm font-semibold text-rv-text">
                    Tradução online rápida (Opcional)
                  </h4>
                </div>
                <p className="text-xs text-rv-muted leading-snug">
                  Traduz e dubla na hora sem precisar baixar pacotes grandes nem configurar chave.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={translation.quickOnlineEnabled}
                aria-label="Ativar tradução online rápida"
                data-testid="quick-online-toggle"
                onClick={() => translation.setQuickOnlineEnabled(!translation.quickOnlineEnabled)}
                className={`min-h-[44px] px-4 rounded-xl border text-xs font-semibold shrink-0 cursor-pointer active:scale-95 transition-transform ${
                  translation.quickOnlineEnabled
                    ? 'bg-rv-accent text-rv-accent-contrast border-rv-accent'
                    : 'bg-rv-elevated text-rv-text border-rv-border hover:bg-rv-hover'
                }`}
              >
                {translation.quickOnlineEnabled ? 'Ligada' : 'Desligada'}
              </button>
            </div>
            <p className="text-[11px] text-rv-muted leading-relaxed bg-rv-elevated/80 border border-rv-border rounded-xl px-3 py-2">
              <strong>Privacidade:</strong> desligada por padrão. Enquanto desligada, nada sai do
              aparelho. Quando ligada, apenas as frases que você traduzir ou dublar passam pela
              internet.
            </p>
          </section>

          {/* Browser Built-in Translator */}
          <section className="p-4 rounded-2xl bg-rv-surface border border-rv-border space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-rv-text">
                Tradutor integrado do navegador
              </p>
              <span className="text-[11px] font-medium text-rv-muted">
                {translation.nativeApiSupported
                  ? translation.nativeAvailability === 'available'
                    ? 'Pronto para uso'
                    : translation.nativeAvailability === 'downloadable'
                      ? 'Disponível para baixar'
                      : translation.nativeAvailability === 'downloading'
                        ? 'Baixando...'
                        : 'Indisponível'
                  : 'Não disponível neste aparelho'}
              </span>
            </div>
            <p className="text-xs text-rv-muted leading-relaxed">
              Quando disponível no seu navegador, traduz diretamente no aparelho sem enviar seus
              textos para fora.
            </p>
            {translation.nativeApiSupported && (
              <button
                type="button"
                onClick={() => void translation.prepareNativeTranslator('en', 'pt-BR')}
                className="min-h-[42px] px-4 rounded-xl border border-rv-border bg-rv-elevated text-xs font-semibold text-rv-text hover:bg-rv-hover cursor-pointer active:scale-95 transition-transform"
              >
                Baixar idioma Inglês → Português
              </button>
            )}
            {translation.nativeDownloadProgress !== null && (
              <div className="space-y-1">
                <div className="flex justify-between text-[11px] text-rv-muted tabular-nums">
                  <span>Baixando idioma</span>
                  <span>{translation.nativeDownloadProgress}%</span>
                </div>
                <div className="w-full h-2 rounded-full bg-rv-border overflow-hidden">
                  <div
                    className="h-full bg-rv-accent"
                    style={{ width: `${translation.nativeDownloadProgress}%` }}
                  />
                </div>
              </div>
            )}
          </section>

          {/* Offline Language Packs (Real OPUS-MT via Transformers.js) */}
          <section className="space-y-3 pt-4 border-t border-rv-border">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-semibold text-rv-text">
                Pacotes de tradução offline no aparelho
              </h4>
              <span className="text-[11px] text-rv-muted tabular-nums">
                {translation.installedPacks.length} instalado(s) · {translation.cacheCount} frases
                salvas
              </span>
            </div>
            <p className="text-xs text-rv-muted leading-relaxed">
              Baixe um pacote uma única vez para traduzir e dublar livros completos 100% sem
              internet, guardando tudo no seu aparelho.
            </p>

            {translationFeedback && (
              <p
                role="status"
                className="text-xs px-3.5 py-2.5 rounded-2xl bg-rv-accent-soft text-rv-text border border-rv-accent/30"
              >
                {translationFeedback}
              </p>
            )}
            {translationError && (
              <p
                role="alert"
                className="text-xs px-3.5 py-2.5 rounded-2xl bg-rv-danger-soft text-rv-danger border border-rv-danger/30"
              >
                {translationError}
              </p>
            )}

            {translation.installingPackId !== null && (
              <div className="space-y-1.5 p-3.5 rounded-2xl bg-rv-surface border border-rv-accent/30">
                <div className="flex justify-between text-xs">
                  <span className="font-medium text-rv-text">Baixando pacote offline...</span>
                  <span className="font-semibold text-rv-accent tabular-nums">
                    {translation.packInstallProgress}%
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-rv-border overflow-hidden">
                  <div
                    className="h-full bg-rv-accent transition-all"
                    style={{ width: `${translation.packInstallProgress}%` }}
                  />
                </div>
              </div>
            )}

            <div className="space-y-2">
              {OFFLINE_TRANSLATION_CATALOG.map((item) => {
                const installed = translation.installedPacks.find((p) => p.id === item.id);
                const isInstalling = translation.installingPackId === item.id;
                return (
                  <div
                    key={item.id}
                    className="p-3.5 rounded-2xl bg-rv-surface border border-rv-border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-rv-text">{item.name}</p>
                      <p className="text-[11px] text-rv-muted">
                        {installed
                          ? `Salvo no aparelho · ${formatBytesPt(installed.sizeBytes)}`
                          : `${item.description} (${item.estimatedSizeLabel})`}
                      </p>
                    </div>
                    <div className="shrink-0">
                      {installed ? (
                        <button
                          type="button"
                          onClick={() => void translation.removeOfflinePack(installed.id)}
                          className="min-h-[40px] px-3.5 rounded-xl border border-rv-border bg-rv-elevated text-xs font-medium text-rv-muted hover:text-rv-danger cursor-pointer active:scale-95 transition-transform"
                        >
                          Remover
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={translation.installingPackId !== null}
                          onClick={() => void handleInstallTranslationPack(item.id)}
                          className="min-h-[40px] px-3.5 rounded-xl bg-rv-accent text-rv-accent-contrast text-xs font-semibold cursor-pointer disabled:opacity-50 active:scale-95 transition-transform"
                        >
                          {isInstalling
                            ? `Baixando ${translation.packInstallProgress}%...`
                            : 'Baixar offline'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Optional External Translation Service (OFF by default) */}
          <section
            className="space-y-3 pt-4 border-t border-rv-border"
            data-testid="level3-optin-section"
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <h4 className="text-sm font-semibold text-rv-text">
                  Serviço externo de tradução (Opcional)
                </h4>
                <p className="text-xs text-rv-muted mt-0.5">
                  Desativado por padrão. Enquanto desligado, nenhum texto sai do seu aparelho.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={preferences.level3Enabled}
                aria-label="Ativar serviço externo de tradução com chave própria"
                data-testid="level3-toggle"
                onClick={() => {
                  if (preferences.level3Enabled) {
                    onUpdatePreferences({
                      level3Enabled: false,
                      translationLevelPreference:
                        preferences.translationLevelPreference === 'custom-api'
                          ? 'auto'
                          : preferences.translationLevelPreference,
                    });
                  } else if (preferences.level3PrivacyAccepted) {
                    onUpdatePreferences({ level3Enabled: true });
                  }
                }}
                disabled={!preferences.level3Enabled && !preferences.level3PrivacyAccepted}
                className={`min-h-[44px] px-4 rounded-xl border text-xs font-semibold shrink-0 cursor-pointer disabled:opacity-45 active:scale-95 transition-transform ${
                  preferences.level3Enabled
                    ? 'bg-rv-accent text-rv-accent-contrast border-rv-accent'
                    : 'bg-rv-surface text-rv-text border-rv-border hover:bg-rv-hover'
                }`}
              >
                {preferences.level3Enabled ? 'Ativado' : 'Desativado'}
              </button>
            </div>

            {/* Explicit Privacy Notice & Consent Checkbox */}
            <div className="p-4 rounded-2xl bg-rv-warning-soft border border-rv-warning/30 space-y-2.5">
              <div className="flex items-start gap-2 text-rv-warning">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <p className="text-xs leading-relaxed">
                  <strong>Aviso de privacidade:</strong> ao ativar esta opção, apenas os trechos
                  que você traduzir serão enviados ao endereço seguro (HTTPS) escolhido abaixo usando
                  sua própria chave de acesso. Evite usar serviços externos com documentos sigilosos.
                </p>
              </div>

              <label className="flex items-center gap-2.5 text-xs text-rv-text cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={preferences.level3PrivacyAccepted}
                  onChange={(e) =>
                    onUpdatePreferences({
                      level3PrivacyAccepted: e.target.checked,
                      level3Enabled: e.target.checked ? preferences.level3Enabled : false,
                    })
                  }
                  className="w-4 h-4 accent-[var(--rv-accent)]"
                />
                <span>Entendi e autorizo o envio apenas quando esta opção estiver ligada.</span>
              </label>
            </div>

            {preferences.level3PrivacyAccepted && preferences.level3Enabled && (
              <div className="p-4 rounded-2xl bg-rv-surface border border-rv-border space-y-3">
                <div className="space-y-1">
                  <label
                    htmlFor="level3-provider"
                    className="text-xs font-semibold text-rv-muted block"
                  >
                    Tipo de serviço
                  </label>
                  <select
                    id="level3-provider"
                    value={preferences.level3ProviderType}
                    onChange={(e) =>
                      onUpdatePreferences({
                        level3ProviderType: e.target.value as Level3ProviderType,
                      })
                    }
                    className="w-full min-h-[44px] px-3 rounded-xl bg-rv-elevated border border-rv-border text-xs text-rv-text"
                  >
                    <option value="libretranslate">Tradutor padrão compatível</option>
                    <option value="custom-json">Servidor personalizado (com chave)</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="level3-endpoint"
                    className="text-xs font-semibold text-rv-muted block"
                  >
                    Endereço seguro do serviço (HTTPS)
                  </label>
                  <input
                    id="level3-endpoint"
                    type="url"
                    value={preferences.level3EndpointUrl}
                    onChange={(e) =>
                      onUpdatePreferences({ level3EndpointUrl: e.target.value.trim() })
                    }
                    placeholder="https://seu-servico-traducao.exemplo/translate"
                    className="w-full min-h-[44px] px-3 rounded-xl bg-rv-elevated border border-rv-border text-xs text-rv-text"
                  />
                  {endpointValidation && !endpointValidation.valid && (
                    <p className="text-[11px] text-rv-danger">{endpointValidation.reason}</p>
                  )}
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="level3-apikey"
                    className="text-xs font-semibold text-rv-muted block"
                  >
                    Sua chave pessoal (salva só neste aparelho e nunca incluída em backups)
                  </label>
                  <input
                    id="level3-apikey"
                    type="password"
                    autoComplete="off"
                    value={preferences.level3ApiKey}
                    onChange={(e) => onUpdatePreferences({ level3ApiKey: e.target.value })}
                    placeholder="Cole sua chave pessoal..."
                    className="w-full min-h-[44px] px-3 rounded-xl bg-rv-elevated border border-rv-border text-xs text-rv-text"
                  />
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 3: ARMAZENAMENTO, CÓPIA DE SEGURANÇA E LIMPEZA */}
      {activeTab === 'storage' && (
        <div className="space-y-5 pt-1" data-testid="settings-storage-panel">
          {/* Device Storage Estimate */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <HardDrive className="w-4 h-4 text-rv-accent" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-rv-text">Armazenamento no aparelho</h3>
              </div>
              <button
                type="button"
                onClick={onRefreshStorage}
                aria-label="Atualizar espaço usado"
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3 rounded-xl text-xs font-medium text-rv-muted hover:text-rv-text hover:bg-rv-hover cursor-pointer active:scale-95 transition-transform"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Atualizar</span>
              </button>
            </div>

            <div className="p-4 rounded-2xl bg-rv-surface border border-rv-border space-y-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                <span className="font-semibold text-rv-text tabular-nums">
                  {storage.supported ? formatBytesPt(storage.usageBytes) : 'Indisponível'} usados
                </span>
                <span className="text-xs text-rv-muted tabular-nums">
                  {booksCount} {booksCount === 1 ? 'livro' : 'livros'} · {cacheCounts.voicePacks}{' '}
                  vozes · {cacheCounts.translations} traduções · limite:{' '}
                  {storage.supported ? formatBytesPt(storage.quotaBytes) : '—'}
                </span>
              </div>

              <div
                className="w-full h-2 rounded-full bg-rv-border overflow-hidden"
                role="progressbar"
                aria-valuenow={Math.round(storage.percentUsed)}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Espaço ocupado no aparelho"
              >
                <div
                  className="h-full rounded-full bg-rv-accent"
                  style={{
                    width: `${Math.min(100, Math.max(storage.usageBytes > 0 ? 2 : 0, storage.percentUsed))}%`,
                  }}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <p className="text-xs text-rv-muted">
                  Proteção dos arquivos:{' '}
                  <strong className="text-rv-text font-medium">
                    {storage.persisted
                      ? 'Protegido contra limpeza automática'
                      : 'Padrão do aparelho'}
                  </strong>
                </p>
                {!storage.persisted && (
                  <button
                    type="button"
                    onClick={onRequestPersistence}
                    className="min-h-[44px] px-3.5 rounded-xl border border-rv-border bg-rv-elevated text-xs font-medium text-rv-text hover:bg-rv-hover cursor-pointer whitespace-nowrap active:scale-95 transition-transform"
                  >
                    Proteger biblioteca
                  </button>
                )}
              </div>
            </div>
          </section>

          {/* Export / Import Backup */}
          <section className="space-y-3 pt-4 border-t border-rv-border">
            <div className="flex items-center gap-2">
              <DatabaseBackup className="w-4 h-4 text-rv-accent" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-rv-text">
                Cópia de segurança (Progresso, Favoritos e Glossário)
              </h3>
            </div>

            <p className="text-xs text-rv-muted leading-relaxed">
              Salve um arquivo com seu progresso de leitura, favoritos, glossário e preferências para
              restaurar quando trocar de aparelho. Seus PDFs continuam apenas no dispositivo.
            </p>

            {backupFeedback && (
              <p
                role={backupFeedback.type === 'error' ? 'alert' : 'status'}
                className={`text-xs px-3.5 py-2.5 rounded-2xl border ${
                  backupFeedback.type === 'error'
                    ? 'bg-rv-danger-soft text-rv-danger border-rv-danger/30'
                    : 'bg-rv-accent-soft text-rv-text border-rv-accent/30'
                }`}
              >
                {backupFeedback.message}
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                data-testid="export-backup-btn"
                onClick={() => void handleExportClick()}
                className="min-h-[44px] px-4 rounded-xl bg-rv-accent hover:bg-rv-accent-hover text-rv-accent-contrast text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer active:scale-95 transition-transform"
              >
                <FileDown className="w-4 h-4" aria-hidden="true" />
                <span>Salvar cópia de segurança</span>
              </button>

              <input
                ref={backupInputRef}
                type="file"
                accept=".json,application/json"
                aria-label="Restaurar cópia de segurança do RobVox"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    void handleImportBackupChange(file);
                    e.target.value = '';
                  }
                }}
              />
              <button
                type="button"
                data-testid="import-backup-btn"
                onClick={() => backupInputRef.current?.click()}
                className="min-h-[44px] px-4 rounded-xl border border-rv-border bg-rv-surface hover:bg-rv-hover text-xs font-semibold text-rv-text inline-flex items-center justify-center gap-2 cursor-pointer active:scale-95 transition-transform"
              >
                <Upload className="w-4 h-4" aria-hidden="true" />
                <span>Restaurar cópia</span>
              </button>
            </div>
          </section>

          {/* Selective Cleanup */}
          <section className="space-y-3 pt-4 border-t border-rv-border">
            <div className="flex items-center gap-2">
              <Eraser className="w-4 h-4 text-rv-accent" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-rv-text">Liberar espaço</h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {(
                [
                  [
                    'translations',
                    'Traduções salvas',
                    `${cacheCounts.translations} frases guardadas`,
                    cacheCounts.translations > 0,
                  ],
                  [
                    'translationPacks',
                    'Pacotes de idiomas offline',
                    `${cacheCounts.translationPacks} pacote(s)`,
                    cacheCounts.translationPacks > 0,
                  ],
                  [
                    'voicePacks',
                    'Vozes offline baixadas',
                    `${cacheCounts.voicePacks} voz(es)`,
                    cacheCounts.voicePacks > 0,
                  ],
                  [
                    'glossary',
                    'Glossário e notas',
                    `${cacheCounts.glossary} termo(s)`,
                    cacheCounts.glossary > 0,
                  ],
                ] as const
              ).map(([key, title, countLabel, hasItems]) => (
                <div
                  key={key}
                  className="p-3.5 rounded-2xl bg-rv-surface border border-rv-border flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-rv-text truncate">{title}</p>
                    <p className="text-[11px] text-rv-muted tabular-nums">{countLabel}</p>
                  </div>
                  <button
                    type="button"
                    disabled={!hasItems}
                    data-testid={`clear-cache-${key}`}
                    onClick={() => void handleSelectiveClear(key, title)}
                    className="min-h-[38px] px-3 rounded-xl border border-rv-border bg-rv-elevated text-xs font-medium text-rv-danger hover:bg-rv-danger-soft/60 disabled:opacity-40 cursor-pointer shrink-0 active:scale-95 transition-transform"
                  >
                    Limpar
                  </button>
                </div>
              ))}
            </div>
          </section>

          {/* Privacy & PDF Size Limit */}
          <section className="space-y-3 pt-4 border-t border-rv-border">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-rv-accent" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-rv-text">Privacidade e segurança</h3>
            </div>

            <div className="p-4 rounded-2xl bg-rv-surface border border-rv-border space-y-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <label htmlFor="max-pdf-size-range" className="text-sm font-medium text-rv-text">
                    Tamanho máximo por PDF importado
                  </label>
                  <span className="text-sm font-semibold text-rv-accent tabular-nums">
                    {preferences.maxPdfSizeMb} MB
                  </span>
                </div>
                <input
                  id="max-pdf-size-range"
                  type="range"
                  min={MIN_MAX_SIZE_MB}
                  max={MAX_MAX_SIZE_MB}
                  step={5}
                  value={preferences.maxPdfSizeMb}
                  onChange={(e) =>
                    onUpdatePreferences({
                      maxPdfSizeMb: clampMaxSizeMb(Number(e.target.value)),
                    })
                  }
                  className="w-full accent-[var(--rv-accent)] h-2 cursor-pointer"
                />
                <div className="flex justify-between text-[11px] text-rv-muted tabular-nums">
                  <span>{MIN_MAX_SIZE_MB} MB</span>
                  <span>{MAX_MAX_SIZE_MB} MB</span>
                </div>
              </div>

              <ul className="text-xs text-rv-muted space-y-1.5 pt-2 border-t border-rv-border">
                <li>
                  • Seus PDFs, narrações e traduções offline ficam 100% guardados apenas neste
                  aparelho.
                </li>
                <li>
                  • Cada arquivo importado é conferido automaticamente para garantir que é um PDF
                  legítimo.
                </li>
                <li>
                  • Links externos encontrados nos documentos sempre pedem sua confirmação antes de
                  abrir.
                </li>
              </ul>
            </div>
          </section>
        </div>
      )}

      {/* TAB 4: SOBRE O ROBVOX */}
      {activeTab === 'about' && (
        <div className="space-y-5 pt-1" data-testid="settings-about-panel">
          {/* Official Brand Identity Showcase Card (#0E1117 + #0F766E -> #38BDF8) */}
          <section className="rounded-3xl rv-brand-surface p-6 text-center flex flex-col items-center gap-4 rv-card-shadow">
            <RobVoxLogo size={88} className="rounded-[22px] shadow-2xl" />

            <div className="space-y-1.5 max-w-md">
              <h3 className="text-2xl font-bold tracking-tight rv-brand-text-gradient">RobVox</h3>
              <p className="text-sm text-[#D1D5DB] leading-relaxed">
                Leitura confortável, narração em segundo plano e tradução de PDFs — 100% no seu
                dispositivo.
              </p>
            </div>

            <div className="w-full max-w-xs h-1.5 rounded-full rv-brand-progress opacity-90" />

            <p className="text-xs text-[#9CA3AF]">
              Projetado para celulares, tablets, Chromebooks e computadores com foco total em
              privacidade.
            </p>
          </section>

          {/* Core Principles */}
          <section className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {[
              [
                'Privacidade local',
                'Seus arquivos, progresso e anotações ficam salvos diretamente no seu aparelho.',
              ],
              [
                'Leitura e áudio',
                'Acompanhe frase por frase com destaque sincronizado e vozes em português.',
              ],
              [
                'Tradução flexível',
                'Use tradução integrada, pacotes offline baixados uma vez ou tradução rápida.',
              ],
            ].map(([title, desc]) => (
              <div
                key={title}
                className="p-3.5 rounded-2xl bg-rv-surface border border-rv-border space-y-1"
              >
                <p className="text-xs font-semibold text-rv-text">{title}</p>
                <p className="text-[11px] text-rv-muted leading-relaxed">{desc}</p>
              </div>
            ))}
          </section>

          {/* Quick Tutorial Reopen inside Sobre tab */}
          <section className="p-4 rounded-2xl bg-rv-surface border border-rv-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <p className="text-sm font-semibold text-rv-text">Como usar o RobVox</p>
              <p className="text-xs text-rv-muted">
                Veja novamente o guia interativo com os principais recursos do aplicativo.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenTutorial}
              className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 rounded-xl border border-rv-border bg-rv-elevated hover:bg-rv-hover text-xs font-semibold text-rv-text active:scale-95 transition-transform cursor-pointer whitespace-nowrap shrink-0"
            >
              <HelpCircle className="w-4 h-4 text-rv-accent" aria-hidden="true" />
              <span>Ver tutorial de uso</span>
            </button>
          </section>

          {/* Install on Home Screen (hidden automatically once installed) */}
          {!isInstalled && (
            <section className="p-4 rounded-2xl bg-rv-surface border border-rv-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <p className="text-sm font-semibold text-rv-text">Instalar no aparelho</p>
                <p className="text-xs text-rv-muted">
                  Adicione o ícone oficial do RobVox à sua tela inicial para abrir em tela cheia,
                  mesmo sem internet.
                </p>
              </div>
              <PWAInstallButton variant="settings" />
            </section>
          )}
        </div>
      )}
    </BottomSheet>
  );
}
