/**
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '../contexts/I18nContext';
import { getTimeOfDayGreeting } from '../utils/i18n';

interface SplashScreenProps {
  onFinish: () => void;
  userFirstName?: string | null;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({ onFinish, userFirstName }) => {
  const { language, t } = useI18n();
  const [fadingOut, setFadingOut] = useState(false);
  const finishedRef = useRef(false);

  const greetingBundle = useMemo(() => {
    const hour = new Date().getHours();
    return getTimeOfDayGreeting(language, hour);
  }, [language]);

  const personalizedGreeting = useMemo(() => {
    const cleanFirst = (userFirstName ?? '').trim();
    if (!cleanFirst) return greetingBundle.greeting;
    return `${greetingBundle.greeting}, ${cleanFirst}`;
  }, [greetingBundle.greeting, userFirstName]);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const fadeDelay = prefersReduced ? 700 : 1850;
    const endDelay = prefersReduced ? 950 : 2250;

    const fadeTimer = window.setTimeout(() => {
      setFadingOut(true);
    }, fadeDelay);

    const endTimer = window.setTimeout(() => {
      if (!finishedRef.current) {
        finishedRef.current = true;
        onFinish();
      }
    }, endDelay);

    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(endTimer);
    };
  }, [onFinish]);

  const handleSkip = () => {
    if (finishedRef.current) return;
    setFadingOut(true);
    window.setTimeout(() => {
      if (!finishedRef.current) {
        finishedRef.current = true;
        onFinish();
      }
    }, 180);
  };

  return (
    <div
      data-testid="splash-screen"
      role="status"
      aria-live="polite"
      onClick={handleSkip}
      className={`fixed inset-0 z-[100] h-[100dvh] flex flex-col items-center justify-center bg-[#0E1117] px-6 pt-safe pb-safe px-safe select-none cursor-pointer transition-opacity duration-400 ${
        fadingOut ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      <div className="relative flex flex-col items-center text-center">
        {/* Subtle teal/cyan radial halo */}
        <div
          aria-hidden="true"
          className="rv-splash-halo pointer-events-none absolute -top-12 h-56 w-56 rounded-full blur-2xl"
        />

        {/* Official RobVox brand emblem inside a rounded #020202 square badge */}
        <div className="rv-splash-logo relative z-10 flex flex-col items-center">
          <div
            data-testid="splash-logo-frame"
            className="w-[120px] h-[120px] rounded-[28px] bg-[#020202] border border-white/10 p-[15px] flex items-center justify-center shadow-[0_14px_34px_rgba(0,0,0,0.55),0_0_26px_rgba(56,189,248,0.14)]"
          >
            <img
              src="./logo-robvox.png"
              alt="RobVox"
              draggable={false}
              data-testid="splash-logo-img"
              className="w-full h-full object-contain select-none mix-blend-lighten"
            />
          </div>
          <span className="mt-4 text-sm font-semibold tracking-[0.22em] uppercase text-[#94A3B8]">
            RobVox
          </span>
        </div>

        {/* Sequential two-line greeting */}
        <div className="relative z-10 mt-6 flex flex-col items-center gap-1.5">
          <h1
            data-testid="splash-welcome"
            className="rv-splash-welcome text-2xl sm:text-[1.75rem] font-semibold tracking-[-0.02em] text-[#F8FAFC]"
          >
            {greetingBundle.welcome}
          </h1>
          <p
            data-testid="splash-greeting"
            className="rv-splash-greeting text-xl sm:text-2xl font-bold tracking-[-0.015em]"
          >
            {personalizedGreeting}
          </p>
        </div>
      </div>

      <span className="absolute bottom-[max(1.25rem,env(safe-area-inset-bottom))] text-[11px] font-medium tracking-wide text-[#64748B]">
        {t('splashSkipHint')}
      </span>
    </div>
  );
};
