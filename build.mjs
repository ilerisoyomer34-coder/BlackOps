import * as esbuild from 'esbuild';
import fs from 'fs';
import crypto from 'crypto';
fs.rmSync('dist/assets/chars', { recursive: true, force: true }); fs.rmSync('dist/assets/models', { recursive: true, force: true });
fs.cpSync('public/assets/models', 'dist/assets/models', { recursive: true });
fs.cpSync('public/assets/chars', 'dist/assets/chars', { recursive: true });
fs.copyFileSync('public/index.html', 'dist/index.html');
await esbuild.build({ entryPoints: ['src/main.ts'], bundle: true, format: 'esm', minify: process.argv.includes('--min'), sourcemap: false, target: 'es2020', outfile: 'dist/game.js', logLevel: 'info' });
// PWA: manifest, icons, service worker stamped with a build hash (new build → new app-shell cache)
fs.copyFileSync('public/manifest.webmanifest', 'dist/manifest.webmanifest');
fs.cpSync('public/icons', 'dist/icons', { recursive: true });
const hash = crypto.createHash('sha1').update(fs.readFileSync('dist/game.js')).update(fs.readFileSync('dist/index.html')).digest('hex').slice(0, 10);
fs.writeFileSync('dist/sw.js', fs.readFileSync('public/sw.js', 'utf8').replace('__BUILD__', hash));
if (process.argv.includes('--preview')) await esbuild.build({ entryPoints: ['preview/chars.ts'], bundle: true, format: 'esm', target: 'es2020', outfile: 'dist/chars_preview.js', logLevel: 'warning' });
