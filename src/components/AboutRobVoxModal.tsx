import { BookOpen, ExternalLink, FileText, Layers, Mail, ShieldCheck, Sparkles, Volume2 } from 'lucide-react';
import { BottomSheet } from './BottomSheet';
import { RobVoxLogo } from './RobVoxLogo';
import { APP_AUTHORSHIP, DEVELOPER_IDENTITY } from '../utils/appAuthorship';
import { CENTRAL_APP_VERSION as APP_VERSION } from '../utils/appVersion';
import { SUPPORT_EMAIL } from '../utils/supportDiagnostics';
import { PRIVACY_POLICY_ROUTE, handleSpaLinkClick } from '../utils/appRoutes';

interface AboutRobVoxModalProps {
  open: boolean;
  onClose: () => void;
  onOpenTerms?: () => void;
  onOpenPrivacy?: () => void;
}

/**
 * Responsive "Sobre o RobVox" modal opened by clicking/tapping the RobVox logo
 * or the app footer credit link. Supports mouse, touch, keyboard Escape,
 * backdrop click, and high-contrast themes.
 */
export function AboutRobVoxModal({
  open,
  onClose,
  onOpenTerms,
  onOpenPrivacy,
}: AboutRobVoxModalProps) {
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="Sobre o RobVox"
      subtitle={DEVELOPER_IDENTITY}
      maxWidthClass="md:max-w-lg"
      zIndexClass="z-[78]"
    >
      <div className="space-y-4" data-testid="about-robvox-modal">
        {/* Brand Showcase Header */}
        <section className="rounded-3xl rv-brand-surface border border-rv-brand-accent/25 p-5 flex flex-col items-center text-center gap-3.5">
          <RobVoxLogo size={72} className="rounded-[20px] shadow-xl" />
          <div className="space-y-1">
            <h3 className="text-xl font-bold tracking-tight text-white">
              {APP_AUTHORSHIP.appName}{' '}
              <span
                data-testid="about-modal-version"
                className="text-xs font-semibold text-rv-brand-accent align-middle"
              >
                {APP_VERSION}
              </span>
            </h3>
            <p className="text-xs font-semibold text-rv-brand-accent" data-testid="about-modal-ecosystem">
              Desenvolvido por {DEVELOPER_IDENTITY}
            </p>
          </div>
          <p
            className="text-sm text-[#E2E8F0] leading-relaxed max-w-md"
            data-testid="about-modal-description"
          >
            O RobVox é um leitor de PDFs e narrador TTS offline-first, com suporte a leitura
            fluida, múltiplas colunas, omissão de citações sobrescritas, extração de figuras, Modo
            de Leitura 3D, organização por pastas e capturas de estudo — com seus documentos
            protegidos localmente no dispositivo.
          </p>
        </section>

        {/* Key Capabilities */}
        <section className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <div className="p-3 rounded-2xl bg-rv-surface border border-rv-border flex items-start gap-2.5">
            <Volume2 className="w-4 h-4 text-rv-accent shrink-0 mt-0.5" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-rv-text">TTS Offline-First</p>
              <p className="text-[11px] text-rv-muted leading-snug">
                Narração contínua com texto limpo e omissão de citações sobrescritas.
              </p>
            </div>
          </div>
          <div className="p-3 rounded-2xl bg-rv-surface border border-rv-border flex items-start gap-2.5">
            <BookOpen className="w-4 h-4 text-rv-accent shrink-0 mt-0.5" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-xs font-semibold text-rv-text">Múltiplas Colunas & 3D</p>
              <p className="text-[11px] text-rv-muted leading-snug">
                Leitura fluida reorganizada, extração de figuras inline e Modo de Leitura 3D.
              </p>
            </div>
          </div>
        </section>

        {/* Developer Identity & Support Contact */}
        <section className="rounded-2xl bg-rv-surface border border-rv-border p-4 space-y-3 text-xs">
          <div className="flex items-start gap-2.5 pb-2.5 border-b border-rv-border/80">
            <Layers className="w-4 h-4 text-rv-accent shrink-0 mt-0.5" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-rv-muted">Desenvolvedor</p>
              <p className="text-xs font-bold text-rv-text mt-0.5">{DEVELOPER_IDENTITY}</p>
            </div>
          </div>

          <div className="flex items-start gap-2.5 pb-2.5 border-b border-rv-border/80">
            <Mail className="w-4 h-4 text-rv-accent shrink-0 mt-0.5" aria-hidden="true" />
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-rv-muted">Suporte e Contato</p>
              <a
                href={`mailto:${SUPPORT_EMAIL}`}
                data-testid="about-modal-support-email"
                className="inline-block mt-0.5 text-xs font-semibold text-rv-accent hover:underline break-all"
              >
                {SUPPORT_EMAIL}
              </a>
            </div>
          </div>

          <div className="flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-rv-accent shrink-0 mt-0.5" aria-hidden="true" />
            <p className="text-[11px] text-rv-muted leading-relaxed">
              {APP_AUTHORSHIP.copyright}
            </p>
          </div>
        </section>

        {/* Legal Documentation Links + Official External Privacy Policy URL */}
        <section
          data-testid="about-modal-legal-links"
          className="flex flex-wrap items-center justify-center gap-2"
        >
          {onOpenTerms && (
            <button
              type="button"
              onClick={onOpenTerms}
              data-testid="about-open-terms-btn"
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl bg-rv-surface border border-rv-border text-xs font-semibold text-rv-text hover:bg-rv-hover active:scale-95 transition-transform cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5 text-rv-accent shrink-0" aria-hidden="true" />
              <span>Termos de Uso e Reembolso</span>
            </button>
          )}
          {onOpenPrivacy && (
            <button
              type="button"
              onClick={onOpenPrivacy}
              data-testid="about-open-privacy-btn"
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl bg-rv-surface border border-rv-border text-xs font-semibold text-rv-text hover:bg-rv-hover active:scale-95 transition-transform cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-rv-accent shrink-0" aria-hidden="true" />
              <span>Resumo de Privacidade</span>
            </button>
          )}
          <a
            href={PRIVACY_POLICY_ROUTE}
            onClick={(e) => handleSpaLinkClick(e, PRIVACY_POLICY_ROUTE, onClose)}
            data-testid="about-privacy-url-link"
            className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl bg-rv-surface border border-rv-accent/35 text-xs font-semibold text-rv-accent hover:bg-rv-hover active:scale-95 transition-transform"
          >
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Política de Privacidade (Completa)</span>
            <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
          </a>
        </section>

        {/* Clear Close Action */}
        <button
          type="button"
          onClick={onClose}
          data-testid="about-modal-close-btn"
          className="w-full min-h-[44px] px-4 rounded-2xl bg-rv-surface border border-rv-border text-sm font-semibold text-rv-text hover:bg-rv-hover active:scale-[0.98] transition-transform cursor-pointer inline-flex items-center justify-center gap-1.5"
        >
          <Sparkles className="w-4 h-4 text-rv-accent" aria-hidden="true" />
          <span>Fechar</span>
        </button>
      </div>
    </BottomSheet>
  );
}
