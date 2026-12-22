/* RobVox Offline-First Service Worker + Android Web Share Target
 * Autor, Programador e Proprietário: Robert Wagner Santos Barbosa • Dezembro de 2026
 */

const STATIC_CACHE = 'robvox-static-v16';
const FONT_CACHE = 'robvox-fonts-v1';
const SHARE_CACHE = 'robvox-share-target-v1';
const VOICE_MODELS_CACHE = 'robvox-voice-models-v1';

const APP_SHELL_URLS = [
  '/',
  '/privacidade.html',
  '/manifest.webmanifest',
  '/manifest.json',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/pwa-maskable-512x512.png',
  '/apple-touch-icon.png',
];

function isPreservedOfflineModelCache(cacheKey) {
  const lower = cacheKey.toLowerCase();
  return (
    lower === VOICE_MODELS_CACHE ||
    lower === 'robvox-v2-binary-disk-cache' ||
    lower === 'kokoro-voices' ||
    lower.includes('transformers') ||
    lower.includes('piper') ||
    lower.includes('robvox-voice-models')
  );
}

/**
 * Mandatory Network-Only Bypass:
 * Never intercept or cache Supabase API calls (/rest/v1/*, /auth/v1/*, *.supabase.co),
 * authenticated requests, external voice model hosts, CDN-LFS, jsDelivr, .onnx/.wasm/.bin files,
 * online translation APIs, or non-GET requests.
 */
function shouldBypassNetworkOnly(request, url) {
  const host = url.hostname.toLowerCase();
  const path = url.pathname.toLowerCase();

  // Bypass all non-GET requests (POST/PUT/PATCH/DELETE)
  if (request.method !== 'GET') return true;

  // Bypass ALL Supabase API traffic (REST, Auth, Storage, Realtime, Edge Functions)
  if (
    host.endsWith('.supabase.co') ||
    host.endsWith('.supabase.in') ||
    path.startsWith('/rest/v1/') ||
    path.startsWith('/auth/v1/') ||
    path.startsWith('/storage/v1/') ||
    path.startsWith('/realtime/v1/') ||
    path.startsWith('/functions/v1/')
  ) {
    return true;
  }

  // Bypass any request carrying auth or API key headers
  if (request.headers.has('authorization') || request.headers.has('apikey')) {
    return true;
  }

  // Bypass voice model & runtime hosts completely (downloads stream directly to Cache Storage / OPFS)
  if (
    host.includes('huggingface.co') ||
    host.includes('hf.co') ||
    host.includes('cdn-lfs') ||
    host.includes('jsdelivr.net')
  ) {
    return true;
  }

  // Bypass external binary model/wasm files
  if (
    path.endsWith('.onnx') ||
    path.endsWith('.onnx.json') ||
    path.endsWith('.wasm') ||
    path.endsWith('.bin') ||
    path.endsWith('.data')
  ) {
    return true;
  }

  // Bypass online translation APIs, support endpoints, and Android Digital Asset Links
  if (
    host.includes('mymemory.translated.net') ||
    host.includes('libretranslate') ||
    host.includes('translate.googleapis.com') ||
    path.startsWith('/api/') ||
    path.startsWith('/.well-known/')
  ) {
    return true;
  }

  return false;
}

self.addEventListener('install', (event) => {
  // Ativa imediatamente o novo SW (v16) para substituir bundles antigos em cache com URL antiga do Supabase
  self.skipWaiting();
  event.waitUntil(
    caches.open(STATIC_CACHE).then((cache) =>
      Promise.all(
        APP_SHELL_URLS.map((assetUrl) =>
          cache.add(new Request(assetUrl, { cache: 'reload' })).catch(() => undefined)
        )
      )
    )
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (key) =>
                key !== STATIC_CACHE &&
                key !== FONT_CACHE &&
                key !== SHARE_CACHE &&
                !isPreservedOfflineModelCache(key)
            )
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

function isViteDevAsset(url) {
  return (
    url.pathname.startsWith('/@vite') ||
    url.pathname.startsWith('/@react-refresh') ||
    url.pathname.startsWith('/@fs/') ||
    url.pathname.startsWith('/src/') ||
    url.pathname.startsWith('/node_modules/') ||
    url.searchParams.has('t') ||
    url.searchParams.has('v')
  );
}

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // 1. Handle Android Share Menu POST /share-target for incoming PDF files
  if (event.request.method === 'POST' && url.pathname === '/share-target') {
    event.respondWith(
      (async () => {
        try {
          const formData = await event.request.formData();
          const files = formData.getAll('pdfs');
          const cache = await caches.open(SHARE_CACHE);

          let idx = 0;
          for (const entry of files) {
            if (entry && typeof entry !== 'string' && typeof entry.arrayBuffer === 'function') {
              const buffer = await entry.arrayBuffer();
              const safeName = encodeURIComponent(entry.name || `compartilhado-${idx + 1}.pdf`);
              await cache.put(
                `/shared-pdf-${Date.now()}-${idx}`,
                new Response(buffer, {
                  headers: {
                    'Content-Type': 'application/pdf',
                    'X-RobVox-Filename': safeName,
                  },
                })
              );
              idx += 1;
            }
          }
        } catch {
          // Ignore malformed share payloads and still redirect cleanly
        }
        return Response.redirect('/?shared-pdf=1', 303);
      })()
    );
    return;
  }

  // 2. Mandatory Network-Only Bypass for Supabase API, models, CDN-LFS, jsDelivr, .onnx/.wasm, translation & POSTs
  if (shouldBypassNetworkOnly(event.request, url)) {
    return;
  }

  // 3. Never intercept Vite dev modules or HMR assets
  if (url.origin === self.location.origin && isViteDevAsset(url)) {
    return;
  }

  // 4. CacheFirst for Google Fonts stylesheets & font files
  if (
    url.origin === 'https://fonts.googleapis.com' ||
    url.origin === 'https://fonts.gstatic.com'
  ) {
    event.respondWith(
      caches.open(FONT_CACHE).then(async (cache) => {
        const cached = await cache.match(event.request);
        if (cached) return cached;
        try {
          const response = await fetch(event.request);
          if (response.ok || response.type === 'opaque') {
            cache.put(event.request, response.clone());
          }
          return response;
        } catch {
          return new Response('', { status: 503 });
        }
      })
    );
    return;
  }

  // 5. Only handle same-origin app assets
  if (url.origin !== self.location.origin) return;

  // 6. NetworkFirst for navigations & same-origin assets with offline cache fallback (never cache PDFs or no-store)
  const isHtmlNavigation =
    event.request.mode === 'navigate' ||
    url.pathname === '/' ||
    url.pathname.endsWith('.html');

  const networkRequest = isHtmlNavigation
    ? new Request(event.request, { cache: 'no-store' })
    : event.request;

  event.respondWith(
    fetch(networkRequest)
      .then((response) => {
        const contentType = (response.headers.get('Content-Type') || '').toLowerCase();
        const cacheControl = (response.headers.get('Cache-Control') || '').toLowerCase();
        const isPdfPayload =
          url.pathname.toLowerCase().endsWith('.pdf') ||
          contentType.includes('application/pdf');
        const forbidsCaching = cacheControl.includes('no-store');

        if (response.ok && response.type === 'basic' && !isPdfPayload && (!forbidsCaching || isHtmlNavigation)) {
          const copy = response.clone();
          caches.open(STATIC_CACHE).then((cache) => cache.put(event.request, copy));
        }
        return response;
      })
      .catch(async () => {
        const cached = await caches.match(event.request);
        if (cached) return cached;
        if (event.request.mode === 'navigate') {
          const fallback = await caches.match('/');
          if (fallback) return fallback;
        }
        return new Response('Offline', { status: 503, statusText: 'Offline' });
      })
  );
});
