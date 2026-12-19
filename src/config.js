/**
 * RobVox — Configuração Central da Aplicação
 * Desenvolvedor: RWSB Ecossistema de Soluções Inteligentes
 */

export const APP_VERSION = 'v6.0';
export const APP_VERSION_NUMBER = '6.0';
export const PRIVACY_POLICY_URL = 'https://robvox.vercel.app/privacidade';

export const IS_ANDROID_APP = Boolean(
  typeof window !== 'undefined' && window.Capacitor?.isNativePlatform?.()
);

/**
 * Verifica se o aplicativo está rodando no container nativo Android (Capacitor / Google Play).
 */
export function isAndroidNativeApp() {
  return (
    IS_ANDROID_APP ||
    Boolean(typeof window !== 'undefined' && window.Capacitor?.isNativePlatform?.())
  );
}
