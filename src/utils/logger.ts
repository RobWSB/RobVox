/**
 * RobVox — Dev-Only Logger & Sensitive Error Redactor
 * Guarantees zero debug/info console output in production builds (`!import.meta.env.DEV`)
 * and strips tokens, JWTs, auth headers, or credentials from any surfaced error string.
 */

function isDevRuntime(): boolean {
  try {
    return Boolean(typeof import.meta !== 'undefined' && import.meta.env?.DEV);
  } catch {
    return false;
  }
}

export function redactSensitiveErrorMessage(
  rawError: unknown,
  fallback = 'Ocorreu um erro inesperado.'
): string {
  const raw =
    rawError instanceof Error
      ? rawError.message
      : typeof rawError === 'string'
        ? rawError
        : typeof rawError === 'object' && rawError !== null && 'message' in rawError
          ? String((rawError as { message?: unknown }).message ?? '')
          : '';

  const cleaned = raw
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [redacted]')
    .replace(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{6,}/g, '[redacted-jwt]')
    .replace(/\b(?:sb_secret_|APP_USR-|TEST-|sk_live_|sk_test_)[A-Za-z0-9._-]+/gi, '[redacted-key]')
    .replace(/(?:apikey|api_key|access_token|refresh_token|password|secret)\s*[:=]\s*[^\s&;,]+/gi, '[redacted]')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);

  return cleaned || fallback;
}

export const logger = {
  dev(...args: unknown[]): void {
    if (isDevRuntime() && typeof console !== 'undefined') {
      console.debug(...args);
    }
  },
  info(...args: unknown[]): void {
    if (isDevRuntime() && typeof console !== 'undefined') {
      console.info(...args);
    }
  },
  warn(...args: unknown[]): void {
    if (isDevRuntime() && typeof console !== 'undefined') {
      console.warn(...args);
    }
  },
};
