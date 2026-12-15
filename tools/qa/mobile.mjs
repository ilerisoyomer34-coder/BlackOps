import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
const out = (...a) => console.log(...a);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await b.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36' });
const p = await ctx.newPage(); const errs = [];
p.on('pageerror', e => errs.push('pageerror ' + e.message)); p.on('response', r => { if (r.status() >= 400 && !r.url().includes('fonts')) errs.push(r.status() + ' ' + r.url()); });
const URL = 'http://localhost:8099/game/dist/index.html';
await p.goto(URL); await p.waitForFunction(() => window.__TS && window.__TS.ready, null, { timeout: 240000 });
await p.waitForTimeout(800);
await p.screenshot({ path: '/home/claude/shots/m_menu.jpg', type: 'jpeg', quality: 75 });
out('touch class', await p.evaluate(() => document.body.classList.contains('touch')));
out('defaults', await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('tacticalstrike.settings') || 'null'); return s ? 'saved' : 'unsaved'; }));
const sw = await p.evaluate(async () => { const r = await Promise.race([navigator.serviceWorker.ready.then(r => !!r.active), new Promise(r => setTimeout(() => r('timeout'), 8000))]); return r; });
out('sw ready', sw);
const man = await p.evaluate(async () => { const r = await fetch('manifest.webmanifest'); const j = await r.json(); return j.name + ' ' + j.display + ' ' + j.orientation + ' icons ' + j.icons.length; }); out('manifest', man);
// start a match by tapping the start button
await p.tap('#sStart'); await p.waitForTimeout(7000);
await p.screenshot({ path: '/home/claude/shots/m_hud.jpg', type: 'jpeg', quality: 75 });
const cdp = await ctx.newCDPSession(p);
const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y, id]) => ({ x, y, id, radiusX: 4, radiusY: 4, force: 1 })) });
const st = () => p.evaluate(() => { const g = window.__TS.game(); const pl = g.player; return { x: +pl.pos.x.toFixed(2), z: +pl.pos.z.toFixed(2), yaw: +pl.yaw.toFixed(3), slot: pl.slot, mag: pl.current()?.mag, state: g.state, onGround: pl.onGround, scr: document.querySelector('.screen.on')?.id, touchOn: document.getElementById('touch').classList.contains('on'), buy: document.getElementById('buy').classList.contains('on') }; });
await p.evaluate(() => { const g = window.__TS.game(); g.state = 'live'; g.stateEnd = g.time + 100; });
out('start', JSON.stringify(await st()));
// joystick forward
await touch('touchStart', [[140, 300, 1]]); for (let i = 1; i <= 6; i++) { await touch('touchMove', [[140, 300 - i * 10, 1]]); await p.waitForTimeout(40); }
await p.waitForTimeout(1500); out('after stick fwd', JSON.stringify(await st()));
await p.screenshot({ path: '/home/claude/shots/m_stick.jpg', type: 'jpeg', quality: 75 });
await touch('touchEnd', []);
// look drag on the right side
const y0 = (await st()).yaw;
await touch('touchStart', [[560, 160, 2]]); for (let i = 1; i <= 8; i++) { await touch('touchMove', [[560 + i * 10, 160, 2]]); await p.waitForTimeout(30); } await touch('touchEnd', []);
await p.waitForTimeout(200); out('yaw change (deg)', (((await st()).yaw - y0) * 57.3).toFixed(1));
// fire button
const box = async sel => { const r = await p.evaluate(s => { const e = document.querySelector(s); const b = e.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2, b.width]; }, sel); return r; };
await p.evaluate(() => window.__TS.equip('ak47')); await p.waitForTimeout(1500);
const m0 = (await st()).mag; const [fx, fy, fw] = await box('#touch .fire');
await touch('touchStart', [[fx, fy, 3]]); await p.waitForTimeout(600); await touch('touchEnd', []);
out('fire button size', fw.toFixed(0), 'mag', m0, '->', (await st()).mag);
// jump
const [jx, jy] = await box('#touch .jump'); await touch('touchStart', [[jx, jy, 4]]); await touch('touchEnd', []); await p.waitForTimeout(150); out('after jump onGround', (await st()).onGround);
await p.waitForTimeout(900);
// weapon bar: tap secondary
const bar = await p.evaluate(() => [...document.querySelectorAll('#tBar button')].map(b => b.dataset.slot + ':' + b.textContent));
out('weapon bar', bar.join(' | '));
const [sx, sy] = await box('#tBar button[data-slot="secondary"]'); await touch('touchStart', [[sx, sy, 5]]); await touch('touchEnd', []); await p.waitForTimeout(400); out('slot after tap', (await st()).slot);
// buy
await p.evaluate(() => { const g = window.__TS.game(); g.state = 'freeze'; g.stateEnd = g.time + 30; const w = g.world.rectWorld(g.world.buyZones[g.player.team]); window.__TS.pose((w.x0 + w.x1) / 2, g.player.pos.y, (w.z0 + w.z1) / 2, g.player.yaw, 0); });
const [bx, by] = await box('#touch .buy'); await touch('touchStart', [[bx, by, 6]]); await touch('touchEnd', []); await p.waitForTimeout(500);
out('buy open', JSON.stringify(await st()));
await p.screenshot({ path: '/home/claude/shots/m_buy.jpg', type: 'jpeg', quality: 75 });
await (async () => { const [cx, cy] = await box('#buyClose'); await touch('touchStart', [[cx, cy, 9]]); await touch('touchEnd', []); await p.tap('#buyClose').catch(() => {}); })(); await p.waitForTimeout(400); out('buy closed', JSON.stringify(await st()));
// pause
const [px, py] = await box('#touch .pause'); await touch('touchStart', [[px, py, 7]]); await touch('touchEnd', []); await p.waitForTimeout(500);
out('pause', JSON.stringify(await st()));
await p.screenshot({ path: '/home/claude/shots/m_pause.jpg', type: 'jpeg', quality: 75 });
await p.tap('#resume'); await p.waitForTimeout(400); out('resumed', JSON.stringify(await st()));
// portrait
await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(400);
await p.screenshot({ path: '/home/claude/shots/m_portrait.jpg', type: 'jpeg', quality: 70 });
out('rotate overlay', await p.evaluate(() => getComputedStyle(document.getElementById('rotate')).display));
await p.setViewportSize({ width: 844, height: 390 });
// offline: reload twice (2nd load goes through the worker), then offline
await p.waitForTimeout(2500);
await p.reload(); await p.waitForFunction(() => window.__TS && window.__TS.ready, null, { timeout: 240000 }); await p.waitForTimeout(2500);
out('controlled', await p.evaluate(() => !!navigator.serviceWorker.controller));
out('cached assets', await p.evaluate(async () => { const c = await caches.open('ts-assets-v1'); return (await c.keys()).length; }));
await ctx.setOffline(true);
await p.reload(); let offOk = false; try { await p.waitForFunction(() => window.__TS && window.__TS.ready, null, { timeout: 120000 }); offOk = true; } catch { }
out('offline boot', offOk);
await p.screenshot({ path: '/home/claude/shots/m_offline.jpg', type: 'jpeg', quality: 75 });
out('errors', errs.filter(e => !/ERR_INTERNET_DISCONNECTED|net::/.test(e)).slice(0, 10).join(' || '));
await b.close();
