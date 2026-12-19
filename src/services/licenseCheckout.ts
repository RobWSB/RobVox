/**
 * RobVox — Aplicativo de Leitura e Narração
 * Desenvolvedor: RWSB Ecossistema de Soluções Inteligentes
 *
 * Unified license purchase abstraction supporting:
 * - Web/PWA channel: Mercado Pago checkout redirect preserving `external_reference` (`<user_id>:basic` | `<user_id>:plus`)
 * - Play Store channel: Clean Google Play Billing bridge stub (zero Mercado Pago URLs or references)
 */

import { getPlatformChannel, type PlatformChannel } from '../config/platform';

export type PurchaseTier = 'basic' | 'plus' | 'upgrade_plus';

export type PurchaseProvider = 'mercado_pago' | 'google_play_billing';

export interface PlayBillingPurchaseRequest {
  productId: string;
  tier: PurchaseTier;
  userId: string | null;
}

export interface PlayBillingPurchaseResponse {
  ok: boolean;
  cancelled?: boolean;
  purchaseToken?: string;
  message?: string;
}

/**
 * Native bridge interface to be connected in Android Studio via Capacitor / Google Play Billing Library.
 */
export interface GooglePlayBillingBridge {
  purchaseLicense: (request: PlayBillingPurchaseRequest) => Promise<PlayBillingPurchaseResponse>;
  restorePurchases?: () => Promise<{ ok: boolean; message?: string }>;
}

export const GOOGLE_PLAY_PRODUCT_IDS: Record<PurchaseTier, string> = Object.freeze({
  basic: 'robvox_license_basic',
  plus: 'robvox_license_plus',
  upgrade_plus: 'robvox_upgrade_basic_to_plus',
});

export interface WebCheckoutUrlConfig {
  basic?: string;
  plus?: string;
  upgrade_plus?: string;
}

export interface StartLicensePurchaseOptions {
  userId?: string | null;
  channel?: PlatformChannel;
  webCheckoutUrls?: WebCheckoutUrlConfig;
  playBillingBridge?: GooglePlayBillingBridge | null;
  onNavigate?: (url: string) => void;
}

export interface LicensePurchaseResult {
  ok: boolean;
  channel: PlatformChannel;
  provider: PurchaseProvider;
  status:
    | 'redirected'
    | 'auth_required'
    | 'checkout_unconfigured'
    | 'play_billing_completed'
    | 'play_billing_cancelled'
    | 'play_billing_pending'
    | 'play_billing_error';
  message: string;
  /** Populated ONLY on `'web'` channel after strict HTTPS validation */
  checkoutUrl?: string;
  /** Populated ONLY on `'web'` channel (`<user_id>:basic` or `<user_id>:plus`) */
  externalReference?: string;
  /** Populated ONLY on `'play_store'` channel */
  productId?: string;
}

function readEnvCheckoutUrls(): WebCheckoutUrlConfig {
  try {
    const env = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env;
    return {
      basic: env?.VITE_MP_CHECKOUT_BASIC_URL,
      plus: env?.VITE_MP_CHECKOUT_PLUS_URL,
      upgrade_plus: env?.VITE_MP_CHECKOUT_UPGRADE_URL || env?.VITE_MP_CHECKOUT_PLUS_URL,
    };
  } catch {
    return {};
  }
}

function readWindowPlayBillingBridge(): GooglePlayBillingBridge | null {
  if (typeof window === 'undefined') return null;
  const candidate = (window as Window & { RobVoxPlayBilling?: GooglePlayBillingBridge })
    .RobVoxPlayBilling;
  if (candidate && typeof candidate.purchaseLicense === 'function') {
    return candidate;
  }
  return null;
}

/**
 * Builds the canonical Mercado Pago `external_reference` (`<user_id>:basic` or `<user_id>:plus`)
 * expected by the existing Supabase webhook / `user_licenses` synchronization flow.
 */
export function buildExternalReference(userId: string, tier: PurchaseTier): string {
  const cleanUserId = userId.trim();
  const targetLicenseTier = tier === 'basic' ? 'basic' : 'plus';
  return `${cleanUserId}:${targetLicenseTier}`;
}

const ALLOWED_MERCADO_PAGO_HOSTS = new Set([
  'mpago.la',
  'mercadopago.com',
  'mercadopago.com.br',
  'mercadopago.com.ar',
  'mercadopago.com.mx',
  'mercadopago.com.cl',
  'mercadopago.com.co',
  'mercadopago.com.pe',
  'mercadopago.com.uy',
]);

function isAllowedMercadoPagoHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (ALLOWED_MERCADO_PAGO_HOSTS.has(lower)) return true;
  for (const allowed of ALLOWED_MERCADO_PAGO_HOSTS) {
    if (allowed !== 'mpago.la' && lower.endsWith(`.${allowed}`)) {
      return true;
    }
  }
  return false;
}

/**
 * Strictly validates that a configured checkout URL uses `https:` on an official
 * Mercado Pago domain and attaches ONLY `external_reference=<user_id>:<basic|plus>`
 * (never client-controlled prices or amounts).
 */
export function buildSafeWebCheckoutUrl(
  rawBaseUrl: string | undefined,
  userId: string,
  tier: PurchaseTier
): string | null {
  if (!rawBaseUrl || !rawBaseUrl.trim()) return null;
  try {
    const parsed = new URL(rawBaseUrl.trim());
    if (
      parsed.protocol !== 'https:' ||
      parsed.username ||
      parsed.password ||
      !isAllowedMercadoPagoHostname(parsed.hostname)
    ) {
      return null;
    }
    parsed.searchParams.set('external_reference', buildExternalReference(userId, tier));
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Centralized license purchase entry point for Basic, Plus, and Upgrade Basic -> Plus.
 * - `'web'`: redirects to Mercado Pago checkout with `external_reference` (`<user_id>:basic` | `<user_id>:plus`).
 * - `'play_store'`: routes exclusively to Google Play Billing (never exposes external web payment links).
 */
export async function startLicensePurchase(
  tier: PurchaseTier,
  options?: StartLicensePurchaseOptions
): Promise<LicensePurchaseResult> {
  const channel = options?.channel ?? getPlatformChannel();
  const userId = options?.userId?.trim() || null;

  if (channel === 'play_store') {
    const productId = GOOGLE_PLAY_PRODUCT_IDS[tier];
    const bridge =
      options && 'playBillingBridge' in options
        ? options.playBillingBridge
        : readWindowPlayBillingBridge();

    if (!bridge) {
      return {
        ok: false,
        channel: 'play_store',
        provider: 'google_play_billing',
        status: 'play_billing_pending',
        productId,
        message: 'Compra processada via Google Play.',
      };
    }

    try {
      const response = await bridge.purchaseLicense({ productId, tier, userId });
      if (response.ok) {
        return {
          ok: true,
          channel: 'play_store',
          provider: 'google_play_billing',
          status: 'play_billing_completed',
          productId,
          message: response.message ?? 'Compra concluída via Google Play.',
        };
      }
      if (response.cancelled) {
        return {
          ok: false,
          channel: 'play_store',
          provider: 'google_play_billing',
          status: 'play_billing_cancelled',
          productId,
          message: response.message ?? 'Compra cancelada no Google Play.',
        };
      }
      return {
        ok: false,
        channel: 'play_store',
        provider: 'google_play_billing',
        status: 'play_billing_error',
        productId,
        message:
          response.message ?? 'Não foi possível concluir a compra via Google Play no momento.',
      };
    } catch {
      return {
        ok: false,
        channel: 'play_store',
        provider: 'google_play_billing',
        status: 'play_billing_error',
        productId,
        message: 'Não foi possível iniciar o faturamento via Google Play agora.',
      };
    }
  }

  // Web / PWA channel (Mercado Pago)
  if (!userId) {
    return {
      ok: false,
      channel: 'web',
      provider: 'mercado_pago',
      status: 'auth_required',
      message: 'Entre na sua conta antes de iniciar a compra para vincular sua Licença Perpétua.',
    };
  }

  const externalReference = buildExternalReference(userId, tier);
  const envUrls = readEnvCheckoutUrls();
  const urls: WebCheckoutUrlConfig = {
    basic: options?.webCheckoutUrls?.basic ?? envUrls.basic,
    plus: options?.webCheckoutUrls?.plus ?? envUrls.plus,
    upgrade_plus:
      options?.webCheckoutUrls?.upgrade_plus ??
      envUrls.upgrade_plus ??
      options?.webCheckoutUrls?.plus ??
      envUrls.plus,
  };

  const checkoutUrl = buildSafeWebCheckoutUrl(urls[tier], userId, tier);
  if (!checkoutUrl) {
    return {
      ok: false,
      channel: 'web',
      provider: 'mercado_pago',
      status: 'checkout_unconfigured',
      externalReference,
      message:
        'Link de pagamento Web ainda não configurado neste ambiente. Configure VITE_MP_CHECKOUT_* no deploy.',
    };
  }

  if (options?.onNavigate) {
    options.onNavigate(checkoutUrl);
  } else if (typeof window !== 'undefined' && window.location) {
    window.location.assign(checkoutUrl);
  }

  return {
    ok: true,
    channel: 'web',
    provider: 'mercado_pago',
    status: 'redirected',
    checkoutUrl,
    externalReference,
    message: 'Redirecionando para o checkout seguro...',
  };
}
