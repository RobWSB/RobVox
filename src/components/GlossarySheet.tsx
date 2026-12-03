import { BookMarked, Trash2, Volume2, ArrowUpRight } from 'lucide-react';
import { BottomSheet } from './BottomSheet';
import { getLanguageShortLabel } from '../utils/languageDetector';
import type { GlossaryEntry, LanguageCode } from '../types/robvox';

interface GlossarySheetProps {
  open: boolean;
  onClose: () => void;
  bookTitle: string;
  entries: GlossaryEntry[];
  onJumpToPage: (page: number) => void;
  onSpeakText: (text: string, lang: LanguageCode) => void;
  onDeleteEntry: (id: string) => void;
}

export function GlossarySheet({
  open,
  onClose,
  bookTitle,
  entries,
  onJumpToPage,
  onSpeakText,
  onDeleteEntry,
}: GlossarySheetProps) {
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Glossário e Notas"
      subtitle={`${bookTitle} · ${entries.length} ${entries.length === 1 ? 'termo salvo' : 'termos salvos'}`}
      maxWidthClass="md:max-w-lg"
    >
      {entries.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-rv-border bg-rv-surface/60 p-6 text-center space-y-2">
          <BookMarked className="w-7 h-7 text-rv-accent mx-auto" aria-hidden="true" />
          <p className="text-sm font-medium text-rv-text">Nenhum termo salvo ainda</p>
          <p className="text-xs text-rv-muted leading-relaxed">
            Selecione qualquer palavra ou trecho durante a leitura (no PDF Original ou Leitura
            Limpa), clique em <strong>Traduzir</strong> e salve no glossário do documento.
          </p>
        </div>
      ) : (
        <div className="space-y-3" data-testid="glossary-entries-list">
          {entries.map((entry) => (
            <article
              key={entry.id}
              className="p-3.5 rounded-xl bg-rv-surface border border-rv-border space-y-2"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 space-y-0.5">
                  <p className="text-xs text-rv-muted">
                    {getLanguageShortLabel(entry.sourceLang)} →{' '}
                    {getLanguageShortLabel(entry.targetLang)} · Página {entry.page}
                  </p>
                  <p className="text-sm font-semibold text-rv-text leading-snug">
                    {entry.sourceText}
                  </p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => onSpeakText(entry.sourceText, entry.sourceLang)}
                    aria-label={`Ouvir "${entry.sourceText}"`}
                    className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-rv-muted hover:text-rv-text hover:bg-rv-hover cursor-pointer"
                  >
                    <Volume2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onJumpToPage(entry.page);
                      onClose();
                    }}
                    aria-label={`Ir para página ${entry.page}`}
                    className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-rv-muted hover:text-rv-accent hover:bg-rv-hover cursor-pointer"
                  >
                    <ArrowUpRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteEntry(entry.id)}
                    aria-label={`Remover "${entry.sourceText}" do glossário`}
                    className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-rv-muted hover:text-rv-danger hover:bg-rv-danger-soft/60 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <p className="text-sm text-rv-accent font-medium leading-snug">
                {entry.translatedText}
              </p>

              {entry.note && (
                <p className="text-xs text-rv-muted pt-1.5 border-t border-rv-border/70">
                  Nota: {entry.note}
                </p>
              )}
            </article>
          ))}
        </div>
      )}
    </BottomSheet>
  );
}
