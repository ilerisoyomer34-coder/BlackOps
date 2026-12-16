// Progressive Web App: service worker (offline play after the first load) + install prompt.
export const pwa = {
  deferred: null as any,
  installed: false,
  onChange: () => { },
  get standalone() { return matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches || (navigator as any).standalone === true; },
  get ios() { return /iPhone|iPad|iPod/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1); },
  /** Android/desktop Chrome: native prompt available. iOS: manual "Add to Home Screen". */
  get canPrompt() { return !!this.deferred; },
  get showInstall() { return !this.standalone && !this.installed && (this.canPrompt || this.ios); },
  async install() {
    if (!this.deferred) return false;
    this.deferred.prompt(); const r = await this.deferred.userChoice.catch(() => null);
    this.deferred = null; if (r?.outcome === 'accepted') this.installed = true; this.onChange(); return r?.outcome === 'accepted';
  },
};

export function initPWA() {
  addEventListener('beforeinstallprompt', (e: any) => { e.preventDefault(); pwa.deferred = e; pwa.onChange(); });
  addEventListener('appinstalled', () => { pwa.installed = true; pwa.deferred = null; pwa.onChange(); });
  // only where a worker is allowed (https / localhost, not inside sandboxed frames)
  const ok = 'serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1');
  if (!ok) return;
  // A page started by an older worker reloads once when the new build's worker takes over (only right after start,
  // never in the middle of a match), so an update shows up at once instead of on the following visit.
  const hadController = !!navigator.serviceWorker.controller, t0 = performance.now(); let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !reloaded && performance.now() - t0 < 30000) { reloaded = true; location.reload(); } });
  const register = () => { navigator.serviceWorker.register('sw.js', { scope: './', updateViaCache: 'none' }).then(r => r.update().catch(() => { })).catch(() => { /* blocked (e.g. sandboxed preview) */ }); };
  // game.js is imported by the page's loader, often after the load event has already fired
  if (document.readyState === 'complete') register(); else addEventListener('load', register);
}

/** After boot: hand the worker every model / texture this first visit already downloaded, so the next start works offline. */
export function cacheLoadedAssets() {
  if (!('serviceWorker' in navigator) || !navigator.serviceWorker.getRegistration) return;
  navigator.serviceWorker.getRegistration().then(reg => {
    if (!reg) return;
    const send = (w: ServiceWorker | null) => { if (!w) return; const urls = (performance.getEntriesByType('resource') as PerformanceResourceTiming[]).map(e => e.name).filter(u => u.startsWith(location.origin) && u.includes('/assets/')); w.postMessage({ type: 'cache', urls }); };
    if (reg.active) send(reg.active); else navigator.serviceWorker.ready.then(r => send(r.active));
  }).catch(() => { });
}
