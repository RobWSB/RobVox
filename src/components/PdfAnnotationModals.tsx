/**
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 */

import React, { useEffect, useState } from 'react';
import { Copy, Edit3, Highlighter, StickyNote, Trash2, X } from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';
import type { PdfAnnotationRecord } from '../utils/pdfHighlights';
import { BottomSheet } from './BottomSheet';
import { BackNavButton } from './BackNavButton';
import { useHistoryBackClose } from '../hooks/useHistoryBackClose';

interface PdfNoteComposerModalProps {
  open: boolean;
  isEditing: boolean;
  excerpt: string;
  initialNote: string;
  onCancel: () => void;
  onSave: (noteText: string) => void;
}

export const PdfNoteComposerModal: React.FC<PdfNoteComposerModalProps> = ({
  open,
  isEditing,
  excerpt,
  initialNote,
  onCancel,
  onSave,
}) => {
  const { t } = useI18n();
  const [noteText, setNoteText] = useState(initialNote);

  useEffect(() => {
    if (open) {
      setNoteText(initialNote);
    }
  }, [open, initialNote]);

  useHistoryBackClose(open, onCancel, 'pdf-note-composer');

  if (!open) return null;

  return (
    <div
      data-testid="pdf-note-composer"
      className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm pt-[env(safe-area-inset-top)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] sm:p-4"
      onClick={onCancel}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isEditing ? t('readerNoteModalTitleEdit') : t('readerNoteModalTitleNew')}
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md max-h-[90dvh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-rv-elevated border border-rv-border shadow-2xl overflow-hidden"
      >
        <div className="shrink-0 flex items-center justify-between gap-2.5 px-4 sm:px-5 py-3.5 border-b border-rv-border">
          <div className="flex items-center gap-2.5 min-w-0">
            <BackNavButton
              onClick={onCancel}
              ariaLabel="Voltar para o leitor"
              testId="pdf-note-composer-back-btn"
            />
            <div className="hidden sm:flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-300/20 text-amber-400">
              <StickyNote className="w-4 h-4" />
            </div>
            <h2 className="text-sm font-bold text-rv-text truncate">
              {isEditing ? t('readerNoteModalTitleEdit') : t('readerNoteModalTitleNew')}
            </h2>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label={t('commonClose')}
            className="flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-xl text-rv-muted hover:text-rv-text hover:bg-rv-surface cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-4">
          <blockquote className="rounded-xl border-l-4 border-amber-300 bg-amber-200/10 px-3.5 py-2.5 text-xs italic text-rv-text/90 line-clamp-3">
            “{excerpt}”
          </blockquote>

          <textarea
            data-testid="pdf-note-textarea"
            rows={4}
            autoFocus
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            placeholder={t('readerNotePlaceholder')}
            className="w-full rounded-xl border border-rv-border bg-rv-surface px-3.5 py-3 text-sm text-rv-text placeholder:text-rv-muted focus:outline-none focus:ring-2 focus:ring-rv-accent/50 resize-none"
          />

          <div className="flex items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={onCancel}
              className="min-h-[42px] px-4 rounded-xl border border-rv-border bg-rv-surface text-xs font-semibold text-rv-text hover:bg-rv-hover cursor-pointer"
            >
              {t('commonCancel')}
            </button>
            <button
              type="button"
              data-testid="pdf-note-save"
              onClick={() => onSave(noteText.trim())}
              className="min-h-[42px] px-5 rounded-xl rv-brand-cta text-xs font-semibold cursor-pointer"
            >
              {t('readerNoteSave')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

interface PdfAnnotationViewerProps {
  annotation: PdfAnnotationRecord | null;
  anchor: { x: number; y: number } | null;
  onClose: () => void;
  onEditNote: (annotation: PdfAnnotationRecord) => void;
  onCopyExcerpt: (text: string) => void;
  onDelete: (id: string) => void;
}

export const PdfAnnotationViewer: React.FC<PdfAnnotationViewerProps> = ({
  annotation,
  anchor,
  onClose,
  onEditNote,
  onCopyExcerpt,
  onDelete,
}) => {
  const { t } = useI18n();
  const [isDesktop, setIsDesktop] = useState(
    () => typeof window !== 'undefined' && window.innerWidth >= 768 && window.innerHeight >= 520
  );

  useEffect(() => {
    const handleResize = () =>
      setIsDesktop(window.innerWidth >= 768 && window.innerHeight >= 520);
    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleResize);
    };
  }, []);

  useEffect(() => {
    if (!annotation) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [annotation, onClose]);

  useHistoryBackClose(Boolean(annotation) && isDesktop, onClose, 'pdf-annotation-viewer');

  if (!annotation) return null;

  const hasNote = annotation.note.trim().length > 0;

  const body = (
    <div className="space-y-4">
      <blockquote className="rounded-xl border-l-4 border-amber-300 bg-amber-200/12 px-3.5 py-2.5 text-xs leading-relaxed text-rv-text/90 max-h-28 overflow-y-auto">
        “{annotation.selectedText}”
      </blockquote>

      {hasNote ? (
        <div
          data-testid="pdf-annotation-viewer-note"
          className="rounded-xl border border-rv-border bg-rv-surface px-3.5 py-3 text-sm text-rv-text whitespace-pre-wrap leading-relaxed max-h-40 overflow-y-auto"
        >
          {annotation.note}
        </div>
      ) : (
        <p className="text-xs text-rv-muted italic">{t('readerHighlightNoNote')}</p>
      )}

      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button
          type="button"
          data-testid="pdf-viewer-edit-note"
          onClick={() => onEditNote(annotation)}
          className="flex-1 min-h-[40px] px-3.5 rounded-xl rv-brand-cta text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Edit3 className="w-3.5 h-3.5" />
          <span>{hasNote ? t('readerHighlightEditNote') : t('readerHighlightAddNote')}</span>
        </button>

        <button
          type="button"
          data-testid="pdf-viewer-copy"
          onClick={() => onCopyExcerpt(annotation.selectedText)}
          className="min-h-[40px] px-3.5 rounded-xl border border-rv-border bg-rv-surface hover:bg-rv-hover text-xs font-semibold text-rv-text inline-flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Copy className="w-3.5 h-3.5" />
          <span>{t('readerHighlightCopyExcerpt')}</span>
        </button>

        <button
          type="button"
          data-testid="pdf-viewer-delete"
          onClick={() => onDelete(annotation.id)}
          aria-label={t('readerHighlightRemove')}
          title={t('readerHighlightRemove')}
          className="min-h-[40px] px-3 rounded-xl border border-rv-danger/30 bg-rv-danger-soft text-rv-danger hover:opacity-90 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span className="sm:hidden">{t('readerHighlightRemove')}</span>
        </button>
      </div>
    </div>
  );

  if (!isDesktop) {
    return (
      <BottomSheet
        open={Boolean(annotation)}
        onClose={onClose}
        title={t('readerHighlightViewTitle')}
        subtitle={t('readerNotesPageBadge', { page: annotation.pageNumber })}
      >
        <div data-testid="pdf-annotation-viewer">{body}</div>
      </BottomSheet>
    );
  }

  const cardWidth = 340;
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const left = Math.min(vw - cardWidth - 16, Math.max(16, (anchor?.x ?? vw / 2) - cardWidth / 2));
  const top = Math.min(vh - 290, Math.max(76, (anchor?.y ?? vh / 2) + 14));

  return (
    <div
      className="fixed inset-0 z-[85]"
      onClick={onClose}
    >
      <div
        data-testid="pdf-annotation-viewer"
        role="dialog"
        aria-label={t('readerHighlightViewTitle')}
        onClick={(e) => e.stopPropagation()}
        style={{ left: `${left}px`, top: `${top}px`, width: `${cardWidth}px` }}
        className="fixed max-h-[85dvh] overflow-y-auto overscroll-y-contain rounded-2xl border border-rv-border bg-rv-elevated/96 backdrop-blur-xl shadow-2xl p-4 space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-amber-300/20 text-amber-400">
              {hasNote ? <StickyNote className="w-3.5 h-3.5" /> : <Highlighter className="w-3.5 h-3.5" />}
            </span>
            <span className="text-xs font-bold text-rv-text truncate">
              {t('readerHighlightViewTitle')} · {t('readerNotesPageBadge', { page: annotation.pageNumber })}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('commonClose')}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-rv-muted hover:text-rv-text hover:bg-rv-surface cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
        {body}
      </div>
    </div>
  );
};

interface PdfNotesPanelProps {
  open: boolean;
  annotations: PdfAnnotationRecord[];
  onClose: () => void;
  onJumpToAnnotation: (annotation: PdfAnnotationRecord) => void;
  onEditAnnotation: (annotation: PdfAnnotationRecord) => void;
  onDeleteAnnotation: (id: string) => void;
}

export const PdfNotesPanel: React.FC<PdfNotesPanelProps> = ({
  open,
  annotations,
  onClose,
  onJumpToAnnotation,
  onEditAnnotation,
  onDeleteAnnotation,
}) => {
  const { t } = useI18n();

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={t('readerNotesPanelTitle')}
      subtitle={t('readerNotesPanelSubtitle')}
      maxWidthClass="md:max-w-lg"
    >
      <div data-testid="pdf-notes-panel" className="space-y-3">
        {annotations.length === 0 ? (
          <div className="rounded-2xl border border-rv-border bg-rv-surface/60 px-5 py-8 text-center space-y-2">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-300/15 text-amber-400">
              <Highlighter className="w-5 h-5" />
            </div>
            <p className="text-sm font-semibold text-rv-text">{t('readerNotesEmptyTitle')}</p>
            <p className="text-xs leading-relaxed text-rv-muted max-w-xs mx-auto">
              {t('readerNotesEmptyDesc')}
            </p>
          </div>
        ) : (
          <ul className="space-y-2.5">
            {annotations.map((ann) => {
              const hasNote = ann.note.trim().length > 0;
              return (
                <li
                  key={ann.id}
                  data-testid="pdf-notes-panel-item"
                  className="rounded-2xl border border-rv-border bg-rv-surface/80 hover:bg-rv-hover transition-colors overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => onJumpToAnnotation(ann)}
                    className="w-full text-left p-3.5 space-y-2 cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-rv-accent">
                        {hasNote ? (
                          <StickyNote className="w-3.5 h-3.5 text-amber-400" />
                        ) : (
                          <Highlighter className="w-3.5 h-3.5 text-amber-400" />
                        )}
                        {t('readerNotesPageBadge', { page: ann.pageNumber })}
                      </span>
                    </div>

                    <p className="text-xs italic text-rv-muted line-clamp-2 border-l-2 border-amber-300 pl-2.5">
                      “{ann.selectedText}”
                    </p>

                    {hasNote && (
                      <p className="text-xs font-medium text-rv-text line-clamp-3">
                        {ann.note}
                      </p>
                    )}
                  </button>

                  <div className="flex items-center justify-end gap-1.5 px-3 pb-2.5 pt-0.5">
                    <button
                      type="button"
                      onClick={() => onEditAnnotation(ann)}
                      className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-rv-muted hover:text-rv-text hover:bg-rv-bg/60 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Edit3 className="w-3 h-3" />
                      <span>{hasNote ? t('readerHighlightEditNote') : t('readerHighlightAddNote')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteAnnotation(ann.id)}
                      className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-rv-danger hover:bg-rv-danger-soft inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>{t('readerHighlightRemove')}</span>
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </BottomSheet>
  );
};
