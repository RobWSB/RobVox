import { useEffect, useMemo, useState } from 'react';
import { BookOpen, Check, GraduationCap, Headphones, SunMedium } from 'lucide-react';
import { useI18n } from '../contexts/I18nContext';
import { useAppLicense } from '../contexts/LicenseContext';
import { AccentColorPickerSection } from './AccentColorPickerSection';
import {
  BUILT_IN_HARMONIC_PALETTES,
  CUSTOM_THEME_SYNC_EVENT,
  THEME_PALETTE_SYNC_EVENT,
  applyActivePaletteToDocument,
  broadcastThemePaletteSync,
  evaluateThemeContrast,
  loadSavedCustomThemeHex,
  loadSavedHarmonicPaletteId,
  resolveActiveThemeTokens,
  saveCustomThemeHex,
  saveHarmonicPaletteId,
} from '../utils/themePalette';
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
  const { canUse } = useAppLicense();
  const customUnlocked = canUse('custom_accent_color');

  const [paletteId, setPaletteId] = useState<string>(() => loadSavedHarmonicPaletteId());
  const [customHex, setCustomHex] = useState<string | null>(() => loadSavedCustomThemeHex());

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncState = () => {
      setPaletteId(loadSavedHarmonicPaletteId());
      setCustomHex(loadSavedCustomThemeHex());
    };
    window.addEventListener(THEME_PALETTE_SYNC_EVENT, syncState);
    window.addEventListener(CUSTOM_THEME_SYNC_EVENT, syncState);
    return () => {
      window.removeEventListener(THEME_PALETTE_SYNC_EVENT, syncState);
      window.removeEventListener(CUSTOM_THEME_SYNC_EVENT, syncState);
    };
  }, []);

  const effectiveCustomHex = customUnlocked ? customHex : null;

  const activeTokens = useMemo(
    () => resolveActiveThemeTokens(theme, editorialSepia, paletteId, effectiveCustomHex),
    [theme, editorialSepia, paletteId, effectiveCustomHex]
  );

  const activeContrast = useMemo(() => evaluateThemeContrast(activeTokens), [activeTokens]);

  const handleSelectBuiltInPalette = (nextId: string) => {
    saveHarmonicPaletteId(nextId);
    saveCustomThemeHex(null);
    setPaletteId(nextId);
    setCustomHex(null);
    applyActivePaletteToDocument(theme, editorialSepia, customUnlocked, { animate: true });
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent<string | null>(CUSTOM_THEME_SYNC_EVENT, { detail: null }));
    }
    broadcastThemePaletteSync();
  };

  const themeOptions: Array<{
    id: ThemeProfile;
    shortLabel: string;
    label: string;
    subtitle: string;
    Icon: typeof BookOpen;
  }> = [
    {
      id: 'audio-dark',
      shortLabel: t('themeAudioDark'),
      label: t('themeAudioDark'),
      subtitle: t('themeAudioDarkDesc'),
      Icon: Headphones,
    },
    {
      id: 'editorial',
      shortLabel: t('themeEditorial'),
      label: t('themeEditorial'),
      subtitle: t('themeEditorialDesc'),
      Icon: BookOpen,
    },
    {
      id: 'study',
      shortLabel: t('themeStudy'),
      label: t('themeStudy'),
      subtitle: t('themeStudyDesc'),
      Icon: GraduationCap,
    },
  ];

  if (variant === 'cards') {
    const activeBuiltIn = BUILT_IN_HARMONIC_PALETTES.find((p) => p.id === paletteId);
    const minAccentRatio = Math.min(
      activeContrast.accentOnBg,
      activeContrast.accentOnSurface,
      activeContrast.onAccentContrast
    );

    return (
      <div className="space-y-5">
        {/* 1. Core Theme Environments: Noturno · Editorial · Estúdio */}
        <div
          className="grid grid-cols-3 gap-2 sm:gap-3"
          role="radiogroup"
          aria-label={t('navVisualStyle')}
        >
          {themeOptions.map((opt) => {
            const isActive = theme === opt.id;
            const Icon = opt.Icon;
            const previewTokens = resolveActiveThemeTokens(
              opt.id,
              opt.id === 'editorial' ? editorialSepia : false,
              paletteId,
              effectiveCustomHex
            );
            const previewContrast = evaluateThemeContrast(previewTokens);

            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={isActive}
                data-testid={`theme-card-${opt.id}`}
                onClick={() => onChangeTheme(opt.id)}
                className={`group text-left p-2.5 sm:p-3.5 rounded-2xl border min-h-[44px] flex flex-col gap-2 sm:gap-3 active:scale-[0.985] transition-all cursor-pointer touch-manipulation ${
                  isActive
                    ? 'border-rv-accent bg-rv-accent-soft/55 ring-1 ring-rv-accent/35'
                    : 'border-rv-border bg-rv-elevated hover:bg-rv-hover/65'
                }`}
              >
                {/* Live Miniature Architecture Preview */}
                <div
                  aria-hidden="true"
                  className="w-full rounded-xl p-2 sm:p-2.5 border flex flex-col gap-1.5 sm:gap-2"
                  style={{
                    backgroundColor: previewTokens.bg,
                    borderColor: previewTokens.border,
                  }}
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span
                      className="h-1.5 w-8 sm:w-11 rounded-full"
                      style={{ backgroundColor: previewTokens.text, opacity: 0.85 }}
                    />
                    <span
                      className="h-2 w-2 rounded-full shrink-0"
                      style={{ backgroundColor: previewTokens.accent }}
                    />
                  </div>
                  <div
                    className="rounded-lg px-1.5 sm:px-2 py-1 sm:py-1.5 space-y-1 border"
                    style={{
                      backgroundColor: previewTokens.surfaceElevated,
                      borderColor: previewTokens.border,
                    }}
                  >
                    <div
                      className="h-1 sm:h-1.5 w-full rounded-full"
                      style={{ backgroundColor: previewTokens.text, opacity: 0.72 }}
                    />
                    <div
                      className="h-1.5 sm:h-2 w-4/5 rounded-sm"
                      style={{ backgroundColor: previewTokens.karaokeBg }}
                    />
                    <div
                      className="h-1 sm:h-1.5 w-3/5 rounded-full"
                      style={{ backgroundColor: previewTokens.textMuted, opacity: 0.75 }}
                    />
                  </div>
                </div>

                {/* Theme Identity + Unboxed WCAG Grade */}
                <div className="space-y-0.5 sm:space-y-1 min-w-0">
                  <div className="flex items-center justify-between gap-1">
                    <span className="inline-flex items-center gap-1 sm:gap-1.5 font-semibold text-xs sm:text-sm text-rv-text min-w-0">
                      <Icon className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-rv-accent shrink-0" aria-hidden="true" />
                      <span className="truncate">{opt.label}</span>
                    </span>
                    {isActive && (
                      <Check className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-rv-accent shrink-0" aria-hidden="true" />
                    )}
                  </div>
                  <p className="hidden sm:block text-xs text-rv-muted leading-snug">{opt.subtitle}</p>
                  <p className="text-[10px] sm:text-[11px] text-rv-muted tabular-nums pt-0.5 truncate">
                    {previewContrast.textGrade} · {previewContrast.textOnBg.toFixed(1)}:1
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        {/* Editorial Sepia Paper Toggle */}
        {theme === 'editorial' && (
          <div className="flex items-center justify-between gap-4 px-4 py-3 rounded-2xl border border-rv-border bg-rv-surface">
            <div className="flex items-center gap-3 min-w-0">
              <span
                aria-hidden="true"
                className="w-8 h-8 rounded-xl border border-[#CEBE9A] shrink-0 flex items-center justify-center"
                style={{ backgroundColor: '#F3EAD6' }}
              >
                <SunMedium className="w-4 h-4 text-[#0A5650]" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-rv-text">{t('themeSepia')}</p>
                <p className="text-xs text-rv-muted leading-snug">{t('themeSepiaDesc')}</p>
              </div>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={editorialSepia}
              aria-label={t('themeSepia')}
              data-testid="theme-sepia-switch"
              onClick={onToggleSepia}
              className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 border active:scale-95 transition-all cursor-pointer ${
                editorialSepia
                  ? 'bg-rv-accent text-rv-accent-contrast border-rv-accent'
                  : 'bg-rv-elevated text-rv-text border-rv-border hover:bg-rv-hover'
              }`}
            >
              {editorialSepia ? t('themeActive') : t('themeSepiaUseBtn')}
            </button>
          </div>
        )}

        {/* 2. Built-in Curated Harmonic Palettes (Available to all users) */}
        <div
          data-testid="harmonic-palettes-section"
          className="space-y-3 pt-4 border-t border-rv-border"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <div>
              <p className="text-xs font-semibold text-rv-text">Paletas harmônicas</p>
              <p className="text-[11px] text-rv-muted">
                Adaptam superfícies, leitura e destaques ao tema ativo
              </p>
            </div>
            <p
              data-testid="theme-contrast-readout"
              className="text-[11px] font-medium text-rv-muted tabular-nums"
            >
              Texto {activeContrast.textGrade} {activeContrast.textOnSurface.toFixed(1)}:1 · Acento{' '}
              {activeContrast.accentGrade} {minAccentRatio.toFixed(1)}:1
            </p>
          </div>

          <div
            className="grid grid-cols-2 sm:grid-cols-3 gap-2"
            role="radiogroup"
            aria-label="Paletas harmônicas"
          >
            {BUILT_IN_HARMONIC_PALETTES.map((palette) => {
              const selected = !effectiveCustomHex && paletteId === palette.id;
              const sample = resolveActiveThemeTokens(theme, editorialSepia, palette.id, null);

              return (
                <button
                  key={palette.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  data-testid={`harmonic-palette-${palette.id}`}
                  title={palette.description}
                  onClick={() => handleSelectBuiltInPalette(palette.id)}
                  className={`min-h-[54px] px-3 py-2.5 rounded-xl border text-left flex flex-col justify-between gap-2 active:scale-[0.985] transition-all cursor-pointer touch-manipulation ${
                    selected
                      ? 'border-rv-accent bg-rv-accent-soft/55 ring-1 ring-rv-accent/30'
                      : 'border-rv-border bg-rv-elevated hover:bg-rv-hover/70'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 w-full">
                    <span className="inline-flex items-center gap-1 shrink-0" aria-hidden="true">
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-black/20"
                        style={{ backgroundColor: sample.bg }}
                      />
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-black/20"
                        style={{ backgroundColor: sample.surface }}
                      />
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-black/20"
                        style={{ backgroundColor: sample.accent }}
                      />
                    </span>
                    {selected && (
                      <Check className="w-3.5 h-3.5 text-rv-accent shrink-0" aria-hidden="true" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-rv-text truncate leading-tight">
                      {palette.label}
                    </p>
                    <p className="text-[11px] text-rv-muted truncate leading-tight mt-0.5">
                      {palette.mood}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Live Reading & Contrast Preview Strip */}
          <div
            data-testid="theme-live-preview"
            className="rounded-2xl border border-rv-border bg-rv-bg p-3.5 space-y-2"
          >
            <div className="flex items-center justify-between gap-2 text-[11px] text-rv-muted">
              <span className="font-medium truncate">
                Prévia de leitura ·{' '}
                {effectiveCustomHex
                  ? `Cor personalizada (${effectiveCustomHex})`
                  : activeBuiltIn?.label ?? 'Padrão do tema'}
              </span>
              <span className="font-semibold text-rv-accent shrink-0 tabular-nums">
                WCAG {activeContrast.overallGrade}
              </span>
            </div>
            <p className="font-reading text-sm leading-relaxed text-rv-text">
              A leitura contínua ganha ritmo com{' '}
              <span className="rv-karaoke-sentence rv-karaoke-active">
                destaque sincronizado suave
              </span>{' '}
              e contraste nítido em cada parágrafo.
            </p>
          </div>
        </div>

        {/* 3. Plus Freeform Custom Color & Hue Gradient */}
        <AccentColorPickerSection theme={theme} editorialSepia={editorialSepia} />
      </div>
    );
  }

  /* Compact variant (ReaderView appearance drawer) */
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div
          className="inline-flex items-center p-1 rounded-2xl bg-rv-surface border border-rv-border"
          role="radiogroup"
          aria-label={t('navVisualStyle')}
        >
          {themeOptions.map((opt) => {
            const isActive = theme === opt.id;
            const Icon = opt.Icon;
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={isActive}
                onClick={() => onChangeTheme(opt.id)}
                className={`inline-flex items-center justify-center gap-1.5 min-h-[40px] px-3 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 active:scale-95 transition-all cursor-pointer ${
                  isActive
                    ? 'bg-rv-accent text-rv-accent-contrast shadow-xs'
                    : 'text-rv-muted hover:text-rv-text hover:bg-rv-hover/60'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{opt.shortLabel}</span>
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
            onClick={onToggleSepia}
            className={`inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3 rounded-2xl border text-xs font-semibold whitespace-nowrap shrink-0 active:scale-95 transition-all cursor-pointer ${
              editorialSepia
                ? 'bg-[#F3EAD6] text-[#1D1914] border-rv-accent'
                : 'bg-rv-surface text-rv-text border-rv-border hover:bg-rv-hover'
            }`}
          >
            <SunMedium className="w-4 h-4 text-rv-accent shrink-0" aria-hidden="true" />
            <span>{t('themeSepia')}</span>
          </button>
        )}
      </div>

      {/* Compact one-tap harmonic palette swatches */}
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium text-rv-muted shrink-0">Paleta</span>
        <div
          className="flex items-center gap-1.5 overflow-x-auto rv-no-scrollbar py-0.5"
          role="radiogroup"
          aria-label="Paletas harmônicas"
        >
          {BUILT_IN_HARMONIC_PALETTES.map((palette) => {
            const selected = !effectiveCustomHex && paletteId === palette.id;
            const sample = resolveActiveThemeTokens(theme, editorialSepia, palette.id, null);
            return (
              <button
                key={palette.id}
                type="button"
                role="radio"
                aria-checked={selected}
                aria-label={palette.label}
                title={`${palette.label} — ${palette.mood}`}
                onClick={() => handleSelectBuiltInPalette(palette.id)}
                className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 active:scale-95 transition-all cursor-pointer ${
                  selected
                    ? 'border-rv-accent ring-2 ring-rv-accent/35 bg-rv-accent-soft/50'
                    : 'border-rv-border bg-rv-elevated hover:bg-rv-hover'
                }`}
              >
                <span
                  className="w-4 h-4 rounded-full border border-black/20"
                  style={{ backgroundColor: sample.accent }}
                  aria-hidden="true"
                />
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
