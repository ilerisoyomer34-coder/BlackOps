// Tactical Strike service worker — offline play after the first load.
//  - app shell (page, game code, manifest, icons): network first, always revalidated with the server
//    (cache: 'no-cache'), cache only as offline fallback → a new build arrives on the next start
//  - assets (models, textures): cache first in a cache named after the asset hash → downloaded once per asset version
//  - fonts: stale-while-revalidate
const VERSION = '398a51283e', ASSET_V = 'dbed061922';
const SHELL = `ts-shell-${VERSION}`, ASSETS = `ts-assets-${ASSET_V}`, FONTS = 'ts-fonts-v1';
// 'black-ops-v1': cache of the earlier game that was published at the same GitHub Pages address
const CORE = ['./', 'index.html', 'version.json', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(CORE.map(u => new Request(u, { cache: 'reload' })))).catch(() => { }).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => (k.startsWith('ts-shell-') && k !== SHELL) || (k.startsWith('ts-assets-') && k !== ASSETS) || k === 'black-ops-v1').map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('message', e => {
  if (e.data?.type !== 'cache' || !Array.isArray(e.data.urls)) return;
  e.waitUntil(caches.open(ASSETS).then(async c => { for (const u of e.data.urls) { if (await c.match(u, { ignoreSearch: true })) continue; try { const r = await fetch(u, { cache: 'no-cache' }); if (r.ok) await c.put(u, r); } catch { /* offline */ } } }));
});
self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === location.origin) {
    if (url.pathname.includes('/assets/')) e.respondWith(cacheFirst(req, ASSETS));
    else e.respondWith(networkFirst(req, SHELL));
  } else if (/fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) e.respondWith(staleWhileRevalidate(req, FONTS));
});
async function cacheFirst(req, name) {
  const c = await caches.open(name); const hit = await c.match(req, { ignoreSearch: true }); if (hit) return hit;
  const res = await fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }); if (res.ok) c.put(req, res.clone()); return res;
}
async function networkFirst(req, name) {
  const c = await caches.open(name);
  // version.json is asked for with a changing ?t= on every start: keep one entry for it, not one per start
  const key = new URL(req.url).pathname.endsWith('/version.json') ? new URL('version.json', self.registration.scope).href : req;
  try { const res = await fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }); if (res.ok) c.put(key, res.clone()); return res; }
  catch (err) { const hit = await c.match(req, { ignoreSearch: true }) || (req.mode === 'navigate' ? await c.match('index.html') : null); if (hit) return hit; throw err; }
}
async function staleWhileRevalidate(req, name) {
  const c = await caches.open(name); const hit = await c.match(req);
  const net = fetch(req).then(res => { if (res.ok || res.type === 'opaque') c.put(req, res.clone()); return res; }).catch(() => hit);
  return hit || net;
}
