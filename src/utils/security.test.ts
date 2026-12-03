import test from 'node:test';
import assert from 'node:assert/strict';
import {
  validatePdfMagicBytes,
  validatePdfFileSize,
  sanitizeFileName,
  extractSafeTitle,
  validateExternalHttpsUrl,
  parseTagsInput,
} from './security';

test('validatePdfMagicBytes accepts valid %PDF- header and rejects spoofed headers', () => {
  const validHeader = new TextEncoder().encode('%PDF-1.7\n...');
  const spoofedPng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a]);
  const polyglotOffset = new TextEncoder().encode('GIF89a%PDF-1.4');
  const tooShort = new TextEncoder().encode('%PDF');

  assert.equal(validatePdfMagicBytes(validHeader), true);
  assert.equal(validatePdfMagicBytes(spoofedPng), false);
  assert.equal(validatePdfMagicBytes(polyglotOffset), false);
  assert.equal(validatePdfMagicBytes(tooShort), false);
});

test('validatePdfFileSize enforces configurable limit in MB', () => {
  assert.equal(validatePdfFileSize(1024 * 1024 * 10, 50).valid, true);
  assert.equal(validatePdfFileSize(1024 * 1024 * 51, 50).valid, false);
  assert.equal(validatePdfFileSize(0, 50).valid, false);
  assert.equal(validatePdfFileSize(1024 * 1024 * 10, 5).valid, false);
});

test('sanitizeFileName and extractSafeTitle strip path traversal and unsafe chars', () => {
  assert.equal(sanitizeFileName('../../etc/<script>alert.pdf'), 'script alert.pdf');
  assert.equal(sanitizeFileName('C:\\Users\\docs\\Manual_RobVox-2026.pdf'), 'Manual_RobVox-2026.pdf');
  assert.equal(extractSafeTitle('Manual_de_Leitura-RobVox.pdf'), 'Manual de Leitura RobVox');
  assert.equal(sanitizeFileName('...'), 'documento.pdf');
});

test('parseTagsInput deduplicates, trims, and removes HTML brackets', () => {
  const tags = parseTagsInput(' Estudo, <Tecnologia>, estudo,  Estudo , Leitura ');
  assert.deepEqual(tags, ['Estudo', 'Tecnologia', 'estudo', 'Leitura']);
});

test('validateExternalHttpsUrl strictly allows only safe https: links', () => {
  const ok = validateExternalHttpsUrl('https://developer.mozilla.org/pt-BR/docs/Web');
  assert.equal(ok.valid, true);
  if (ok.valid) {
    assert.equal(ok.hostname, 'developer.mozilla.org');
  }

  assert.equal(validateExternalHttpsUrl('http://example.com').valid, false);
  assert.equal(validateExternalHttpsUrl('javascript:alert(1)').valid, false);
  assert.equal(validateExternalHttpsUrl('data:text/html,<script>alert(1)</script>').valid, false);
  assert.equal(validateExternalHttpsUrl('https://user:pass@example.com').valid, false);
  assert.equal(validateExternalHttpsUrl('not-a-url').valid, false);
});
