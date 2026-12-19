import { useEffect, useState } from 'react';
import { Lock, Palette, RotateCcw } from 'lucide-react';
import { useAppLicense } from '../contexts/LicenseContext';
import { PlusBadge } from './FeatureUpgradeModal';
import {
  ACCENT_COLOR_PRESETS,
  applyCustomAccentToDocument,
  hexToHsl,
  hslToHex,
  loadSavedCustomAccentHex,
  saveCustomAccentHex,
} from '../utils/customAccentColor';
import type { ThemeProfile } from '../types/robvox';

interface AccentColorPickerSectionProps {
  theme: ThemeProfile;
  compact?: boolean;
  onLockedAction?: () => void;
}

/**
 * "Cor do aplicativo (Plus)" section inside Visual Style / Theme controls.
 * - Free & Basic: visible with discreet Lock + Plus badge; clicking opens Plus upgrade modal.
 * - Plus: live hue gradient slider + color picker + curated presets + "Restaurar cor padrão",
 *   persisted offline in localStorage and applied via contrast-safe CSS custom properties.
 */
export function AccentColorPickerSection({
  theme,
  compact = false,
  onLockedAction,
}: AccentColorPickerSectionProps) {
  const { canUse, requestUpgrade } = useAppLicense();
  const unlocked = canUse('custom_accent_color');
  const [accentHex, setAccentHex] = useState<string | null>(() => loadSavedCustomAccentHex());

  useEffect(() => {
    if (unlocked) {
      applyCustomAccentToDocument(accentHex, theme);
    } else {
      applyCustomAccentToDocument(null, theme);
    }
  }, [accentHex, theme, unlocked]);

  const effectiveHex = accentHex ?? '#0EA5A4';
  const currentHue = hexToHsl(effectiveHex).h;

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
    saveCustomAccentHex(nextHex);
    applyCustomAccentToDocument(nextHex, theme);
  };

  return (
    <div
      data-testid="custom-accent-section"
      data-locked={unlocked ? 'false' : 'true'}
      className={`rounded-2xl border border-rv-border bg-rv-surface/85 ${
        compact ? 'p-3 space-y-2.5' : 'p-4 space-y-3'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Palette className="w-4 h-4 text-rv-accent shrink-0" aria-hidden="true" />
          <p className="text-xs font-bold text-rv-text truncate">Cor do aplicativo (Plus)</p>
        </div>
        {unlocked ? (
          accentHex && (
            <button
              type="button"
              data-testid="accent-reset-btn"
              onClick={() => applyHex(null)}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-rv-accent hover:underline cursor-pointer shrink-0"
            >
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
              <span>Restaurar cor padrão</span>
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
              <span>Personalizar cor principal</span>
            </span>
            <span className="text-[11px] font-semibold text-rv-accent">Desbloquear</span>
          </div>
          {/* Visual preview of the hue gradient bar (locked) */}
          <div
            aria-hidden="true"
            className="h-2.5 w-full rounded-full opacity-75"
            style={{
              background:
                'linear-gradient(90deg, #EF4444 0%, #F59E0B 17%, #10B981 33%, #06B6D4 50%, #3B82F6 67%, #8B5CF6 83%, #EC4899 100%)',
            }}
          />
          <p className="text-[11px] text-rv-muted leading-snug">
            Recurso exclusivo Plus. Escolha qualquer matiz ou preset com contraste automático.
          </p>
        </button>
      ) : (
        <div className="space-y-3">
          {/* Hue Gradient Slider */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <label htmlFor={`accent-hue-slider-${compact ? 'c' : 'f'}`} className="font-semibold text-rv-muted">
                Barra de matiz
              </label>
              <div className="flex items-center gap-2">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <span className="sr-only">Seletor de cor personalizada</span>
                  <input
                    type="color"
                    data-testid="accent-color-input"
                    value={effectiveHex}
                    onChange={(e) => applyHex(e.target.value)}
                    className="w-6 h-6 rounded-md border border-rv-border bg-transparent cursor-pointer"
                  />
                  <span className="font-mono text-[11px] font-semibold text-rv-text tabular-nums">
                    {accentHex ? effectiveHex : 'Padrão'}
                  </span>
                </label>
              </div>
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
                applyHex(hslToHex(nextHue, 76, 48));
              }}
              aria-label="Selecionar matiz da cor do aplicativo"
              className="w-full h-3 rounded-full appearance-none cursor-pointer border border-black/15"
              style={{
                background:
                  'linear-gradient(90deg, #EF4444 0%, #F59E0B 17%, #10B981 33%, #06B6D4 50%, #3B82F6 67%, #8B5CF6 83%, #EC4899 100%)',
              }}
            />
          </div>

          {/* Quick Color Presets */}
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Cores rápidas">
            {ACCENT_COLOR_PRESETS.map((preset) => {
              const active = accentHex?.toUpperCase() === preset.hex.toUpperCase();
              return (
                <button
                  key={preset.id}
                  type="button"
                  data-testid={`accent-preset-${preset.id}`}
                  aria-label={`Cor ${preset.label}`}
                  aria-pressed={active}
                  title={preset.label}
                  onClick={() => applyHex(preset.id === 'teal' ? null : preset.hex)}
                  className={`min-h-[34px] px-2.5 rounded-xl border text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-all active:scale-95 ${
                    active
                      ? 'border-rv-accent bg-rv-accent-soft text-rv-text'
                      : 'border-rv-border bg-rv-elevated text-rv-muted hover:text-rv-text'
                  }`}
                >
                  <span
                    className="w-3.5 h-3.5 rounded-full border border-black/20 shrink-0"
                    style={{ backgroundColor: preset.hex }}
                    aria-hidden="true"
                  />
                  <span>{preset.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
