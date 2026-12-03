import { useEffect, useState } from 'react';
import {
  Languages,
  Copy,
  Check,
  Volume2,
  BookmarkPlus,
  X,
  Loader2,
} from 'lucide-react';
import { useTranslation } from '../contexts/TranslationContext';
import { getLanguageShortLabel } from '../utils/languageDetector';
import { sanitizePlainLabel } from '../utils/security';
import type { GlossaryEntry, LanguageCode } from '../types/robvox';

interface SelectionTranslateMenuProps {
  containerRef: React.RefObject<HTMLElement | null>;
  bookId: string;
  pdfHash: string;
  currentPage: number;
  sourceLang: LanguageCode;
  targetLang: LanguageCode;
  resetKey?: string;
  onSpeakSelection: (text: string, lang: LanguageCode) => void;
  onSaveToGlossary: (entry: GlossaryEntry) => Promise<void>;
}

interface SelectionAnchor {
  text: string;
  top: number;
  left: number;
}

export function SelectionTranslateMenu({
  containerRef,
  bookId,
  pdfHash,
  currentPage,
  sourceLang,
  targetLang,
  resetKey,
  onSpeakSelection,
  onSaveToGlossary,
}: SelectionTranslateMenuProps) {
  const translation = useTranslation();

  const [anchor, setAnchor] = useState<SelectionAnchor | null>(null);
  const [copied, setCopied] = useState(false);

  // Translation popover/sheet state
  const [resultOpen, setResultOpen] = useState(false);
  const [selectedSource, setSelectedSource] = useState('');
  const [translatedResult, setTranslatedResult] = useState('');
  const [translateNotice, setTranslateNotice] = useState<string | null>(null);
  const [translating, setTranslating] = useState(false);
  const [noteInput, setNoteInput] = useState('');
  const [savedFeedback, setSavedFeedback] = useState(false);

  // Close floating menu and popover when page or reader mode changes
  useEffect(() => {
    setAnchor(null);
    setResultOpen(false);
  }, [resetKey]);

  // Dismiss on Escape key
  useEffect(() => {
    if (!anchor && !resultOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAnchor(null);
        setResultOpen(false);
        window.getSelection()?.removeAllRanges();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [anchor, resultOpen]);

  useEffect(() => {
    const updateFromSelection = () => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
        setAnchor(null);
        return;
      }

      const raw = sel.toString().replace(/\s+/g, ' ').trim();
      if (raw.length < 2 || raw.length > 600) {
        setAnchor(null);
        return;
      }

      const container = containerRef.current;
      const range = sel.getRangeAt(0);
      if (container && !container.contains(range.commonAncestorContainer)) {
        setAnchor(null);
        return;
      }

      const rect = range.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) return;

      const clampedLeft = Math.min(
        window.innerWidth - 150,
        Math.max(150, rect.left + rect.width / 2)
      );
      const top = rect.top > 76 ? rect.top - 56 : Math.min(window.innerHeight - 130, rect.bottom + 10);

      setAnchor({ text: raw, top, left: clampedLeft });
      setCopied(false);
    };

    const handlePointerUp = () => {
      window.setTimeout(updateFromSelection, 20);
    };

    document.addEventListener('mouseup', handlePointerUp);
    document.addEventListener('touchend', handlePointerUp);
    document.addEventListener('keyup', handlePointerUp);

    return () => {
      document.removeEventListener('mouseup', handlePointerUp);
      document.removeEventListener('touchend', handlePointerUp);
      document.removeEventListener('keyup', handlePointerUp);
    };
  }, [containerRef]);

  const handleCopy = async () => {
    if (!anchor) return;
    try {
      await navigator.clipboard.writeText(anchor.text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch {
      // Ignore clipboard failures in restricted contexts
    }
  };

  const runTranslateText = async (textToTranslate: string) => {
    setTranslateNotice(null);
    setTranslating(true);
    try {
      const effectiveTarget: LanguageCode =
        sourceLang === targetLang ? (sourceLang === 'pt-BR' ? 'en' : 'pt-BR') : targetLang;
      const res = await translation.translateSentence({
        pdfHash,
        text: textToTranslate,
        sourceLang,
        targetLang: effectiveTarget,
      });
      if (res.status === 'ok') {
        setTranslatedResult(res.translatedText);
      } else {
        setTranslatedResult('');
        setTranslateNotice(
          res.errorReason ||
            'Ative a Tradução online rápida ou baixe um pacote offline nos Ajustes para traduzir.'
        );
      }
    } finally {
      setTranslating(false);
    }
  };

  const handleTranslateSelection = async () => {
    if (!anchor) return;
    const textToTranslate = anchor.text;
    setSelectedSource(textToTranslate);
    setTranslatedResult('');
    setTranslateNotice(null);
    setNoteInput('');
    setSavedFeedback(false);
    setResultOpen(true);
    setAnchor(null);
    await runTranslateText(textToTranslate);
  };

  const handleListenSelection = () => {
    if (!anchor) return;
    onSpeakSelection(anchor.text, sourceLang);
    setAnchor(null);
  };

  const handleSaveGlossary = async () => {
    if (!selectedSource || !translatedResult) return;
    const effectiveTarget: LanguageCode =
      sourceLang === targetLang ? (sourceLang === 'pt-BR' ? 'en' : 'pt-BR') : targetLang;
    const entry: GlossaryEntry = {
      id:
        typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
          ? crypto.randomUUID()
          : `gl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      bookId,
      page: currentPage,
      sourceText: sanitizePlainLabel(selectedSource, 500),
      translatedText: sanitizePlainLabel(translatedResult, 600),
      sourceLang,
      targetLang: effectiveTarget,
      note: sanitizePlainLabel(noteInput, 400),
      createdAt: Date.now(),
    };
    await onSaveToGlossary(entry);
    setSavedFeedback(true);
  };

  const effectiveTarget: LanguageCode =
    sourceLang === targetLang ? (sourceLang === 'pt-BR' ? 'en' : 'pt-BR') : targetLang;

  return (
    <>
      {/* Floating Selection Toolbar */}
      {anchor && (
        <div
          role="toolbar"
          aria-label="Ações para texto selecionado"
          data-testid="selection-floating-menu"
          style={{
            top: `${anchor.top}px`,
            left: `${anchor.left}px`,
            transform: 'translateX(-50%)',
          }}
          onMouseDown={(e) => e.preventDefault()}
          className="fixed z-50 inline-flex items-center gap-1 p-1 rounded-2xl bg-rv-elevated border border-rv-border shadow-2xl"
        >
          <button
            type="button"
            data-testid="selection-translate-btn"
            onClick={() => void handleTranslateSelection()}
            className="min-h-[40px] px-3 rounded-xl bg-rv-accent text-rv-accent-contrast text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Languages className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Traduzir</span>
          </button>

          <button
            type="button"
            data-testid="selection-copy-btn"
            onClick={() => void handleCopy()}
            className="min-h-[40px] px-3 rounded-xl text-rv-text hover:bg-rv-surface text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-rv-accent" aria-hidden="true" />
            ) : (
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>{copied ? 'Copiado' : 'Copiar'}</span>
          </button>

          <button
            type="button"
            data-testid="selection-listen-btn"
            onClick={handleListenSelection}
            className="min-h-[40px] px-3 rounded-xl text-rv-text hover:bg-rv-surface text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Ouvir trecho</span>
          </button>
        </div>
      )}

      {/* Selection Translation Result Popover / Bottom Sheet */}
      {resultOpen && (
        <div
          role="dialog"
          aria-modal="false"
          aria-label="Resultado da tradução do trecho selecionado"
          data-testid="selection-translation-popover"
          className="fixed inset-x-3 bottom-24 sm:inset-x-auto sm:right-6 sm:bottom-24 sm:w-[420px] z-50 rounded-2xl bg-rv-elevated border border-rv-border shadow-2xl p-4 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Languages className="w-4 h-4 text-rv-accent" aria-hidden="true" />
              <span className="text-xs font-semibold text-rv-text">
                Tradução do trecho ({getLanguageShortLabel(sourceLang)} →{' '}
                {getLanguageShortLabel(effectiveTarget)})
              </span>
            </div>
            <button
              type="button"
              onClick={() => setResultOpen(false)}
              aria-label="Fechar tradução do trecho"
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-rv-muted hover:text-rv-text hover:bg-rv-surface cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-3 rounded-xl bg-rv-surface border border-rv-border space-y-2">
            <p className="text-xs text-rv-muted leading-relaxed">{selectedSource}</p>
            <div className="pt-2 border-t border-rv-border">
              {translating ? (
                <p className="text-xs text-rv-muted inline-flex items-center gap-1.5">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  <span>Traduzindo...</span>
                </p>
              ) : translateNotice ? (
                <div className="space-y-2">
                  <p className="text-xs text-rv-muted leading-relaxed">{translateNotice}</p>
                  {!translation.quickOnlineEnabled && (
                    <button
                      type="button"
                      data-testid="selection-enable-quick-online"
                      onClick={() => {
                        translation.setQuickOnlineEnabled(true);
                        void runTranslateText(selectedSource);
                      }}
                      className="min-h-[34px] px-3 rounded-lg bg-rv-accent text-rv-accent-contrast text-xs font-semibold cursor-pointer"
                    >
                      Ativar tradução online rápida
                    </button>
                  )}
                </div>
              ) : (
                <p className="text-sm font-medium text-rv-text leading-relaxed">
                  {translatedResult}
                </p>
              )}
            </div>
          </div>

          {/* Optional note & Save to Glossary */}
          <div className="space-y-2">
            <input
              type="text"
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              placeholder="Adicionar nota pessoal (opcional)..."
              maxLength={200}
              aria-label="Nota pessoal para o glossário"
              className="w-full min-h-[40px] px-3 rounded-xl bg-rv-surface border border-rv-border text-xs text-rv-text placeholder:text-rv-muted"
            />

            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                disabled={!translatedResult}
                onClick={() => onSpeakSelection(translatedResult, effectiveTarget)}
                className="min-h-[40px] px-3 rounded-xl border border-rv-border bg-rv-surface hover:bg-rv-hover text-xs font-medium text-rv-text inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
              >
                <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Ouvir tradução</span>
              </button>

              <button
                type="button"
                data-testid="save-glossary-btn"
                disabled={!translatedResult || savedFeedback}
                onClick={() => void handleSaveGlossary()}
                className="min-h-[40px] px-3.5 rounded-xl bg-rv-accent hover:bg-rv-accent-hover text-rv-accent-contrast text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {savedFeedback ? (
                  <>
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Salvo no glossário</span>
                  </>
                ) : (
                  <>
                    <BookmarkPlus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Salvar no glossário</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
