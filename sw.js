const CACHE = 'black-ops-v1';
const ASSETS = ['./', './index.html', './game.js', './manifest.json', './icons/icon.svg',
  'https://cdn.jsdelivr.net/npm/phaser@3.60.0/dist/phaser.min.js'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS))); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))); self.clients.claim(); });
self.addEventListener('fetch', e => { e.respondWith(caches.match(e.request).then(cached => cached || fetch(e.request))); });
