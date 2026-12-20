/**
 * RobVox — Página Dedicada de Política de Privacidade (LGPD)
 * Acessível diretamente em /privacidade e /politica-de-privacidade.
 * Desenvolvedor / Controlador: RWSB Ecossistema de Soluções Inteligentes
 */

import { useCallback, useEffect, useState, type MouseEvent } from 'react';
import {
  ArrowLeft,
  ArrowUp,
  Check,
  Copy,
  CreditCard,
  Database,
  FileText,
  HardDrive,
  Lock,
  Mail,
  Printer,
  ShieldCheck,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { RobVoxLogo } from './RobVoxLogo';
import { BackNavButton } from './BackNavButton';
import { APP_VERSION } from '../config.js';
import { DEVELOPER_IDENTITY } from '../utils/appAuthorship';
import { SUPPORT_EMAIL } from '../utils/supportDiagnostics';
import {
  handleSpaLinkClick,
  navigateToAppRoute,
  PRIVACY_POLICY_STATIC_PATH,
} from '../utils/appRoutes';

interface PolicySection {
  id: string;
  number: string;
  title: string;
  icon: 'local' | 'account' | 'payment' | 'security' | 'rights' | 'cookies' | 'contact';
  paragraphs: string[];
  bullets?: string[];
  note?: string;
}

const LAST_UPDATED_LABEL = 'Última atualização: 19 de dezembro de 2026 • Versão 2.1 (LGPD)';

const POLICY_SECTIONS: PolicySection[] = [
  {
    id: 'escopo',
    number: '1',
    title: 'Controlador, Escopo e Conformidade com a LGPD',
    icon: 'security',
    paragraphs: [
      `Esta Política de Privacidade descreve como o aplicativo RobVox (${APP_VERSION}), desenvolvido e mantido por ${DEVELOPER_IDENTITY} ("Controlador"), coleta, utiliza, armazena e protege dados pessoais em conformidade com a Lei Geral de Proteção de Dados Pessoais (Lei nº 13.709/2018 — LGPD), o Código de Defesa do Consumidor e as diretrizes de privacidade da Google Play Store.`,
      'Ao utilizar o RobVox na Web (PWA), no aplicativo Android ou ao adquirir uma Licença Perpétua (Basic ou Plus), você tem garantia de transparência total sobre quais informações permanecem exclusivamente no seu dispositivo e quais dados mínimos trafegam com nossos parceiros de infraestrutura.',
    ],
  },
  {
    id: 'processamento-local',
    number: '2',
    title: 'Processamento Local (Offline-First): PDFs, Narração TTS e Aba "Capturas"',
    icon: 'local',
    paragraphs: [
      'O RobVox foi projetado com arquitetura offline-first e privacidade por padrão (Privacy by Design). Todo o processamento de documentos PDF, extração de texto, reconstrução de colunas, leitura fluida/3D, figuras inline e síntese de voz (TTS) acontece diretamente no seu aparelho.',
    ],
    bullets: [
      'Acervo pessoal 100% local: seus arquivos PDF, capas, pastas personalizadas, marcadores, anotações, cores e progresso de leitura ficam gravados apenas no armazenamento local do seu navegador ou dispositivo (IndexedDB / armazenamento local). O RobVox nunca faz upload dos seus PDFs para servidores próprios ou de terceiros.',
      'Câmera e aba "Capturas": a câmera só é acionada mediante solicitação explícita do usuário. Na leitura rápida por câmera, o texto é processado localmente em memória temporária. As imagens salvas na aba "Capturas" permanecem 100% isoladas no armazenamento local do aparelho e nunca são enviadas à nuvem.',
      'Tradução opcional: caso o usuário ative voluntariamente a tradução online de um trecho selecionado, apenas o texto específico escolhido é enviado ao provedor de tradução para retornar a tradução na tela, sem envio do arquivo PDF completo.',
    ],
  },
  {
    id: 'conta-supabase',
    number: '3',
    title: 'Dados de Conta, Autenticação e Licença Perpétua (Supabase)',
    icon: 'account',
    paragraphs: [
      'No plano Free, você pode utilizar o RobVox localmente sem criar conta. Quando opta por criar uma conta ou fazer login para vincular e validar sua Licença Perpétua (Basic ou Plus), utilizamos o Supabase como infraestrutura de autenticação e banco de dados seguro.',
    ],
    bullets: [
      'Dados mínimos tratados: endereço de e-mail cadastrado, identificador técnico único do usuário (UID), status e nível da licença (Free, Basic ou Plus), data de atualização da licença e identificadores técnicos de dispositivos vinculados (para controle do limite de 1 dispositivo no plano Basic e até 3 dispositivos simultâneos no plano Plus).',
      'Sem coleta de conteúdo privado: o banco de dados do Supabase armazena exclusivamente credenciais de acesso e metadados da licença — jamais seus PDFs, títulos de livros, histórico de leitura ou fotos da aba Capturas.',
      'Senhas protegidas: sua senha é tratada diretamente pelo serviço de autenticação do Supabase com hashing criptográfico forte, nunca sendo legível ou armazenada em texto puro pela equipe do RobVox.',
    ],
  },
  {
    id: 'pagamentos-mercadopago',
    number: '4',
    title: 'Pagamentos (Mercado Pago / Google Play) e Direito de Arrependimento',
    icon: 'payment',
    paragraphs: [
      'As Licenças Perpétuas (Basic e Plus) funcionam sob modelo de pagamento único (sem assinatura recorrente). O processamento financeiro é integralmente realizado por intermediadores certificados:',
    ],
    bullets: [
      'Compras na Web — Mercado Pago: pagamentos via Pix, cartão ou demais meios disponíveis são processados diretamente no ambiente seguro do Mercado Pago. O RobVox NÃO coleta, visualiza nem armazena números de cartão de crédito, códigos CVV ou dados bancários.',
      'Confirmação automatizada segura: após a aprovação, recebemos do Mercado Pago apenas a notificação autenticada (via webhook validado por assinatura criptográfica HMAC-SHA256) contendo o identificador da transação, status do pagamento e o vínculo do plano adquirido para ativação automática da sua licença.',
      'Compras no Android — Google Play: no aplicativo Android instalado pela loja, o faturamento ocorre exclusivamente pelo Google Play Billing, sujeito às políticas de privacidade e reembolso do Google.',
      'Garantia legal de 7 dias (art. 49 do CDC): para compras realizadas pela Web, você pode solicitar o cancelamento e reembolso integral em até 7 (sete) dias corridos após a confirmação do pagamento pelo e-mail de suporte oficial. Após o reembolso ou estorno, a licença retorna automaticamente ao plano anterior (Free ou Basic, em caso de estorno apenas de upgrade), sem apagar seus arquivos locais.',
    ],
  },
  {
    id: 'bases-legais-seguranca',
    number: '5',
    title: 'Bases Legais, Compartilhamento e Segurança da Informação',
    icon: 'security',
    paragraphs: [
      'Tratamos os dados mínimos de conta e licença estritamente sob as bases legais da LGPD: execução de contrato (art. 7º, V — entrega e validação da Licença Perpétua), cumprimento de obrigação legal ou regulatória (art. 7º, II — registros fiscais e antifraude de pagamento) e legítimo interesse ou consentimento quando aplicável.',
    ],
    bullets: [
      'Zero venda de dados e zero anúncios rastreadores: não vendemos, alugamos nem comercializamos dados pessoais com corretores de dados ou redes de publicidade comportamental.',
      'Suboperadores estritamente necessários: compartilhamos apenas o mínimo indispensável com Supabase (autenticação e validação de licença), Mercado Pago (processamento de pagamento Web) e Vercel (hospedagem segura da aplicação web).',
      'Medidas técnicas de proteção: comunicação cifrada via HTTPS/TLS (HSTS), políticas de segurança HTTP (CSP e cabeçalhos de proteção), controle de acesso em nível de linha (Row Level Security — RLS) no banco de dados e chaves administrativas restritas exclusivamente ao ambiente de servidor.',
    ],
  },
  {
    id: 'direitos-exclusao',
    number: '6',
    title: 'Seus Direitos como Titular (Art. 18 da LGPD) e Exclusão de Conta',
    icon: 'rights',
    paragraphs: [
      'Nos termos do art. 18 da LGPD, você pode exercer a qualquer momento os direitos de confirmação da existência de tratamento, acesso aos dados, correção de dados incompletos ou desatualizados, portabilidade, informação sobre compartilhamento e eliminação dos dados pessoais tratados.',
    ],
    bullets: [
      'Dados locais no aparelho: você tem controle imediato para excluir PDFs, pastas, capturas ou limpar todos os dados locais diretamente nas configurações do RobVox ou do seu navegador.',
      'Exclusão definitiva da conta (Supabase): usuários autenticados podem solicitar a exclusão da conta diretamente dentro do aplicativo (em Perfil / Configurações → "Excluir minha conta") ou enviando um e-mail para o canal oficial abaixo informando o endereço cadastrado.',
      'Prazo de atendimento e retenção legal: atendemos solicitações de titulares em prazo razoável (normalmente em até 15 dias). Registros estritamente necessários para cumprimento de obrigações legais, fiscais ou prevenção a fraudes de pagamento podem ser mantidos pelo prazo exigido em lei, com acesso restrito.',
    ],
  },
  {
    id: 'cookies-atualizacoes',
    number: '7',
    title: 'Armazenamento Local, Cookies e Atualizações desta Política',
    icon: 'cookies',
    paragraphs: [
      'O RobVox utiliza armazenamento local do navegador (localStorage, IndexedDB e Cache Storage do Service Worker) estritamente para fins funcionais essenciais: manter seu tema visual, preferências de leitura/voz, sessão autenticada e funcionamento offline do aplicativo (PWA). Não utilizamos cookies de rastreamento publicitário de terceiros.',
      'Esta Política de Privacidade pode ser atualizada periodicamente para refletir melhorias no aplicativo ou adequações regulatórias. A data da última revisão estará sempre visível no topo desta página.',
    ],
  },
];

function renderSectionIcon(icon: PolicySection['icon']) {
  const cls = 'w-5 h-5 text-rv-accent shrink-0';
  switch (icon) {
    case 'local':
      return <HardDrive className={cls} aria-hidden="true" />;
    case 'account':
      return <Database className={cls} aria-hidden="true" />;
    case 'payment':
      return <CreditCard className={cls} aria-hidden="true" />;
    case 'rights':
      return <UserCheck className={cls} aria-hidden="true" />;
    case 'cookies':
      return <Lock className={cls} aria-hidden="true" />;
    case 'contact':
      return <Mail className={cls} aria-hidden="true" />;
    default:
      return <ShieldCheck className={cls} aria-hidden="true" />;
  }
}

export function PrivacyPolicyPage() {
  const [copiedEmail, setCopiedEmail] = useState(false);
  const [showBackToTop, setShowBackToTop] = useState(false);

  const scrollToElementId = useCallback((elementId: string, updateHash = true) => {
    const target = document.getElementById(elementId);
    if (!target) return;
    target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    if (updateHash && typeof window !== 'undefined') {
      // replaceState updates the shareable hash without polluting the browser Back button stack
      window.history.replaceState(
        window.history.state,
        '',
        `${window.location.pathname}${window.location.search}#${elementId}`
      );
    }
  }, []);

  const handleAnchorClick = useCallback(
    (event: MouseEvent<HTMLAnchorElement>, elementId: string) => {
      event.preventDefault();
      scrollToElementId(elementId, true);
    },
    [scrollToElementId]
  );

  const handleScrollToTop = useCallback(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (window.location.hash) {
      window.history.replaceState(
        window.history.state,
        '',
        `${window.location.pathname}${window.location.search}`
      );
    }
  }, []);

  useEffect(() => {
    const previousTitle = document.title;
    document.title = 'Política de Privacidade (LGPD) — RobVox';

    // Unlock native full-page vertical scrolling on html, body, and #root while on /privacidade
    document.documentElement.setAttribute('data-page-scroll', 'true');

    // Respect user's saved RobVox theme when opening /privacidade directly
    try {
      const savedTheme =
        window.localStorage.getItem('robvox_theme_profile_v1') ??
        window.localStorage.getItem('robvox-theme');
      if (savedTheme === 'editorial' || savedTheme === 'audio-dark' || savedTheme === 'study') {
        document.documentElement.setAttribute('data-theme', savedTheme);
      } else if (!document.documentElement.getAttribute('data-theme')) {
        document.documentElement.setAttribute('data-theme', 'audio-dark');
      }
    } catch {
      if (!document.documentElement.getAttribute('data-theme')) {
        document.documentElement.setAttribute('data-theme', 'audio-dark');
      }
    }

    // Scroll to initial hash anchor if user arrived via a direct section link
    const initialHash = window.location.hash.replace(/^#/, '');
    if (initialHash) {
      window.requestAnimationFrame(() => {
        const target = document.getElementById(initialHash);
        target?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    } else {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }

    const handleScroll = () => {
      setShowBackToTop(window.scrollY > 240);
    };
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });

    return () => {
      window.removeEventListener('scroll', handleScroll);
      document.documentElement.removeAttribute('data-page-scroll');
      document.title = previousTitle;
    };
  }, []);

  const accountDeletionMailto = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(
    'Solicitação LGPD / Exclusão de conta — RobVox'
  )}&body=${encodeURIComponent(
    'Olá equipe RobVox,\n\nGostaria de exercer meus direitos previstos na LGPD (ou solicitar a exclusão permanente da minha conta cadastrada no RobVox).\n\nE-mail da conta cadastrada: \nSolicitação: \n\nObrigado.'
  )}`;

  const handleCopyEmail = async () => {
    try {
      await navigator.clipboard.writeText(SUPPORT_EMAIL);
      setCopiedEmail(true);
      window.setTimeout(() => setCopiedEmail(false), 2500);
    } catch {
      // Ignore clipboard restrictions on older browsers
    }
  };

  return (
    <div
      id="topo"
      data-testid="privacy-policy-page"
      className="min-h-screen w-full overflow-x-clip bg-rv-bg text-rv-text flex flex-col selection:bg-rv-accent/25"
    >
      {/* Top sticky navigation header */}
      <header className="sticky top-0 z-30 border-b border-rv-border bg-rv-bg/95 backdrop-blur-md">
        <div className="max-w-4xl mx-auto px-3 sm:px-6 min-h-16 py-2 flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <BackNavButton
              href="/"
              onClick={(e) => handleSpaLinkClick(e, '/')}
              label="Voltar"
              ariaLabel="Voltar para a página inicial do RobVox"
              testId="privacy-header-back-btn"
            />
            <a
              href="/"
              onClick={(e) => handleSpaLinkClick(e, '/')}
              data-testid="privacy-header-logo-link"
              aria-label="Voltar para a página inicial do RobVox"
              className="flex items-center gap-2 sm:gap-2.5 min-w-0 rounded-xl py-1 pr-2 hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rv-accent transition-opacity"
            >
              <RobVoxLogo size={34} className="rounded-xl shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-bold text-rv-text truncate">
                  RobVox{' '}
                  <span className="text-xs font-semibold text-rv-accent">{APP_VERSION}</span>
                </p>
                <p className="text-[11px] text-rv-muted truncate">Privacidade • LGPD</p>
              </div>
            </a>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => window.print()}
              className="hidden md:inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl border border-rv-border bg-rv-surface text-xs font-semibold text-rv-text hover:bg-rv-hover active:scale-95 transition-transform cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5 text-rv-accent" aria-hidden="true" />
              <span>Imprimir</span>
            </button>
            <a
              href="/"
              onClick={(e) => handleSpaLinkClick(e, '/')}
              data-testid="privacy-back-home-btn"
              className="hidden sm:inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl rv-brand-cta text-xs font-semibold whitespace-nowrap active:scale-95 transition-transform"
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Voltar para o RobVox</span>
            </a>
          </div>
        </div>
      </header>

      {/* Main content */}
      <main className="flex-1 w-full max-w-4xl mx-auto px-4 sm:px-6 py-7 sm:py-10 space-y-6 rv-selectable-content">
        {/* Hero Card */}
        <section className="rounded-3xl rv-brand-surface border border-rv-brand-accent/25 p-6 sm:p-8 text-white space-y-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-rv-brand-accent">
            <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{LAST_UPDATED_LABEL}</span>
          </div>

          <div className="space-y-2">
            <h1
              data-testid="privacy-policy-heading"
              className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white"
            >
              Política de Privacidade — RobVox
            </h1>
            <p className="text-sm sm:text-base text-[#E2E8F0] leading-relaxed max-w-2xl">
              Transparência total sobre como seus documentos PDF, capturas de estudo, conta no
              Supabase e pagamentos de Licença Perpétua via Mercado Pago são protegidos de acordo
              com a Lei Geral de Proteção de Dados (LGPD — Lei nº 13.709/2018).
            </p>
          </div>

          {/* 3-pillar quick summary */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
            <div className="rounded-2xl bg-white/6 border border-white/10 p-3.5 space-y-1">
              <p className="text-xs font-bold text-rv-brand-accent">PDFs e Capturas Locais</p>
              <p className="text-xs text-[#CBD5E1] leading-relaxed">
                Arquivos, pastas e fotos permanecem 100% no seu aparelho e nunca vão para a nuvem.
              </p>
            </div>
            <div className="rounded-2xl bg-white/6 border border-white/10 p-3.5 space-y-1">
              <p className="text-xs font-bold text-rv-brand-accent">Conta via Supabase</p>
              <p className="text-xs text-[#CBD5E1] leading-relaxed">
                Apenas e-mail, UID e status da Licença Perpétua são sincronizados com segurança.
              </p>
            </div>
            <div className="rounded-2xl bg-white/6 border border-white/10 p-3.5 space-y-1">
              <p className="text-xs font-bold text-rv-brand-accent">Pagamentos Seguros</p>
              <p className="text-xs text-[#CBD5E1] leading-relaxed">
                Processados por Mercado Pago (Web) ou Google Play, sem armazenar dados de cartão.
              </p>
            </div>
          </div>
        </section>

        {/* Quick index navigation */}
        <nav
          id="sumario-rapido"
          data-testid="privacy-toc"
          aria-label="Índice da Política de Privacidade"
          className="scroll-mt-24 rounded-2xl bg-rv-surface border border-rv-border p-4 sm:p-5 space-y-2.5"
        >
          <p className="text-xs font-bold uppercase tracking-wider text-rv-muted">
            Sumário rápido
          </p>
          <ol className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-xs sm:text-[13px]">
            {POLICY_SECTIONS.map((section) => (
              <li key={section.id}>
                <a
                  href={`#${section.id}`}
                  onClick={(e) => handleAnchorClick(e, section.id)}
                  data-testid={`toc-link-${section.id}`}
                  className="inline-flex items-baseline gap-2 text-rv-text hover:text-rv-accent hover:underline py-1"
                >
                  <span className="font-bold text-rv-accent">{section.number}.</span>
                  <span>{section.title}</span>
                </a>
              </li>
            ))}
            <li>
              <a
                href="#contato-dpo"
                onClick={(e) => handleAnchorClick(e, 'contato-dpo')}
                data-testid="toc-link-contato-dpo"
                className="inline-flex items-baseline gap-2 text-rv-text hover:text-rv-accent hover:underline py-1"
              >
                <span className="font-bold text-rv-accent">8.</span>
                <span>Canal Oficial LGPD e Exclusão de Conta</span>
              </a>
            </li>
          </ol>
        </nav>

        {/* Detailed LGPD sections */}
        <div className="space-y-4">
          {POLICY_SECTIONS.map((section) => (
            <section
              key={section.id}
              id={section.id}
              className="scroll-mt-24 rounded-2xl bg-rv-surface border border-rv-border p-5 sm:p-6 space-y-3"
            >
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-rv-accent-soft flex items-center justify-center shrink-0">
                  {renderSectionIcon(section.icon)}
                </div>
                <div className="min-w-0 pt-0.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-rv-accent">
                    Seção {section.number}
                  </p>
                  <h2 className="text-base sm:text-lg font-bold text-rv-text leading-snug">
                    {section.title}
                  </h2>
                </div>
              </div>

              <div className="space-y-2.5 text-sm leading-relaxed text-rv-muted">
                {section.paragraphs.map((paragraph, idx) => (
                  <p key={`${section.id}-p-${idx}`}>{paragraph}</p>
                ))}
              </div>

              {section.bullets && section.bullets.length > 0 && (
                <ul className="list-disc pl-5 space-y-2 text-sm leading-relaxed text-rv-muted">
                  {section.bullets.map((bullet, idx) => (
                    <li key={`${section.id}-b-${idx}`}>{bullet}</li>
                  ))}
                </ul>
              )}

              <div className="pt-2 border-t border-rv-border/50 flex justify-end">
                <a
                  href="#sumario-rapido"
                  onClick={(e) => handleAnchorClick(e, 'sumario-rapido')}
                  data-testid={`back-to-toc-${section.id}`}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-rv-muted hover:text-rv-accent transition-colors py-1"
                >
                  <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Voltar ao sumário</span>
                </a>
              </div>
            </section>
          ))}
        </div>

        {/* Dedicated DPO / Contact & Account Deletion CTA Card */}
        <section
          id="contato-dpo"
          data-testid="privacy-contact-section"
          className="scroll-mt-24 rounded-2xl bg-rv-elevated border border-rv-accent/35 p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-rv-accent-soft flex items-center justify-center shrink-0">
              <Trash2 className="w-5 h-5 text-rv-accent" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <p className="text-[11px] font-bold uppercase tracking-wider text-rv-accent">
                Seção 8
              </p>
              <h2 className="text-base sm:text-lg font-bold text-rv-text">
                Canal Oficial de Privacidade, LGPD e Exclusão de Conta
              </h2>
              <p className="text-sm text-rv-muted leading-relaxed">
                Para dúvidas sobre esta Política de Privacidade, solicitações de reembolso dentro do
                prazo legal de 7 dias ou pedidos de exclusão definitiva da sua conta no Supabase,
                entre em contato diretamente com o Controlador:
              </p>
            </div>
          </div>

          <div className="rounded-xl bg-rv-surface border border-rv-border p-4 text-xs sm:text-sm space-y-1.5">
            <p className="text-rv-text">
              <strong className="font-semibold">Controlador / Desenvolvedor:</strong>{' '}
              {DEVELOPER_IDENTITY}
            </p>
            <p className="text-rv-text">
              <strong className="font-semibold">E-mail oficial de suporte e privacidade:</strong>{' '}
              <a
                href={`mailto:${SUPPORT_EMAIL}`}
                data-testid="privacy-support-email-link"
                className="font-semibold text-rv-accent hover:underline break-all"
              >
                {SUPPORT_EMAIL}
              </a>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <a
              href={accountDeletionMailto}
              data-testid="privacy-page-delete-account-mailto"
              className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-xl rv-brand-cta text-xs sm:text-sm font-semibold active:scale-95 transition-transform"
            >
              <Mail className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Solicitar exclusão de conta / LGPD</span>
            </a>

            <button
              type="button"
              onClick={() => void handleCopyEmail()}
              data-testid="privacy-page-copy-email"
              className="inline-flex items-center gap-2 min-h-[44px] px-4 rounded-xl border border-rv-border bg-rv-surface text-xs sm:text-sm font-semibold text-rv-text hover:bg-rv-hover active:scale-95 transition-transform cursor-pointer"
            >
              {copiedEmail ? (
                <Check className="w-4 h-4 text-rv-accent shrink-0" aria-hidden="true" />
              ) : (
                <Copy className="w-4 h-4 text-rv-accent shrink-0" aria-hidden="true" />
              )}
              <span>{copiedEmail ? 'E-mail copiado!' : SUPPORT_EMAIL}</span>
            </button>

            <a
              href={PRIVACY_POLICY_STATIC_PATH}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-xl border border-rv-border bg-rv-surface text-xs font-semibold text-rv-muted hover:text-rv-text hover:bg-rv-hover transition-colors"
            >
              <FileText className="w-4 h-4 text-rv-accent shrink-0" aria-hidden="true" />
              <span>Versão HTML estática</span>
            </a>
          </div>

          <div className="pt-2 border-t border-rv-border/50 flex justify-end">
            <a
              href="#sumario-rapido"
              onClick={(e) => handleAnchorClick(e, 'sumario-rapido')}
              data-testid="back-to-toc-contato-dpo"
              className="inline-flex items-center gap-1 text-xs font-semibold text-rv-muted hover:text-rv-accent transition-colors py-1"
            >
              <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Voltar ao sumário</span>
            </a>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-rv-border/70 py-6 px-4 sm:px-6 pb-20 sm:pb-8 mt-6">
        <div className="max-w-4xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-left">
          <p className="text-xs text-rv-muted">
            RobVox {APP_VERSION} • {DEVELOPER_IDENTITY} • © 2026
          </p>
          <button
            type="button"
            onClick={() => navigateToAppRoute('/')}
            className="text-xs font-semibold text-rv-accent hover:underline cursor-pointer"
          >
            ← Voltar para a biblioteca do RobVox
          </button>
        </div>
      </footer>

      {/* Floating Back-to-Top button */}
      <button
        type="button"
        onClick={handleScrollToTop}
        data-testid="privacy-scroll-top-btn"
        aria-label="Voltar ao topo da Política de Privacidade"
        aria-hidden={!showBackToTop}
        tabIndex={showBackToTop ? 0 : -1}
        className={`fixed right-4 sm:right-6 bottom-[max(1.25rem,env(safe-area-inset-bottom))] z-40 inline-flex items-center gap-1.5 min-h-[44px] px-3.5 sm:px-4 rounded-full rv-brand-cta shadow-xl text-xs font-semibold cursor-pointer transition-all duration-200 ${
          showBackToTop
            ? 'opacity-100 translate-y-0 pointer-events-auto'
            : 'opacity-0 translate-y-3 pointer-events-none'
        }`}
      >
        <ArrowUp className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>Voltar ao topo</span>
      </button>
    </div>
  );
}
