import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ALLOWED_LIBRARY_HOSTS,
  createLibraryProxyHandler,
  validateLibraryProxyUrl,
} from './library-proxy.js';

function createMockRes() {
  const headers: Record<string, string> = {};
  const state = {
    statusCode: 200,
    body: null as unknown,
  };
  const res = {
    headers,
    state,
    setHeader(key: string, value: string) {
      headers[key.toLowerCase()] = value;
    },
    status(code: number) {
      state.statusCode = code;
      return res;
    },
    json(payload: unknown) {
      state.body = payload;
      return res;
    },
    send(payload: unknown) {
      state.body = payload;
      return res;
    },
    end(payload?: unknown) {
      if (payload !== undefined) state.body = payload;
      return res;
    },
  };
  return res;
}

describe('Vercel Library CORS Proxy (api/library-proxy.js)', () => {
  it('allows only the exact 6 whitelisted public-domain hosts', () => {
    for (const host of ALLOWED_LIBRARY_HOSTS) {
      const result = validateLibraryProxyUrl(`https://${host}/books/123`);
      assert.equal(result.ok, true, `Expected ${host} to be allowed`);
    }

    const blocked = [
      'https://evil.example.com/books',
      'https://gutenberg.org.evil.com/books',
      'http://127.0.0.1/admin',
      'http://localhost:3000/api/secret',
      'http://169.254.169.254/latest/meta-data/',
      'file:///etc/passwd',
      'javascript:alert(1)',
      'https://user:pass@gutendex.com/books',
      'https://gutendex.com:8443/books',
    ];

    for (const url of blocked) {
      const result = validateLibraryProxyUrl(url);
      assert.equal(result.ok, false, `Expected ${url} to be rejected`);
      assert.equal(result.status, 403, `Expected 403 for ${url}`);
    }
  });

  it('returns 403 when target URL domain is outside the allowlist', async () => {
    const handler = createLibraryProxyHandler({
      fetchImpl: async () => {
        throw new Error('fetch should not be called for blocked hosts');
      },
    });
    const res = createMockRes();
    await handler(
      { method: 'GET', query: { url: 'https://example.com/book.txt' } },
      res
    );
    assert.equal(res.state.statusCode, 403);
    assert.equal(res.headers['access-control-allow-origin'], '*');
  });

  it('follows safe redirects inside allowlist and blocks redirects to disallowed hosts', async () => {
    // 1. Safe redirect: gutenberg.org -> www.gutenberg.org
    let calls = 0;
    const safeHandler = createLibraryProxyHandler({
      fetchImpl: async (url: string) => {
        calls += 1;
        if (calls === 1) {
          return new Response(null, {
            status: 302,
            headers: { location: 'https://www.gutenberg.org/cache/epub/55752/pg55752.txt' },
          });
        }
        assert.equal(url, 'https://www.gutenberg.org/cache/epub/55752/pg55752.txt');
        return new Response('Dom Casmurro — Capítulo I', {
          status: 200,
          headers: { 'content-type': 'text/plain; charset=utf-8' },
        });
      },
    });

    const okRes = createMockRes();
    await safeHandler(
      { method: 'GET', query: { url: 'https://gutenberg.org/ebooks/55752.txt.utf-8' } },
      okRes
    );
    assert.equal(okRes.state.statusCode, 200);
    assert.equal(okRes.state.body, 'Dom Casmurro — Capítulo I');
    assert.equal(okRes.headers['access-control-allow-origin'], '*');
    assert.equal(okRes.headers['cache-control'], 's-maxage=86400, stale-while-revalidate');
    assert.equal(okRes.headers['content-type'], 'text/plain; charset=utf-8');

    // 2. Malicious redirect: www.gutenberg.org -> 169.254.169.254
    const ssrfHandler = createLibraryProxyHandler({
      fetchImpl: async () =>
        new Response(null, {
          status: 302,
          headers: { location: 'http://169.254.169.254/latest/meta-data/' },
        }),
    });
    const blockedRes = createMockRes();
    await ssrfHandler(
      { method: 'GET', query: { url: 'https://www.gutenberg.org/redirect-test' } },
      blockedRes
    );
    assert.equal(blockedRes.state.statusCode, 403);
  });

  it('decodes legacy Latin-1 Portuguese accents cleanly to UTF-8', async () => {
    // "Coração" in ISO-8859-1 bytes: C(0x43) o(0x6f) r(0x72) a(0x61) ç(0xe7) ã(0xe3) o(0x6f)
    const latin1Bytes = new Uint8Array([0x43, 0x6f, 0x72, 0x61, 0xe7, 0xe3, 0x6f]);
    const handler = createLibraryProxyHandler({
      fetchImpl: async () =>
        new Response(latin1Bytes, {
          status: 200,
          headers: { 'content-type': 'text/plain; charset=iso-8859-1' },
        }),
    });
    const res = createMockRes();
    await handler(
      { method: 'GET', query: { url: 'https://www.gutenberg.org/files/123/123-8.txt' } },
      res
    );
    assert.equal(res.state.statusCode, 200);
    assert.equal(res.state.body, 'Coração');
  });
});
