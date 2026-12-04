import { BookOpen, Headphones, GraduationCap, Lock, SunMedium } from 'lucide-react';
import { useAppInstall } from '../contexts/AppInstallContext';
import { useI18n } from '../contexts/I18nContext';
import type { ThemeProfile } from '../types/robvox';

interface ThemeSwitcherProps {
  theme: ThemeProfile;
  editorialSepia: boolean;
  onChangeTheme: (theme: ThemeProfile) => void;
  onToggleSepia: () => void;
  variant?: 'compact' | 'cards';
}

export function ThemeSwitcher({
  theme,
  editorialSepia,
  onChangeTheme,
  onToggleSepia,
  variant = 'compact',
}: ThemeSwitcherProps) {
  const { t } = useI18n();
  const { canAccessFeature, openPlusLimitModal } = useAppInstall();
  const themeAccess = canAccessFeature('theme-customization');
  const isLocked = !themeAccess.allowed;

  const handleSelectTheme = (nextTheme: ThemeProfile) => {
    if (isLocked && nextTheme !== 'audio-dark') {
      openPlusLimitModal('theme-customization');
      return;
    }
    onChangeTheme(nextTheme);
  };

  const handleSelectSepia = () => {
    if (isLocked) {
      openPlusLimitModal('theme-customization');
      return;
    }
    onToggleSepia();
  };

  const themeOptions: Array<{
    id: ThemeProfile;
    shortLabel: string;
    label: string;
    subtitle: string;
    swatches: [string, string, string];
    Icon: typeof BookOpen;
  }> = [
    {
      id: 'editorial',
      shortLabel: t('themeEditorial'),
      label: t('themeEditorial'),
      subtitle: t('themeEditorialDesc'),
      swatches: ['#FAF8F5', '#F1EDE4', '#0F766E'],
      Icon: BookOpen,
    },
    {
      id: 'audio-dark',
      shortLabel: t('themeAudioDark'),
      label: t('themeAudioDark'),
      subtitle: t('themeAudioDarkDesc'),
      swatches: ['#0E1117', '#1A1F2C', '#38BDF8'],
      Icon: Headphones,
    },
    {
      id: 'study',
      shortLabel: t('themeStudy'),
      label: t('themeStudy'),
      subtitle: t('themeStudyDesc'),
      swatches: ['#FFFFFF', '#F1F5F9', '#1D4ED8'],
      Icon: GraduationCap,
    },
  ];

  if (variant === 'cards') {
    return (
      <div className="space-y-3">
        <div
          className="grid grid-cols-1 sm:grid-cols-3 gap-3"
          role="radiogroup"
          aria-label={t('navVisualStyle')}
        >
          {themeOptions.map((opt) => {
            const isActive = theme === opt.id;
            const lockedOption = isLocked && opt.id !== 'audio-dark';
            const Icon = opt.Icon;
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={isActive}
                data-testid={`theme-card-${opt.id}`}
                onClick={() => handleSelectTheme(opt.id)}
                className={`text-left p-4 rounded-2xl border min-h-[44px] flex flex-col justify-between gap-3 active:scale-[0.98] transition-transform cursor-pointer ${
                  isActive
                    ? 'border-rv-accent bg-rv-accent-soft/65'
                    : lockedOption
                      ? 'border-rv-border/80 bg-rv-elevated/70 opacity-85 hover:opacity-100'
                      : 'border-rv-border bg-rv-elevated hover:bg-rv-hover'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 font-semibold text-sm text-rv-text">
                    <Icon className="w-4 h-4 text-rv-accent shrink-0" />
                    <span>{opt.label}</span>
                    {lockedOption && (
                      <Lock
                        className="w-3.5 h-3.5 text-rv-accent shrink-0"
                        aria-hidden="true"
                      />
                    )}
                  </span>
                  <span className="flex items-center gap-1 shrink-0" aria-hidden="true">
                    {opt.swatches.map((hex) => (
                      <span
                        key={hex}
                        className="w-3.5 h-3.5 rounded-full border border-black/15"
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </span>
                </div>
                <p className="text-xs text-rv-muted leading-snug">{opt.subtitle}</p>
              </button>
            );
          })}
        </div>

        {theme === 'editorial' && (
          <div className="flex items-center justify-between gap-4 px-4 py-3.5 rounded-2xl border border-rv-border bg-rv-surface">
            <div>
              <p className="text-sm font-semibold text-rv-text">{t('themeSepia')}</p>
              <p className="text-xs text-rv-muted">{t('themeSepiaDesc')}</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={editorialSepia}
              aria-label={t('themeSepia')}
              onClick={handleSelectSepia}
              className={`min-h-[44px] px-4 rounded-2xl text-xs font-semibold whitespace-nowrap shrink-0 border active:scale-95 transition-transform cursor-pointer ${
                editorialSepia
                  ? 'bg-rv-accent text-rv-accent-contrast border-rv-accent'
                  : 'bg-rv-elevated text-rv-text border-rv-border hover:bg-rv-hover'
              }`}
            >
              {editorialSepia ? t('themeActive') : t('themeSepiaUseBtn')}
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <div
        className="inline-flex items-center p-1 rounded-2xl bg-rv-surface border border-rv-border"
        role="group"
        aria-label={t('navVisualStyle')}
      >
        {themeOptions.map((opt) => {
          const isActive = theme === opt.id;
          const lockedOption = isLocked && opt.id !== 'audio-dark';
          const Icon = opt.Icon;
          return (
            <button
              key={opt.id}
              type="button"
              aria-pressed={isActive}
              onClick={() => handleSelectTheme(opt.id)}
              className={`inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 active:scale-95 transition-transform cursor-pointer ${
                isActive
                  ? 'bg-rv-accent text-rv-accent-contrast shadow-xs'
                  : 'text-rv-muted hover:text-rv-text hover:bg-rv-hover/60'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{opt.shortLabel}</span>
              {lockedOption && <Lock className="w-3 h-3 text-rv-accent shrink-0" aria-hidden="true" />}
            </button>
          );
        })}
      </div>

      {theme === 'editorial' && (
        <button
          type="button"
          aria-pressed={editorialSepia}
          aria-label={t('themeSepia')}
          title={t('themeSepia')}
          onClick={handleSelectSepia}
          className={`inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3 rounded-2xl border text-xs font-semibold whitespace-nowrap shrink-0 active:scale-95 transition-transform cursor-pointer ${
            editorialSepia
              ? 'bg-[#F4ECD8] text-[#22201E] border-rv-accent'
              : 'bg-rv-surface text-rv-text border-rv-border hover:bg-rv-hover'
          }`}
        >
          <SunMedium className="w-4 h-4 text-rv-accent shrink-0" aria-hidden="true" />
          <span>{t('themeSepia')}</span>
        </button>
      )}
    </div>
  );
}
