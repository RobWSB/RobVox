import { Download, Sparkles } from 'lucide-react';
import { useAppInstall } from '../contexts/AppInstallContext';
import { useI18n } from '../contexts/I18nContext';
import { shouldShowFullEditionInvite, type AppEdition } from '../utils/appEdition';

interface FullEditionInviteCardProps {
  appEdition: AppEdition;
  inviteDismissed: boolean;
  onUpgradeToFull: () => void;
  onKeepBasic: () => void;
}

/**
 * Optional, discreet card shown on the Shelf after installing RobVox in Basic Edition.
 * Respects user refusal permanently via encrypted vault persistence without nagging.
 */
export function FullEditionInviteCard({
  appEdition,
  inviteDismissed,
  onUpgradeToFull,
  onKeepBasic,
}: FullEditionInviteCardProps) {
  const { isInstalled } = useAppInstall();
  const { t } = useI18n();

  if (
    !shouldShowFullEditionInvite({
      isInstalled,
      appEdition,
      inviteDismissed,
    })
  ) {
    return null;
  }

  return (
    <section
      aria-label={t('editionInviteTitle')}
      data-testid="full-edition-invite-card"
      className="rounded-2xl bg-rv-elevated border border-rv-accent/35 p-4 sm:p-5 rv-card-shadow flex flex-col md:flex-row md:items-center justify-between gap-4"
    >
      <div className="flex items-start gap-3.5 min-w-0">
        <span className="w-10 h-10 rounded-xl bg-rv-accent-soft text-rv-accent flex items-center justify-center shrink-0 mt-0.5">
          <Sparkles className="w-5 h-5" aria-hidden="true" />
        </span>
        <div className="space-y-1 min-w-0">
          <h2 className="text-sm sm:text-[15px] font-bold text-rv-text leading-snug">
            {t('editionInviteTitle')}
          </h2>
          <p className="text-xs sm:text-[13px] text-rv-muted leading-relaxed">
            {t('editionInviteBody')}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onKeepBasic}
          data-testid="full-edition-keep-basic-btn"
          className="min-h-[42px] px-3.5 rounded-xl border border-rv-border bg-rv-surface hover:bg-rv-hover text-xs font-semibold text-rv-text active:scale-95 transition-transform cursor-pointer whitespace-nowrap"
        >
          {t('editionKeepBasicBtn')}
        </button>
        <button
          type="button"
          onClick={onUpgradeToFull}
          data-testid="full-edition-upgrade-btn"
          className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-4 rounded-xl rv-brand-cta text-xs font-semibold active:scale-95 transition-transform cursor-pointer whitespace-nowrap"
        >
          <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{t('editionUpgradeBtn')}</span>
        </button>
      </div>
    </section>
  );
}
