import test from 'node:test';
import assert from 'node:assert/strict';
import { APP_AUTHORSHIP } from './appAuthorship';
import {
  buildOpaqueVaultBlobKey,
  isBlockedReaderShortcut,
  isMediaActionAllowed,
  mediaAccessPolicy,
} from './mediaAccessPolicy';
import {
  clampFloatingMenuPosition,
  hasExceededLongPressMoveTolerance,
  LONG_PRESS_DURATION_MS,
  LONG_PRESS_MOVE_TOLERANCE_PX,
} from './longPressGuard';
import {
  decryptBytesWithKey,
  decryptJsonWithKey,
  encryptBytesWithKey,
  encryptJsonWithKey,
  generateNonExtractableVaultKey,
  isEncryptedVaultEnvelope,
} from '../services/secureVault';

test('APP_AUTHORSHIP is immutable and holds official creator & ownership fields', () => {
  assert.equal(Object.isFrozen(APP_AUTHORSHIP), true);
  assert.equal(APP_AUTHORSHIP.appName, 'RobVox');
  assert.equal(APP_AUTHORSHIP.author, 'RWSB Ecossistema de Soluções Inteligentes');
  assert.equal(APP_AUTHORSHIP.programmer, 'RWSB Ecossistema de Soluções Inteligentes');
  assert.equal(APP_AUTHORSHIP.owner, 'RWSB Ecossistema de Soluções Inteligentes');
  assert.equal(APP_AUTHORSHIP.ecosystem, 'RWSB Ecossistema de Soluções Inteligentes');
  assert.equal(APP_AUTHORSHIP.producedAt, 'Dezembro de 2026');
  assert.match(APP_AUTHORSHIP.copyright, /2026 RWSB Ecossistema de Soluções Inteligentes/);
});

test('mediaAccessPolicy enforces closed vault and blocks external share/export/filesystem writes', () => {
  assert.equal(Object.isFrozen(mediaAccessPolicy), true);
  assert.equal(mediaAccessPolicy.allowExternalShare, false);
  assert.equal(mediaAccessPolicy.allowFileExport, false);
  assert.equal(mediaAccessPolicy.allowExternalFilesystemWrite, false);
  assert.equal(mediaAccessPolicy.encryptAtRest, true);
  assert.equal(mediaAccessPolicy.storageScope, 'app-private-vault-only');

  assert.equal(isMediaActionAllowed('external-share'), false);
  assert.equal(isMediaActionAllowed('file-export'), false);
  assert.equal(isMediaActionAllowed('external-filesystem-write'), false);
});

test('buildOpaqueVaultBlobKey generates opaque .dat identifiers without .pdf or real book titles', () => {
  const key = buildOpaqueVaultBlobKey('550e8400-e29b-41d4-a716-446655440000');
  assert.equal(key, 'rvx_blob_550e8400-e29b-41d4-a716-446655440000.dat');
  assert.equal(key.includes('.pdf'), false);
  assert.equal(key.startsWith('rvx_blob_'), true);
  assert.equal(key.endsWith('.dat'), true);
});

test('isBlockedReaderShortcut intercepts Ctrl/Cmd+S and Ctrl/Cmd+P without blocking normal typing', () => {
  assert.equal(isBlockedReaderShortcut({ ctrlKey: true, metaKey: false, key: 's' }), true);
  assert.equal(isBlockedReaderShortcut({ ctrlKey: true, metaKey: false, key: 'S' }), true);
  assert.equal(isBlockedReaderShortcut({ ctrlKey: false, metaKey: true, key: 'p' }), true);
  assert.equal(isBlockedReaderShortcut({ ctrlKey: true, metaKey: false, key: 'P' }), true);
  assert.equal(isBlockedReaderShortcut({ ctrlKey: false, metaKey: false, key: 's' }), false);
  assert.equal(isBlockedReaderShortcut({ ctrlKey: true, metaKey: false, key: 'c' }), false);
});

test('longPressGuard enforces 450ms threshold, 8px scroll-cancel tolerance, and viewport clamping', () => {
  assert.equal(LONG_PRESS_DURATION_MS, 450);
  assert.equal(LONG_PRESS_MOVE_TOLERANCE_PX, 8);

  assert.equal(hasExceededLongPressMoveTolerance({ x: 100, y: 200 }, { x: 105, y: 205 }), false);
  assert.equal(hasExceededLongPressMoveTolerance({ x: 100, y: 200 }, { x: 100, y: 209 }), true);
  assert.equal(hasExceededLongPressMoveTolerance({ x: 100, y: 200 }, { x: 112, y: 200 }), true);

  const clamped = clampFloatingMenuPosition({
    clientX: 1420,
    clientY: 880,
    menuWidth: 240,
    menuHeight: 220,
    viewportWidth: 1440,
    viewportHeight: 900,
  });
  assert.equal(clamped.left, 1188);
  assert.equal(clamped.top, 668);
});

test('secureVault encrypts PDF bytes and JSON metadata with non-extractable AES-GCM 256-bit key', async () => {
  const key = await generateNonExtractableVaultKey();
  assert.ok(key, 'Web Crypto subtle key must be generated');
  assert.equal(key.extractable, false, 'Vault key must be non-extractable');
  assert.equal(key.algorithm.name, 'AES-GCM');

  const fakePdfBytes = new TextEncoder().encode('%PDF-1.7\nRobVox confidential book bytes');
  const opaqueRef = buildOpaqueVaultBlobKey('11111111-2222-3333-4444-555555555555');

  const env1 = await encryptBytesWithKey(fakePdfBytes, key, opaqueRef);
  const env2 = await encryptBytesWithKey(fakePdfBytes, key, opaqueRef);

  assert.equal(isEncryptedVaultEnvelope(env1), true);
  assert.equal(env1.opaqueRef, opaqueRef);
  assert.equal(env1.iv.byteLength, 12);
  // Fresh random IV per write guarantees non-deterministic ciphertext
  assert.notDeepEqual(Array.from(env1.iv), Array.from(env2.iv));

  // Ciphertext must not contain plaintext %PDF- header
  const cipherTextStr = new TextDecoder().decode(new Uint8Array(env1.ciphertext));
  assert.equal(cipherTextStr.includes('%PDF-1.7'), false);

  // Round-trip decryption returns exact original bytes
  const decryptedBuf = await decryptBytesWithKey(env1, key);
  assert.deepEqual(Array.from(new Uint8Array(decryptedBuf)), Array.from(fakePdfBytes));

  // Tampering with ciphertext must cause AES-GCM authentication failure
  const tamperedCipher = new Uint8Array(env1.ciphertext.slice(0));
  tamperedCipher[0] ^= 0xff;
  await assert.rejects(() =>
    decryptBytesWithKey({ ...env1, ciphertext: tamperedCipher.buffer }, key)
  );

  // JSON metadata round-trip
  const meta = { id: 'b1', title: 'Livro Privado', currentPage: 12, isFavorite: true };
  const sealedMeta = await encryptJsonWithKey(meta, key, 'rvx_meta_b1');
  assert.equal(isEncryptedVaultEnvelope(sealedMeta), true);
  const unsealedMeta = await decryptJsonWithKey<typeof meta>(sealedMeta, key);
  assert.deepEqual(unsealedMeta, meta);
});
