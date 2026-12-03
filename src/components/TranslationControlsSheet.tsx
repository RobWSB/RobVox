import {
  Languages,
  Copy,
  Check,
  Download,
  Loader2,
  X,
  BookMarked,
  FileText,
  Globe,
} from 'lucide-react';
import { BottomSheet } from './BottomSheet';
import { useTranslation } from '../contexts/TranslationContext';
import {
  SUPPORTED_LANGUAGES,
  getLanguageLabel,
} from '../utils/languageDetector';
import type {
  LanguageCode,
  TranslationViewMode,
} from '../types/robvox';

interface TranslationControlsSheetProps {
  open: boolean;
  onClose: () => void;
  detectedLanguage: LanguageCode;
  languageOverride: LanguageCode | null;
  detectionMethod: 'native-api' | 'offline-trigrams';
  effectiveSourceLang: LanguageCode;
  targetLang: LanguageCode;
  viewMode: TranslationViewMode;
  hasPageTranslation: boolean;
  translatedPagesCount: number;
  totalPages: number;
  currentPage: number;
  isTranslatingPage: boolean;
  fullDocProgress: { completed: number; total: number } | null;
  copiedPage: boolean;
  glossaryCount: number;
  onOverrideSourceLang: (lang: LanguageCode | null) => void;
  onChangeTargetLang: (lang: LanguageCode) => void;
  onChangeViewMode: (mode: TranslationViewMode) => void;
  onTranslateCurrentPage: () => void;
  onTranslateFullDocument: () => void;
  onCancelFullDocument: () => void;
  onCopyTranslatedPage: () => void;
  onExportTranslated: (format: 'txt' | 'md') => void;
  onOpenGlossary: () => void;
  onOpenTranslationSettings: () => void;
}

export function TranslationControlsSheet({
  open,
  onClose,
  detectedLanguage,
  languageOverride,
  effectiveSourceLang,
  targetLang,
  viewMode,
  hasPageTranslation,
  translatedPagesCount,
  totalPages,
  currentPage,
  isTranslatingPage,
  fullDocProgress,
  copiedPage,
  glossaryCount,
  onOverrideSourceLang,
  onChangeTargetLang,
  onChangeViewMode,
  onTranslateCurrentPage,
  onTranslateFullDocument,
  onCancelFullDocument,
  onCopyTranslatedPage,
  onExportTranslated,
  onOpenGlossary,
  onOpenTranslationSettings,
}: TranslationControlsSheetProps) {
  const translation = useTranslation();
  const sameLanguage = effectiveSourceLang === targetLang;

  const engineLabel =
    translation.activeLevel === 'native'
      ? 'Tradutor integrado do navegador'
      : translation.activeLevel === 'quick-online'
        ? 'Tradução online rápida'
        : translation.activeLevel === 'custom-api'
          ? 'Serviço externo conectado'
          : translation.hasOfflinePackForPair(effectiveSourceLang, targetLang)
            ? 'Tradutor offline no aparelho'
            : 'Escolha como traduzir abaixo';

  const pairReady = translation.isPairReadyForTranslation(effectiveSourceLang, targetLang);

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Traduzir documento"
      subtitle={engineLabel}
      maxWidthClass="md:max-w-lg"
    >
      {/* Source & Target Languages */}
      <section className="space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label
              htmlFor="reader-source-lang"
              className="text-xs font-semibold text-rv-muted block"
            >
              Idioma do documento
            </label>
            <select
              id="reader-source-lang"
              data-testid="source-lang-select"
              value={languageOverride ?? 'auto'}
              onChange={(e) => {
                const val = e.target.value;
                onOverrideSourceLang(val === 'auto' ? null : (val as LanguageCode));
              }}
              className="w-full min-h-[46px] px-3.5 rounded-2xl bg-rv-surface border border-rv-border text-sm text-rv-text"
            >
              <option value="auto">
                Automático: {getLanguageLabel(detectedLanguage)}
              </option>
              {SUPPORTED_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.label}
                </option>
              ))}
            </select>
            <p className="text-[11px] text-rv-muted">
              Idioma identificado automaticamente no aparelho.
            </p>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="reader-target-lang"
              className="text-xs font-semibold text-rv-muted block"
            >
              Traduzir para
            </label>
            <select
              id="reader-target-lang"
              data-testid="target-lang-select"
              value={targetLang}
              onChange={(e) => onChangeTargetLang(e.target.value as LanguageCode)}
              className="w-full min-h-[46px] px-3.5 rounded-2xl bg-rv-surface border border-rv-border text-sm text-rv-text"
            >
              {SUPPORTED_LANGUAGES.map((lang) => (
                <option key={lang.code} value={lang.code}>
                  {lang.label}
                </option>
              ))}
            </select>
            <p className="text-[11px] text-rv-muted">
              Traduções salvas no aparelho para abrir instantaneamente.
            </p>
          </div>
        </div>

        {/* Optional Level 1 Built-in Browser Translator download prompt */}
        {translation.nativeApiSupported &&
          translation.nativeAvailability === 'downloadable' &&
          !sameLanguage && (
            <div className="p-3.5 rounded-2xl bg-rv-accent-soft/60 border border-rv-accent/30 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-rv-text">
                  Pacote de idioma do navegador disponível
                </p>
                <p className="text-[11px] text-rv-muted">
                  Baixe uma vez para traduzir este par de idiomas ainda melhor offline.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  void translation.prepareNativeTranslator(effectiveSourceLang, targetLang)
                }
                className="min-h-[40px] px-3.5 rounded-xl bg-rv-accent text-rv-accent-contrast text-xs font-semibold whitespace-nowrap shrink-0 active:scale-95 transition-transform cursor-pointer"
              >
                Baixar
              </button>
            </div>
          )}

        {translation.nativeDownloadProgress !== null && (
          <div className="space-y-1.5 p-3.5 rounded-2xl bg-rv-surface border border-rv-border">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-rv-text">Baixando idioma no aparelho...</span>
              <span className="font-semibold text-rv-accent tabular-nums">
                {translation.nativeDownloadProgress}%
              </span>
            </div>
            <div className="w-full h-2 rounded-full bg-rv-border overflow-hidden">
              <div
                className="h-full bg-rv-accent transition-all"
                style={{ width: `${translation.nativeDownloadProgress}%` }}
              />
            </div>
          </div>
        )}
      </section>

      {/* Practical Quick Online Translation Switch (OFF by default for privacy) */}
      {!sameLanguage && (
        <section className="pt-4 border-t border-rv-border space-y-2.5">
          <div className="p-3.5 rounded-2xl bg-rv-surface border border-rv-border flex items-center justify-between gap-3">
            <div className="min-w-0 space-y-0.5">
              <div className="flex items-center gap-1.5">
                <Globe className="w-4 h-4 text-rv-accent shrink-0" aria-hidden="true" />
                <p className="text-xs font-semibold text-rv-text">Tradução online rápida</p>
              </div>
              <p className="text-[11px] text-rv-muted leading-snug">
                Traduz na hora sem baixar pacotes grandes. Quando ligada, apenas o texto traduzido
                passa pela internet.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={translation.quickOnlineEnabled}
              aria-label="Ativar tradução online rápida"
              data-testid="sheet-quick-online-toggle"
              onClick={() => translation.setQuickOnlineEnabled(!translation.quickOnlineEnabled)}
              className={`min-h-[40px] px-3.5 rounded-xl border text-xs font-semibold shrink-0 active:scale-95 transition-transform cursor-pointer ${
                translation.quickOnlineEnabled
                  ? 'bg-rv-accent text-rv-accent-contrast border-rv-accent'
                  : 'bg-rv-elevated text-rv-text border-rv-border hover:bg-rv-hover'
              }`}
            >
              {translation.quickOnlineEnabled ? 'Ligada' : 'Desligada'}
            </button>
          </div>

          {!pairReady && (
            <div
              role="status"
              className="p-3.5 rounded-2xl bg-rv-warning-soft border border-rv-warning/30 text-rv-warning text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
            >
              <span className="leading-snug">
                Para traduzir de <strong>{getLanguageLabel(effectiveSourceLang)}</strong> para{' '}
                <strong>{getLanguageLabel(targetLang)}</strong>, ligue a{' '}
                <strong>Tradução online rápida</strong> acima ou baixe o pacote offline nos Ajustes.
              </span>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenTranslationSettings();
                }}
                className="min-h-[36px] px-3 rounded-xl bg-rv-elevated text-rv-text border border-rv-border font-semibold whitespace-nowrap shrink-0 active:scale-95 transition-transform cursor-pointer"
              >
                Baixar offline
              </button>
            </div>
          )}
        </section>
      )}

      {/* Primary Translate Actions */}
      <section className="space-y-2.5 pt-4 border-t border-rv-border">
        {sameLanguage && (
          <p className="text-xs text-rv-warning bg-rv-warning-soft border border-rv-warning/30 rounded-2xl px-3.5 py-2.5">
            O idioma de origem e o de destino são iguais ({getLanguageLabel(targetLang)}). Escolha
            outro idioma acima para traduzir.
          </p>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            data-testid="translate-current-page-btn"
            disabled={sameLanguage || isTranslatingPage || fullDocProgress !== null}
            onClick={onTranslateCurrentPage}
            className="min-h-[48px] px-4 rounded-2xl bg-rv-accent hover:bg-rv-accent-hover text-rv-accent-contrast text-sm font-semibold inline-flex items-center justify-center gap-2 active:scale-95 transition-transform cursor-pointer disabled:opacity-50"
          >
            {isTranslatingPage ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <Languages className="w-4 h-4" aria-hidden="true" />
            )}
            <span>Traduzir página {currentPage}</span>
          </button>

          <button
            type="button"
            data-testid="translate-full-doc-btn"
            disabled={sameLanguage || isTranslatingPage || fullDocProgress !== null}
            onClick={onTranslateFullDocument}
            className="min-h-[48px] px-4 rounded-2xl border border-rv-border bg-rv-surface hover:bg-rv-hover text-rv-text text-sm font-semibold inline-flex items-center justify-center gap-2 active:scale-95 transition-transform cursor-pointer disabled:opacity-50"
          >
            <FileText className="w-4 h-4 text-rv-accent" aria-hidden="true" />
            <span>Documento completo ({totalPages})</span>
          </button>
        </div>

        {/* Full Document Progress Bar + Cancel */}
        {fullDocProgress && (
          <div
            data-testid="full-doc-translation-progress"
            className="p-3.5 rounded-2xl bg-rv-surface border border-rv-border space-y-2"
          >
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-medium text-rv-text tabular-nums">
                Traduzindo... ({fullDocProgress.completed}/{fullDocProgress.total} frases)
              </span>
              <button
                type="button"
                onClick={onCancelFullDocument}
                className="inline-flex items-center gap-1 px-2.5 min-h-[34px] rounded-xl bg-rv-danger-soft text-rv-danger font-semibold active:scale-95 transition-transform cursor-pointer"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Cancelar</span>
              </button>
            </div>
            <div className="w-full h-2 rounded-full bg-rv-border overflow-hidden">
              <div
                className="h-full bg-rv-accent transition-all"
                style={{
                  width: `${
                    fullDocProgress.total > 0
                      ? Math.round((fullDocProgress.completed / fullDocProgress.total) * 100)
                      : 0
                  }%`,
                }}
              />
            </div>
          </div>
        )}
      </section>

      {/* Display Mode Switcher (Original / Traduzido / Bilíngue) */}
      <section className="space-y-2.5 pt-4 border-t border-rv-border">
        <p className="text-xs font-semibold text-rv-muted">Como exibir no leitor</p>
        <div
          className="grid grid-cols-3 gap-2"
          role="group"
          aria-label="Modo de exibição da tradução"
        >
          {(
            [
              ['original', 'Original'],
              ['translated', 'Traduzido'],
              ['bilingual', 'Bilíngue'],
            ] as Array<[TranslationViewMode, string]>
          ).map(([modeId, label]) => {
            const active = viewMode === modeId;
            return (
              <button
                key={modeId}
                type="button"
                aria-pressed={active}
                data-testid={`translation-view-${modeId}`}
                onClick={() => onChangeViewMode(modeId)}
                className={`min-h-[44px] px-3 rounded-2xl border text-xs font-semibold active:scale-95 transition-transform cursor-pointer ${
                  active
                    ? 'bg-rv-accent text-rv-accent-contrast border-rv-accent'
                    : 'bg-rv-surface text-rv-text border-rv-border hover:bg-rv-hover'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
        <p className="text-[11px] text-rv-muted leading-relaxed">
          No Modo Leitura, alterna mantendo o acompanhamento da voz. No PDF Original, abre um painel
          sincronizado preservando figuras e tabelas.
        </p>
      </section>

      {/* Copy & Export */}
      <section className="space-y-2.5 pt-4 border-t border-rv-border">
        <div className="flex items-center justify-between">
          <p className="text-xs font-semibold text-rv-muted">Copiar e exportar tradução</p>
          {translatedPagesCount > 0 && (
            <span className="text-[11px] text-rv-muted tabular-nums">
              {translatedPagesCount}/{totalPages} pág. prontas
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <button
            type="button"
            disabled={!hasPageTranslation}
            onClick={onCopyTranslatedPage}
            className="min-h-[44px] px-3 rounded-2xl border border-rv-border bg-rv-surface hover:bg-rv-hover text-xs font-semibold text-rv-text inline-flex items-center justify-center gap-1.5 active:scale-95 transition-transform cursor-pointer disabled:opacity-45"
          >
            {copiedPage ? (
              <Check className="w-4 h-4 text-rv-accent" aria-hidden="true" />
            ) : (
              <Copy className="w-4 h-4" aria-hidden="true" />
            )}
            <span>{copiedPage ? 'Copiado!' : 'Copiar página'}</span>
          </button>

          <button
            type="button"
            disabled={translatedPagesCount === 0}
            onClick={() => onExportTranslated('txt')}
            className="min-h-[44px] px-3 rounded-2xl border border-rv-border bg-rv-surface hover:bg-rv-hover text-xs font-semibold text-rv-text inline-flex items-center justify-center gap-1.5 active:scale-95 transition-transform cursor-pointer disabled:opacity-45"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            <span>Texto (.txt)</span>
          </button>

          <button
            type="button"
            disabled={translatedPagesCount === 0}
            onClick={() => onExportTranslated('md')}
            className="min-h-[44px] px-3 rounded-2xl border border-rv-border bg-rv-surface hover:bg-rv-hover text-xs font-semibold text-rv-text inline-flex items-center justify-center gap-1.5 active:scale-95 transition-transform cursor-pointer disabled:opacity-45"
          >
            <FileText className="w-4 h-4" aria-hidden="true" />
            <span>Formatado (.md)</span>
          </button>
        </div>
      </section>

      {/* Footer Utilities */}
      <section className="pt-3 border-t border-rv-border flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenGlossary();
          }}
          className="min-h-[44px] px-3.5 rounded-2xl border border-rv-border bg-rv-surface hover:bg-rv-hover text-xs font-semibold text-rv-text inline-flex items-center gap-2 active:scale-95 transition-transform cursor-pointer"
        >
          <BookMarked className="w-4 h-4 text-rv-accent" aria-hidden="true" />
          <span>Glossário e notas ({glossaryCount})</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onClose();
            onOpenTranslationSettings();
          }}
          className="min-h-[44px] px-3 rounded-2xl text-xs font-semibold text-rv-accent hover:underline cursor-pointer"
        >
          Opções de tradução
        </button>
      </section>
    </BottomSheet>
  );
}
