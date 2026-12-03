import { BookOpen, Headphones, GraduationCap, SunMedium } from 'lucide-react';
import type { ThemeProfile } from '../types/robvox';

interface ThemeSwitcherProps {
  theme: ThemeProfile;
  editorialSepia: boolean;
  onChangeTheme: (theme: ThemeProfile) => void;
  onToggleSepia: () => void;
  variant?: 'compact' | 'cards';
}

const THEME_OPTIONS: Array<{
  id: ThemeProfile;
  shortLabel: string;
  label: string;
  subtitle: string;
  swatches: [string, string, string];
  Icon: typeof BookOpen;
}> = [
  {
    id: 'editorial',
    shortLabel: 'Editorial',
    label: 'Editorial',
    subtitle: 'Papel quente confortável com opção Sépia',
    swatches: ['#FAF8F5', '#F1EDE4', '#0F766E'],
    Icon: BookOpen,
  },
  {
    id: 'audio-dark',
    shortLabel: 'Noturno',
    label: 'Áudio Noturno',
    subtitle: 'Fundo escuro suave para ler e ouvir à noite',
    swatches: ['#0E1117', '#1A1F2C', '#38BDF8'],
    Icon: Headphones,
  },
  {
    id: 'study',
    shortLabel: 'Estudo',
    label: 'Estudo Nítido',
    subtitle: 'Caderno claro de alto contraste para foco',
    swatches: ['#FFFFFF', '#F1F5F9', '#1D4ED8'],
    Icon: GraduationCap,
  },
];

export function ThemeSwitcher({
  theme,
  editorialSepia,
  onChangeTheme,
  onToggleSepia,
  variant = 'compact',
}: ThemeSwitcherProps) {
  if (variant === 'cards') {
    return (
      <div className="space-y-3">
        <div
          className="grid grid-cols-1 sm:grid-cols-3 gap-3"
          role="radiogroup"
          aria-label="Estilo visual"
        >
          {THEME_OPTIONS.map((opt) => {
            const isActive = theme === opt.id;
            const Icon = opt.Icon;
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={isActive}
                onClick={() => onChangeTheme(opt.id)}
                className={`text-left p-4 rounded-2xl border min-h-[44px] flex flex-col justify-between gap-3 active:scale-[0.98] transition-transform cursor-pointer ${
                  isActive
                    ? 'border-rv-accent bg-rv-accent-soft/65'
                    : 'border-rv-border bg-rv-elevated hover:bg-rv-hover'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 font-semibold text-sm text-rv-text">
                    <Icon className="w-4 h-4 text-rv-accent shrink-0" />
                    {opt.label}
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
              <p className="text-sm font-semibold text-rv-text">Tom de papel Sépia</p>
              <p className="text-xs text-rv-muted">
                Suaviza o brilho da tela para leituras mais longas.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={editorialSepia}
              aria-label="Ativar papel Sépia no estilo Editorial"
              onClick={onToggleSepia}
              className={`min-h-[44px] px-4 rounded-2xl text-xs font-semibold whitespace-nowrap shrink-0 border active:scale-95 transition-transform cursor-pointer ${
                editorialSepia
                  ? 'bg-rv-accent text-rv-accent-contrast border-rv-accent'
                  : 'bg-rv-elevated text-rv-text border-rv-border hover:bg-rv-hover'
              }`}
            >
              {editorialSepia ? 'Ativado' : 'Usar Sépia'}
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
        aria-label="Trocar estilo visual"
      >
        {THEME_OPTIONS.map((opt) => {
          const isActive = theme === opt.id;
          const Icon = opt.Icon;
          return (
            <button
              key={opt.id}
              type="button"
              aria-pressed={isActive}
              onClick={() => onChangeTheme(opt.id)}
              className={`inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 active:scale-95 transition-transform cursor-pointer ${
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
          aria-label={editorialSepia ? 'Desativar fundo Sépia' : 'Ativar fundo Sépia'}
          title="Alternar papel Sépia"
          onClick={onToggleSepia}
          className={`inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3 rounded-2xl border text-xs font-semibold whitespace-nowrap shrink-0 active:scale-95 transition-transform cursor-pointer ${
            editorialSepia
              ? 'bg-[#F4ECD8] text-[#22201E] border-rv-accent'
              : 'bg-rv-surface text-rv-text border-rv-border hover:bg-rv-hover'
          }`}
        >
          <SunMedium className="w-4 h-4 text-rv-accent shrink-0" aria-hidden="true" />
          <span>Sépia</span>
        </button>
      )}
    </div>
  );
}
