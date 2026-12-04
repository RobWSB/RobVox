/**
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 *
 * Pre-implanted Support Reporting Configuration.
 * Remains in safe local preview mode until backend support endpoint is provisioned.
 */

export const SUPPORT_CONFIG = {
  /** Toggle to `true` once backend support endpoint is connected */
  supportSubmissionEnabled: false,
  /** Future HTTPS POST endpoint for receiving user bug reports */
  supportEndpointUrl: '',
  /** Automatically captures the active RobVox screen into temporary RAM on opening */
  autoCaptureScreenshot: true,
  /** Maximum JPEG width for the in-memory screenshot capture */
  maxScreenshotWidth: 1080,
  /** JPEG compression quality (0..1) */
  screenshotQuality: 0.72,
} as const;
