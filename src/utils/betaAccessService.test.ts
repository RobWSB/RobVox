import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateBetaKey,
  isBetaAccessActive,
  normalizeBetaKey,
  validateBetaKey,
} from '../services/betaAccessService';

test('generateBetaKey and validateBetaKey bind Beta access cryptographically to a specific device serial', async () => {
  const serialA = 'RVX-K9M4-P2X7';
  const serialB = 'RVX-A2B3-C4D5';
  const baseNow = Date.UTC(2026, 11, 4, 12, 0, 0);

  const generated = await generateBetaKey({
    serialNumber: serialA,
    durationDays: 30,
    nowMs: baseNow,
  });

  assert.match(generated.betaKey, /^RVXB-[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}$/);
  assert.equal(generated.targetSerial, serialA);
  assert.ok(generated.expiresAt > baseNow);

  // Valid on matching device before expiry
  const validRes = await validateBetaKey({
    key: generated.betaKey,
    deviceSerialNumber: serialA,
    nowMs: baseNow + 3_600_000,
  });
  assert.equal(validRes.valid, true);
  assert.equal(validRes.status, 'valid');
  assert.equal(validRes.tier, 'plus');

  // Anti-sharing: fails cleanly on a different device serial
  const wrongDeviceRes = await validateBetaKey({
    key: generated.betaKey,
    deviceSerialNumber: serialB,
    nowMs: baseNow + 3_600_000,
  });
  assert.equal(wrongDeviceRes.valid, false);
  assert.ok(
    wrongDeviceRes.status === 'wrong-device' || wrongDeviceRes.status === 'invalid-signature'
  );

  // Expiration check: fails cleanly after expiresAt
  const expiredRes = await validateBetaKey({
    key: generated.betaKey,
    deviceSerialNumber: serialA,
    nowMs: generated.expiresAt + 60_000,
  });
  assert.equal(expiredRes.valid, false);
  assert.equal(expiredRes.status, 'expired');

  // Tampering last character fails signature verification
  const lastChar = generated.betaKey.slice(-1);
  const replacement = lastChar === 'A' ? 'B' : 'A';
  const tamperedKey = `${generated.betaKey.slice(0, -1)}${replacement}`;
  const tamperedRes = await validateBetaKey({
    key: tamperedKey,
    deviceSerialNumber: serialA,
    nowMs: baseNow + 3_600_000,
  });
  assert.equal(tamperedRes.valid, false);
  assert.notEqual(tamperedRes.status, 'valid');
});

test('normalizeBetaKey formats raw pasted keys and isBetaAccessActive enforces expiry and serial lock', () => {
  assert.equal(
    normalizeBetaKey('rvxb 1234 abcd 5678 efgh'),
    'RVXB-1234-ABCD-5678-EFGH'
  );
  assert.equal(normalizeBetaKey(''), '');

  const now = Date.UTC(2026, 11, 4, 12, 0, 0);
  const activeRecord = {
    betaKey: 'RVXB-1234-ABCD-5678-EFGH',
    serialNumber: 'RVX-K9M4-P2X7',
    tier: 'plus' as const,
    activatedAt: now - 1000,
    expiresAt: now + 86_400_000,
  };

  assert.equal(isBetaAccessActive(activeRecord, 'RVX-K9M4-P2X7', now), true);
  assert.equal(isBetaAccessActive(activeRecord, 'RVX-AAAA-BBBB', now), false);
  assert.equal(isBetaAccessActive(activeRecord, 'RVX-K9M4-P2X7', now + 90_000_000), false);
  assert.equal(isBetaAccessActive(null, 'RVX-K9M4-P2X7', now), false);
});
