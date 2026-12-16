import { chromium } from '/opt/npm-tools/node_modules/playwright/index.mjs';
import fs from 'fs';
const b = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 1400, height: 520 } });
p.on('pageerror', e => console.log('ERR', e.message)); p.on('console', m => { if (m.type() !== 'log' || m.text().startsWith('[')) console.log(m.type(), m.text()); });
await p.goto('http://localhost:8099/game/dist/chars.html'); await p.waitForFunction(() => window.ready);
await p.evaluate(t => { window.tier = t; }, process.env.TIER || '1k');
console.log(JSON.stringify(await p.evaluate(() => window.boot())));
const jobs = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
for (const j of jobs) {
  const r = await p.evaluate(j => j.arms ? window.arms(j.arms, j.hr, j.hl, j.left ?? true, j.look) : { img: window.lineup(j.spec, j.cam) }, j);
  fs.writeFileSync(j.out, Buffer.from(r.img.split(',')[1], 'base64')); if (r.ok !== undefined) console.log(j.out, 'ok', r.ok, JSON.stringify(r.dbg));
}
await b.close();
