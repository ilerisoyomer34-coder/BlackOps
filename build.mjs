import * as esbuild from 'esbuild';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
for (const d of ['chars', 'models', 'thumbs']) fs.rmSync(`dist/assets/${d}`, { recursive: true, force: true });
fs.cpSync('public/assets/models', 'dist/assets/models', { recursive: true });
fs.cpSync('public/assets/chars', 'dist/assets/chars', { recursive: true });
fs.cpSync('public/assets/thumbs', 'dist/assets/thumbs', { recursive: true });
// Asset version: content hash of every model / texture. Asset URLs carry ?v=<hash> and the service worker's
// asset cache is named after it, so changed files are fetched again while unchanged builds keep the phone's copy.
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
const ah = crypto.createHash('sha1');
for (const f of walk('dist/assets').sort()) ah.update(f).update(fs.readFileSync(f));
const assetV = ah.digest('hex').slice(0, 10);
const d = new Date(); const date = `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`;
await esbuild.build({ entryPoints: ['src/main.ts'], bundle: true, format: 'esm', minify: process.argv.includes('--min'), sourcemap: false, target: 'es2020', outfile: 'dist/game.js', logLevel: 'info', define: { __ASSET_V__: JSON.stringify(assetV) } });
const jsV = crypto.createHash('sha1').update(fs.readFileSync('dist/game.js')).digest('hex').slice(0, 10);
// index.html: game.js?v=<hash> so no browser or proxy cache can hand out an older build; version shown in the menu
fs.writeFileSync('dist/index.html', fs.readFileSync('public/index.html', 'utf8')
  .replace("'__JSV__'", `'${jsV}'`).replace('__VERSION__', `${date} · ${jsV.slice(0, 6)}`));
fs.writeFileSync('dist/version.json', JSON.stringify({ v: jsV }) + '\n');
// PWA: manifest, icons, service worker stamped with the build and asset hashes
fs.copyFileSync('public/manifest.webmanifest', 'dist/manifest.webmanifest');
fs.cpSync('public/icons', 'dist/icons', { recursive: true });
const build = crypto.createHash('sha1').update(fs.readFileSync('dist/game.js')).update(fs.readFileSync('dist/index.html')).digest('hex').slice(0, 10);
fs.writeFileSync('dist/sw.js', fs.readFileSync('public/sw.js', 'utf8').replace('__BUILD__', build).replace('__ASSETS__', assetV));
console.log(`build ${build} · game.js ${jsV} · assets ${assetV}`);
if (process.argv.includes('--preview')) await esbuild.build({ entryPoints: ['preview/chars.ts'], bundle: true, format: 'esm', target: 'es2020', outfile: 'dist/chars_preview.js', logLevel: 'warning', define: { __ASSET_V__: JSON.stringify(assetV) } });
