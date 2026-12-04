/**
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 */

import type { SupportedUiLanguage } from './i18n';
import { getHtmlLangForUiLanguage } from './i18n';

export const CONSENT_POLICY_VERSION = '1.0';

export interface AppConsentRecord {
  accepted: boolean;
  policyVersion: string;
  acceptedAt: string; // ISO timestamp
  persistentStorageGranted: boolean;
}

export function isConsentValid(record: AppConsentRecord | null | undefined): boolean {
  return Boolean(
    record &&
      record.accepted === true &&
      record.policyVersion === CONSENT_POLICY_VERSION &&
      typeof record.acceptedAt === 'string' &&
      record.acceptedAt.length > 0
  );
}

export function buildConsentRecord(
  persistentStorageGranted: boolean,
  now: Date = new Date()
): AppConsentRecord {
  return {
    accepted: true,
    policyVersion: CONSENT_POLICY_VERSION,
    acceptedAt: now.toISOString(),
    persistentStorageGranted: Boolean(persistentStorageGranted),
  };
}

export function formatConsentDate(isoTimestamp: string, lang: SupportedUiLanguage): string {
  try {
    const parsed = new Date(isoTimestamp);
    if (Number.isNaN(parsed.getTime())) return isoTimestamp;
    return parsed.toLocaleDateString(getHtmlLangForUiLanguage(lang), {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });
  } catch {
    return isoTimestamp;
  }
}
