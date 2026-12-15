// Builds game.js next to index.html so the repository root is directly playable (GitHub Pages: main / root),
// and stamps the service worker with a build hash so installed apps pick up new versions.
import * as esbuild from 'esbuild';
import fs from 'fs';
import crypto from 'crypto';
await esbuild.build({ entryPoints: ['src/main.ts'], bundle: true, format: 'esm', minify: true, sourcemap: false, target: 'es2020', outfile: 'game.js', logLevel: 'info' });
const hash = crypto.createHash('sha1').update(fs.readFileSync('game.js')).update(fs.readFileSync('index.html')).digest('hex').slice(0, 10);
fs.writeFileSync('sw.js', fs.readFileSync('tools/sw.template.js', 'utf8').replace('__BUILD__', hash));
