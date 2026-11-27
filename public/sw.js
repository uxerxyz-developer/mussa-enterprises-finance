/* Mussa Ledger — Service Worker
 * Strategy:
 *  - App shell (navigations): Network-first with HTTP-cache revalidation (cache:'no-cache'),
 *    ~6s timeout, offline fallback to cached shell.
 *  - /assets/* (Vite hashed, immutable): Cache-First
 *  - Icons / manifest / misc same-origin: Stale-While-Revalidate
 *  - Google Fonts: Cache-First
 *  - /api/*, /_serverFn*, /_server/*, WebSockets, Supabase, Gemini: Network-ONLY
 *  - Requests with X-Update-Check header bypass SW entirely (used by update checker)
 *
 * Update model:
 *  - New SW installs but does NOT skipWaiting — it stays "waiting".
 *  - Client detects new version (via SW message OR HTML signature diff) and shows
 *    "Update Now" toast; clicking it posts SKIP_WAITING.
 *  - New SW activates → clients.claim() → controllerchange → page reloads.
 *  - Independently, on every successful navigation fetch the SW compares the
 *    fetched HTML signature with the previously stored one and (if different)
 *    notifies all window clients with `{ type: 'APP_UPDATED' }` — this covers
 *    the case where sw.js itself did NOT change but the app bundle did.
 *
 * VERSION / cache busting:
 *  - Bump `VERSION` on every release OR inject at build time via a Vite plugin
 *    (see comment at bottom). Cache names are derived from VERSION, so a bumped
 *    VERSION gives you a guaranteed cache purge on activate.
 */

const VERSION = 'v1.7.8'; // sync with src/lib/version.ts
const PRECACHE = `mussa-precache-${VERSION}`;
const RUNTIME  = `mussa-runtime-${VERSION}`;
const FONTS    = `mussa-fonts-${VERSION}`;
const SIG_CACHE = 'mussa-meta'; // stable, NOT versioned — persists across releases
const SHELL_KEY = '/';
const SIG_KEY = '/__app-sig';
const NAV_TIMEOUT_MS = 6000;

const PRECACHE_URLS = [
  '/',
  '/manifest.webmanifest',
  '/favicon.ico',
  '/favicon.png',
  '/icon-192.png',
  '/icon-512.png',
  '/icon-maskable-512.png',
  '/apple-touch-icon.png',
];

/* ---------------- install ---------------- */
self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(PRECACHE);
    await Promise.all(
      PRECACHE_URLS.map(async (url) => {
        try {
          const res = await fetch(new Request(url, { cache: 'reload' }));
          if (res && res.ok) await cache.put(url, res);
        } catch (_) { /* one failing file must not block install */ }
      })
    );
    // Deliberately NO skipWaiting() — the user controls when to activate.
  })());
});

/* ---------------- activate ---------------- */
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    // Keep current caches + the stable signature cache; purge everything else.
    const keep = new Set([PRECACHE, RUNTIME, FONTS, SIG_CACHE]);
    const keys = await caches.keys();
    await Promise.all(
      keys.filter((k) => !keep.has(k)).map((k) => caches.delete(k))
    );
    await self.clients.claim();
  })());
});

/* ---------------- message (update flow) ---------------- */
self.addEventListener('message', (event) => {
  const data = event.data;

  // Support both legacy string and structured { type } payloads.
  if (data === 'SKIP_WAITING' || (data && data.type === 'SKIP_WAITING')) {
    self.skipWaiting();
    return;
  }

  if (data && data.type === 'CLEAR_RUNTIME') {
    event.waitUntil(caches.delete(RUNTIME));
    return;
  }

  if (data && data.type === 'GET_VERSION') {
    try { event.source?.postMessage?.({ type: 'VERSION', version: VERSION }); } catch {}
    return;
  }
});

/* ---------------- fetch ---------------- */
self.addEventListener('fetch', (event) => {
  const req = event.request;

  if (req.method !== 'GET') return;
  if (req.headers.has('range')) return;

  // Let the update-checker talk to the network directly (bypass all caches).
  if (req.headers.has('x-update-check')) return;

  let url;
  try { url = new URL(req.url); } catch { return; }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  if (isNetworkOnly(url)) return;

  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(cacheFirst(req, FONTS));
    return;
  }

  if (req.mode === 'navigate') {
    event.respondWith(handleNavigation(req, event));
    return;
  }

  // Vite output in /assets/ is content-hashed -> safe to cache-first.
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(cacheFirst(req, RUNTIME));
    return;
  }

  if (url.pathname === '/manifest.webmanifest') {
    event.respondWith(staleWhileRevalidate(req, RUNTIME));
    return;
  }

  if (/\.(?:png|jpe?g|svg|gif|webp|avif|ico|woff2?)$/i.test(url.pathname)) {
    event.respondWith(staleWhileRevalidate(req, RUNTIME));
    return;
  }

  if (url.origin === self.location.origin) {
    event.respondWith(staleWhileRevalidate(req, RUNTIME));
  }
});

function isNetworkOnly(url) {
  const p = url.pathname;
  const h = url.hostname;
  if (p.startsWith('/api/')) return true;
  if (p.startsWith('/_serverFn')) return true;
  if (p.startsWith('/_server/')) return true;
  if (p.startsWith('/ws') || p.startsWith('/socket')) return true;
  if (h.includes('generativelanguage.googleapis.com')) return true;
  if (h.includes('gemini') && h.includes('google')) return true;
  if (h.endsWith('supabase.co') || h.includes('supabase')) return true;
  if (h.endsWith('googleapis.com') && !h.startsWith('fonts.')) return true;
  return false;
}

/* ---------------- navigation ---------------- */
async function handleNavigation(request, event) {
  const runtime = await caches.open(RUNTIME);
  const isRoot = request.url === new URL('/', self.location.origin).href;

  // Network-first with HTTP cache revalidation — 'no-cache' guarantees the
  // browser revalidates with the server instead of serving a stale HTML shell.
  const networkPromise = fetch(request, { cache: 'no-cache' })
    .then((res) => {
      if (res && res.ok) {
        runtime.put(request, res.clone());
        if (isRoot) runtime.put(SHELL_KEY, res.clone());
      }
      return res;
    })
    .catch(() => null);

  const timeoutPromise = new Promise((resolve) =>
    setTimeout(() => resolve(null), NAV_TIMEOUT_MS)
  );

  const fresh = await Promise.race([networkPromise, timeoutPromise]);

  if (fresh && fresh.ok) {
    // Side-effect: compare HTML signature with previously stored one.
    // If it changed, notify all clients — this is our update detector when
    // sw.js itself is unchanged between deploys.
    event.waitUntil(detectVersionChange(fresh.clone()));
    return fresh;
  }

  // Offline / slow network fallback
  return (
    (await runtime.match(request)) ||
    (await runtime.match(SHELL_KEY)) ||
    (await caches.match(SHELL_KEY)) ||
    offlineResponse()
  );
}

/* ---------------- version-change detection ---------------- */
function extractSignature(html) {
  const scripts = (html.match(/\/assets\/[A-Za-z0-9_\-.]+\.js/g) || []).sort();
  if (scripts.length) return `s:${scripts.join('|')}`;
  const meta =
    html.match(/<meta\s+name=["']app-version["']\s+content=["']([^"']+)["']/i) ||
    html.match(/<meta\s+content=["']([^"']+)["']\s+name=["']app-version["']/i);
  if (meta) return `v:${meta[1]}`;
  return '';
}

async function readStoredSig() {
  try {
    const c = await caches.open(SIG_CACHE);
    const r = await c.match(SIG_KEY);
    return r ? await r.text() : '';
  } catch { return ''; }
}

async function writeStoredSig(sig) {
  if (!sig) return;
  try {
    const c = await caches.open(SIG_CACHE);
    await c.put(SIG_KEY, new Response(sig));
  } catch { /* ignore */ }
}

async function detectVersionChange(response) {
  try {
    const html = await response.text();
    const sig = extractSignature(html);
    if (!sig) return;
    const stored = await readStoredSig();
    if (stored && stored !== sig) {
      const clients = await self.clients.matchAll({ type: 'window' });
      clients.forEach((c) => {
        try { c.postMessage({ type: 'APP_UPDATED', sig }); } catch {}
      });
    }
    await writeStoredSig(sig);
  } catch { /* ignore */ }
}

/* ---------------- strategies ---------------- */
async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;
  try {
    const res = await fetch(request);
    if (res && (res.ok || res.type === 'opaque')) cache.put(request, res.clone());
    return res;
  } catch {
    return Response.error();
  }
}

async function staleWhileRevalidate(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  const network = fetch(request)
    .then((res) => {
      if (res && (res.ok || res.type === 'opaque')) cache.put(request, res.clone());
      return res;
    })
    .catch(() => null);
  return cached || (await network) || Response.error();
}

function offlineResponse() {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Offline — Mussa Ledger</title>
<style>
  html,body{margin:0;height:100%;background:#D8DBE8;color:#1f2a3d;
    font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}
  .wrap{min-height:100%;display:grid;place-items:center;padding:24px;text-align:center}
  h1{margin:0 0 8px;font-size:1.35rem}
  p{margin:0 0 16px;opacity:.75;font-size:.95rem}
  button{padding:10px 18px;border:0;border-radius:10px;background:#1f2a3d;color:#fff;
    font-weight:600;cursor:pointer}
</style></head><body><div class="wrap"><div>
  <h1>You're offline</h1>
  <p>App cache nahi mila. Pehli dafa online kholein, phir offline chalega.</p>
  <button onclick="location.reload()">Retry</button>
</div></div></body></html>`;
  return new Response(html, {
    status: 200,
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  });
}

/* --------------------------------------------------------------------------
 * BUILD-TIME VERSION INJECTION (recommended)
 *
 * The fundamental rule: the browser only reinstalls the SW when sw.js changes
 * byte-for-byte. To guarantee that on every deploy, inject a build hash into
 * `VERSION` at build time. Add this tiny Vite plugin to vite.config.ts:
 *
 *   import { readFileSync, writeFileSync } from 'node:fs';
 *   import { createHash } from 'node:crypto';
 *
 *   const swVersionPlugin = () => ({
 *     name: 'sw-version',
 *     closeBundle() {
 *       const file = 'dist/sw.js';
 *       const src = readFileSync(file, 'utf8');
 *       const hash = createHash('sha1')
 *         .update(readFileSync('dist/index.html'))
 *         .digest('hex')
 *         .slice(0, 8);
 *       writeFileSync(
 *         file,
 *         src.replace(/const VERSION = '[^']+';/, `const VERSION = 'v-${hash}';`)
 *       );
 *     },
 *   });
 *
 * Alternatively bump the VERSION string manually on each release.
 * Even without either, the APP_UPDATED message + HTML signature comparison in
 * update.ts keeps update detection working reliably.
 * -------------------------------------------------------------------------- */
