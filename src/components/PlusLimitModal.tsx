import { Headphones, Library, ShieldCheck, Sparkles } from 'lucide-react';
import { BottomSheet } from './BottomSheet';
import { RobVoxLogo } from './RobVoxLogo';
import { useI18n } from '../contexts/I18nContext';

interface PlusLimitModalProps {
  open: boolean;
  onClose: () => void;
}

/**
 * Commercial-grade modal shown in the installed app when a free-plan user
 * reaches the 5-file import limit and attempts to add a 6th PDF.
 * No billing or card fields — lets the user continue reading existing files immediately.
 */
export function PlusLimitModal({ open, onClose }: PlusLimitModalProps) {
  const { t } = useI18n();

  const upcomingBenefits = [
    {
      Icon: Library,
      title: t('plusBenefit1Title'),
      desc: t('plusBenefit1Desc'),
    },
    {
      Icon: Headphones,
      title: t('plusBenefit2Title'),
      desc: t('plusBenefit2Desc'),
    },
    {
      Icon: ShieldCheck,
      title: t('plusBenefit3Title'),
      desc: t('plusBenefit3Desc'),
    },
  ];

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="RobVox Plus"
      maxWidthClass="md:max-w-md"
    >
      <div className="space-y-2.5 sm:space-y-4 select-none" data-testid="plus-limit-modal">
        {/* Official Dark Brand Showcase Hero */}
        <div className="rounded-3xl rv-brand-surface px-4 py-3.5 sm:p-5 text-center flex flex-col items-center gap-2 sm:gap-3.5">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#38BDF8]/12 border border-[#38BDF8]/30 text-[#38BDF8] text-[11px] font-semibold tracking-wide">
            <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{t('plusBadgeSoon')}</span>
          </div>

          <RobVoxLogo size={48} className="rounded-2xl shadow-xl sm:w-16 sm:h-16" />

          <div className="space-y-1 sm:space-y-2">
            <h3 className="text-[15px] sm:text-lg font-bold tracking-tight text-white leading-snug">
              {t('plusLimitHeadline')}
            </h3>
            <p className="text-xs sm:text-[13px] text-[#D1D5DB] leading-relaxed">
              {t('plusLimitBody')}
            </p>
          </div>

          <div
            className="hidden sm:block w-28 h-1 rounded-full rv-brand-progress opacity-90"
            aria-hidden="true"
          />
        </div>

        {/* Upcoming Plan Highlights (3 items) */}
        <ul className="space-y-1.5 sm:space-y-2" aria-label="RobVox Plus">
          {upcomingBenefits.map(({ Icon, title, desc }) => (
            <li
              key={title}
              className="flex items-start gap-2.5 sm:gap-3 p-2.5 sm:p-3 rounded-2xl bg-rv-surface border border-rv-border"
            >
              <span className="w-8 h-8 rounded-xl bg-rv-accent-soft text-rv-accent flex items-center justify-center shrink-0 mt-0.5">
                <Icon className="w-4 h-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-xs sm:text-[13px] font-semibold text-rv-text leading-snug">
                  {title}
                </p>
                <p className="text-[11px] text-rv-muted leading-snug sm:leading-relaxed mt-0.5">
                  {desc}
                </p>
              </div>
            </li>
          ))}
        </ul>

        {/* Primary Action: Continue with existing files */}
        <button
          type="button"
          onClick={onClose}
          data-testid="plus-limit-continue"
          className="w-full min-h-[46px] sm:min-h-[48px] px-5 rounded-2xl rv-brand-cta text-sm font-semibold active:scale-[0.98] transition-transform cursor-pointer"
        >
          {t('plusContinueBtn')}
        </button>
      </div>
    </BottomSheet>
  );
}
