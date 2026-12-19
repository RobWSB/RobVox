import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_CAPTURE_IMAGE_BYTES,
  validatePdfExtension,
  validatePdfMimeType,
  validatePdfMagicBytes,
  validatePdfFileSize,
  validateImageExtension,
  validateImageFileSize,
  validateImageMagicBytes,
  validateBackupJsonMeta,
  sanitizeFileName,
  extractSafeTitle,
  validateExternalHttpsUrl,
  sanitizeSafeImageSrc,
  sanitizeAppNavigationUrl,
  parseTagsInput,
} from './security';
import { redactSensitiveErrorMessage } from './logger';

test('validatePdfExtension and validatePdfMimeType accept PDF files and reject HTML/SVG/JS/EXE uploads', () => {
  assert.equal(validatePdfExtension('livro.pdf').valid, true);
  assert.equal(validatePdfExtension('LIVRO.PDF').valid, true);
  assert.equal(validatePdfExtension('payload.html').valid, false);
  assert.equal(validatePdfExtension('script.pdf.exe').valid, false);

  assert.equal(validatePdfMimeType('application/pdf').valid, true);
  assert.equal(validatePdfMimeType('application/x-pdf').valid, true);
  assert.equal(validatePdfMimeType('').valid, true);
  assert.equal(validatePdfMimeType('text/html').valid, false);
  assert.equal(validatePdfMimeType('image/svg+xml').valid, false);
  assert.equal(validatePdfMimeType('application/javascript').valid, false);
});

test('validateImageExtension and validateBackupJsonMeta enforce strict extensions, MIME types, and size limits', () => {
  assert.equal(validateImageExtension('nota.jpg').valid, true);
  assert.equal(validateImageExtension('nota.JPEG').valid, true);
  assert.equal(validateImageExtension('nota.png').valid, true);
  assert.equal(validateImageExtension('nota.webp').valid, true);
  assert.equal(validateImageExtension('nota.svg').valid, false);
  assert.equal(validateImageExtension('nota.html').valid, false);

  assert.equal(
    validateBackupJsonMeta({
      fileName: 'robvox-backup.json',
      mimeType: 'application/json',
      sizeBytes: 1024,
      maxBytes: 5 * 1024 * 1024,
    }).valid,
    true
  );
  assert.equal(
    validateBackupJsonMeta({
      fileName: 'robvox-backup.html',
      mimeType: 'text/html',
      sizeBytes: 1024,
      maxBytes: 5 * 1024 * 1024,
    }).valid,
    false
  );
  assert.equal(
    validateBackupJsonMeta({
      fileName: 'robvox-backup.json',
      mimeType: 'application/json',
      sizeBytes: 0,
      maxBytes: 5 * 1024 * 1024,
    }).valid,
    false
  );
  assert.equal(
    validateBackupJsonMeta({
      fileName: 'robvox-backup.json',
      mimeType: 'application/json',
      sizeBytes: 6 * 1024 * 1024,
      maxBytes: 5 * 1024 * 1024,
    }).valid,
    false
  );
});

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

test('validateImageFileSize and validateImageMagicBytes accept JPEG/PNG/WebP and block SVG/HTML/oversized uploads', () => {
  assert.equal(validateImageFileSize(1024 * 500).valid, true);
  assert.equal(validateImageFileSize(0).valid, false);
  assert.equal(validateImageFileSize(MAX_CAPTURE_IMAGE_BYTES + 1).valid, false);

  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
  const webp = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);
  const svg = new TextEncoder().encode('<svg onload=alert(1)></svg>');
  const html = new TextEncoder().encode('<!DOCTYPE html><script>alert(1)</script>');
  const pdf = new TextEncoder().encode('%PDF-1.7\n1 0 obj');

  assert.equal(validateImageMagicBytes(jpeg).detectedMime, 'image/jpeg');
  assert.equal(validateImageMagicBytes(png).detectedMime, 'image/png');
  assert.equal(validateImageMagicBytes(webp).detectedMime, 'image/webp');
  assert.equal(validateImageMagicBytes(svg).valid, false);
  assert.equal(validateImageMagicBytes(html).valid, false);
  assert.equal(validateImageMagicBytes(pdf).valid, false);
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

test('sanitizeSafeImageSrc allows safe raster data/blob/https URIs and blocks javascript:/svg/html data URIs', () => {
  assert.equal(sanitizeSafeImageSrc('blob:https://robvox.app/1234'), 'blob:https://robvox.app/1234');
  assert.equal(
    sanitizeSafeImageSrc('data:image/jpeg;base64,/9j/4AAQSkZJRg=='),
    'data:image/jpeg;base64,/9j/4AAQSkZJRg=='
  );
  assert.equal(
    sanitizeSafeImageSrc('data:image/webp;base64,UklGRh4AAABXRUJQ'),
    'data:image/webp;base64,UklGRh4AAABXRUJQ'
  );
  assert.equal(sanitizeSafeImageSrc('./logo-robvox.png'), './logo-robvox.png');
  assert.equal(
    sanitizeSafeImageSrc('capacitor://localhost/_capacitor_file_/cache/fig1.webp'),
    'capacitor://localhost/_capacitor_file_/cache/fig1.webp'
  );

  // Blocked XSS / unsafe schemes
  assert.equal(sanitizeSafeImageSrc('javascript:alert(1)'), null);
  assert.equal(sanitizeSafeImageSrc('vbscript:msgbox(1)'), null);
  assert.equal(sanitizeSafeImageSrc('data:text/html,<script>alert(1)</script>'), null);
  assert.equal(sanitizeSafeImageSrc('data:image/svg+xml;base64,PHN2Zy8+'), null);
  assert.equal(sanitizeSafeImageSrc('//evil.example.com/x.png'), null);
  assert.equal(sanitizeSafeImageSrc('https://user:pass@example.com/a.png'), null);
});

test('sanitizeAppNavigationUrl allows https:, intent:, robvox: and blocks javascript:/data:/http:', () => {
  assert.equal(
    sanitizeAppNavigationUrl('https://play.google.com/store/apps/details?id=com.rwsb.robvox'),
    'https://play.google.com/store/apps/details?id=com.rwsb.robvox'
  );
  assert.equal(sanitizeAppNavigationUrl('robvox://open'), 'robvox://open');
  assert.equal(
    sanitizeAppNavigationUrl('intent://open#Intent;scheme=robvox;package=com.rwsb.robvox;end'),
    'intent://open#Intent;scheme=robvox;package=com.rwsb.robvox;end'
  );

  assert.equal(sanitizeAppNavigationUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeAppNavigationUrl('data:text/html,<script>alert(1)</script>'), null);
  assert.equal(sanitizeAppNavigationUrl('http://insecure.example.com'), null);
  assert.equal(sanitizeAppNavigationUrl('https://user:pass@play.google.com'), null);
});

test('redactSensitiveErrorMessage strips JWTs, Bearer headers, and secret keys while preserving safe text', () => {
  assert.equal(redactSensitiveErrorMessage('Permissão negada'), 'Permissão negada');
  const redacted = redactSensitiveErrorMessage(
    'Auth failed Bearer tok_12345 with eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdef12345 and APP_USR-99999 password=mysecret'
  );
  assert.doesNotMatch(redacted, /tok_12345|eyJhbGci|APP_USR-99999|mysecret/);
  assert.match(redacted, /\[redacted/);
});
