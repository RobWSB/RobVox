import { useEffect, useMemo, useState } from 'react';
import { Check, Lock, Palette, RotateCcw } from 'lucide-react';
import { useAppLicense } from '../contexts/LicenseContext';
import { PlusBadge } from './FeatureUpgradeModal';
import {
  CUSTOM_THEME_SYNC_EVENT,
  THEME_COLOR_PRESETS,
  THEME_PALETTE_SYNC_EVENT,
  applyActivePaletteToDocument,
  applyHarmonicThemeToDocument,
  broadcastThemePaletteSync,
  evaluateThemeContrast,
  generateHarmonicThemePalette,
  hexToHsl,
  hslToHex,
  loadSavedCustomThemeHex,
  saveCustomThemeHex,
  triggerSmoothThemeTransition,
} from '../utils/themePalette';
import type { ThemeProfile } from '../types/robvox';

interface AccentColorPickerSectionProps {
  theme: ThemeProfile;
  editorialSepia?: boolean;
  compact?: boolean;
  onLockedAction?: () => void;
}

/**
 * "Paleta personalizada (Plus)" section inside Visual Style / Theme controls.
 * - Free & Basic: visible with discreet Lock + Plus badge; clicking opens Plus upgrade modal.
 * - Plus: live harmonic gradient slider + free color picker + refined one-tap presets
 *   + live WCAG AAA/AA contrast readout + "Restaurar padrão".
 */
export function AccentColorPickerSection({
  theme,
  editorialSepia = false,
  compact = false,
  onLockedAction,
}: AccentColorPickerSectionProps) {
  const { canUse, requestUpgrade } = useAppLicense();
  const unlocked = canUse('custom_accent_color');
  const [accentHex, setAccentHex] = useState<string | null>(() => loadSavedCustomThemeHex());

  useEffect(() => {
    applyActivePaletteToDocument(theme, editorialSepia, unlocked);
  }, [accentHex, theme, editorialSepia, unlocked]);

  // Keep multiple picker instances (Settings modal + Sidebar popover + ThemeSwitcher) synchronized
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleCustomSync = (event: Event) => {
      const detail = (event as CustomEvent<string | null>).detail ?? null;
      setAccentHex(detail);
    };
    const handlePaletteSync = () => {
      setAccentHex(loadSavedCustomThemeHex());
    };
    window.addEventListener(CUSTOM_THEME_SYNC_EVENT, handleCustomSync);
    window.addEventListener(THEME_PALETTE_SYNC_EVENT, handlePaletteSync);
    return () => {
      window.removeEventListener(CUSTOM_THEME_SYNC_EVENT, handleCustomSync);
      window.removeEventListener(THEME_PALETTE_SYNC_EVENT, handlePaletteSync);
    };
  }, []);

  const effectiveHex = accentHex ?? '#0B5D56';
  const currentHsl = hexToHsl(effectiveHex);
  const currentHue = currentHsl.h;

  const livePreview = useMemo(() => {
    if (!accentHex) return null;
    const palette = generateHarmonicThemePalette(
      accentHex,
      theme === 'audio-dark' ? 'dark' : 'light',
      { themeProfile: theme, editorialSepia }
    );
    const contrast = evaluateThemeContrast(palette);
    return { palette, contrast };
  }, [accentHex, theme, editorialSepia]);

  const triggerLockedUpgrade = () => {
    onLockedAction?.();
    requestUpgrade('custom_accent_color');
  };

  const applyHex = (nextHex: string | null, animate = true) => {
    if (!unlocked) {
      triggerLockedUpgrade();
      return;
    }
    if (animate) {
      triggerSmoothThemeTransition();
    }
    setAccentHex(nextHex);
    saveCustomThemeHex(nextHex);
    if (nextHex) {
      applyHarmonicThemeToDocument(nextHex, theme, editorialSepia);
    } else {
      applyActivePaletteToDocument(theme, editorialSepia, unlocked);
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent<string | null>(CUSTOM_THEME_SYNC_EVENT, { detail: nextHex })
      );
    }
    broadcastThemePaletteSync();
  };

  return (
    <div
      data-testid="custom-accent-section"
      data-locked={unlocked ? 'false' : 'true'}
      data-active-hex={accentHex ?? 'default'}
      className={`border-t border-rv-border ${
        compact ? 'pt-3 space-y-2.5' : 'pt-4 space-y-3.5'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Palette className="w-4 h-4 text-rv-accent shrink-0" aria-hidden="true" />
          <p className="text-xs font-semibold text-rv-text truncate">
            Cor personalizada livre (Plus)
          </p>
        </div>
        {unlocked ? (
          accentHex && (
            <button
              type="button"
              data-testid="accent-reset-btn"
              onClick={() => applyHex(null, true)}
              className="inline-flex items-center gap-1 min-h-[34px] px-2.5 rounded-lg text-[11px] font-semibold text-rv-accent hover:bg-rv-accent-soft transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
              <span>Restaurar padrão</span>
            </button>
          )
        ) : (
          <PlusBadge />
        )}
      </div>

      {!unlocked ? (
        <button
          type="button"
          data-testid="accent-locked-trigger"
          onClick={triggerLockedUpgrade}
          className="w-full text-left rounded-2xl bg-rv-surface border border-rv-border p-3.5 space-y-2.5 hover:border-rv-accent/55 transition-colors cursor-pointer touch-manipulation"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rv-text min-w-0">
              <Lock className="w-3.5 h-3.5 text-rv-accent shrink-0" aria-hidden="true" />
              <span className="truncate">
                {compact ? 'Gradiente livre de cor' : 'Gradiente livre e seletor de cor exata'}
              </span>
            </span>
            <span className="text-[11px] font-semibold text-rv-accent whitespace-nowrap shrink-0">
              Desbloquear
            </span>
          </div>
          <div
            aria-hidden="true"
            className="h-2.5 w-full rounded-full opacity-85"
            style={{
              background:
                'linear-gradient(90deg, #A54866 0%, #9C5714 20%, #2F6F55 40%, #0B5D56 58%, #2558B3 78%, #6B52A8 100%)',
            }}
          />
          <p className="text-[11px] text-rv-muted leading-snug">
            Escolha qualquer matiz no espectro com calibração automática de contraste WCAG AAA/AA.
          </p>
        </button>
      ) : (
        <div className="space-y-3">
          {/* Free Hue Gradient Slider + Exact Color Picker */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <label
                htmlFor={`accent-hue-slider-${compact ? 'c' : 'f'}`}
                className="font-semibold text-rv-muted"
              >
                Gradiente livre de cor
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <span className="sr-only">Seletor livre de cor personalizada</span>
                <input
                  type="color"
                  data-testid="accent-color-input"
                  value={effectiveHex}
                  onChange={(e) => applyHex(e.target.value, false)}
                  className="w-6 h-6 rounded-md border border-rv-border bg-transparent cursor-pointer"
                />
                <span className="font-mono text-[11px] font-semibold text-rv-text tabular-nums">
                  {accentHex ? effectiveHex : 'Usando paleta'}
                </span>
              </label>
            </div>

            <input
              id={`accent-hue-slider-${compact ? 'c' : 'f'}`}
              data-testid="accent-hue-slider"
              type="range"
              min={0}
              max={359}
              value={currentHue}
              onChange={(e) => {
                const nextHue = Number(e.target.value);
                // Keep slider output in a refined editorial saturation band (not neon)
                const refinedSat = Math.max(44, Math.min(68, currentHsl.s || 56));
                applyHex(hslToHex(nextHue, refinedSat, 48), false);
              }}
              aria-label="Selecionar matiz da paleta personalizada do aplicativo"
              className="rv-hue-slider w-full h-3.5 rounded-full appearance-none cursor-pointer border border-black/15"
              style={{
                background:
                  'linear-gradient(90deg, #C75262 0%, #C77C3A 16%, #458A61 34%, #1B807A 50%, #3A72B5 68%, #775EB5 84%, #BA5888 100%)',
              }}
            />

            {/* Live harmonic preview swatches + real WCAG contrast grade */}
            {livePreview && (
              <div
                data-testid="harmonic-palette-preview"
                className="flex items-center justify-between gap-2 pt-0.5 text-[11px] text-rv-muted"
              >
                <span className="tabular-nums truncate">
                  Texto {livePreview.contrast.textGrade} {livePreview.contrast.textOnSurface.toFixed(1)}:1 · Acento{' '}
                  {livePreview.contrast.accentGrade} {livePreview.contrast.accentOnSurface.toFixed(1)}:1
                </span>
                <span className="inline-flex items-center gap-1.5 shrink-0" aria-hidden="true">
                  <span
                    title="Fundo"
                    className="w-4 h-4 rounded-full border border-rv-border"
                    style={{ backgroundColor: livePreview.palette.bg }}
                  />
                  <span
                    title="Superfície"
                    className="w-4 h-4 rounded-full border border-rv-border"
                    style={{ backgroundColor: livePreview.palette.surfaceElevated }}
                  />
                  <span
                    title="Destaque"
                    className="w-4 h-4 rounded-full border border-black/15"
                    style={{ backgroundColor: livePreview.palette.accent }}
                  />
                  <span
                    title="Gradiente"
                    className="w-6 h-4 rounded-full border border-black/15"
                    style={{ backgroundImage: livePreview.palette.gradient }}
                  />
                </span>
              </div>
            )}
          </div>

          {/* Refined One-Tap Presets */}
          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold text-rv-muted">Atalhos cromáticos</p>
            <div
              className={
                compact
                  ? 'grid grid-cols-2 gap-1.5'
                  : 'grid grid-cols-2 sm:grid-cols-4 gap-2'
              }
              role="group"
              aria-label="Paletas rápidas"
            >
              {THEME_COLOR_PRESETS.map((preset) => {
                const active = accentHex?.toUpperCase() === preset.hex.toUpperCase();
                return (
                  <button
                    key={preset.id}
                    type="button"
                    data-testid={`accent-preset-${preset.id}`}
                    aria-label={`Paleta ${preset.label}`}
                    aria-pressed={active}
                    title={preset.description}
                    onClick={() => applyHex(preset.hex, true)}
                    className={`min-h-[42px] px-2.5 rounded-xl border text-left text-[11px] font-semibold inline-flex items-center justify-between gap-1.5 cursor-pointer transition-all active:scale-[0.98] touch-manipulation ${
                      active
                        ? 'border-rv-accent bg-rv-accent-soft text-rv-text'
                        : 'border-rv-border bg-rv-elevated text-rv-muted hover:text-rv-text hover:bg-rv-hover'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1.5 min-w-0">
                      <span
                        className="w-3.5 h-3.5 rounded-full border border-black/20 shrink-0"
                        style={{ backgroundColor: preset.hex }}
                        aria-hidden="true"
                      />
                      <span className="truncate">{preset.label}</span>
                    </span>
                    {active && (
                      <Check className="w-3.5 h-3.5 text-rv-accent shrink-0" aria-hidden="true" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
