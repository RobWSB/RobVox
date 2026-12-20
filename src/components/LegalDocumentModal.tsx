/**
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 */

import React, { useEffect, useState } from 'react';
import { Check, Copy, ExternalLink, FileText, Mail, ShieldCheck, Trash2, X } from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';
import { getLegalDocumentContent, type LegalDocumentKind } from '../utils/legalContent';
import { SUPPORT_EMAIL } from '../utils/supportDiagnostics';
import { DEVELOPER_IDENTITY } from '../utils/appAuthorship';
import { PRIVACY_POLICY_ROUTE, handleSpaLinkClick } from '../utils/appRoutes';
import { BackNavButton } from './BackNavButton';
import { useHistoryBackClose } from '../hooks/useHistoryBackClose';

interface LegalDocumentModalProps {
  kind: LegalDocumentKind | null;
  onClose: () => void;
}

export const LegalDocumentModal: React.FC<LegalDocumentModalProps> = ({ kind, onClose }) => {
  const { language, t } = useI18n();
  const [copiedEmail, setCopiedEmail] = useState(false);

  useHistoryBackClose(Boolean(kind), onClose, 'legal-modal');

  useEffect(() => {
    if (!kind) return;
    setCopiedEmail(false);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [kind, onClose]);

  if (!kind) return null;

  const isPortuguese = language === 'pt';
  const doc = getLegalDocumentContent(language, kind);
  const deletionTitle = isPortuguese ? 'Solicitar exclusão de conta' : 'Request account deletion';
  const deletionDescription = isPortuguese
    ? 'Para excluir permanentemente sua conta de autenticação no Supabase e os registros de acesso associados, envie uma solicitação pelo e-mail de suporte abaixo informando o endereço cadastrado. Seus PDFs e fotos em Capturas ficam salvos apenas no seu aparelho e podem ser removidos localmente a qualquer momento.'
    : 'To permanently delete your Supabase authentication account and associated account records, send a request to our official support email below with your registered email address. Your PDFs and Capturas photos remain stored solely on your device and can be deleted locally at any time.';
  const copiedLabel = isPortuguese ? 'E-mail copiado' : 'Email copied';
  const controllerLabel = isPortuguese
    ? `Controlador / Desenvolvedor: ${DEVELOPER_IDENTITY} • Suporte: ${SUPPORT_EMAIL}`
    : `Controller / Developer: ${DEVELOPER_IDENTITY} • Support: ${SUPPORT_EMAIL}`;

  const accountDeletionMailto = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(
    isPortuguese
      ? 'Solicitação de exclusão de conta — RobVox'
      : 'Account deletion request — RobVox'
  )}&body=${encodeURIComponent(
    isPortuguese
      ? 'Olá equipe RobVox,\n\nSolicito a exclusão permanente da minha conta cadastrada no RobVox (Supabase) e dos dados de conta vinculados.\n\nE-mail da conta: \nMotivo (opcional): \n\nObrigado.'
      : 'Hello RobVox team,\n\nI request the permanent deletion of my RobVox account (Supabase) and associated account records.\n\nAccount email: \nReason (optional): \n\nThank you.'
  )}`;

  const handleCopySupportEmail = async () => {
    try {
      await navigator.clipboard.writeText(SUPPORT_EMAIL);
      setCopiedEmail(true);
      window.setTimeout(() => setCopiedEmail(false), 2500);
    } catch {
      // Ignore clipboard restrictions on older WebViews
    }
  };

  return (
    <div
      data-testid="legal-document-modal"
      data-legal-kind={kind}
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
        <div className="flex items-center justify-between gap-2.5 px-4 sm:px-5 py-3.5 border-b border-[var(--rv-border)]">
          <div className="flex items-center gap-2.5 min-w-0">
            <BackNavButton
              onClick={onClose}
              ariaLabel="Voltar para a tela anterior"
              testId="legal-modal-back-btn"
            />
            <div className="hidden sm:flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--rv-accent-soft)] text-[var(--rv-accent)]">
              {kind === 'privacy' ? <ShieldCheck className="w-4 h-4" /> : <FileText className="w-4 h-4" />}
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-[var(--rv-text)] truncate">
                {doc.title}
              </h2>
              <p className="text-[11px] sm:text-xs text-[var(--rv-text-muted)] truncate">
                {doc.updatedLabel}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('commonClose')}
            className="flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-xl border border-[var(--rv-border)] text-[var(--rv-text-muted)] hover:text-[var(--rv-text)] hover:bg-[var(--rv-surface-hover)] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y px-5 py-4 space-y-5 text-sm leading-relaxed text-[var(--rv-text)]">
          {doc.intro && <p className="text-[var(--rv-text-muted)]">{doc.intro}</p>}

          {doc.sections.map((section) => (
            <section key={section.heading} className="space-y-2">
              <h3 className="text-sm font-bold text-[var(--rv-text)]">{section.heading}</h3>
              {section.paragraphs.map((paragraph, index) => (
                <p key={`p-${index}`} className="text-[13px] leading-relaxed text-[var(--rv-text-muted)]">
                  {paragraph}
                </p>
              ))}
              {section.items && section.items.length > 0 && (
                <ul className="list-disc pl-5 space-y-1.5 text-[13px] leading-relaxed text-[var(--rv-text-muted)]">
                  {section.items.map((item, index) => (
                    <li key={`i-${index}`}>{item}</li>
                  ))}
                </ul>
              )}
              {section.afterParagraphs?.map((paragraph, index) => (
                <p key={`a-${index}`} className="text-[13px] leading-relaxed text-[var(--rv-text-muted)]">
                  {paragraph}
                </p>
              ))}
            </section>
          ))}

          {kind === 'privacy' && (
            <section
              data-testid="privacy-account-deletion-section"
              className="rounded-2xl border border-[var(--rv-border)] bg-[var(--rv-elevated)] p-4 space-y-3"
            >
              <div className="flex items-center gap-2">
                <Trash2 className="w-4 h-4 text-[var(--rv-accent)] shrink-0" aria-hidden="true" />
                <h3 className="text-sm font-bold text-[var(--rv-text)]">{deletionTitle}</h3>
              </div>
              <p className="text-[13px] leading-relaxed text-[var(--rv-text-muted)]">
                {deletionDescription}
              </p>

              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <a
                  href={accountDeletionMailto}
                  data-testid="privacy-delete-account-mailto"
                  className="inline-flex items-center gap-2 min-h-[42px] px-4 rounded-xl rv-brand-cta text-xs font-semibold active:scale-95 transition-transform cursor-pointer"
                >
                  <Mail className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{deletionTitle}</span>
                </a>

                <button
                  type="button"
                  onClick={() => void handleCopySupportEmail()}
                  data-testid="privacy-copy-support-email"
                  className="inline-flex items-center gap-1.5 min-h-[42px] px-3.5 rounded-xl border border-[var(--rv-border)] bg-[var(--rv-surface)] text-xs font-semibold text-[var(--rv-text)] hover:opacity-90 active:scale-95 transition-transform cursor-pointer"
                >
                  {copiedEmail ? (
                    <Check className="w-3.5 h-3.5 text-[var(--rv-accent)] shrink-0" aria-hidden="true" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-[var(--rv-accent)] shrink-0" aria-hidden="true" />
                  )}
                  <span>{copiedEmail ? copiedLabel : SUPPORT_EMAIL}</span>
                </button>
              </div>
            </section>
          )}

          <p className="text-[11px] text-[var(--rv-text-muted)] pt-1">{controllerLabel}</p>
        </div>

        <div className="shrink-0 px-5 py-3.5 pb-[max(0.875rem,env(safe-area-inset-bottom))] border-t border-[var(--rv-border)] flex flex-wrap items-center justify-between gap-2">
          {kind === 'privacy' ? (
            <a
              href={PRIVACY_POLICY_ROUTE}
              onClick={(e) => handleSpaLinkClick(e, PRIVACY_POLICY_ROUTE, onClose)}
              data-testid="legal-modal-full-privacy-link"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--rv-accent)] hover:underline"
            >
              <span>Abrir página completa (/privacidade)</span>
              <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            </a>
          ) : (
            <span />
          )}
          <button
            type="button"
            data-testid="legal-modal-close-btn"
            onClick={onClose}
            className="rv-brand-gradient px-5 py-2.5 rounded-xl text-sm font-semibold text-white hover:opacity-95 transition-opacity cursor-pointer"
          >
            {t('commonUnderstood')}
          </button>
        </div>
      </div>
    </div>
  );
};
