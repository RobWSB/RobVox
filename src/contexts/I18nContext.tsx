/**
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 */

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  detectDeviceUiLanguage,
  formatI18nTemplate,
  getDictionary,
  getHtmlLangForUiLanguage,
  resolveEffectiveUiLanguage,
  type AppLanguagePreference,
  type SupportedUiLanguage,
  type TranslationDictionary,
} from '../utils/i18n';

interface I18nContextValue {
  languagePreference: AppLanguagePreference;
  detectedLanguage: SupportedUiLanguage;
  language: SupportedUiLanguage;
  dict: TranslationDictionary;
  t: (key: keyof TranslationDictionary, params?: Record<string, string | number>) => string;
  setLanguagePreference: (next: AppLanguagePreference) => void;
  refreshDeviceLanguage: () => SupportedUiLanguage;
}

const I18nContext = createContext<I18nContextValue | null>(null);

function readCurrentNavigatorLanguage(): SupportedUiLanguage {
  if (typeof navigator === 'undefined') return 'en';
  return detectDeviceUiLanguage(navigator.languages, navigator.language);
}

export const I18nProvider: React.FC<{
  languagePreference: AppLanguagePreference;
  onChangeLanguagePreference: (next: AppLanguagePreference) => void;
  onDetectedLanguageChange?: (detected: SupportedUiLanguage) => void;
  children: React.ReactNode;
}> = ({
  languagePreference,
  onChangeLanguagePreference,
  onDetectedLanguageChange,
  children,
}) => {
  const [detectedLanguage, setDetectedLanguage] = useState<SupportedUiLanguage>(() =>
    readCurrentNavigatorLanguage()
  );

  const refreshDeviceLanguage = useCallback((): SupportedUiLanguage => {
    const nextDetected = readCurrentNavigatorLanguage();
    setDetectedLanguage(nextDetected);
    onDetectedLanguageChange?.(nextDetected);
    return nextDetected;
  }, [onDetectedLanguageChange]);

  useEffect(() => {
    onDetectedLanguageChange?.(detectedLanguage);
  }, [detectedLanguage, onDetectedLanguageChange]);

  useEffect(() => {
    const handleLanguageChange = () => {
      refreshDeviceLanguage();
    };
    window.addEventListener('languagechange', handleLanguageChange);
    return () => window.removeEventListener('languagechange', handleLanguageChange);
  }, [refreshDeviceLanguage]);

  const language = useMemo(
    () => resolveEffectiveUiLanguage(languagePreference, detectedLanguage),
    [languagePreference, detectedLanguage]
  );

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = getHtmlLangForUiLanguage(language);
    }
  }, [language]);

  const dict = useMemo(() => getDictionary(language), [language]);

  const t = useCallback(
    (key: keyof TranslationDictionary, params?: Record<string, string | number>) => {
      const value = dict[key] ?? getDictionary('en')[key] ?? String(key);
      return params ? formatI18nTemplate(value, params) : value;
    },
    [dict]
  );

  const value = useMemo<I18nContextValue>(
    () => ({
      languagePreference,
      detectedLanguage,
      language,
      dict,
      t,
      setLanguagePreference: onChangeLanguagePreference,
      refreshDeviceLanguage,
    }),
    [
      languagePreference,
      detectedLanguage,
      language,
      dict,
      t,
      onChangeLanguagePreference,
      refreshDeviceLanguage,
    ]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
};

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error('useI18n must be used within an I18nProvider');
  }
  return ctx;
}
