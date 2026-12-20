/**
 * RobVox — Proxy Serverless Seguro para Fontes de Domínio Público (`api/library-proxy.js`)
 * Compatível com Vercel Serverless Functions (ESM Node.js, sem dependência de @vercel/node)
 * e reutilizável no middleware local de desenvolvimento do Vite.
 */

export const ALLOWED_LIBRARY_HOSTS = Object.freeze([
  'gutendex.com',
  'www.gutenberg.org',
  'gutenberg.org',
  'pt.wikisource.org',
  'openlibrary.org',
  'www.dominiopublico.gov.br',
]);

const ALLOWED_HOST_SET = new Set(ALLOWED_LIBRARY_HOSTS);
const MAX_REDIRECTS = 5;
const MAX_RESPONSE_BYTES = 12 * 1024 * 1024; // 12 MB safety cap
const FETCH_TIMEOUT_MS = 15_000;
const PROXY_USER_AGENT =
  'RobVoxLibraryProxy/6.0 (+https://robvox.app; Public Domain Reader)';

/**
 * Validates that a raw URL is an http/https URL pointing strictly to an
 * allowlisted public-domain host with no credentials or custom ports.
 */
export function validateLibraryProxyUrl(rawUrl) {
  if (typeof rawUrl !== 'string') {
    return { ok: false, status: 400, error: 'Parâmetro "url" ausente ou inválido.' };
  }

  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) {
    return { ok: false, status: 400, error: 'URL inválida ou longa demais.' };
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, status: 400, error: 'Formato de URL inválido.' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, status: 403, error: 'Protocolo não permitido.' };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, status: 403, error: 'Credenciais na URL não são permitidas.' };
  }

  if (parsed.port && parsed.port !== '80' && parsed.port !== '443') {
    return { ok: false, status: 403, error: 'Porta personalizada não permitida.' };
  }

  const hostname = parsed.hostname.toLowerCase();
  if (!ALLOWED_HOST_SET.has(hostname)) {
    return {
      ok: false,
      status: 403,
      error: `Domínio não autorizado no proxy: ${hostname}`,
    };
  }

  return { ok: true, url: parsed.toString(), hostname };
}

function detectCharsetFromHeaders(contentType) {
  const match = String(contentType || '').match(/charset\s*=\s*["']?([a-z0-9._-]+)["']?/i);
  if (!match) return null;
  const raw = match[1].toLowerCase();
  if (raw === 'latin1' || raw === 'iso-8859-1' || raw === 'iso8859-1') return 'iso-8859-1';
  if (raw === 'windows-1252' || raw === 'cp1252') return 'windows-1252';
  if (raw === 'utf8' || raw === 'utf-8') return 'utf-8';
  return raw;
}

function decodeBufferToUtf8String(arrayBuffer, contentType) {
  const bytes = new Uint8Array(arrayBuffer);
  const declaredCharset = detectCharsetFromHeaders(contentType);

  if (declaredCharset && declaredCharset !== 'utf-8') {
    try {
      return new TextDecoder(declaredCharset).decode(bytes);
    } catch {
      // Fallback to UTF-8 below
    }
  }

  // Try strict UTF-8 first; if invalid byte sequences appear (legacy Latin-1 texts), decode as windows-1252
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    try {
      return new TextDecoder('windows-1252').decode(bytes);
    } catch {
      return new TextDecoder('utf-8').decode(bytes);
    }
  }
}

async function readResponseWithLimit(response, maxBytes) {
  const declaredLen = Number(response.headers?.get?.('content-length') || 0);
  if (Number.isFinite(declaredLen) && declaredLen > maxBytes) {
    throw Object.assign(new Error('Conteúdo excede o tamanho máximo suportado pelo proxy.'), {
      statusCode: 413,
    });
  }

  if (response.body && typeof response.body.getReader === 'function') {
    const reader = response.body.getReader();
    const chunks = [];
    let total = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > maxBytes) {
          try {
            await reader.cancel();
          } catch {
            // ignore cancel error
          }
          throw Object.assign(new Error('Conteúdo excede o tamanho máximo suportado pelo proxy.'), {
            statusCode: 413,
          });
        }
        chunks.push(value);
      }
    }

    const merged = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return merged.buffer;
  }

  const ab = await response.arrayBuffer();
  if (ab.byteLength > maxBytes) {
    throw Object.assign(new Error('Conteúdo excede o tamanho máximo suportado pelo proxy.'), {
      statusCode: 413,
    });
  }
  return ab;
}

function setCommonHeaders(res, extra = {}) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  for (const [k, v] of Object.entries(extra)) {
    res.setHeader(k, v);
  }
}

function sendJson(res, status, payload) {
  setCommonHeaders(res, { 'Content-Type': 'application/json; charset=utf-8' });
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    return res.status(status).json(payload);
  }
  res.statusCode = status;
  res.end(JSON.stringify(payload));
  return undefined;
}

function sendText(res, status, text, contentType) {
  setCommonHeaders(res, {
    'Content-Type': contentType,
    'Cache-Control': 's-maxage=86400, stale-while-revalidate',
  });
  if (typeof res.status === 'function' && typeof res.send === 'function') {
    return res.status(status).send(text);
  }
  res.statusCode = status;
  res.end(text);
  return undefined;
}

export function createLibraryProxyHandler(deps = {}) {
  const fetchImpl = deps.fetchImpl || fetch;
  const maxBytes = typeof deps.maxBytes === 'number' ? deps.maxBytes : MAX_RESPONSE_BYTES;

  return async function handler(req, res) {
    if (req.method === 'OPTIONS') {
      setCommonHeaders(res);
      if (typeof res.status === 'function' && typeof res.end === 'function') {
        return res.status(204).end();
      }
      res.statusCode = 204;
      res.end();
      return undefined;
    }

    if (req.method !== 'GET') {
      return sendJson(res, 405, { error: 'Método não permitido. Use GET.' });
    }

    let rawTargetUrl = req.query?.url;
    if (!rawTargetUrl && typeof req.url === 'string') {
      try {
        const parsedReqUrl = new URL(req.url, 'http://localhost');
        rawTargetUrl = parsedReqUrl.searchParams.get('url');
      } catch {
        rawTargetUrl = null;
      }
    }
    if (Array.isArray(rawTargetUrl)) {
      rawTargetUrl = rawTargetUrl[0];
    }

    const initialValidation = validateLibraryProxyUrl(rawTargetUrl);
    if (!initialValidation.ok) {
      return sendJson(res, initialValidation.status, { error: initialValidation.error });
    }

    let currentUrl = initialValidation.url;

    try {
      let upstreamResponse = null;

      for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
        const response = await fetchImpl(currentUrl, {
          method: 'GET',
          redirect: 'manual',
          headers: {
            'User-Agent': PROXY_USER_AGENT,
            Accept: 'text/plain, text/html, application/json;q=0.9, */*;q=0.5',
            'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.5',
          },
          signal:
            typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
              ? AbortSignal.timeout(FETCH_TIMEOUT_MS)
              : undefined,
        });

        const isRedirect =
          response.status >= 300 &&
          response.status < 400 &&
          Boolean(response.headers?.get?.('location'));

        if (!isRedirect) {
          upstreamResponse = response;
          break;
        }

        if (hop === MAX_REDIRECTS) {
          return sendJson(res, 502, { error: 'Número máximo de redirecionamentos excedido.' });
        }

        const rawLocation = response.headers.get('location');
        let resolvedNext;
        try {
          resolvedNext = new URL(rawLocation, currentUrl).toString();
        } catch {
          return sendJson(res, 502, { error: 'Redirecionamento inválido retornado pela origem.' });
        }

        const hopValidation = validateLibraryProxyUrl(resolvedNext);
        if (!hopValidation.ok) {
          return sendJson(res, 403, {
            error: 'Redirecionamento bloqueado para domínio fora da lista permitida.',
          });
        }
        currentUrl = hopValidation.url;
      }

      if (!upstreamResponse) {
        return sendJson(res, 502, { error: 'Nenhuma resposta válida recebida da origem.' });
      }

      if (!upstreamResponse.ok) {
        return sendJson(res, upstreamResponse.status >= 400 && upstreamResponse.status < 500 ? upstreamResponse.status : 502, {
          error: `A origem retornou status ${upstreamResponse.status}.`,
        });
      }

      const rawContentType = upstreamResponse.headers?.get?.('content-type') || '';
      const buffer = await readResponseWithLimit(upstreamResponse, maxBytes);
      const utf8Text = decodeBufferToUtf8String(buffer, rawContentType);

      const isJson = rawContentType.toLowerCase().includes('application/json');
      const outContentType = isJson
        ? 'application/json; charset=utf-8'
        : 'text/plain; charset=utf-8';

      return sendText(res, 200, utf8Text, outContentType);
    } catch (err) {
      if (err && typeof err === 'object' && err.statusCode === 413) {
        return sendJson(res, 413, { error: err.message });
      }
      if (err && typeof err === 'object' && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
        return sendJson(res, 504, { error: 'Tempo esgotado ao baixar conteúdo da biblioteca externa.' });
      }
      return sendJson(res, 502, {
        error: 'Não foi possível obter o conteúdo da fonte externa no momento.',
      });
    }
  };
}

const handler = createLibraryProxyHandler();
export default handler;
