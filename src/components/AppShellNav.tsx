import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Library,
  BookMarked,
  BookOpen,
  Settings,
  Plus,
  Palette,
  SunMedium,
  Headphones,
  GraduationCap,
  User,
  Check,
} from 'lucide-react';
import { RobVoxLogo } from './RobVoxLogo';
import { AccentColorPickerSection } from './AccentColorPickerSection';
import { useAboutModal } from '../contexts/AboutModalContext';
import { useI18n } from '../contexts/I18nContext';
import { useAppLicense } from '../contexts/LicenseContext';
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
import { APP_VERSION } from '../config.js';
import type { ThemeProfile } from '../types/robvox';

export type AppNavTab = 'shelf' | 'library' | 'reader' | 'profile' | 'settings';

interface AppShellNavProps {
  activeTab: AppNavTab;
  hasReaderBook: boolean;
  hasMiniPlayer: boolean;
  hasInstallBanner?: boolean;
  importing: boolean;
  theme: ThemeProfile;
  editorialSepia: boolean;
  onSelectTab: (tab: AppNavTab) => void;
  onTriggerImport: () => void;
  onChangeTheme: (theme: ThemeProfile) => void;
  onToggleSepia: () => void;
  onOpenSupport?: () => void;
}

export function AppShellNav({
  activeTab,
  hasReaderBook,
  hasMiniPlayer,
  hasInstallBanner = false,
  importing,
  theme,
  editorialSepia,
  onSelectTab,
  onTriggerImport,
  onChangeTheme,
  onToggleSepia,
}: AppShellNavProps) {
  const { t } = useI18n();
  const { openAboutModal } = useAboutModal();
  const { canUse } = useAppLicense();
  const customUnlocked = canUse('custom_accent_color');
  const [themePopoverOpen, setThemePopoverOpen] = useState(false);
  const [paletteId, setPaletteId] = useState<string>(() => loadSavedHarmonicPaletteId());
  const [customHex, setCustomHex] = useState<string | null>(() => loadSavedCustomThemeHex());
  const themeTriggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncPalette = () => {
      setPaletteId(loadSavedHarmonicPaletteId());
      setCustomHex(loadSavedCustomThemeHex());
    };
    window.addEventListener(THEME_PALETTE_SYNC_EVENT, syncPalette);
    window.addEventListener(CUSTOM_THEME_SYNC_EVENT, syncPalette);
    return () => {
      window.removeEventListener(THEME_PALETTE_SYNC_EVENT, syncPalette);
      window.removeEventListener(CUSTOM_THEME_SYNC_EVENT, syncPalette);
    };
  }, []);

  const effectiveCustomHex = customUnlocked ? customHex : null;
  const activeTokens = resolveActiveThemeTokens(theme, editorialSepia, paletteId, effectiveCustomHex);
  const activeContrast = evaluateThemeContrast(activeTokens);
  const activeBuiltIn = BUILT_IN_HARMONIC_PALETTES.find((p) => p.id === paletteId);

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

  // Left Sidebar Rail main list shows Estante, Biblioteca, Leitor, and Perfil (Settings gear lives in footer above Theme)
  const desktopNavItems: Array<{ id: AppNavTab; label: string; Icon: typeof Library }> = [
    { id: 'shelf', label: t('navShelf'), Icon: Library },
    { id: 'library', label: t('navLibrary'), Icon: BookMarked },
    { id: 'reader', label: t('navReader'), Icon: BookOpen },
    { id: 'profile', label: t('navProfile'), Icon: User },
  ];

  // Mobile Bottom Bar strictly excludes "Ajustes" (moved to top-right gear icon)
  const mobileNavItems: Array<{ id: AppNavTab; label: string; Icon: typeof Library }> = [
    { id: 'shelf', label: t('navShelf'), Icon: Library },
    { id: 'library', label: t('navLibrary'), Icon: BookMarked },
    { id: 'reader', label: t('navReader'), Icon: BookOpen },
    { id: 'profile', label: t('navProfile'), Icon: User },
  ];

  const themeQuickItems: Array<{
    id: ThemeProfile;
    label: string;
    desc: string;
    Icon: typeof BookOpen;
  }> = [
    { id: 'audio-dark', label: t('themeAudioDark'), desc: t('themeAudioDarkDesc'), Icon: Headphones },
    { id: 'editorial', label: t('themeEditorial'), desc: t('themeEditorialDesc'), Icon: BookOpen },
    { id: 'study', label: t('themeStudy'), desc: t('themeStudyDesc'), Icon: GraduationCap },
  ];

  useEffect(() => {
    if (!themePopoverOpen) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        popoverRef.current &&
        !popoverRef.current.contains(target) &&
        (!themeTriggerRef.current || !themeTriggerRef.current.contains(target))
      ) {
        setThemePopoverOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setThemePopoverOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [themePopoverOpen]);

  return (
    <>
      {/* Tablet & Desktop: Compact Material 3 Left Navigation Rail */}
      <aside
        aria-label="Navegação principal"
        data-testid="desktop-nav-rail"
        className="hidden md:flex fixed inset-y-0 left-0 z-40 h-full w-[calc(84px+env(safe-area-inset-left))] pl-[env(safe-area-inset-left)] pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] flex-col items-center justify-between gap-3 overflow-y-auto overscroll-y-contain rv-no-scrollbar border-r border-rv-border bg-rv-elevated/95 backdrop-blur-xl select-none"
      >
        <div className="flex flex-col items-center gap-3.5 w-full shrink-0">
          {/* Brand Emblem — Click / single touch / keyboard opens "Sobre o RobVox" */}
          <div className="w-12 h-12 rounded-2xl flex items-center justify-center">
            <RobVoxLogo
              size={42}
              interactive
              onActivate={openAboutModal}
              ariaLabel={`Sobre o RobVox ${APP_VERSION}`}
              testId="rail-brand-logo-btn"
              className="rv-card-shadow rounded-xl"
            />
          </div>

          {/* Primary FAB (+) */}
          <button
            type="button"
            onClick={onTriggerImport}
            disabled={importing}
            aria-label={t('navAddPdf')}
            title={t('navAddPdf')}
            data-testid="rail-import-fab"
            className="w-14 h-14 rounded-2xl rv-brand-cta flex items-center justify-center active:scale-95 transition-transform cursor-pointer disabled:opacity-60"
          >
            <Plus className="w-6 h-6 stroke-[2.4]" aria-hidden="true" />
          </button>

          {/* Primary Destinations */}
          <nav className="flex flex-col items-center gap-2 w-full px-2 pt-2" aria-label={t('navShelf')}>
            {desktopNavItems.map(({ id, label, Icon }) => {
              const isActive = activeTab === id;
              const disabled = id === 'reader' && !hasReaderBook;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onSelectTab(id)}
                  aria-current={isActive ? 'page' : undefined}
                  data-testid={`nav-rail-${id}`}
                  className={`group w-full py-1.5 flex flex-col items-center justify-center gap-1 rounded-2xl active:scale-95 transition-transform cursor-pointer ${
                    disabled ? 'opacity-65' : ''
                  }`}
                >
                  <span
                    className={`w-14 h-8 rounded-full flex items-center justify-center transition-colors ${
                      isActive
                        ? 'bg-rv-accent-soft text-rv-accent'
                        : 'text-rv-muted group-hover:bg-rv-surface group-hover:text-rv-text'
                    }`}
                  >
                    <Icon
                      className={`w-5 h-5 ${isActive ? 'stroke-[2.3]' : 'stroke-[1.9]'}`}
                      aria-hidden="true"
                    />
                  </span>
                  <span
                    className={`text-[11px] font-semibold tracking-tight leading-none ${
                      isActive ? 'text-rv-text' : 'text-rv-muted'
                    }`}
                  >
                    {label}
                  </span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Quick Actions: Settings Gear directly above Theme Popover (identical size, style & alignment) */}
        <div className="flex flex-col items-center gap-2">
          <button
            type="button"
            onClick={() => onSelectTab('settings')}
            aria-current={activeTab === 'settings' ? 'page' : undefined}
            aria-label={t('navSettings')}
            title={t('navSettings')}
            data-testid="rail-settings-button"
            className={`w-12 h-12 rounded-2xl flex items-center justify-center active:scale-95 transition-transform cursor-pointer ${
              activeTab === 'settings'
                ? 'bg-rv-accent-soft text-rv-accent'
                : 'text-rv-muted hover:text-rv-text hover:bg-rv-surface'
            }`}
          >
            <Settings className="w-5 h-5" aria-hidden="true" />
          </button>
          <div className="relative">
          <button
            ref={themeTriggerRef}
            type="button"
            onClick={() => setThemePopoverOpen((v) => !v)}
            aria-expanded={themePopoverOpen}
            aria-label={t('navVisualStyle')}
            title={t('navVisualStyle')}
            data-testid="rail-theme-button"
            className={`w-12 h-12 rounded-2xl flex items-center justify-center active:scale-95 transition-transform cursor-pointer ${
              themePopoverOpen
                ? 'bg-rv-accent-soft text-rv-accent'
                : 'text-rv-muted hover:text-rv-text hover:bg-rv-surface'
            }`}
          >
            <Palette className="w-5 h-5" aria-hidden="true" />
          </button>

          {themePopoverOpen &&
            typeof document !== 'undefined' &&
            createPortal(
            <div
              ref={popoverRef}
              role="dialog"
              aria-label={t('navVisualStyle')}
              data-testid="theme-popover"
              className="fixed left-[calc(92px+env(safe-area-inset-left))] bottom-[max(1rem,env(safe-area-inset-bottom))] w-80 max-w-[calc(100vw-108px-env(safe-area-inset-left)-env(safe-area-inset-right))] max-h-[88dvh] overflow-y-auto overscroll-y-contain touch-pan-y rounded-3xl border border-rv-border bg-rv-elevated p-4 rv-float-shadow rv-animate-sheet space-y-3 z-50"
            >
              <div className="flex items-baseline justify-between gap-2 px-1">
                <p className="text-xs font-semibold text-rv-text">{t('navVisualStyle')}</p>
                <span className="text-[11px] font-medium text-rv-muted tabular-nums">
                  WCAG {activeContrast.textGrade} · {activeContrast.textOnSurface.toFixed(1)}:1
                </span>
              </div>

              <div className="space-y-1.5" role="radiogroup" aria-label={t('navVisualStyle')}>
                {themeQuickItems.map(({ id, label, desc, Icon }) => {
                  const active = theme === id;
                  const preview = resolveActiveThemeTokens(
                    id,
                    id === 'editorial' ? editorialSepia : false,
                    paletteId,
                    effectiveCustomHex
                  );
                  return (
                    <button
                      key={id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      data-testid={`popover-theme-${id}`}
                      onClick={() => onChangeTheme(id)}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-2xl text-left border active:scale-[0.985] transition-all cursor-pointer ${
                        active
                          ? 'bg-rv-accent-soft/65 border-rv-accent text-rv-text'
                          : 'bg-rv-surface/55 border-transparent hover:bg-rv-surface text-rv-text'
                      }`}
                    >
                      <span
                        className="w-10 h-9 rounded-xl border flex flex-col justify-between p-1.5 shrink-0"
                        style={{
                          backgroundColor: preview.bg,
                          borderColor: preview.border,
                        }}
                        aria-hidden="true"
                      >
                        <span className="flex items-center justify-between gap-1">
                          <Icon className="w-3 h-3" style={{ color: preview.accent }} />
                          <span
                            className="w-1.5 h-1.5 rounded-full"
                            style={{ backgroundColor: preview.accent }}
                          />
                        </span>
                        <span
                          className="h-1 w-full rounded-full"
                          style={{ backgroundColor: preview.text, opacity: 0.7 }}
                        />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold leading-tight flex items-center justify-between gap-1.5">
                          <span className="truncate">{label}</span>
                          {active && <Check className="w-3.5 h-3.5 text-rv-accent shrink-0" aria-hidden="true" />}
                        </p>
                        <p className="text-[11px] text-rv-muted truncate mt-0.5">{desc}</p>
                      </div>
                    </button>
                  );
                })}
              </div>

              {theme === 'editorial' && (
                <button
                  type="button"
                  role="switch"
                  aria-checked={editorialSepia}
                  onClick={onToggleSepia}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-2xl border text-xs font-semibold active:scale-[0.985] transition-all cursor-pointer ${
                    editorialSepia
                      ? 'bg-[#F3EAD6] text-[#1D1914] border-rv-accent'
                      : 'bg-rv-surface border-rv-border text-rv-text hover:bg-rv-hover'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <SunMedium className="w-4 h-4 text-rv-accent" aria-hidden="true" />
                    {t('themeSepia')}
                  </span>
                  <span className="text-[11px] opacity-80">
                    {editorialSepia ? t('themeActive') : t('themeOff')}
                  </span>
                </button>
              )}

              {/* Quick Built-in Harmonic Palettes */}
              <div className="pt-2.5 border-t border-rv-border space-y-2">
                <div className="flex items-baseline justify-between gap-2 px-0.5">
                  <span className="text-[11px] font-semibold text-rv-text">Paletas harmônicas</span>
                  <span className="text-[11px] text-rv-muted truncate">
                    {effectiveCustomHex ? 'Personalizada' : activeBuiltIn?.label ?? 'Padrão'}
                  </span>
                </div>
                <div
                  className="grid grid-cols-6 gap-1.5"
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
                        data-testid={`popover-palette-${palette.id}`}
                        title={`${palette.label} · ${palette.mood}`}
                        onClick={() => handleSelectBuiltInPalette(palette.id)}
                        className={`h-10 rounded-xl border flex flex-col items-center justify-center gap-1 active:scale-95 transition-all cursor-pointer ${
                          selected
                            ? 'border-rv-accent bg-rv-accent-soft/60 ring-1 ring-rv-accent/35'
                            : 'border-rv-border bg-rv-surface hover:bg-rv-hover'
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

              <AccentColorPickerSection
                theme={theme}
                editorialSepia={editorialSepia}
                compact
                onLockedAction={() => setThemePopoverOpen(false)}
              />
            </div>,
            document.body
          )}
          </div>
        </div>
      </aside>

      {/* Mobile: Floating Action Button (+) cleanly positioned above bottom bar / mini-player / install card */}
      {activeTab !== 'library' && (
        <button
          type="button"
          onClick={onTriggerImport}
          disabled={importing}
          aria-label={t('navAddPdf')}
          data-testid="mobile-import-fab"
          className={`md:hidden fixed right-[calc(1rem+env(safe-area-inset-right))] z-40 w-14 h-14 rounded-2xl rv-brand-cta flex items-center justify-center active:scale-95 transition-[bottom,transform] duration-200 cursor-pointer disabled:opacity-60 select-none ${
            hasMiniPlayer
              ? 'bottom-[calc(10.5rem+env(safe-area-inset-bottom))]'
              : hasInstallBanner
                ? 'bottom-[calc(15.25rem+env(safe-area-inset-bottom))]'
                : 'bottom-[calc(5.25rem+env(safe-area-inset-bottom))]'
          }`}
        >
          <Plus className="w-6 h-6 stroke-[2.5]" aria-hidden="true" />
        </button>
      )}

      {/* Mobile: Bottom Navigation Bar in Flex Flow (shrink-0, never covers scrollable books) */}
      <nav
        aria-label={t('navShelf')}
        data-testid="mobile-bottom-nav"
        className="md:hidden shrink-0 z-40 w-full bg-rv-elevated/95 backdrop-blur-xl border-t border-rv-border pb-safe-bar px-safe select-none"
      >
        <div className="grid grid-cols-4 h-16 max-w-md mx-auto px-1">
          {mobileNavItems.map(({ id, label, Icon }) => {
            const isActive = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelectTab(id)}
                aria-current={isActive ? 'page' : undefined}
                data-testid={`mobile-nav-${id}`}
                className="flex flex-col items-center justify-center gap-1 min-h-[44px] active:scale-95 transition-transform cursor-pointer"
              >
                <span
                  className={`w-14 h-7 rounded-full flex items-center justify-center transition-colors ${
                    isActive ? 'bg-rv-accent-soft text-rv-accent' : 'text-rv-muted'
                  }`}
                >
                  <Icon
                    className={`w-5 h-5 ${isActive ? 'stroke-[2.3]' : 'stroke-[1.9]'}`}
                    aria-hidden="true"
                  />
                </span>
                <span
                  className={`text-[11px] font-semibold tracking-tight leading-none ${
                    isActive ? 'text-rv-text' : 'text-rv-muted'
                  }`}
                >
                  {label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}
