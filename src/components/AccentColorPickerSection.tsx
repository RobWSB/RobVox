import { useEffect, useMemo, useState } from 'react';
import { Check, Lock, Palette, RotateCcw } from 'lucide-react';
import { useAppLicense } from '../contexts/LicenseContext';
import { PlusBadge } from './FeatureUpgradeModal';
import {
  THEME_COLOR_PRESETS,
  applyHarmonicThemeToDocument,
  generateHarmonicThemePalette,
  hexToHsl,
  hslToHex,
  loadSavedCustomThemeHex,
  saveCustomThemeHex,
} from '../utils/themePalette';
import type { ThemeProfile } from '../types/robvox';

const CUSTOM_THEME_SYNC_EVENT = 'robvox:custom-theme-change';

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
 *   (Rosé Elegante, Azul Petróleo, Verde Sálvia, Lavanda Suave, Âmbar Quente, Azul Névoa)
 *   + "Restaurar padrão" to return cleanly to the untouched default theme.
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
    if (unlocked) {
      applyHarmonicThemeToDocument(accentHex, theme, editorialSepia);
    } else {
      applyHarmonicThemeToDocument(null, theme, editorialSepia);
    }
  }, [accentHex, theme, editorialSepia, unlocked]);

  // Keep multiple picker instances (Settings modal + Sidebar popover) synchronized
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleSync = (event: Event) => {
      const detail = (event as CustomEvent<string | null>).detail ?? null;
      setAccentHex(detail);
    };
    window.addEventListener(CUSTOM_THEME_SYNC_EVENT, handleSync);
    return () => window.removeEventListener(CUSTOM_THEME_SYNC_EVENT, handleSync);
  }, []);

  const effectiveHex = accentHex ?? '#0F766E';
  const currentHsl = hexToHsl(effectiveHex);
  const currentHue = currentHsl.h;

  const livePreviewPalette = useMemo(() => {
    if (!accentHex) return null;
    return generateHarmonicThemePalette(
      accentHex,
      theme === 'audio-dark' ? 'dark' : 'light'
    );
  }, [accentHex, theme]);

  const triggerLockedUpgrade = () => {
    onLockedAction?.();
    requestUpgrade('custom_accent_color');
  };

  const applyHex = (nextHex: string | null) => {
    if (!unlocked) {
      triggerLockedUpgrade();
      return;
    }
    setAccentHex(nextHex);
    saveCustomThemeHex(nextHex);
    applyHarmonicThemeToDocument(nextHex, theme, editorialSepia);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent<string | null>(CUSTOM_THEME_SYNC_EVENT, { detail: nextHex }));
    }
  };

  return (
    <div
      data-testid="custom-accent-section"
      data-locked={unlocked ? 'false' : 'true'}
      data-active-hex={accentHex ?? 'default'}
      className={`rounded-2xl border border-rv-border bg-rv-surface/85 ${
        compact ? 'p-3 space-y-2.5' : 'p-4 space-y-3.5'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Palette className="w-4 h-4 text-rv-accent shrink-0" aria-hidden="true" />
          <p className="text-xs font-bold text-rv-text truncate">
            Paleta personalizada (Plus)
          </p>
        </div>
        {unlocked ? (
          accentHex && (
            <button
              type="button"
              data-testid="accent-reset-btn"
              onClick={() => applyHex(null)}
              className="inline-flex items-center gap-1 min-h-[32px] px-2 rounded-lg text-[11px] font-semibold text-rv-accent hover:bg-rv-accent-soft transition-colors cursor-pointer shrink-0"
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
          className="w-full text-left rounded-xl bg-rv-elevated border border-rv-border/90 p-3 space-y-2 hover:border-rv-accent/55 transition-colors cursor-pointer touch-manipulation"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rv-text">
              <Lock className="w-3.5 h-3.5 text-rv-accent shrink-0" aria-hidden="true" />
              <span>Personalizar paleta do app</span>
            </span>
            <span className="text-[11px] font-semibold text-rv-accent">Desbloquear</span>
          </div>
          {/* Visual preview of the harmonic hue gradient bar (locked) */}
          <div
            aria-hidden="true"
            className="h-2.5 w-full rounded-full opacity-80"
            style={{
              background:
                'linear-gradient(90deg, #C86D88 0%, #C4792B 20%, #4E8A6E 40%, #0F766E 58%, #4A89C4 78%, #846BBF 100%)',
            }}
          />
          <p className="text-[11px] text-rv-muted leading-snug">
            Recurso exclusivo Plus. Harmoniza fundo, cartões, leitura e botões com contraste WCAG AA automático.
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
                  onChange={(e) => applyHex(e.target.value)}
                  className="w-6 h-6 rounded-md border border-rv-border bg-transparent cursor-pointer"
                />
                <span className="font-mono text-[11px] font-semibold text-rv-text tabular-nums">
                  {accentHex ? effectiveHex : 'Tema padrão'}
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
                const refinedSat = Math.max(46, Math.min(68, currentHsl.s || 58));
                applyHex(hslToHex(nextHue, refinedSat, 50));
              }}
              aria-label="Selecionar matiz da paleta personalizada do aplicativo"
              className="rv-hue-slider w-full h-3.5 rounded-full appearance-none cursor-pointer border border-black/15"
              style={{
                background:
                  'linear-gradient(90deg, #D95F6A 0%, #D98A46 16%, #5DA375 34%, #2B9A94 50%, #4E8CC7 68%, #8B72C4 84%, #CF6B9A 100%)',
              }}
            />

            {/* Live harmonic preview swatches when custom palette is active */}
            {livePreviewPalette && (
              <div
                data-testid="harmonic-palette-preview"
                className="flex items-center justify-between gap-2 pt-0.5 text-[11px] text-rv-muted"
              >
                <span>Paleta harmônica ativa (WCAG AA)</span>
                <span className="inline-flex items-center gap-1.5 shrink-0" aria-hidden="true">
                  <span
                    title="Fundo"
                    className="w-4 h-4 rounded-full border border-rv-border"
                    style={{ backgroundColor: livePreviewPalette.bg }}
                  />
                  <span
                    title="Superfície"
                    className="w-4 h-4 rounded-full border border-rv-border"
                    style={{ backgroundColor: livePreviewPalette.surfaceElevated }}
                  />
                  <span
                    title="Destaque"
                    className="w-4 h-4 rounded-full border border-black/15"
                    style={{ backgroundColor: livePreviewPalette.accent }}
                  />
                  <span
                    title="Gradiente"
                    className="w-6 h-4 rounded-full border border-black/15"
                    style={{ backgroundImage: livePreviewPalette.gradient }}
                  />
                </span>
              </div>
            )}
          </div>

          {/* Refined One-Tap Presets */}
          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold text-rv-muted">Atalhos elegantes</p>
            <div
              className={
                compact
                  ? 'grid grid-cols-2 gap-1.5'
                  : 'grid grid-cols-2 sm:grid-cols-3 gap-2'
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
                    onClick={() => applyHex(preset.hex)}
                    className={`min-h-[40px] px-2.5 rounded-xl border text-left text-[11px] font-semibold inline-flex items-center justify-between gap-1.5 cursor-pointer transition-all active:scale-[0.98] touch-manipulation ${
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

          {!accentHex && (
            <p className="text-[11px] text-rv-muted leading-snug">
              Os temas padrão continuam intactos. Escolha um atalho ou deslize o gradiente para harmonizar todo o app.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
