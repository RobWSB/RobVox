import test from 'node:test';
import assert from 'node:assert/strict';
import {
  OWNER_LOCKOUT_DURATION_MS,
  OWNER_MAX_FAILED_ATTEMPTS,
  applyOwnerFailedAttempt,
  clearOwnerFailedAttempts,
  createOwnerAuthRecord,
  evaluateOwnerLockout,
  recordSecretTapTimestamp,
  updateOwnerPassword,
  validateNewOwnerPassword,
  verifyOwnerPassword,
} from '../services/ownerAuth';

test('validateNewOwnerPassword enforces >= 6 chars and matching confirmation', () => {
  assert.deepEqual(validateNewOwnerPassword('12345', '12345'), {
    valid: false,
    errorCode: 'too-short',
  });
  assert.deepEqual(validateNewOwnerPassword('robvox1', 'robvox2'), {
    valid: false,
    errorCode: 'mismatch',
  });
  assert.deepEqual(validateNewOwnerPassword('robvox2026', 'robvox2026'), {
    valid: true,
    errorCode: null,
  });
});

test('PBKDF2-HMAC-SHA256 creates salted hash, verifies correct/wrong passwords, and supports password change', async () => {
  const record1 = await createOwnerAuthRecord('segredo123', 1_000);
  const record2 = await createOwnerAuthRecord('segredo123', 1_000);

  // Random 16-byte salt ensures identical passwords produce different hashes
  assert.notEqual(record1.saltBase64, record2.saltBase64);
  assert.notEqual(record1.passwordHashBase64, record2.passwordHashBase64);
  assert.equal(record1.ownerModeEnabled, true);
  assert.equal(record1.simulatedPlan, 'plus');

  assert.equal(await verifyOwnerPassword('segredo123', record1), true);
  assert.equal(await verifyOwnerPassword('errada999', record1), false);

  const badChange = await updateOwnerPassword('errada999', 'novaSenha99', record1, 2_000);
  assert.equal(badChange.ok, false);

  const goodChange = await updateOwnerPassword('segredo123', 'novaSenha99', record1, 2_000);
  assert.equal(goodChange.ok, true);
  assert.ok(goodChange.updatedRecord);
  assert.equal(await verifyOwnerPassword('segredo123', goodChange.updatedRecord), false);
  assert.equal(await verifyOwnerPassword('novaSenha99', goodChange.updatedRecord), true);
});

test('5 consecutive failed password attempts trigger a 30-second lockout and clear after success', async () => {
  let record = await createOwnerAuthRecord('chaveSecreta', 10_000);
  const startMs = 100_000;

  for (let i = 1; i < OWNER_MAX_FAILED_ATTEMPTS; i += 1) {
    const attempt = applyOwnerFailedAttempt(record, startMs + i * 100);
    assert.equal(attempt.lockedNow, false);
    assert.equal(attempt.remainingAttempts, OWNER_MAX_FAILED_ATTEMPTS - i);
    record = attempt.updated;
  }

  const fifth = applyOwnerFailedAttempt(record, startMs + 500);
  assert.equal(fifth.lockedNow, true);
  assert.equal(fifth.remainingAttempts, 0);
  record = fifth.updated;

  const duringLock = evaluateOwnerLockout(record, startMs + 5_500);
  assert.equal(duringLock.isLocked, true);
  assert.equal(duringLock.remainingSeconds, 25);

  const afterLock = evaluateOwnerLockout(record, startMs + 500 + OWNER_LOCKOUT_DURATION_MS + 1);
  assert.equal(afterLock.isLocked, false);
  assert.equal(afterLock.remainingSeconds, 0);

  const cleared = clearOwnerFailedAttempts(record);
  assert.equal(cleared.failedAttempts, 0);
  assert.equal(cleared.lockedUntilMs, null);
});

test('recordSecretTapTimestamp requires 5 taps within 3 seconds and ignores stale taps', () => {
  let taps: number[] = [];
  let res = recordSecretTapTimestamp(taps, 1000);
  assert.equal(res.triggered, false);
  taps = res.nextTimestamps;

  // Wait 4 seconds (> 3s window) -> previous tap expires
  res = recordSecretTapTimestamp(taps, 5100);
  assert.equal(res.triggered, false);
  assert.equal(res.nextTimestamps.length, 1);
  taps = res.nextTimestamps;

  // 4 more rapid taps within 1.5s -> triggers on 5th tap!
  for (const ts of [5400, 5700, 6000]) {
    res = recordSecretTapTimestamp(taps, ts);
    assert.equal(res.triggered, false);
    taps = res.nextTimestamps;
  }

  const fifth = recordSecretTapTimestamp(taps, 6300);
  assert.equal(fifth.triggered, true);
  assert.deepEqual(fifth.nextTimestamps, []);
});
