/**
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 */

import React, { useEffect } from 'react';
import { FileText, ShieldCheck, X } from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';
import { getLegalDocumentContent, type LegalDocumentKind } from '../utils/legalContent';

interface LegalDocumentModalProps {
  kind: LegalDocumentKind | null;
  onClose: () => void;
}

export const LegalDocumentModal: React.FC<LegalDocumentModalProps> = ({ kind, onClose }) => {
  const { language, t } = useI18n();

  useEffect(() => {
    if (!kind) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [kind, onClose]);

  if (!kind) return null;

  const doc = getLegalDocumentContent(language, kind);

  return (
    <div
      data-testid="legal-document-modal"
      className="fixed inset-0 z-[120] flex items-end sm:items-center justify-center bg-black/65 backdrop-blur-sm pt-[env(safe-area-inset-top)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={doc.title}
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-xl max-h-[90dvh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-[var(--rv-surface)] border border-[var(--rv-border)] shadow-2xl overflow-hidden"
      >
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[var(--rv-border)]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[var(--rv-accent-soft)] text-[var(--rv-accent)]">
              {kind === 'privacy' ? <ShieldCheck className="w-5 h-5" /> : <FileText className="w-5 h-5" />}
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold text-[var(--rv-text)] truncate">{doc.title}</h2>
              <p className="text-xs text-[var(--rv-text-muted)] truncate">{doc.updatedLabel}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('commonClose')}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--rv-border)] text-[var(--rv-text-muted)] hover:text-[var(--rv-text)] hover:bg-[var(--rv-surface-hover)] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y px-5 py-4 space-y-5 text-sm leading-relaxed text-[var(--rv-text)]">
          <p className="text-[var(--rv-text-muted)]">{doc.intro}</p>

          {doc.sections.map((section) => (
            <section key={section.heading} className="space-y-2">
              <h3 className="text-sm font-bold text-[var(--rv-text)]">{section.heading}</h3>
              {section.paragraphs.map((paragraph, index) => (
                <p key={index} className="text-[13px] leading-relaxed text-[var(--rv-text-muted)]">
                  {paragraph}
                </p>
              ))}
            </section>
          ))}
        </div>

        <div className="shrink-0 px-5 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] border-t border-[var(--rv-border)] flex justify-end">
          <button
            type="button"
            data-testid="legal-modal-close-btn"
            onClick={onClose}
            className="rv-brand-gradient px-5 py-2.5 rounded-xl text-sm font-semibold text-white hover:opacity-95 transition-opacity"
          >
            {t('commonUnderstood')}
          </button>
        </div>
      </div>
    </div>
  );
};
