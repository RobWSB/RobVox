import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BookOpen,
  Camera,
  ChevronLeft,
  ChevronRight,
  Download,
  Headphones,
  Highlighter,
  Languages,
  MoveHorizontal,
  Palette,
  Play,
  Plus,
  Search,
  ShieldCheck,
  StickyNote,
  X,
} from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';
import { RobVoxLogo } from './RobVoxLogo';
import { BackNavButton } from './BackNavButton';
import { useHistoryBackClose } from '../hooks/useHistoryBackClose';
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

function StepIllustration({ stepIndex }: { stepIndex: number }) {
  const { t } = useI18n();

  if (stepIndex === 0) {
    return (
      <div className="w-full max-w-[290px] mx-auto flex flex-col items-center gap-2.5">
        <div className="w-full rounded-2xl bg-[#161D2A] border border-[#2C364B] p-3 flex items-center gap-3">
          <div className="w-10 h-12 rounded-xl bg-gradient-to-br from-[#0F766E] to-[#38BDF8] flex items-center justify-center shrink-0 text-white shadow-md">
            <BookOpen className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="flex-1 min-w-0 text-left space-y-1">
            <p className="text-xs font-semibold text-white truncate">{t('shelfContinueLabel')}</p>
            <p className="text-[11px] text-[#A7B1C4] tabular-nums">
              {t('shelfPageOf', { page: 12, total: 48 })} · 25%
            </p>
            <div className="w-full h-1.5 rounded-full bg-[#242D3F] overflow-hidden">
              <div className="h-full w-1/3 rounded-full rv-brand-progress" />
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#161D2A] border border-[#2C364B] text-[11px] text-[#D1D5DB]">
            <Search className="w-3.5 h-3.5 text-[#38BDF8]" aria-hidden="true" />
            <span>{t('shelfTitle')}</span>
          </span>
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl rv-brand-cta text-[11px] font-semibold">
            <Plus className="w-3.5 h-3.5 stroke-[2.5]" aria-hidden="true" />
            <span>{t('navAddPdf')}</span>
          </span>
        </div>
      </div>
    );
  }

  if (stepIndex === 1) {
    return (
      <div className="w-full max-w-[310px] mx-auto flex flex-col items-center gap-2.5">
        {/* Reading Mode swipe */}
        <div className="w-full rounded-2xl bg-[#161D2A] border border-[#2C364B] px-3 py-2 flex items-center justify-between gap-2 text-left">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold text-[#38BDF8]">{t('readerModeReading')}</p>
            <p className="text-[11px] text-[#E2E8F0] leading-snug truncate">
              {t('tutorialStep2Title')}
            </p>
          </div>
          <span className="w-8 h-8 rounded-xl bg-[#0F766E]/35 border border-[#38BDF8]/35 text-[#38BDF8] flex items-center justify-center shrink-0">
            <MoveHorizontal className="w-4 h-4" aria-hidden="true" />
          </span>
        </div>

        {/* PDF Mode selection: Copy, Light-Yellow Highlight, Clickable Note */}
        <div className="w-full rounded-2xl bg-[#161D2A] border border-[#2C364B] px-3 py-2.5 flex items-center justify-between gap-2 text-left">
          <div className="min-w-0 space-y-1">
            <p className="text-[11px] font-semibold text-[#FEF08A]">{t('readerModePdf')}</p>
            <span className="inline-block rounded px-1.5 py-0.5 text-[10px] font-medium text-[#0E1117] bg-[#FEF08A]/90">
              {t('readerSelectionCopy')} · {t('readerSelectionHighlight')} · {t('readerSelectionNote')}
            </span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <span className="w-7 h-7 rounded-lg bg-[#FEF08A]/20 text-[#FEF08A] flex items-center justify-center">
              <Highlighter className="w-3.5 h-3.5" aria-hidden="true" />
            </span>
            <span className="w-7 h-7 rounded-lg bg-[#0F766E]/40 text-[#38BDF8] flex items-center justify-center">
              <StickyNote className="w-3.5 h-3.5" aria-hidden="true" />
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
              <p className="text-xs font-semibold text-white truncate">{t('shelfListenNow')}</p>
              <p className="text-[11px] text-[#38BDF8] truncate">{t('aboutPrinciple2Title')}</p>
            </div>
          </div>
          <Headphones className="w-5 h-5 text-[#38BDF8] shrink-0" aria-hidden="true" />
        </div>
        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#161D2A] border border-[#38BDF8]/30 text-[11px] text-[#E2E8F0]">
          <Languages className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" aria-hidden="true" />
          <span>{t('readerTranslate')}</span>
        </div>
      </div>
    );
  }

  if (stepIndex === 3) {
    return (
      <div className="w-full max-w-[290px] mx-auto space-y-2.5">
        <div className="grid grid-cols-3 gap-2">
          {[
            { name: t('themeEditorial'), bg: '#FAF8F5', text: '#22201E', dot: '#0F766E' },
            { name: t('themeAudioDark'), bg: '#0E1117', text: '#F3F4F6', dot: '#38BDF8' },
            { name: t('themeStudy'), bg: '#FFFFFF', text: '#0F172A', dot: '#0284C7' },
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
              <span className="block text-[10px] font-semibold leading-tight truncate">
                {item.name}
              </span>
            </div>
          ))}
        </div>
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-[#161D2A] border border-[#2C364B] text-[11px] text-[#D1D5DB]">
          <Palette className="w-3.5 h-3.5 text-[#38BDF8]" aria-hidden="true" />
          <span>
            {t('settingsTitle')} · {t('settingsLanguageTitle')}
          </span>
        </div>
      </div>
    );
  }

  if (stepIndex === 4) {
    return (
      <div className="w-full max-w-[290px] mx-auto flex flex-col items-center gap-2.5">
        <RobVoxLogo size={54} className="rounded-2xl shadow-xl" />
        <div className="flex flex-wrap items-center justify-center gap-2">
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#161D2A] border border-[#2C364B] text-[11px] text-[#E2E8F0]">
            <ShieldCheck className="w-3.5 h-3.5 text-[#2DD4BF]" aria-hidden="true" />
            <span>{t('aboutPrinciple1Title')}</span>
          </span>
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#161D2A] border border-[#38BDF8]/35 text-[11px] text-[#38BDF8] font-medium">
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t('installBtn')}</span>
          </span>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full max-w-[300px] mx-auto flex flex-col items-center gap-2.5">
      <div className="w-full rounded-2xl bg-[#161D2A] border border-[#38BDF8]/35 p-3 flex items-center gap-3 text-left">
        <span className="w-11 h-11 rounded-2xl rv-brand-cta flex items-center justify-center shrink-0 shadow-md">
          <Camera className="w-5 h-5" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1 space-y-0.5">
          <p className="text-xs font-semibold text-white truncate">{t('cameraReadBtn')}</p>
          <p className="text-[11px] text-[#38BDF8] truncate">
            {t('cameraModeOriginal')} · {t('cameraModeTranslated')}
          </p>
        </div>
      </div>
      <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0F766E]/25 border border-[#38BDF8]/30 text-[11px] font-medium text-[#38BDF8]">
        <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>{t('cameraVolatileBadge')}</span>
      </span>
    </div>
  );
}

/**
 * Interactive 6-step swipeable usage guide localized across all 6 languages.
 */
export function InteractiveTutorialModal({ open, onClose }: InteractiveTutorialModalProps) {
  const { t } = useI18n();
  const [stepIndex, setStepIndex] = useState(0);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  const tutorialSteps = useMemo<TutorialStepSpec[]>(
    () => [
      {
        id: 'shelf',
        stepLabel: t('tutorialStepCounter', { step: 1, total: 6 }),
        title: t('tutorialStep1Title'),
        description: t('tutorialStep1Desc'),
        tip: t('tutorialStep1Tip'),
      },
      {
        id: 'pages-highlights',
        stepLabel: t('tutorialStepCounter', { step: 2, total: 6 }),
        title: t('tutorialStep2Title'),
        description: t('tutorialStep2Desc'),
        tip: t('tutorialStep2Tip'),
      },
      {
        id: 'audio-dubbing',
        stepLabel: t('tutorialStepCounter', { step: 3, total: 6 }),
        title: t('tutorialStep3Title'),
        description: t('tutorialStep3Desc'),
        tip: t('tutorialStep3Tip'),
      },
      {
        id: 'themes',
        stepLabel: t('tutorialStepCounter', { step: 4, total: 6 }),
        title: t('tutorialStep4Title'),
        description: t('tutorialStep4Desc'),
        tip: t('tutorialStep4Tip'),
      },
      {
        id: 'offline-install',
        stepLabel: t('tutorialStepCounter', { step: 5, total: 6 }),
        title: t('tutorialStep5Title'),
        description: t('tutorialStep5Desc'),
        tip: t('tutorialStep5Tip'),
      },
      {
        id: 'camera-instant-read',
        stepLabel: t('tutorialStepCounter', { step: 6, total: 6 }),
        title: t('tutorialStep6Title'),
        description: t('tutorialStep6Desc'),
        tip: t('tutorialStep6Tip'),
      },
    ],
    [t]
  );

  const totalSteps = tutorialSteps.length;
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === totalSteps - 1;
  const currentStep = tutorialSteps[stepIndex];

  useEffect(() => {
    if (open) {
      setStepIndex(0);
    }
  }, [open]);

  useHistoryBackClose(open, onClose, 'tutorial-modal');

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
      aria-label={t('tutorialTitle')}
      data-testid="interactive-tutorial-modal"
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/55 backdrop-blur-[3px] pt-[env(safe-area-inset-top)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] md:p-6 rv-animate-backdrop select-none"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className="w-full md:max-w-md max-h-[90dvh] flex flex-col bg-rv-elevated text-rv-text border-t md:border border-rv-border rounded-t-3xl md:rounded-3xl rv-float-shadow overflow-hidden rv-animate-sheet"
      >
        <div className="md:hidden pt-2.5 pb-0.5 flex justify-center shrink-0" aria-hidden="true">
          <span className="w-10 h-1.5 rounded-full bg-rv-border/90" />
        </div>

        <div className="flex items-center justify-between gap-2.5 px-4 sm:px-5 py-3.5 border-b border-rv-border shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <BackNavButton
              onClick={onClose}
              ariaLabel="Voltar para a página inicial"
              testId="tutorial-back-btn"
            />
            <RobVoxLogo size={24} className="rounded-lg shrink-0 hidden sm:block" />
            <h2 className="text-sm sm:text-base font-bold tracking-tight text-rv-text truncate">
              {t('tutorialTitle')}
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
                {t('tutorialSkip')}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label={t('commonClose')}
              className="min-h-[40px] min-w-[40px] -mr-1.5 flex items-center justify-center rounded-xl text-rv-muted hover:text-rv-text hover:bg-rv-surface active:scale-95 transition-transform cursor-pointer"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain touch-pan-y px-5 py-4 sm:py-5 space-y-4">
          <div
            data-testid={`tutorial-step-${stepIndex + 1}`}
            className="rounded-3xl rv-brand-surface px-4 py-5 sm:py-6 min-h-[152px] sm:min-h-[168px] flex flex-col items-center justify-center text-center"
          >
            <StepIllustration stepIndex={stepIndex} />
          </div>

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

          <div
            className="flex items-center justify-center gap-2 pt-1"
            role="tablist"
            aria-label={t('tutorialTitle')}
          >
            {tutorialSteps.map((step, idx) => {
              const active = idx === stepIndex;
              return (
                <button
                  key={step.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-label={step.title}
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
            <span>{t('tutorialPrev')}</span>
          </button>

          {isLast ? (
            <button
              type="button"
              onClick={onClose}
              data-testid="tutorial-finish-btn"
              className="flex-1 min-h-[46px] px-5 rounded-2xl rv-brand-cta text-sm font-semibold inline-flex items-center justify-center gap-1.5 active:scale-[0.98] transition-transform cursor-pointer"
            >
              <span>{t('tutorialFinish')}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setStepIndex((prev) => resolveTutorialStep(prev, 1, totalSteps))}
              data-testid="tutorial-next-btn"
              className="flex-1 min-h-[46px] px-5 rounded-2xl rv-brand-cta text-sm font-semibold inline-flex items-center justify-center gap-1.5 active:scale-[0.98] transition-transform cursor-pointer"
            >
              <span>{t('tutorialNext')}</span>
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
