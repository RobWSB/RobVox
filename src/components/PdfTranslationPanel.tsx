import { Copy, Check, Languages, X, Volume2, Download } from 'lucide-react';
import { getLanguageShortLabel } from '../utils/languageDetector';
import type { NarrationSentence } from '../utils/sentenceSplitter';
import type { LanguageCode, TranslationViewMode } from '../types/robvox';

interface PdfTranslationPanelProps {
  currentPage: number;
  sourceLang: LanguageCode;
  targetLang: LanguageCode;
  viewMode: TranslationViewMode;
  sentences: NarrationSentence[];
  translationsByIndex: Record<number, string>;
  activeSentenceIndex: number;
  isPlaying: boolean;
  isTranslating: boolean;
  copied: boolean;
  onChangeViewMode: (mode: TranslationViewMode) => void;
  onTranslatePage: () => void;
  onSentenceClick: (index: number) => void;
  onCopy: () => void;
  onExportMd: () => void;
  onClose: () => void;
  variant: 'desktop-split' | 'mobile-drawer';
}

export function PdfTranslationPanel({
  currentPage,
  sourceLang,
  targetLang,
  viewMode,
  sentences,
  translationsByIndex,
  activeSentenceIndex,
  isPlaying,
  isTranslating,
  copied,
  onChangeViewMode,
  onTranslatePage,
  onSentenceClick,
  onCopy,
  onExportMd,
  onClose,
  variant,
}: PdfTranslationPanelProps) {
  const hasAnyTranslation = Object.keys(translationsByIndex).length > 0;
  const showBilingual = viewMode === 'bilingual';

  const content = (
    <div className="flex flex-col h-full min-h-0">
      {/* Header */}
      <div className="px-4 py-3 border-b border-rv-border flex items-center justify-between gap-2 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <Languages className="w-4 h-4 text-rv-accent shrink-0" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-rv-text truncate">
              Tradução · Página {currentPage}
            </h2>
          </div>
          <p className="text-[11px] text-rv-muted mt-0.5">
            {getLanguageShortLabel(sourceLang)} → {getLanguageShortLabel(targetLang)} · Figuras e
            tabelas preservadas no PDF
          </p>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onCopy}
            disabled={!hasAnyTranslation}
            aria-label="Copiar tradução da página"
            title="Copiar página traduzida"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-rv-muted hover:text-rv-text hover:bg-rv-surface disabled:opacity-40 cursor-pointer active:scale-95 transition-transform"
          >
            {copied ? <Check className="w-4 h-4 text-rv-accent" /> : <Copy className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={onExportMd}
            disabled={!hasAnyTranslation}
            aria-label="Exportar texto formatado"
            title="Exportar texto formatado"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-rv-muted hover:text-rv-text hover:bg-rv-surface disabled:opacity-40 cursor-pointer active:scale-95 transition-transform"
          >
            <Download className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar painel de tradução"
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-rv-muted hover:text-rv-text hover:bg-rv-surface cursor-pointer active:scale-95 transition-transform"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Mode Switch (Traduzido vs Bilíngue) */}
      <div className="px-4 py-2 border-b border-rv-border flex items-center justify-between gap-2 shrink-0 bg-rv-surface/50">
        <div className="inline-flex items-center p-0.5 rounded-lg bg-rv-surface border border-rv-border">
          <button
            type="button"
            aria-pressed={!showBilingual}
            onClick={() => onChangeViewMode('translated')}
            className={`min-h-[34px] px-2.5 rounded-md text-xs font-semibold cursor-pointer ${
              !showBilingual
                ? 'bg-rv-accent text-rv-accent-contrast'
                : 'text-rv-muted hover:text-rv-text'
            }`}
          >
            Traduzido
          </button>
          <button
            type="button"
            aria-pressed={showBilingual}
            onClick={() => onChangeViewMode('bilingual')}
            className={`min-h-[34px] px-2.5 rounded-md text-xs font-semibold cursor-pointer ${
              showBilingual
                ? 'bg-rv-accent text-rv-accent-contrast'
                : 'text-rv-muted hover:text-rv-text'
            }`}
          >
            Bilíngue
          </button>
        </div>

        {!hasAnyTranslation && !isTranslating && (
          <button
            type="button"
            onClick={onTranslatePage}
            className="min-h-[34px] px-3 rounded-lg bg-rv-accent text-rv-accent-contrast text-xs font-semibold cursor-pointer"
          >
            Traduzir página
          </button>
        )}
      </div>

      {/* Synchronized Sentences List (strictly plain text) */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {isTranslating ? (
          <p className="text-xs text-rv-muted py-8 text-center">
            Traduzindo página {currentPage} localmente...
          </p>
        ) : sentences.length === 0 ? (
          <p className="text-xs text-rv-muted py-8 text-center">
            Nenhum texto extraível nesta página para traduzir.
          </p>
        ) : !hasAnyTranslation ? (
          <div className="rounded-xl border border-dashed border-rv-border bg-rv-surface/60 p-5 text-center space-y-3">
            <p className="text-xs text-rv-muted">
              A página {currentPage} ainda não foi traduzida.
            </p>
            <button
              type="button"
              onClick={onTranslatePage}
              className="min-h-[44px] px-4 rounded-xl bg-rv-accent text-rv-accent-contrast text-xs font-semibold cursor-pointer"
            >
              Traduzir página {currentPage} agora
            </button>
          </div>
        ) : (
          sentences.map((s) => {
            const translated = translationsByIndex[s.sentenceIndexInPage];
            const isActive =
              s.sentenceIndexInPage === activeSentenceIndex &&
              (isPlaying || activeSentenceIndex > 0);
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => onSentenceClick(s.sentenceIndexInPage)}
                data-karaoke-active={isActive ? 'true' : 'false'}
                className={`w-full text-left p-3 rounded-xl border transition-colors cursor-pointer space-y-1.5 ${
                  isActive
                    ? 'border-rv-accent rv-karaoke-active'
                    : 'border-rv-border bg-rv-surface/60 hover:bg-rv-hover/60'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <p
                    className="text-sm leading-relaxed text-rv-text"
                    style={{ fontFamily: 'var(--rv-font-reading)' }}
                  >
                    {translated ?? s.text}
                  </p>
                  <Volume2
                    className="w-3.5 h-3.5 text-rv-muted shrink-0 mt-1"
                    aria-hidden="true"
                  />
                </div>
                {showBilingual && (
                  <p className="text-xs text-rv-muted leading-relaxed pt-1 border-t border-rv-border/60">
                    {s.text}
                  </p>
                )}
              </button>
            );
          })
        )}
      </div>
    </div>
  );

  if (variant === 'desktop-split') {
    return (
      <aside
        data-testid="pdf-translation-split-panel"
        aria-label="Painel lateral de tradução sincronizado com o PDF"
        className="hidden lg:flex w-[380px] xl:w-[420px] shrink-0 flex-col border-l border-rv-border bg-rv-elevated"
      >
        {content}
      </aside>
    );
  }

  // Mobile retractable bottom drawer synchronized with visible PDF page
  return (
    <section
      data-testid="pdf-translation-mobile-drawer"
      aria-label="Gaveta de tradução sincronizada com o PDF"
      className="lg:hidden fixed inset-x-0 bottom-[106px] z-30 max-h-[48vh] flex flex-col rounded-t-2xl border-t border-rv-border bg-rv-elevated shadow-2xl"
    >
      <div className="flex justify-center pt-2 pb-0.5">
        <div className="w-10 h-1 rounded-full bg-rv-border" />
      </div>
      {content}
    </section>
  );
}
