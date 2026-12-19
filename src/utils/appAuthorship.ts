/*
 * RobVox — Aplicativo de Leitura e Narração
 * Desenvolvedor e Proprietário: RWSB Ecossistema de Soluções Inteligentes
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 RWSB Ecossistema de Soluções Inteligentes. Todos os direitos reservados.
 */

import { APP_VERSION } from '../config.js';
import { logger } from './logger';

export const DEVELOPER_IDENTITY = 'RWSB Ecossistema de Soluções Inteligentes' as const;

export interface AppAuthorshipInfo {
  readonly appName: string;
  readonly author: string;
  readonly programmer: string;
  readonly owner: string;
  readonly ecosystem: string;
  readonly producedAt: string;
  readonly copyright: string;
  readonly authorshipNote: string;
  readonly footerLabel: string;
}

export const APP_AUTHORSHIP: AppAuthorshipInfo = Object.freeze({
  appName: 'RobVox',
  author: DEVELOPER_IDENTITY,
  programmer: DEVELOPER_IDENTITY,
  owner: DEVELOPER_IDENTITY,
  ecosystem: DEVELOPER_IDENTITY,
  producedAt: 'Dezembro de 2026',
  copyright: `© 2026 ${DEVELOPER_IDENTITY}. Todos os direitos reservados.`,
  authorshipNote: `Aplicativo idealizado, desenvolvido e mantido por ${DEVELOPER_IDENTITY}. © 2026 Todos os direitos reservados.`,
  footerLabel: `RobVox ${APP_VERSION} • ${DEVELOPER_IDENTITY} • © 2026`,
});

let signatureLogged = false;

/**
 * Emits a clean, non-intrusive authorship and ownership signature in the developer console
 * once during development startup (no-op in production).
 */
export function logAppAuthorshipSignature(): void {
  if (signatureLogged) return;
  signatureLogged = true;
  logger.info(
    `%c ${APP_AUTHORSHIP.appName} ${APP_VERSION} %c ${APP_AUTHORSHIP.ecosystem} · ${APP_AUTHORSHIP.producedAt} · ${APP_AUTHORSHIP.copyright}`,
    'background: linear-gradient(135deg, #0F766E, #38BDF8); color: #08121E; font-weight: 700; padding: 2px 8px; border-radius: 6px;',
    'color: #38BDF8; font-weight: 600;'
  );
}
