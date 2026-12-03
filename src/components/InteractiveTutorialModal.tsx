import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Download,
  Headphones,
  Languages,
  MoveHorizontal,
  Palette,
  Play,
  Plus,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import { RobVoxLogo } from './RobVoxLogo';
import { evaluateHorizontalSwipe, resolveTutorialStep } from '../utils/onboardingState';

interface InteractiveTutorialModalProps {
  open: boolean;
  onClose: () => void;
}

interface TutorialStepSpec {
  id: string;
  stepLabel: string;
  title: string;
  description: string;
  tip: string;
}

const TUTORIAL_STEPS: TutorialStepSpec[] = [
  {
    id: 'shelf',
    stepLabel: 'Passo 1 de 5',
    title: 'Sua Estante',
    description:
      'Toque no botão + para adicionar seus arquivos em PDF, use a busca para achar qualquer livro ou assunto e continue sempre exatamente da página onde parou.',
    tip: 'Você também pode arrastar e soltar PDFs direto na estante no computador.',
  },
  {
    id: 'pages-focus',
    stepLabel: 'Passo 2 de 5',
    title: 'Troca de Páginas',
    description:
      'No Modo Leitura, deslize da direita para a esquerda para virar a página para frente, da esquerda para a direita para voltar, ou apenas dê Play para o RobVox virar as páginas automaticamente enquanto narra.',
    tip: 'No Modo PDF, além dos gestos, o botão flutuante (‹ e ›) continua disponível para avançar, voltar ou pular direto para qualquer página.',
  },
  {
    id: 'audio-dubbing',
    stepLabel: 'Passo 3 de 5',
    title: 'Narração e Modo Dublado',
    description:
      'Aperte Play na barra inferior para ouvir o livro frase por frase — inclusive em segundo plano. Para livros em outro idioma, ative a tradução ou o Modo Dublado para ouvir tudo em português.',
    tip: 'No Modo Leitura, basta tocar em qualquer frase do texto para começar a ouvir dali.',
  },
  {
    id: 'themes',
    stepLabel: 'Passo 4 de 5',
    title: 'Seu Estilo e Aparência',
    description:
      'Alterne a qualquer hora entre os 3 perfis visuais — Editorial, Áudio Noturno e Estudo Nítido — ou personalize a cor, o fundo e o tamanho da letra em Ajustes.',
    tip: 'Cada perfil foi pensado para oferecer conforto visual de dia ou à noite.',
  },
  {
    id: 'offline-install',
    stepLabel: 'Passo 5 de 5',
    title: 'Uso Offline e Instalação',
    description:
      'Seus livros ficam salvos com privacidade no próprio aparelho para ler mesmo sem internet. Instale o RobVox na tela inicial para liberar mais arquivos gratuitos e abrir em tela cheia.',
    tip: 'Você pode rever este guia sempre que quiser tocando no botão ? ou em Ajustes.',
  },
];

function StepIllustration({ stepIndex }: { stepIndex: number }) {
  if (stepIndex === 0) {
    return (
      <div className="w-full max-w-[290px] mx-auto flex flex-col items-center gap-2.5">
        <div className="w-full rounded-2xl bg-[#161D2A] border border-[#2C364B] p-3 flex items-center gap-3">
          <div className="w-10 h-12 rounded-xl bg-gradient-to-br from-[#0F766E] to-[#38BDF8] flex items-center justify-center shrink-0 text-white shadow-md">
            <BookOpen className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="flex-1 min-w-0 text-left space-y-1">
            <p className="text-xs font-semibold text-white truncate">Continuar de onde parou</p>
            <p className="text-[11px] text-[#A7B1C4] tabular-nums">Página 12 de 48 · 25%</p>
            <div className="w-full h-1.5 rounded-full bg-[#242D3F] overflow-hidden">
              <div className="h-full w-1/3 rounded-full rv-brand-progress" />
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#161D2A] border border-[#2C364B] text-[11px] text-[#D1D5DB]">
            <Search className="w-3.5 h-3.5 text-[#38BDF8]" aria-hidden="true" />
            <span>Buscar livro</span>
          </span>
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl rv-brand-cta text-[11px] font-semibold">
            <Plus className="w-3.5 h-3.5 stroke-[2.5]" aria-hidden="true" />
            <span>Adicionar PDF</span>
          </span>
        </div>
      </div>
    );
  }

  if (stepIndex === 1) {
    return (
      <div className="w-full max-w-[310px] mx-auto flex flex-col items-center gap-2.5">
        {/* Modo Leitura: gestos de virada de livro + Play automático */}
        <div className="w-full rounded-2xl bg-[#161D2A] border border-[#2C364B] px-3 py-2.5 flex items-center justify-between gap-2 text-left">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-[#38BDF8]">Modo Leitura</p>
            <p className="text-[11px] text-[#E2E8F0] leading-snug">
              Deslize para virar ou dê Play para avançar sozinho
            </p>
          </div>
          <span className="w-8 h-8 rounded-xl bg-[#0F766E]/35 border border-[#38BDF8]/35 text-[#38BDF8] flex items-center justify-center shrink-0">
            <MoveHorizontal className="w-4 h-4" aria-hidden="true" />
          </span>
        </div>

        {/* Modo PDF: botão flutuante preservado */}
        <div className="w-full rounded-2xl bg-[#161D2A] border border-[#2C364B] px-3 py-2 flex items-center justify-between gap-2 text-left">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-[#A7B1C4]">Modo PDF</p>
            <p className="text-[11px] text-[#D1D5DB] leading-snug">Gestos + botão flutuante</p>
          </div>
          <div className="inline-flex items-center gap-0.5 p-1 rounded-full bg-[#1E293B] border border-[#38BDF8]/35 shrink-0">
            <span className="w-6 h-6 rounded-full bg-[#27344A] text-white flex items-center justify-center">
              <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
            </span>
            <span className="px-2 text-[11px] font-bold text-white tabular-nums">3/24</span>
            <span className="w-6 h-6 rounded-full bg-[#27344A] text-white flex items-center justify-center">
              <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
            </span>
          </div>
        </div>
      </div>
    );
  }

  if (stepIndex === 2) {
    return (
      <div className="w-full max-w-[290px] mx-auto flex flex-col items-center gap-2.5">
        <div className="w-full rounded-2xl bg-[#161D2A] border border-[#2C364B] p-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="w-10 h-10 rounded-full rv-brand-cta flex items-center justify-center shrink-0">
              <Play className="w-4 h-4 fill-current translate-x-[1px]" aria-hidden="true" />
            </span>
            <div className="text-left min-w-0">
              <p className="text-xs font-semibold text-white truncate">Ouvir em segundo plano</p>
              <p className="text-[11px] text-[#38BDF8]">Destaque frase por frase</p>
            </div>
          </div>
          <Headphones className="w-5 h-5 text-[#38BDF8] shrink-0" aria-hidden="true" />
        </div>
        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#161D2A] border border-[#38BDF8]/30 text-[11px] text-[#E2E8F0]">
          <Languages className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" aria-hidden="true" />
          <span>Modo Dublado: Inglês → Português</span>
        </div>
      </div>
    );
  }

  if (stepIndex === 3) {
    return (
      <div className="w-full max-w-[290px] mx-auto space-y-2.5">
        <div className="grid grid-cols-3 gap-2">
          {[
            { name: 'Editorial', bg: '#FAF8F5', text: '#22201E', dot: '#0F766E' },
            { name: 'Noturno', bg: '#0E1117', text: '#F3F4F6', dot: '#38BDF8' },
            { name: 'Estudo', bg: '#FFFFFF', text: '#0F172A', dot: '#0284C7' },
          ].map((item) => (
            <div
              key={item.name}
              style={{ backgroundColor: item.bg, color: item.text }}
              className="rounded-xl p-2.5 border border-[#38BDF8]/25 text-center space-y-1.5 shadow-sm"
            >
              <span
                className="w-4 h-4 rounded-full mx-auto block"
                style={{ backgroundColor: item.dot }}
              />
              <span className="block text-[11px] font-semibold leading-tight">{item.name}</span>
            </div>
          ))}
        </div>
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-[#161D2A] border border-[#2C364B] text-[11px] text-[#D1D5DB]">
          <Palette className="w-3.5 h-3.5 text-[#38BDF8]" aria-hidden="true" />
          <span>Personalize cores e fundo em Ajustes</span>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-[290px] mx-auto flex flex-col items-center gap-2.5">
      <RobVoxLogo size={54} className="rounded-2xl shadow-xl" />
      <div className="flex flex-wrap items-center justify-center gap-2">
        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#161D2A] border border-[#2C364B] text-[11px] text-[#E2E8F0]">
          <ShieldCheck className="w-3.5 h-3.5 text-[#2DD4BF]" aria-hidden="true" />
          <span>Salvo no aparelho</span>
        </span>
        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#161D2A] border border-[#38BDF8]/35 text-[11px] text-[#38BDF8] font-medium">
          <Download className="w-3.5 h-3.5" aria-hidden="true" />
          <span>+5 arquivos ao instalar</span>
        </span>
      </div>
    </div>
  );
}

/**
 * Interactive 5-step swipeable usage guide ("Como usar o RobVox").
 * Opens automatically once on first visit and can be reopened anytime via "?" or Settings.
 */
export function InteractiveTutorialModal({ open, onClose }: InteractiveTutorialModalProps) {
  const [stepIndex, setStepIndex] = useState(0);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const totalSteps = TUTORIAL_STEPS.length;
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === totalSteps - 1;
  const currentStep = TUTORIAL_STEPS[stepIndex];

  // Always start on Step 1 whenever reopened
  useEffect(() => {
    if (open) {
      setStepIndex(0);
    }
  }, [open]);

  // Keyboard support: Escape closes, Left/Right moves between cards
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setStepIndex((prev) => resolveTutorialStep(prev, 1, totalSteps));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setStepIndex((prev) => resolveTutorialStep(prev, -1, totalSteps));
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [open, onClose, totalSteps]);

  if (!open || typeof document === 'undefined') return null;

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    touchStartRef.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
    };
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    if (!start || e.changedTouches.length === 0) return;
    const deltaX = e.changedTouches[0].clientX - start.x;
    const deltaY = e.changedTouches[0].clientY - start.y;
    const dir = evaluateHorizontalSwipe(deltaX, deltaY);
    if (dir !== 0) {
      setStepIndex((prev) => resolveTutorialStep(prev, dir, totalSteps));
    }
  };

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Como usar o RobVox"
      data-testid="interactive-tutorial-modal"
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/55 backdrop-blur-[3px] md:p-6 rv-animate-backdrop select-none"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className="w-full md:max-w-md max-h-[90vh] flex flex-col bg-rv-elevated text-rv-text border-t md:border border-rv-border rounded-t-3xl md:rounded-3xl rv-float-shadow overflow-hidden rv-animate-sheet"
      >
        {/* Mobile grab handle */}
        <div className="md:hidden pt-2.5 pb-0.5 flex justify-center shrink-0" aria-hidden="true">
          <span className="w-10 h-1.5 rounded-full bg-rv-border/90" />
        </div>

        {/* Modal Top Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-rv-border shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <RobVoxLogo size={26} className="rounded-lg shrink-0" />
            <h2 className="text-base font-bold tracking-tight text-rv-text truncate">
              Como usar o RobVox
            </h2>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {!isLast && (
              <button
                type="button"
                onClick={onClose}
                data-testid="tutorial-skip-btn"
                className="min-h-[40px] px-3 rounded-xl text-xs font-semibold text-rv-muted hover:text-rv-text hover:bg-rv-surface active:scale-95 transition-transform cursor-pointer"
              >
                Pular
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar tutorial"
              className="min-h-[40px] min-w-[40px] -mr-1.5 flex items-center justify-center rounded-xl text-rv-muted hover:text-rv-text hover:bg-rv-surface active:scale-95 transition-transform cursor-pointer"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Swipeable Card Body */}
        <div className="overflow-y-auto px-5 py-4 sm:py-5 space-y-4">
          {/* Official Brand Visual Stage */}
          <div
            data-testid={`tutorial-step-${stepIndex + 1}`}
            className="rounded-3xl rv-brand-surface px-4 py-5 sm:py-6 min-h-[152px] sm:min-h-[168px] flex flex-col items-center justify-center text-center"
          >
            <StepIllustration stepIndex={stepIndex} />
          </div>

          {/* Step Copy */}
          <div className="space-y-2 text-center px-1">
            <p className="text-xs font-semibold text-rv-accent tabular-nums">
              {currentStep.stepLabel}
            </p>
            <h3 className="text-lg font-bold tracking-tight text-rv-text text-balance leading-snug">
              {currentStep.title}
            </h3>
            <p className="text-xs sm:text-sm text-rv-muted leading-relaxed">
              {currentStep.description}
            </p>
            <p className="text-[11px] sm:text-xs text-rv-muted/90 pt-1 leading-snug">
              {currentStep.tip}
            </p>
          </div>

          {/* Progress Dots */}
          <div
            className="flex items-center justify-center gap-2 pt-1"
            role="tablist"
            aria-label="Passos do tutorial"
          >
            {TUTORIAL_STEPS.map((step, idx) => {
              const active = idx === stepIndex;
              return (
                <button
                  key={step.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-label={`Ir para ${step.title}`}
                  data-testid={`tutorial-dot-${idx + 1}`}
                  onClick={() => setStepIndex(idx)}
                  className="p-1.5 cursor-pointer"
                >
                  <span
                    className={`block h-2 rounded-full transition-[width,background-color] duration-200 ${
                      active ? 'w-6 rv-brand-progress' : 'w-2 bg-rv-border hover:bg-rv-muted/60'
                    }`}
                  />
                </button>
              );
            })}
          </div>
        </div>

        {/* Footer Action Bar */}
        <div className="px-5 py-3.5 pb-safe border-t border-rv-border bg-rv-elevated flex items-center justify-between gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setStepIndex((prev) => resolveTutorialStep(prev, -1, totalSteps))}
            disabled={isFirst}
            data-testid="tutorial-prev-btn"
            className={`min-h-[46px] px-4 rounded-2xl border border-rv-border bg-rv-surface text-sm font-semibold text-rv-text hover:bg-rv-hover active:scale-95 transition-transform inline-flex items-center gap-1.5 cursor-pointer ${
              isFirst ? 'opacity-35 pointer-events-none' : ''
            }`}
          >
            <ChevronLeft className="w-4 h-4" aria-hidden="true" />
            <span>Voltar</span>
          </button>

          {isLast ? (
            <button
              type="button"
              onClick={onClose}
              data-testid="tutorial-finish-btn"
              className="flex-1 min-h-[46px] px-5 rounded-2xl rv-brand-cta text-sm font-semibold inline-flex items-center justify-center gap-1.5 active:scale-[0.98] transition-transform cursor-pointer"
            >
              <span>Começar a ler</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setStepIndex((prev) => resolveTutorialStep(prev, 1, totalSteps))}
              data-testid="tutorial-next-btn"
              className="flex-1 min-h-[46px] px-5 rounded-2xl rv-brand-cta text-sm font-semibold inline-flex items-center justify-center gap-1.5 active:scale-[0.98] transition-transform cursor-pointer"
            >
              <span>Próximo</span>
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
