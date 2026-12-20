import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PRODUCTION_API_ORIGIN,
  buildLibraryProxyUrl,
  getApiBaseUrl,
  hasLocalApiProxy,
  isCapacitorNativeEnvironment,
  resolveLibraryProxyEndpoint,
} from './apiConfig';

test('uses absolute Vercel production proxy URL in Capacitor Android native environment', () => {
  const androidNativeCtx = {
    isNativePlatform: true,
    protocol: 'https:',
    hostname: 'localhost',
    port: '',
  };

  assert.equal(isCapacitorNativeEnvironment(androidNativeCtx), true);
  assert.equal(hasLocalApiProxy(androidNativeCtx), false);
  assert.equal(getApiBaseUrl(androidNativeCtx), PRODUCTION_API_ORIGIN);
  assert.equal(
    resolveLibraryProxyEndpoint(androidNativeCtx),
    'https://robvox.vercel.app/api/library-proxy'
  );
  assert.equal(
    buildLibraryProxyUrl('https://www.gutenberg.org/cache/epub/55752/pg55752.txt', androidNativeCtx),
    'https://robvox.vercel.app/api/library-proxy?url=https%3A%2F%2Fwww.gutenberg.org%2Fcache%2Fepub%2F55752%2Fpg55752.txt'
  );
});

test('detects portless https://localhost and capacitor:// schemes as native WebView even before bridge check', () => {
  assert.equal(
    isCapacitorNativeEnvironment({
      isNativePlatform: false,
      protocol: 'https:',
      hostname: 'localhost',
      port: '',
    }),
    true
  );
  assert.equal(
    resolveLibraryProxyEndpoint({
      isNativePlatform: false,
      protocol: 'capacitor:',
      hostname: 'localhost',
      port: '',
    }),
    'https://robvox.vercel.app/api/library-proxy'
  );
  assert.equal(
    resolveLibraryProxyEndpoint({
      isNativePlatform: false,
      protocol: 'file:',
      hostname: '',
      port: '',
    }),
    'https://robvox.vercel.app/api/library-proxy'
  );
});

test('uses relative /api/library-proxy on Vercel production, Vercel preview, and local Vite dev', () => {
  const vercelProd = {
    isNativePlatform: false,
    protocol: 'https:',
    hostname: 'robvox.vercel.app',
    port: '',
  };
  const vercelPreview = {
    isNativePlatform: false,
    protocol: 'https:',
    hostname: 'robvox-git-main-rwsb.vercel.app',
    port: '',
  };
  const localVite = {
    isNativePlatform: false,
    protocol: 'http:',
    hostname: 'localhost',
    port: '3000',
  };

  assert.equal(isCapacitorNativeEnvironment(localVite), false);
  assert.equal(resolveLibraryProxyEndpoint(vercelProd), '/api/library-proxy');
  assert.equal(resolveLibraryProxyEndpoint(vercelPreview), '/api/library-proxy');
  assert.equal(resolveLibraryProxyEndpoint(localVite), '/api/library-proxy');
  assert.equal(
    buildLibraryProxyUrl('https://gutendex.com/books/', vercelProd),
    '/api/library-proxy?url=https%3A%2F%2Fgutendex.com%2Fbooks%2F'
  );
});

test('falls back to https://robvox.vercel.app/api/library-proxy on external third-party hosts', () => {
  const externalHost = {
    isNativePlatform: false,
    protocol: 'https:',
    hostname: 'robvox.github.io',
    port: '',
  };

  assert.equal(hasLocalApiProxy(externalHost), false);
  assert.equal(
    resolveLibraryProxyEndpoint(externalHost),
    'https://robvox.vercel.app/api/library-proxy'
  );
});

test('supports optional VITE_API_BASE_URL override for remote runtimes', () => {
  const customOverride = {
    isNativePlatform: true,
    protocol: 'https:',
    hostname: 'localhost',
    port: '',
    envApiBaseUrl: 'https://api.robvox.app/',
  };

  assert.equal(
    resolveLibraryProxyEndpoint(customOverride),
    'https://api.robvox.app/api/library-proxy'
  );
});
