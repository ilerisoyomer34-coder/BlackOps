import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'fs';
const steps = JSON.parse(process.argv[2] || '[]');
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--autoplay-policy=no-user-gesture-required'] });
const p = await b.newPage({ viewport: { width: 1280, height: 720 } });
const errs = [];
if (process.env.TIER) await p.addInitScript(t => { try { const k = 'tacticalstrike.settings'; const o = JSON.parse(localStorage.getItem(k) || 'null') || { version: 1 }; o.texQuality = t; localStorage.setItem(k, JSON.stringify(o)); } catch (e) {} }, process.env.TIER);
p.on('response', r => { if (r.status() === 404) errs.push('404 ' + r.url()); });
p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ': ' + m.text()); });
p.on('pageerror', e => errs.push('pageerror: ' + e.message + '\n' + (e.stack||'').split('\n').slice(0,4).join('\n')));
const t0 = Date.now();
await p.goto('http://localhost:8099/game/dist/index.html');
await p.waitForFunction(() => window.__TS && window.__TS.ready, null, { timeout: 240000 });
console.log('boot ms', Date.now() - t0);
for (const s of steps) {
  if (s.shot) { await p.screenshot({ path: '/home/claude/shots/' + s.shot + '.jpg', type: 'jpeg', quality: 80 }); console.log('shot', s.shot); }
  if (s.eval) { const r = await p.evaluate(s.eval); if (r !== undefined) console.log('eval:', typeof r === 'string' ? r : JSON.stringify(r, null, 0).slice(0, 3000)); }
  if (s.wait) await p.waitForTimeout(s.wait);
  if (s.click) await p.click(s.click);
}
console.log('errors:', errs.slice(0, 15).join('\n'));
await b.close();
