// Renders the buy-menu / inventory pictures once (index.html?makethumbs) and saves them as <out>/<id>.png;
// then: python3 tools/thumbs_webp.py <out> (→ <id>.webp, PNGs removed).
// usage: node tools/thumbs.mjs <url of dist/index.html> <out dir>
import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'fs';
const [url, out] = process.argv.slice(2);
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage();
await p.addInitScript(() => { localStorage.setItem('tacticalstrike.settings', JSON.stringify({ version: 1, texQuality: '2k' })); });
await p.goto(url + '?makethumbs');
await p.waitForFunction(() => window.__TS && window.__TS.ready && window.__thumbs, null, { timeout: 300000 });
const thumbs = await p.evaluate(() => window.__thumbs);
fs.mkdirSync(out, { recursive: true });
// PNG here; tools/thumbs_webp.py turns them into WebP
for (const [id, d] of Object.entries(thumbs)) fs.writeFileSync(`${out}/${id}.png`, Buffer.from(d.split(',')[1], 'base64'));
console.log(Object.keys(thumbs).length, 'thumbs:', Object.keys(thumbs).join(' '));
await b.close();
