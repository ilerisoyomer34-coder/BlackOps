// Builds game.js next to index.html so the repository root is directly playable (GitHub Pages: main / root).
import * as esbuild from 'esbuild';
await esbuild.build({ entryPoints: ['src/main.ts'], bundle: true, format: 'esm', minify: true, sourcemap: false, target: 'es2020', outfile: 'game.js', logLevel: 'info' });
