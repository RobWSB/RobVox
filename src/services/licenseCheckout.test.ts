import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  GOOGLE_PLAY_PRODUCT_IDS,
  buildExternalReference,
  buildSafeWebCheckoutUrl,
  startLicensePurchase,
} from './licenseCheckout';

describe('startLicensePurchase (Web Mercado Pago vs Play Store Billing)', () => {
  it('builds exact external_reference (<user_id>:basic and <user_id>:plus) for webhook compatibility', () => {
    assert.equal(buildExternalReference('user-123', 'basic'), 'user-123:basic');
    assert.equal(buildExternalReference('user-123', 'plus'), 'user-123:plus');
    assert.equal(buildExternalReference('user-123', 'upgrade_plus'), 'user-123:plus');
  });

  it('rejects non-HTTPS, non-Mercado-Pago hosts, and URLs with embedded credentials', () => {
    assert.equal(buildSafeWebCheckoutUrl('javascript:alert(1)', 'u1', 'basic'), null);
    assert.equal(buildSafeWebCheckoutUrl('http://insecure.example.com/pay', 'u1', 'basic'), null);
    assert.equal(buildSafeWebCheckoutUrl('https://evil.example.com/checkout', 'u1', 'basic'), null);
    assert.equal(buildSafeWebCheckoutUrl('https://mercadopago.com.evil.test/pay', 'u1', 'basic'), null);
    assert.equal(buildSafeWebCheckoutUrl('https://user:pass@mpago.la/test', 'u1', 'basic'), null);
    assert.equal(buildSafeWebCheckoutUrl('not-a-url', 'u1', 'basic'), null);

    const valid = buildSafeWebCheckoutUrl(
      'https://mpago.la/test-basic',
      'abc-999',
      'basic'
    );
    assert.ok(valid);
    const parsed = new URL(valid);
    assert.equal(parsed.protocol, 'https:');
    assert.equal(parsed.searchParams.get('external_reference'), 'abc-999:basic');
    assert.equal(parsed.searchParams.get('price'), null);
    assert.equal(parsed.searchParams.get('amount'), null);
  });

  it('requires sign-in on Web channel before redirecting so external_reference always carries user_id', async () => {
    const res = await startLicensePurchase('plus', {
      channel: 'web',
      userId: null,
      webCheckoutUrls: { plus: 'https://mpago.la/test-plus' },
    });
    assert.equal(res.ok, false);
    assert.equal(res.status, 'auth_required');
    assert.equal(res.provider, 'mercado_pago');
  });

  it('redirects on Web channel with external_reference=<user_id>:<tier>', async () => {
    let navigatedTo: string | null = null;
    const res = await startLicensePurchase('upgrade_plus', {
      channel: 'web',
      userId: 'uid-42',
      webCheckoutUrls: {
        upgrade_plus: 'https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=123',
      },
      onNavigate: (url) => {
        navigatedTo = url;
      },
    });
    assert.equal(res.ok, true);
    assert.equal(res.status, 'redirected');
    assert.equal(res.provider, 'mercado_pago');
    assert.equal(res.externalReference, 'uid-42:plus');
    assert.ok(navigatedTo);
    assert.equal(new URL(navigatedTo).searchParams.get('external_reference'), 'uid-42:plus');
  });

  it('never exposes Mercado Pago URLs or references on play_store channel and returns discreet Google Play notice when bridge is not wired', async () => {
    const res = await startLicensePurchase('plus', {
      channel: 'play_store',
      userId: 'uid-42',
      webCheckoutUrls: { plus: 'https://mpago.la/should-never-appear' },
      playBillingBridge: null,
    });
    assert.equal(res.ok, false);
    assert.equal(res.channel, 'play_store');
    assert.equal(res.provider, 'google_play_billing');
    assert.equal(res.status, 'play_billing_pending');
    assert.equal(res.productId, GOOGLE_PLAY_PRODUCT_IDS.plus);
    assert.equal(res.checkoutUrl, undefined);
    assert.equal(res.externalReference, undefined);
    assert.match(res.message, /Google Play/i);
    assert.doesNotMatch(res.message, /Mercado Pago/i);
  });

  it('invokes native GooglePlayBillingBridge cleanly when attached in Android Studio build', async () => {
    let calledProductId = '';
    const res = await startLicensePurchase('basic', {
      channel: 'play_store',
      userId: 'uid-77',
      playBillingBridge: {
        async purchaseLicense(req) {
          calledProductId = req.productId;
          return { ok: true, purchaseToken: 'gp-token-1' };
        },
      },
    });
    assert.equal(res.ok, true);
    assert.equal(res.status, 'play_billing_completed');
    assert.equal(calledProductId, GOOGLE_PLAY_PRODUCT_IDS.basic);
  });
});
