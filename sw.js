// Tactical Strike service worker — offline play after the first load.
//  - app shell (page, game code, manifest, icons): network first, cache fallback → updates arrive at once
//  - assets (models, textures): cache first → loaded once, then from the phone's storage
//  - fonts: stale-while-revalidate
const VERSION = '9e0f223b1c';
const SHELL = `ts-shell-${VERSION}`, ASSETS = 'ts-assets-v1', FONTS = 'ts-fonts-v1';
const CORE = ['./', 'index.html', 'game.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('ts-shell-') && k !== SHELL).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('message', e => {
  if (e.data?.type !== 'cache' || !Array.isArray(e.data.urls)) return;
  e.waitUntil(caches.open(ASSETS).then(async c => { for (const u of e.data.urls) { if (await c.match(u, { ignoreSearch: true })) continue; try { const r = await fetch(u); if (r.ok) await c.put(u, r); } catch { /* offline */ } } }));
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
  const res = await fetch(req); if (res.ok) c.put(req, res.clone()); return res;
}
async function networkFirst(req, name) {
  const c = await caches.open(name);
  try { const res = await fetch(req); if (res.ok) c.put(req, res.clone()); return res; }
  catch (err) { const hit = await c.match(req, { ignoreSearch: true }) || (req.mode === 'navigate' ? await c.match('index.html') : null); if (hit) return hit; throw err; }
}
async function staleWhileRevalidate(req, name) {
  const c = await caches.open(name); const hit = await c.match(req);
  const net = fetch(req).then(res => { if (res.ok || res.type === 'opaque') c.put(req, res.clone()); return res; }).catch(() => hit);
  return hit || net;
}
