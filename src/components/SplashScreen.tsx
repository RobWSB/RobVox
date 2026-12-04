/**
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '../contexts/I18nContext';
import { getTimeOfDayGreeting } from '../utils/i18n';
import { RobVoxLogo } from './RobVoxLogo';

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
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center bg-[#0E1117] px-6 select-none cursor-pointer transition-opacity duration-400 ${
        fadingOut ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      <div className="relative flex flex-col items-center text-center">
        {/* Subtle teal/cyan radial halo */}
        <div
          aria-hidden="true"
          className="rv-splash-halo pointer-events-none absolute -top-12 h-56 w-56 rounded-full blur-2xl"
        />

        {/* Official RobVox emblem with subtle scale-in & soundwave pulse */}
        <div className="rv-splash-logo relative z-10 flex flex-col items-center">
          <RobVoxLogo
            size={96}
            variant="badge"
            animateWaves
            className="shadow-[0_18px_48px_-14px_rgba(56,189,248,0.35)]"
          />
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

      <span className="absolute bottom-8 text-[11px] font-medium tracking-wide text-[#64748B]">
        {t('splashSkipHint')}
      </span>
    </div>
  );
};
