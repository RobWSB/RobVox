import { InstallAppPrompt, type InstallAppPromptProps } from './InstallAppPrompt';

/**
 * Backward-compatible wrapper delegating to `InstallAppPrompt` so Play Store,
 * TWA, Capacitor, and standalone PWA rules are enforced uniformly everywhere.
 */
export function InstallBanner(props: InstallAppPromptProps) {
  return <InstallAppPrompt {...props} />;
}
