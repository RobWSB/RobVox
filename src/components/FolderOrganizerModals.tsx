import { useEffect, useRef, useState } from 'react';
import { Check, Folder, FolderInput, FolderPlus, Home, Trash2 } from 'lucide-react';
import { BottomSheet } from './BottomSheet';
import {
  buildFlatFolderOptions,
  type LibraryFolder,
} from '../utils/libraryFolders';
import type { BookRecord } from '../types/robvox';

interface FolderEditorModalProps {
  open: boolean;
  mode: 'create' | 'rename';
  parentFolderName: string | null;
  initialName?: string;
  errorMessage?: string | null;
  onClose: () => void;
  onSubmit: (name: string) => void;
}

export function FolderEditorModal({
  open,
  mode,
  parentFolderName,
  initialName = '',
  errorMessage = null,
  onClose,
  onSubmit,
}: FolderEditorModalProps) {
  const [name, setName] = useState(initialName);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setName(initialName);
    const frame = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [open, initialName]);

  const title =
    mode === 'rename'
      ? 'Renomear pasta'
      : parentFolderName
        ? `Nova subpasta em "${parentFolderName}"`
        : 'Nova pasta personalizada';

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={title}
      subtitle="Salva localmente no aparelho (funciona offline)"
      maxWidthClass="md:max-w-md"
      zIndexClass="z-[74]"
    >
      <form
        data-testid="folder-editor-modal"
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit(name);
        }}
        className="space-y-4"
      >
        <div className="space-y-1.5">
          <label htmlFor="folder-name-input" className="text-xs font-semibold text-rv-muted">
            Nome da pasta
          </label>
          <input
            ref={inputRef}
            id="folder-name-input"
            data-testid="folder-name-input"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={parentFolderName ? 'Ex.: Aulas Semana 1' : 'Ex.: Tico e Teco'}
            maxLength={60}
            required
            className="w-full min-h-[46px] px-3.5 rounded-2xl bg-rv-surface border border-rv-border text-sm text-rv-text placeholder:text-rv-muted focus:border-rv-accent focus:outline-none"
          />
          {errorMessage && (
            <p role="alert" className="text-xs text-rv-danger font-medium pt-0.5">
              {errorMessage}
            </p>
          )}
        </div>

        <div className="flex items-center justify-end gap-3 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 rounded-2xl border border-rv-border bg-rv-surface text-sm font-semibold text-rv-text hover:bg-rv-hover active:scale-95 transition-transform cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            data-testid="folder-editor-submit"
            className="min-h-[44px] px-5 rounded-2xl rv-brand-cta text-sm font-semibold inline-flex items-center gap-1.5 active:scale-95 transition-transform cursor-pointer"
          >
            <FolderPlus className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{mode === 'rename' ? 'Salvar nome' : 'Criar pasta'}</span>
          </button>
        </div>
      </form>
    </BottomSheet>
  );
}

interface MoveBookToFolderModalProps {
  book: BookRecord | null;
  folders: readonly LibraryFolder[];
  onClose: () => void;
  onMoveBook: (book: BookRecord, targetFolderId: string) => void;
  onCreateFolder: () => void;
}

export function MoveBookToFolderModal({
  book,
  folders,
  onClose,
  onMoveBook,
  onCreateFolder,
}: MoveBookToFolderModalProps) {
  const options = buildFlatFolderOptions(folders);

  return (
    <BottomSheet
      open={book !== null}
      onClose={onClose}
      title="Mover para pasta"
      subtitle={book?.title ?? ''}
      maxWidthClass="md:max-w-md"
      zIndexClass="z-[74]"
    >
      {book && (
        <div data-testid="move-book-folder-modal" className="space-y-3">
          <div className="space-y-1.5 max-h-[52dvh] overflow-y-auto pr-0.5">
            <button
              type="button"
              data-testid="move-target-general"
              onClick={() => {
                onMoveBook(book, '');
                onClose();
              }}
              className={`w-full min-h-[46px] px-3.5 rounded-2xl border flex items-center justify-between gap-2 text-left text-sm font-semibold transition-colors cursor-pointer ${
                !book.folder
                  ? 'bg-rv-accent-soft border-rv-accent text-rv-accent'
                  : 'bg-rv-surface border-rv-border text-rv-text hover:bg-rv-hover'
              }`}
            >
              <span className="inline-flex items-center gap-2.5 min-w-0">
                <Home className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="truncate">Pasta Geral (raiz)</span>
              </span>
              {!book.folder && <Check className="w-4 h-4 shrink-0" aria-hidden="true" />}
            </button>

            {options.map((opt) => {
              const isSelected = book.folder === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`move-target-folder-${opt.id}`}
                  onClick={() => {
                    onMoveBook(book, opt.id);
                    onClose();
                  }}
                  style={{ paddingLeft: `${14 + opt.depth * 18}px` }}
                  className={`w-full min-h-[46px] pr-3.5 rounded-2xl border flex items-center justify-between gap-2 text-left text-sm font-medium transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-rv-accent-soft border-rv-accent text-rv-accent font-semibold'
                      : 'bg-rv-surface border-rv-border text-rv-text hover:bg-rv-hover'
                  }`}
                >
                  <span className="inline-flex items-center gap-2 min-w-0">
                    <Folder className="w-4 h-4 text-rv-accent shrink-0" aria-hidden="true" />
                    <span className="truncate">{opt.name}</span>
                  </span>
                  {isSelected && <Check className="w-4 h-4 shrink-0" aria-hidden="true" />}
                </button>
              );
            })}

            {options.length === 0 && (
              <p className="text-xs text-rv-muted text-center py-4">
                Você ainda não criou pastas personalizadas.
              </p>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-rv-border/70">
            <button
              type="button"
              onClick={() => {
                onClose();
                onCreateFolder();
              }}
              className="min-h-[42px] px-3.5 rounded-xl bg-rv-surface border border-rv-border text-xs font-semibold text-rv-accent hover:bg-rv-hover inline-flex items-center gap-1.5 cursor-pointer"
            >
              <FolderInput className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Nova pasta</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[42px] px-4 rounded-xl bg-rv-elevated border border-rv-border text-xs font-semibold text-rv-muted hover:text-rv-text cursor-pointer"
            >
              Fechar
            </button>
          </div>
        </div>
      )}
    </BottomSheet>
  );
}

interface DeleteFolderConfirmModalProps {
  folder: LibraryFolder | null;
  affectedBooksCount: number;
  onClose: () => void;
  onConfirmDelete: (folder: LibraryFolder) => void;
}

export function DeleteFolderConfirmModal({
  folder,
  affectedBooksCount,
  onClose,
  onConfirmDelete,
}: DeleteFolderConfirmModalProps) {
  return (
    <BottomSheet
      open={folder !== null}
      onClose={onClose}
      title="Excluir pasta?"
      subtitle={folder?.name ?? ''}
      maxWidthClass="md:max-w-md"
      zIndexClass="z-[74]"
    >
      {folder && (
        <div data-testid="delete-folder-modal" className="space-y-4">
          <div className="rounded-2xl bg-rv-surface border border-rv-border p-4 space-y-2 text-xs leading-relaxed">
            <p className="text-sm font-semibold text-rv-text">
              Deseja excluir a pasta &ldquo;{folder.name}&rdquo; e suas subpastas?
            </p>
            <p className="text-rv-muted">
              Os arquivos PDF desta pasta <strong>não serão apagados</strong> —{' '}
              {affectedBooksCount > 0
                ? `${affectedBooksCount} ${affectedBooksCount === 1 ? 'arquivo voltará' : 'arquivos voltarão'} automaticamente para a Pasta Geral.`
                : 'todos os seus livros continuam salvos com segurança na Pasta Geral.'}
            </p>
          </div>

          <div className="flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 rounded-2xl border border-rv-border bg-rv-surface text-sm font-semibold text-rv-text hover:bg-rv-hover cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              data-testid="confirm-delete-folder-btn"
              onClick={() => {
                onConfirmDelete(folder);
                onClose();
              }}
              className="min-h-[44px] px-5 rounded-2xl bg-rv-danger text-white text-sm font-semibold inline-flex items-center gap-1.5 hover:opacity-90 cursor-pointer"
            >
              <Trash2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Excluir pasta</span>
            </button>
          </div>
        </div>
      )}
    </BottomSheet>
  );
}
