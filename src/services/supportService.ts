/**
 * RobVox — Aplicativo de Leitura e Narração
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa
 * Produzido em: Dezembro de 2026
 * Copyright (c) 2026 Robert Wagner Santos Barbosa. Todos os direitos reservados.
 *
 * Support Service:
 * - Lazy RAM-only screenshot capture (NEVER saved to disk, gallery, or vault)
 * - Strictly sanitized technical diagnostics (NEVER includes PDFs, text, notes, or passwords)
 * - Future POST submission bridge controlled by `SUPPORT_CONFIG`
 */

import { PLAN_CONFIG, type CommercialPlanId } from '../config/planConfig';
import { APP_VERSION } from '../config.js';
import type { DistributionChannel } from '../config/distributionConfig';
import { SUPPORT_CONFIG } from '../config/supportConfig';
import type { TechnicalDeviceProfile } from './deviceIdentity';
import type { AppBundleEdition } from '../utils/appEdition';
import type { SupportedUiLanguage } from '../utils/i18n';

export type SupportIssueCategory =
  | 'audio-narration'
  | 'voice-download'
  | 'reading-pdf'
  | 'translation'
  | 'camera'
  | 'other';

export type DiagnosticPlanTier = CommercialPlanId | 'beta';

export interface SanitizedUserIdentity {
  name: string;
  email: string;
}

export interface SanitizedAppDiagnostics {
  appVersion: string;
  serialNumber: string;
  activePlan: DiagnosticPlanTier;
  betaExpiresAtIso: string | null;
  distributionChannel: DistributionChannel;
  appBundleEdition: AppBundleEdition;
  uiLanguage: SupportedUiLanguage;
  isOnline: boolean;
  activeVoiceEngine: string;
  currentScreen: string;
  viewport: string;
  deviceProfile: TechnicalDeviceProfile | null;
  userIdentity: SanitizedUserIdentity | null;
  userAgentSummary: string;
  capturedAtIso: string;
  recentErrors: string[];
}

export interface SupportReportPayload {
  category: SupportIssueCategory;
  description: string;
  returnEmail?: string;
  includeScreenshot: boolean;
  screenshotDataUrl: string | null;
  diagnostics: SanitizedAppDiagnostics;
}

export interface SupportSubmissionResult {
  status: 'sent' | 'preview-locked' | 'error';
  message: string;
}

const MAX_RECENT_ERRORS = 15;
const recentErrorBuffer: string[] = [];
let errorCaptureInstalled = false;

function sanitizeErrorLine(raw: string): string {
  return raw
    .replace(/data:[^,\s]+,[^\s]+/gi, '[redacted-data-uri]')
    .replace(/https?:\/\/[^\s]*token=[^\s&]+/gi, '[redacted-url]')
    .slice(0, 220)
    .trim();
}

export function recordSanitizedAppError(message: string): void {
  const clean = sanitizeErrorLine(message);
  if (!clean) return;
  const entry = `${new Date().toISOString().slice(11, 19)} ${clean}`;
  recentErrorBuffer.push(entry);
  if (recentErrorBuffer.length > MAX_RECENT_ERRORS) {
    recentErrorBuffer.shift();
  }
}

export function installAppErrorCapture(): void {
  if (errorCaptureInstalled || typeof window === 'undefined') return;
  errorCaptureInstalled = true;

  window.addEventListener('error', (event) => {
    if (event.message) {
      recordSanitizedAppError(`Error: ${event.message}`);
    }
  });

  window.addEventListener('unhandledrejection', (event) => {
    const reason =
      event.reason instanceof Error
        ? event.reason.message
        : typeof event.reason === 'string'
          ? event.reason
          : 'Unhandled promise rejection';
    recordSanitizedAppError(`Rejection: ${reason}`);
  });
}

export function collectSafeDiagnostics(input: {
  serialNumber: string;
  activePlan: DiagnosticPlanTier;
  betaExpiresAtIso?: string | null;
  distributionChannel: DistributionChannel;
  appBundleEdition: AppBundleEdition;
  uiLanguage: SupportedUiLanguage;
  activeVoiceEngine: string;
  currentScreen: string;
  deviceProfile?: TechnicalDeviceProfile | null;
  userIdentity?: SanitizedUserIdentity | null;
}): SanitizedAppDiagnostics {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : 'unknown';
  const viewport =
    typeof window !== 'undefined' ? `${window.innerWidth}x${window.innerHeight}` : '0x0';

  return {
    appVersion: PLAN_CONFIG.appVersion,
    serialNumber: input.serialNumber,
    activePlan: input.activePlan,
    betaExpiresAtIso: input.betaExpiresAtIso ?? null,
    distributionChannel: input.distributionChannel,
    appBundleEdition: input.appBundleEdition,
    uiLanguage: input.uiLanguage,
    isOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
    activeVoiceEngine: input.activeVoiceEngine,
    currentScreen: input.currentScreen,
    viewport,
    deviceProfile: input.deviceProfile ?? null,
    userIdentity: input.userIdentity ?? null,
    userAgentSummary: ua.slice(0, 140),
    capturedAtIso: new Date().toISOString(),
    recentErrors: [...recentErrorBuffer],
  };
}

/**
 * Lazily captures a sanitized visual snapshot of the current RobVox viewport into RAM only
 * (returns a compressed JPEG data URL resized to <= 1080px).
 * Zero external CDN dependencies, zero initial bundle cost, never persists to disk.
 */
export async function captureAppScreenshot(): Promise<string | null> {
  if (!SUPPORT_CONFIG.autoCaptureScreenshot || typeof document === 'undefined' || typeof window === 'undefined') {
    return null;
  }

  try {
    const vw = Math.max(320, window.innerWidth);
    const vh = Math.max(480, window.innerHeight);
    const scale = Math.min(1, SUPPORT_CONFIG.maxScreenshotWidth / vw);
    const outW = Math.round(vw * scale);
    const outH = Math.round(vh * scale);

    const canvas = document.createElement('canvas');
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.scale(scale, scale);

    // Base background from active document theme
    const bodyBg = getComputedStyle(document.body).backgroundColor || '#0E1117';
    ctx.fillStyle = bodyBg === 'rgba(0, 0, 0, 0)' ? '#0E1117' : bodyBg;
    ctx.fillRect(0, 0, vw, vh);

    // Draw any visible <canvas> elements (e.g. rendered PDF page or logo canvas)
    const canvases = Array.from(document.querySelectorAll('canvas'));
    for (const srcCanvas of canvases) {
      const rect = srcCanvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0 || rect.bottom < 0 || rect.top > vh) continue;
      try {
        ctx.drawImage(srcCanvas, rect.left, rect.top, rect.width, rect.height);
      } catch {
        // Ignore tainted canvases safely
      }
    }

    // Draw visible primary UI surfaces, cards, headers, and headings for accurate visual context
    const nodes = Array.from(
      document.querySelectorAll('header, nav, section, article, button, h1, h2, h3, p')
    ).slice(0, 140);

    for (const node of nodes) {
      const el = node as HTMLElement;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 2 || rect.height <= 2 || rect.bottom < 0 || rect.top > vh) continue;
      const style = getComputedStyle(el);
      if (style.visibility === 'hidden' || style.display === 'none' || Number(style.opacity) === 0) {
        continue;
      }

      const bg = style.backgroundColor;
      if (bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') {
        ctx.fillStyle = bg;
        const radius = Math.min(16, parseFloat(style.borderRadius) || 0);
        ctx.beginPath();
        ctx.roundRect(rect.left, rect.top, rect.width, rect.height, radius);
        ctx.fill();
      }

      const borderColor = style.borderTopColor;
      const borderWidth = parseFloat(style.borderTopWidth) || 0;
      if (borderWidth > 0 && borderColor && borderColor !== 'rgba(0, 0, 0, 0)') {
        ctx.strokeStyle = borderColor;
        ctx.lineWidth = Math.min(2, borderWidth);
        const radius = Math.min(16, parseFloat(style.borderRadius) || 0);
        ctx.beginPath();
        ctx.roundRect(rect.left, rect.top, rect.width, rect.height, radius);
        ctx.stroke();
      }

      if (el.tagName === 'H1' || el.tagName === 'H2' || el.tagName === 'H3' || el.tagName === 'BUTTON') {
        const label = (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 48);
        if (label) {
          ctx.fillStyle = style.color || '#F8FAFC';
          const fontSize = Math.max(10, Math.min(20, parseFloat(style.fontSize) || 13));
          ctx.font = `${style.fontWeight || '600'} ${fontSize}px Inter, system-ui, sans-serif`;
          ctx.textBaseline = 'middle';
          ctx.fillText(label, rect.left + 10, rect.top + rect.height / 2, Math.max(20, rect.width - 20));
        }
      }
    }

    // Discreet RobVox diagnostic stamp at bottom-right of RAM preview
    ctx.fillStyle = 'rgba(14, 17, 23, 0.78)';
    ctx.fillRect(vw - 178, vh - 30, 170, 22);
    ctx.fillStyle = '#38BDF8';
    ctx.font = '600 11px Inter, system-ui, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText(`RobVox ${APP_VERSION} • Diagnóstico`, vw - 170, vh - 19);

    return canvas.toDataURL('image/jpeg', SUPPORT_CONFIG.screenshotQuality);
  } catch {
    return null;
  }
}

export async function submitSupportReport(
  payload: SupportReportPayload
): Promise<SupportSubmissionResult> {
  if (!SUPPORT_CONFIG.supportSubmissionEnabled || !SUPPORT_CONFIG.supportEndpointUrl) {
    return {
      status: 'preview-locked',
      message: 'Canal de suporte automático em preparação.',
    };
  }

  try {
    const response = await fetch(SUPPORT_CONFIG.supportEndpointUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        category: payload.category,
        description: payload.description.trim(),
        returnEmail: payload.returnEmail?.trim() || null,
        screenshotDataUrl: payload.includeScreenshot ? payload.screenshotDataUrl : null,
        diagnostics: payload.diagnostics,
      }),
    });

    if (!response.ok) {
      return {
        status: 'error',
        message: `Não foi possível enviar o relato agora (HTTP ${response.status}).`,
      };
    }

    return {
      status: 'sent',
      message: 'Relato enviado com sucesso para a equipe RobVox.',
    };
  } catch {
    return {
      status: 'error',
      message: 'Falha de conexão ao enviar o relato. Tente novamente quando estiver conectado.',
    };
  }
}
