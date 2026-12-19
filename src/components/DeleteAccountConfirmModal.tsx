/**
 * RobVox — Aplicativo de Leitura e Narração
 * Desenvolvedor: RWSB Ecossistema de Soluções Inteligentes
 * Copyright (c) 2026 RWSB Ecossistema de Soluções Inteligentes. Todos os direitos reservados.
 *
 * Modal de confirmação irreversível para exclusão da conta do usuário
 * via RPC `delete_user_account` no Supabase.
 */

import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Trash2 } from 'lucide-react';
import { BottomSheet } from './BottomSheet';

interface DeleteAccountConfirmModalProps {
  open: boolean;
  userEmail: string | null;
  onClose: () => void;
  onConfirmDelete: () => Promise<void>;
}

export function DeleteAccountConfirmModal({
  open,
  userEmail,
  onClose,
  onConfirmDelete,
}: DeleteAccountConfirmModalProps) {
  const [deleting, setDeleting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [deletedSuccess, setDeletedSuccess] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDeleting(false);
    setErrorMsg(null);
    setDeletedSuccess(false);
  }, [open]);

  const handleConfirm = async () => {
    if (deleting) return;
    setErrorMsg(null);
    setDeleting(true);
    try {
      await onConfirmDelete();
      setDeletedSuccess(true);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Não foi possível excluir a conta. Tente novamente em instantes.'
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <BottomSheet
      open={open}
      onClose={() => {
        if (!deleting) onClose();
      }}
      title={deletedSuccess ? 'Conta excluída' : 'Excluir minha conta'}
      subtitle={
        deletedSuccess
          ? 'Sua conta e seus dados de acesso foram removidos'
          : 'Esta ação é permanente e não pode ser desfeita'
      }
      maxWidthClass="md:max-w-md"
      zIndexClass="z-[86]"
    >
      <div className="space-y-4" data-testid="delete-account-confirm-modal">
        {deletedSuccess ? (
          <div className="space-y-4" data-testid="delete-account-success-state">
            <div className="p-4 rounded-2xl bg-rv-accent-soft/75 border border-rv-accent/40 flex items-start gap-3">
              <CheckCircle2
                className="w-5 h-5 text-rv-accent shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <div className="space-y-1 text-xs text-rv-text leading-relaxed">
                <p className="font-bold">Sua conta RobVox foi excluída permanentemente.</p>
                <p className="text-rv-muted">
                  A sessão e o cache de licença foram removidos deste dispositivo. Seus arquivos PDF
                  locais permanecem salvos apenas no seu aparelho.
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              data-testid="delete-account-done-btn"
              className="w-full min-h-[46px] px-4 rounded-2xl rv-brand-cta text-sm font-semibold active:scale-[0.98] transition-transform cursor-pointer"
            >
              Fechar
            </button>
          </div>
        ) : (
          <>
            <div className="p-4 rounded-2xl bg-rv-danger-soft border border-rv-danger/35 flex items-start gap-3">
              <AlertTriangle
                className="w-5 h-5 text-rv-danger shrink-0 mt-0.5"
                aria-hidden="true"
              />
              <div className="space-y-1.5 text-xs leading-relaxed">
                <p className="font-bold text-rv-danger">
                  Tem certeza que deseja excluir permanentemente sua conta?
                </p>
                {userEmail && (
                  <p className="text-rv-text font-semibold break-all" data-testid="delete-account-email">
                    {userEmail}
                  </p>
                )}
                <p className="text-rv-muted">
                  Seu cadastro de autenticação e os registros de licença vinculados no Supabase
                  serão apagados definitivamente. Seus PDFs e fotos salvos localmente no aparelho
                  não serão apagados.
                </p>
              </div>
            </div>

            {errorMsg && (
              <div
                role="alert"
                data-testid="delete-account-error"
                className="p-3 rounded-xl bg-rv-danger-soft border border-rv-danger/40 text-xs text-rv-danger leading-relaxed"
              >
                {errorMsg}
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
              <button
                type="button"
                disabled={deleting}
                onClick={() => void handleConfirm()}
                data-testid="delete-account-confirm-btn"
                className="flex-1 min-h-[46px] px-4 rounded-2xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 active:scale-[0.98] transition-all disabled:opacity-60 cursor-pointer"
              >
                <Trash2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{deleting ? 'Excluindo conta...' : 'Sim, excluir minha conta'}</span>
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={onClose}
                data-testid="delete-account-cancel-btn"
                className="min-h-[46px] px-5 rounded-2xl bg-rv-surface border border-rv-border text-sm font-semibold text-rv-text hover:bg-rv-hover disabled:opacity-60 cursor-pointer"
              >
                Cancelar
              </button>
            </div>
          </>
        )}
      </div>
    </BottomSheet>
  );
}
