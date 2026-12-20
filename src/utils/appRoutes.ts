/**
 * RobVox — Lightweight SPA Route Helpers
 * Ensures legal/public routes (/privacidade, /politica-de-privacidade) render directly
 * before falling back to the main application shell.
 */

import { globalBackNavigation } from './backNavigation';

export const PRIVACY_POLICY_ROUTE = '/privacidade';
export const PRIVACY_POLICY_ALT_ROUTE = '/politica-de-privacidade';
export const PRIVACY_POLICY_STATIC_PATH = '/privacidade.html';

export const PRIVACY_POLICY_PATHS = [
  PRIVACY_POLICY_ROUTE,
  PRIVACY_POLICY_ALT_ROUTE,
  PRIVACY_POLICY_STATIC_PATH,
] as const;

/**
 * Normalizes a URL pathname by trimming whitespace, stripping query/hash fragments,
 * collapsing trailing slashes, and converting to lowercase.
 */
export function normalizeRoutePath(rawPathname: string): string {
  const withoutOrigin = rawPathname.trim().split(/[?#]/)[0] || '/';
  const collapsed = withoutOrigin.replace(/\/+$/, '');
  return (collapsed || '/').toLowerCase();
}

/**
 * Returns true when the given pathname matches any supported Privacy Policy route.
 */
export function isPrivacyPolicyPath(pathname: string): boolean {
  const normalized = normalizeRoutePath(pathname);
  return (PRIVACY_POLICY_PATHS as readonly string[]).includes(normalized);
}

/**
 * Navigates cleanly within the SPA using History API and notifies root route listeners.
 * Works across Vite dev, Vercel production, and Capacitor WebView without full reloads.
 */
export function navigateToAppRoute(targetPath: string): void {
  if (typeof window === 'undefined') return;
  const normalizedTarget = targetPath.startsWith('/') ? targetPath : `/${targetPath}`;
  if (window.location.pathname !== normalizedTarget) {
    if (globalBackNavigation.hasOrphanedLayerState()) {
      window.history.replaceState({}, '', normalizedTarget);
    } else {
      window.history.pushState({}, '', normalizedTarget);
    }
  }
  window.dispatchEvent(new PopStateEvent('popstate'));
  window.scrollTo({ top: 0, behavior: 'auto' });
}

/**
 * Click handler helper for `<a href="/privacidade">` elements:
 * intercepts normal primary clicks for instant SPA navigation while preserving
 * Ctrl/Cmd/Shift/Alt/middle-click "open in new tab" native browser behavior.
 */
export function handleSpaLinkClick(
  event: {
    button?: number;
    metaKey?: boolean;
    ctrlKey?: boolean;
    shiftKey?: boolean;
    altKey?: boolean;
    defaultPrevented?: boolean;
    preventDefault: () => void;
  },
  targetPath: string,
  onBeforeNavigate?: () => void
): void {
  if (
    event.defaultPrevented ||
    (typeof event.button === 'number' && event.button !== 0) ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  ) {
    return;
  }
  event.preventDefault();
  onBeforeNavigate?.();
  navigateToAppRoute(targetPath);
}
