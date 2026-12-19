import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PRIVACY_POLICY_ROUTE,
  PRIVACY_POLICY_ALT_ROUTE,
  PRIVACY_POLICY_STATIC_PATH,
  normalizeRoutePath,
  isPrivacyPolicyPath,
} from './appRoutes';

test('normalizeRoutePath lowercases and trims trailing slashes, query, and hash', () => {
  assert.equal(normalizeRoutePath('/privacidade/'), '/privacidade');
  assert.equal(normalizeRoutePath('/PRIVACIDADE///?utm=mp#top'), '/privacidade');
  assert.equal(
    normalizeRoutePath('/Politica-De-Privacidade/'),
    '/politica-de-privacidade'
  );
  assert.equal(normalizeRoutePath('/'), '/');
  assert.equal(normalizeRoutePath(''), '/');
});

test('isPrivacyPolicyPath matches /privacidade, /politica-de-privacidade, and /privacidade.html', () => {
  assert.equal(isPrivacyPolicyPath(PRIVACY_POLICY_ROUTE), true);
  assert.equal(isPrivacyPolicyPath(PRIVACY_POLICY_ALT_ROUTE), true);
  assert.equal(isPrivacyPolicyPath(PRIVACY_POLICY_STATIC_PATH), true);
  assert.equal(isPrivacyPolicyPath('/privacidade/'), true);
  assert.equal(isPrivacyPolicyPath('/politica-de-privacidade/'), true);
  assert.equal(isPrivacyPolicyPath('/PRIVACIDADE?ref=play'), true);
});

test('isPrivacyPolicyPath rejects root and unrelated paths', () => {
  assert.equal(isPrivacyPolicyPath('/'), false);
  assert.equal(isPrivacyPolicyPath('/home'), false);
  assert.equal(isPrivacyPolicyPath('/api/mercadopago-webhook'), false);
  assert.equal(isPrivacyPolicyPath('/privacidade/extra'), false);
});
