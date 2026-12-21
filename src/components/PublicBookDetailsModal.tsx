/**
 * RobVox — Book Details & Edition Origin Sheet
 *
 * Displays metadata for a public-domain work and provides a discreet
 * "Ver origem da edição" external link when CC BY-SA attribution (`sourceUrl`)
 * is preserved, keeping the main catalog cards clean and uncluttered.
 */

import { BookOpen, ExternalLink, Headphones, Scale } from 'lucide-react';
import { BottomSheet } from './BottomSheet';
import { getPublicSourceDisplayLabel } from '../utils/publicLibraryLabels';
import { sanitizeHttpsExternalUrl } from '../utils/publicBookTextCleaner';
import type { PublicBookSource } from '../services/publicLibraryStorage';

export interface PublicBookInfoTarget {
  id: string;
  title: string;
  author: string;
  category: string;
  year: number | null;
  source: PublicBookSource;
  summary: string;
  sourceUrl?: string | null;
  licenseNote?: string | null;
  wordCount?: number;
  pageCount?: number;
  isOffline?: boolean;
}

interface PublicBookDetailsModalProps {
  book: PublicBookInfoTarget | null;
  canUseTts?: boolean;
  onClose: () => void;
  onListenOffline?: () => void;
  onOpenLegalModal?: () => void;
}

export function PublicBookDetailsModal({
  book,
  canUseTts = true,
  onClose,
  onListenOffline,
  onOpenLegalModal,
}: PublicBookDetailsModalProps) {
  const safeSourceUrl = sanitizeHttpsExternalUrl(book?.sourceUrl);
  const collectionLabel = book ? getPublicSourceDisplayLabel(book.source) : '';

  return (
    <BottomSheet
      open={Boolean(book)}
      onClose={onClose}
      title="Detalhes da Obra"
      subtitle={collectionLabel}
      maxWidthClass="md:max-w-lg"
      backLabel="Voltar"
      backAriaLabel="Fechar detalhes da obra"
    >
      {book && (
        <div data-testid="public-book-details-modal" className="space-y-5 select-text">
          <div className="space-y-1.5">
            <p className="text-xs font-semibold text-rv-accent">
              {collectionLabel}
              {book.year ? ` · ${book.year}` : ''}
            </p>
            <h3 className="text-lg font-bold text-rv-text leading-snug">{book.title}</h3>
            <p className="text-sm text-rv-muted">{book.author}</p>
          </div>

          <p className="text-sm text-rv-text/90 leading-relaxed">{book.summary}</p>

          <dl className="divide-y divide-rv-border rounded-2xl border border-rv-border bg-rv-surface text-xs">
            <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
              <dt className="text-rv-muted">Coleção</dt>
              <dd className="font-semibold text-rv-text text-right">{collectionLabel}</dd>
            </div>
            <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
              <dt className="text-rv-muted">Categoria</dt>
              <dd className="font-semibold text-rv-text text-right">{book.category}</dd>
            </div>
            {book.year && (
              <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                <dt className="text-rv-muted">Ano de referência</dt>
                <dd className="font-semibold text-rv-text tabular-nums">{book.year}</dd>
              </div>
            )}
            {book.isOffline && book.pageCount && book.wordCount && (
              <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                <dt className="text-rv-muted">Armazenamento offline</dt>
                <dd className="font-semibold text-rv-text tabular-nums">
                  {book.pageCount} págs · {book.wordCount.toLocaleString('pt-BR')} palavras
                </dd>
              </div>
            )}
          </dl>

          {/* Discreet attribution block for open-licensed editions (e.g. CC BY-SA) */}
          {(safeSourceUrl || book.licenseNote) && (
            <div className="rounded-2xl border border-rv-border bg-rv-surface p-3.5 space-y-2">
              {book.licenseNote && (
                <p className="text-xs text-rv-muted leading-relaxed">{book.licenseNote}</p>
              )}
              {safeSourceUrl && (
                <a
                  href={safeSourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="book-details-source-url-link"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-rv-accent hover:underline"
                >
                  <span>Ver origem da edição</span>
                  <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                </a>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2 border-t border-rv-border">
            {onOpenLegalModal && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenLegalModal();
                }}
                className="min-h-[44px] px-3.5 rounded-xl border border-rv-border bg-rv-surface hover:bg-rv-hover text-xs font-semibold text-rv-muted hover:text-rv-text inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <Scale className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Sobre e Jurídico</span>
              </button>
            )}

            {book.isOffline && onListenOffline && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onListenOffline();
                }}
                className="min-h-[44px] px-4 rounded-xl rv-brand-cta text-xs font-bold inline-flex items-center gap-2 cursor-pointer ml-auto"
              >
                {canUseTts ? (
                  <Headphones className="w-4 h-4 shrink-0" aria-hidden="true" />
                ) : (
                  <BookOpen className="w-4 h-4 shrink-0" aria-hidden="true" />
                )}
                <span>{canUseTts ? 'Ouvir Offline' : 'Ler Offline'}</span>
              </button>
            )}
          </div>
        </div>
      )}
    </BottomSheet>
  );
}
