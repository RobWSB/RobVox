import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LAST_ERROR_STORAGE_KEY,
  MAX_LAST_ERROR_LENGTH,
  SUPPORT_EMAIL,
  SUPPORT_MAILTO_SUBJECT,
  buildSupportDiagnosticBlock,
  buildSupportMailtoUrl,
  detectSupportPlatform,
  extractSafeLicensePrefix,
  readSafeNetworkState,
  sanitizeLastErrorForSupport,
} from './supportDiagnostics';

test('detectSupportPlatform identifies Android when AndroidNetwork or AndroidTTS exists and Web otherwise', () => {
  assert.equal(detectSupportPlatform({ AndroidNetwork: {} }), 'Android');
  assert.equal(detectSupportPlatform({ AndroidTTS: {} }), 'Android');
  assert.equal(detectSupportPlatform({ AndroidNetwork: {}, AndroidTTS: {} }), 'Android');
  assert.equal(detectSupportPlatform({}), 'Web');
  assert.equal(detectSupportPlatform(null), 'Web');
});

test('extractSafeLicensePrefix exposes only known prefixes, never full keys, and returns nenhum on free', () => {
  assert.equal(
    extractSafeLicensePrefix({ activePlan: 'free', licenseKey: 'RVX-PLS-ABCD-1234' }),
    'nenhum'
  );
  assert.equal(
    extractSafeLicensePrefix({ activePlan: 'plus', licenseKey: 'RVX-PLS-9F3K-8821' }),
    'RVX-PLS'
  );
  assert.equal(
    extractSafeLicensePrefix({ activePlan: 'basic', licenseKey: 'RVX-BSC-7A2M-4410' }),
    'RVX-BSC'
  );
  assert.equal(
    extractSafeLicensePrefix({ activePlan: 'basic', licenseKey: 'RVX-BAS-7A2M-4410' }),
    'RVX-BAS'
  );
  assert.equal(
    extractSafeLicensePrefix({ activePlan: 'plus', accessCode: 'RVX-B15-9999-XXXX' }),
    'RVX-B15'
  );
  assert.equal(
    extractSafeLicensePrefix({ activePlan: 'plus', accessCode: 'RVX-B30-1111-YYYY' }),
    'RVX-B30'
  );
  assert.equal(
    extractSafeLicensePrefix({ activePlan: 'plus', accessCode: 'RVX-VIP-2222-ZZZZ' }),
    'RVX-VIP'
  );
  assert.equal(
    extractSafeLicensePrefix({ activePlan: 'plus', accessCode: 'RVX-DEV-3333-WWWW' }),
    'RVX-DEV'
  );
  assert.equal(extractSafeLicensePrefix({ activePlan: 'plus' }), 'nenhum');
});

test('readSafeNetworkState reads window.AndroidNetwork.getNetworkState inside try/catch safely', () => {
  assert.equal(
    readSafeNetworkState({
      AndroidNetwork: { getNetworkState: () => 'wifi (metered=false)' },
    }),
    'wifi (metered=false)'
  );
  assert.equal(
    readSafeNetworkState({
      AndroidNetwork: { getNetworkState: () => ({ connected: true, type: 'wifi' }) },
    }),
    '{"connected":true,"type":"wifi"}'
  );
  assert.equal(
    readSafeNetworkState({
      AndroidNetwork: {
        getNetworkState: () => {
          throw new Error('bridge crash');
        },
      },
    }),
    'erro-leitura-android'
  );
  assert.equal(readSafeNetworkState({}, true), 'online');
  assert.equal(readSafeNetworkState({}, false), 'offline');
});

test('sanitizeLastErrorForSupport caps errors at 200 chars, redacts full keys, and defaults to nenhum', () => {
  assert.equal(LAST_ERROR_STORAGE_KEY, 'robvox_last_error');
  assert.equal(sanitizeLastErrorForSupport(null), 'nenhum');
  assert.equal(sanitizeLastErrorForSupport('   '), 'nenhum');

  const withKey = 'Falha ao ativar RVX-PLS-9988-7766 no aparelho';
  const cleanedKey = sanitizeLastErrorForSupport(withKey);
  assert.equal(cleanedKey.includes('9988-7766'), false);
  assert.ok(cleanedKey.includes('[codigo-oculto]'));

  const longErr = 'E'.repeat(350);
  const truncated = sanitizeLastErrorForSupport(longErr);
  assert.equal(truncated.length, MAX_LAST_ERROR_LENGTH);
  assert.ok(truncated.endsWith('...'));
});

test('buildSupportDiagnosticBlock and buildSupportMailtoUrl format clean output without mentioning beta', () => {
  const block = buildSupportDiagnosticBlock({
    platform: 'Android',
    activePlan: 'plus',
    licensePrefix: 'RVX-PLS',
    selectedVoice: 'Faber (Português — Leve)',
    pagePaper: 'ivory',
    networkState: 'wifi',
    lastError: '[piper-model] (HTTP 404) | URL: https://huggingface.co/model.onnx',
  });

  assert.ok(block.includes('Plataforma: Android'));
  assert.ok(block.includes('Plano: plus | Prefixo: RVX-PLS'));
  assert.ok(block.includes('Voz: Faber (Português — Leve) | Papel: ivory'));
  assert.ok(block.includes('Rede: wifi'));
  assert.ok(block.includes('Ultimo erro: [piper-model] (HTTP 404)'));
  assert.equal(block.toLowerCase().includes('beta'), false);

  const mailto = buildSupportMailtoUrl(block);
  assert.ok(mailto.startsWith(`mailto:${SUPPORT_EMAIL}?subject=`));
  assert.ok(mailto.includes(encodeURIComponent(SUPPORT_MAILTO_SUBJECT)));
  assert.equal(decodeURIComponent(mailto).toLowerCase().includes('beta'), false);
});
