/*
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 */

export interface AppAuthorshipInfo {
  readonly appName: string;
  readonly author: string;
  readonly programmer: string;
  readonly owner: string;
  readonly producedAt: string;
  readonly copyright: string;
  readonly authorshipNote: string;
  readonly footerLabel: string;
}

export const APP_AUTHORSHIP: AppAuthorshipInfo = Object.freeze({
  appName: 'RobVox',
  author: 'Robert Wagner Santos Barbosa',
  programmer: 'Robert Wagner Santos Barbosa',
  owner: 'Robert Wagner Santos Barbosa',
  producedAt: 'Dezembro de 2026',
  copyright: '© 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.',
  authorshipNote:
    'Aplicativo idealizado, programado e de propriedade exclusiva de Robert Wagner Santos Barbosa. © 2026 Todos os direitos reservados.',
  footerLabel: 'RobVox • Desenvolvido por Robert Wagner Santos Barbosa • © 2026',
});

let signatureLogged = false;

/**
 * Emits a clean, non-intrusive authorship and ownership signature in the developer console
 * once during application startup.
 */
export function logAppAuthorshipSignature(): void {
  if (signatureLogged || typeof console === 'undefined') return;
  signatureLogged = true;
  console.info(
    `%c ${APP_AUTHORSHIP.appName} %c ${APP_AUTHORSHIP.programmer} · ${APP_AUTHORSHIP.producedAt} · ${APP_AUTHORSHIP.copyright}`,
    'background: linear-gradient(135deg, #0F766E, #38BDF8); color: #08121E; font-weight: 700; padding: 2px 8px; border-radius: 6px;',
    'color: #38BDF8; font-weight: 600;'
  );
}
