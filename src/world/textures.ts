// Procedural PBR-ish textures (albedo + normal) generated on canvas at load.
// Original art: no external texture files are required.
import * as THREE from 'three';
import { seeded } from '../core/core';

type RGB = [number, number, number];

function makeNoise(seed: number, period: number) {
  const r = seeded(seed);
  const g = new Float32Array(period * period);
  for (let i = 0; i < g.length; i++) g[i] = r();
  return (x: number, y: number) => {
    const xi = Math.floor(x), yi = Math.floor(y);
    const xf = x - xi, yf = y - yi;
    const x0 = ((xi % period) + period) % period, y0 = ((yi % period) + period) % period;
    const x1 = (x0 + 1) % period, y1 = (y0 + 1) % period;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = g[y0 * period + x0], b = g[y0 * period + x1], c = g[y1 * period + x0], d = g[y1 * period + x1];
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };
}
function fbm(n: (x: number, y: number) => number, x: number, y: number, oct: number) {
  let s = 0, a = 0.5, f = 1;
  for (let i = 0; i < oct; i++) { s += n(x * f, y * f) * a; f *= 2; a *= 0.5; }
  return s;
}

interface TexOut { map: THREE.Texture; normal: THREE.Texture }

function build(size: number, fn: (x: number, y: number) => { c: RGB; h: number }, normalStrength = 2.0): TexOut {
  const col = document.createElement('canvas'); col.width = col.height = size;
  const nrm = document.createElement('canvas'); nrm.width = nrm.height = size;
  const cctx = col.getContext('2d')!, nctx = nrm.getContext('2d')!;
  const ci = cctx.createImageData(size, size), ni = nctx.createImageData(size, size);
  const H = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const o = fn(x, y); const i = y * size + x; H[i] = o.h;
    ci.data[i * 4] = o.c[0]; ci.data[i * 4 + 1] = o.c[1]; ci.data[i * 4 + 2] = o.c[2]; ci.data[i * 4 + 3] = 255;
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const l = H[y * size + ((x - 1 + size) % size)], r = H[y * size + ((x + 1) % size)];
    const u = H[((y - 1 + size) % size) * size + x], d = H[((y + 1) % size) * size + x];
    let nx = (l - r) * normalStrength, ny = (u - d) * normalStrength, nz = 1;
    const len = Math.hypot(nx, ny, nz); nx /= len; ny /= len; nz /= len;
    const i = (y * size + x) * 4;
    ni.data[i] = (nx * 0.5 + 0.5) * 255; ni.data[i + 1] = (ny * 0.5 + 0.5) * 255; ni.data[i + 2] = (nz * 0.5 + 0.5) * 255; ni.data[i + 3] = 255;
  }
  cctx.putImageData(ci, 0, 0); nctx.putImageData(ni, 0, 0);
  const map = new THREE.CanvasTexture(col); map.colorSpace = THREE.SRGBColorSpace;
  const normal = new THREE.CanvasTexture(nrm);
  for (const t of [map, normal]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; }
  return { map, normal };
}

const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mul = (a: RGB, k: number): RGB => [a[0] * k, a[1] * k, a[2] * k];

export interface TextureSet { [k: string]: TexOut }

type Gen = (S: number) => TexOut;
const N = { n1: makeNoise(11, 64), n2: makeNoise(23, 32), n3: makeNoise(37, 128), n4: makeNoise(51, 16) };

function blocks(S: number, base: RGB, alt: RGB, mortarC: RGB, bwDiv: number, bhDiv: number, mortarW: number, stainK = 0.18): TexOut {
  const { n1, n2, n3 } = N; const sc = 64 / S;
  return build(S, (x, y) => {
    const bh = S / bhDiv, bw = S / bwDiv; const row = Math.floor(y / bh); const off = (row % 2) * bw * 0.5;
    const bx = (x + off) % bw, by = y % bh; const edge = Math.min(bx, bw - bx, by, bh - by);
    const mortar = edge < mortarW ? 1 - edge / mortarW : 0; const blockId = (Math.floor((x + off) / bw) * 7 + row * 13) % 17;
    const nz = fbm(n1, x * sc, y * sc, 5), fine = n3(x * sc * 4, y * sc * 4);
    const stain = Math.max(0, fbm(n2, x * sc * 0.25, y * sc * 0.5, 3) - 0.45) * 1.6;
    let c: RGB = mix(base, alt, nz); c = mul(c, 0.94 + blockId * 0.006 + fine * 0.06 - stain * stainK); c = mix(c, mortarC, mortar * 0.75);
    return { c, h: nz * 0.6 + fine * 0.25 - mortar * 1.2 };
  }, 3.0);
}

const GENS: Record<string, Gen> = {
  // walls
  sandstone: S => blocks(S, [214, 184, 140], [196, 162, 116], [150, 124, 92], 4, 8, 2.2),
  plaster: S => { const { n1, n2, n3 } = N; const sc = 64 / S; return build(S, (x, y) => {
    const nz = fbm(n1, x * sc * 0.8, y * sc * 0.8, 6), fine = n3(x * sc * 6, y * sc * 6);
    const chip = Math.max(0, fbm(n2, x * sc * 0.6, y * sc * 0.6, 5) - 0.62) * 4;
    let c: RGB = mix([236, 226, 206], [222, 206, 178], nz); c = mul(c, 0.95 + fine * 0.07);
    c = mix(c, [176, 120, 84], Math.min(1, chip)); // exposed brick under plaster
    return { c, h: nz * 0.3 + fine * 0.2 - chip * 0.8 };
  }, 2.5); },
  brick: S => blocks(S, [150, 78, 58], [128, 64, 48], [190, 180, 164], 8, 16, 1.6, 0.25),
  panel: S => { const { n1, n2, n3 } = N; const sc = 64 / S; return build(S, (x, y) => {
    const pw = S / 2, ph = S / 2; const bx = x % pw, by = y % ph; const edge = Math.min(bx, pw - bx, by, ph - by);
    const seam = edge < 2 ? 1 : 0; const bolt = (Math.hypot(bx - 16, by - 16) < 4 || Math.hypot(pw - bx - 16, by - 16) < 4) ? 1 : 0;
    const nz = fbm(n1, x * sc, y * sc, 6), fine = n3(x * sc * 8, y * sc * 8); const streak = Math.max(0, fbm(n2, x * sc * 2, y * sc * 0.1, 3) - 0.5) * 1.5;
    let c: RGB = mix([176, 174, 168], [150, 148, 142], nz); c = mul(c, 0.93 + fine * 0.1 - streak * 0.2 - seam * 0.3 - bolt * 0.15);
    return { c, h: nz * 0.4 + fine * 0.2 - seam * 1.2 + bolt * 0.6 };
  }, 2.5); },
  ruin: S => { const t = blocks(S, [150, 146, 128], [126, 122, 104], [80, 86, 62], 3, 6, 3, 0.1); return t; },
  metalwall: S => GENS.metal(S),
  // floors
  sand: S => { const { n1, n2, n3, n4 } = N; const sc = 64 / S; return build(S, (x, y) => {
    const nz = fbm(n1, x * sc * 0.7, y * sc * 0.7, 6); const grain = n3(x * sc * 10, y * sc * 10);
    const ripple = Math.sin((x * 0.06 + fbm(n2, x * sc, y * sc, 2) * 6) + y * 0.02) * 0.5 + 0.5; const pebble = n4(x * sc * 3, y * sc * 3) > 0.82 ? 1 : 0;
    let c: RGB = mix([206, 176, 130], [186, 152, 106], nz); c = mul(c, 0.93 + grain * 0.1 + ripple * 0.03); c = mix(c, [150, 130, 104], pebble * 0.6);
    return { c, h: nz * 0.5 + grain * 0.2 + ripple * 0.15 + pebble * 0.4 };
  }, 2.0); },
  dirt: S => { const { n1, n3, n4 } = N; const sc = 64 / S; return build(S, (x, y) => {
    const nz = fbm(n1, x * sc, y * sc, 6), grain = n3(x * sc * 9, y * sc * 9), st = n4(x * sc * 4, y * sc * 4) > 0.78 ? 1 : 0;
    let c: RGB = mix([128, 104, 76], [100, 80, 58], nz); c = mul(c, 0.9 + grain * 0.15); c = mix(c, [140, 134, 120], st * 0.7);
    return { c, h: nz * 0.6 + grain * 0.3 + st * 0.5 };
  }, 2.5); },
  grass: S => { const { n1, n2, n3 } = N; const sc = 64 / S; return build(S, (x, y) => {
    const nz = fbm(n1, x * sc, y * sc, 6), blade = n3(x * sc * 16, y * sc * 16), bare = Math.max(0, fbm(n2, x * sc * 0.5, y * sc * 0.5, 4) - 0.55) * 3;
    let c: RGB = mix([88, 112, 52], [70, 92, 40], nz); c = mul(c, 0.85 + blade * 0.3); c = mix(c, [118, 98, 70], Math.min(1, bare));
    return { c, h: blade * 0.6 + nz * 0.3 };
  }, 2.0); },
  concrete: S => { const { n1, n2, n3 } = N; const sc = 64 / S; return build(S, (x, y) => {
    const nz = fbm(n1, x * sc, y * sc, 6), fine = n3(x * sc * 8, y * sc * 8); const seam = (x % (S / 2) < 2 || y % (S / 2) < 2) ? 1 : 0;
    const crack = Math.abs(fbm(n2, x * sc * 0.8, y * sc * 0.8, 4) - 0.5) < 0.008 ? 1 : 0;
    let c: RGB = mix([168, 164, 156], [138, 134, 126], nz); c = mul(c, 0.92 + fine * 0.14 - crack * 0.3 - seam * 0.25);
    return { c, h: nz * 0.4 + fine * 0.3 - seam * 0.8 - crack * 0.6 };
  }, 2.5); },
  asphalt: S => { const { n1, n2, n3 } = N; const sc = 64 / S; return build(S, (x, y) => {
    const nz = fbm(n1, x * sc, y * sc, 5), fine = n3(x * sc * 14, y * sc * 14), patch = fbm(n2, x * sc * 0.4, y * sc * 0.4, 3) > 0.62 ? 1 : 0;
    let c: RGB = mix([72, 72, 74], [56, 56, 58], nz); c = mul(c, 0.85 + fine * 0.3 + patch * 0.12);
    return { c, h: fine * 0.5 + nz * 0.2 };
  }, 1.8); },
  tile: S => { const { n1, n3 } = N; const sc = 64 / S; return build(S, (x, y) => {
    const ts = S / 4; const tx = Math.floor(x / ts), ty = Math.floor(y / ts); const bx = x % ts, by = y % ts; const edge = Math.min(bx, ts - bx, by, ts - by);
    const grout = edge < 3 ? 1 - edge / 3 : 0; const id = (tx * 31 + ty * 17) % 9; const nz = fbm(n1, x * sc * 2, y * sc * 2, 4), fine = n3(x * sc * 7, y * sc * 7);
    let c: RGB = mix([200, 172, 132], [178, 148, 108], nz); c = mul(c, 0.9 + id * 0.02 + fine * 0.08); c = mix(c, [110, 96, 78], grout);
    return { c, h: nz * 0.3 + fine * 0.2 - grout * 1.5 };
  }, 3.0); },
  cobble: S => { const { n1, n3 } = N; const sc = 64 / S; return build(S, (x, y) => {
    const cs = S / 8; const row = Math.floor(y / cs); const off = (row % 2) * cs * 0.5; const cx = ((x + off) % cs) - cs / 2, cy = (y % cs) - cs / 2;
    const d = Math.hypot(cx * 1.0, cy * 1.2) / (cs / 2); const stone = d < 0.86 ? 1 : 0; const nz = fbm(n1, x * sc * 2, y * sc * 2, 4), fine = n3(x * sc * 9, y * sc * 9);
    const id = (Math.floor((x + off) / cs) * 5 + row * 3) % 7;
    let c: RGB = stone ? mul(mix([150, 140, 126], [122, 112, 100], nz), 0.9 + id * 0.03) : [74, 66, 56]; c = mul(c, 0.92 + fine * 0.1);
    return { c, h: stone ? 1 - d * d * 0.6 : 0 };
  }, 3.0); },
  stone: S => { const { n1, n3 } = N; const sc = 64 / S; return build(S, (x, y) => {
    const bs = S / 4; const row = Math.floor(y / bs); const off = (row % 2) * bs * 0.5; const bx = (x + off) % bs, by = y % bs; const edge = Math.min(bx, bs - bx, by, bs - by);
    const groove = edge < 3 ? 1 - edge / 3 : 0; const nz = fbm(n1, x * sc * 1.5, y * sc * 1.5, 5), fine = n3(x * sc * 6, y * sc * 6);
    let c: RGB = mix([168, 150, 122], [140, 122, 98], nz); c = mul(c, 0.92 + fine * 0.12); c = mix(c, [96, 84, 68], groove * 0.8);
    return { c, h: nz * 0.7 + fine * 0.3 - groove * 1.4 };
  }, 3.5); },
  wood: S => { const { n1, n2 } = N; const sc = 64 / S; return build(S, (x, y) => {
    const pw = S / 6; const p = Math.floor(x / pw); const bx = x % pw; const edge = Math.min(bx, pw - bx); const gap = edge < 2 ? 1 - edge / 2 : 0;
    const grain = Math.sin((y * 0.08 + fbm(n2, x * sc * 0.5 + p * 3, y * sc * 0.15, 4) * 18)) * 0.5 + 0.5; const nz = fbm(n1, x * sc, y * sc * 0.3, 4);
    let c: RGB = mix([126, 92, 60], [96, 68, 44], grain * 0.6 + nz * 0.4); c = mul(c, 0.9 + (p % 3) * 0.05); c = mix(c, [40, 28, 18], gap);
    return { c, h: grain * 0.3 + nz * 0.2 - gap * 1.5 };
  }, 2.5); },
  carpet: S => { const { n1, n3 } = N; const sc = 64 / S; return build(S, (x, y) => {
    const fine = n3(x * sc * 20, y * sc * 20), nz = fbm(n1, x * sc, y * sc, 4); const pat = ((Math.floor(x / (S / 8)) + Math.floor(y / (S / 8))) % 2) * 0.04;
    let c: RGB = mix([86, 92, 104], [72, 78, 90], nz); c = mul(c, 0.9 + fine * 0.15 + pat); return { c, h: fine * 0.4 };
  }, 1.5); },
  snow: S => { const { n1, n2, n3 } = N; const sc = 64 / S; return build(S, (x, y) => {
    const nz = fbm(n1, x * sc * 0.6, y * sc * 0.6, 6), fine = n3(x * sc * 12, y * sc * 12), drift = fbm(n2, x * sc * 0.3, y * sc * 0.3, 3);
    let c: RGB = mix([236, 240, 246], [214, 222, 232], nz * 0.7 + drift * 0.3); c = mul(c, 0.95 + fine * 0.06); return { c, h: nz * 0.5 + drift * 0.4 + fine * 0.1 };
  }, 1.5); },
  water: S => { const { n1, n2 } = N; const sc = 64 / S; return build(S, (x, y) => {
    const nz = fbm(n1, x * sc * 0.6, y * sc * 0.6, 5), w = Math.sin(x * 0.05 + fbm(n2, x * sc, y * sc, 3) * 8) * 0.5 + 0.5;
    const c: RGB = mix([70, 92, 84], [52, 74, 70], nz * 0.6 + w * 0.4); return { c, h: w * 0.6 + nz * 0.4 };
  }, 1.5); },
  crate: S => { const { n1, n2 } = N; const sc = 64 / S; return build(S, (x, y) => {
    const u = x / S, v = y / S; const fr = 0.085; const frame = (u < fr || u > 1 - fr || v < fr || v > 1 - fr) ? 1 : 0; const diag = Math.abs(u - v) < 0.06 ? 1 : 0;
    const plankY = Math.floor(v * 5); const plankEdge = Math.abs((v * 5) % 1 - 0.5) > 0.47 ? 1 : 0;
    const grain = Math.sin(x * 0.05 + fbm(n2, x * sc * 0.3, y * sc * 2 + plankY, 4) * 14) * 0.5 + 0.5; const nz = fbm(n1, x * sc, y * sc, 4);
    let c: RGB = mix([168, 124, 74], [140, 100, 58], grain * 0.5 + nz * 0.5); if (frame || diag) c = mul(mix([150, 108, 62], [120, 84, 48], nz), 0.92);
    c = mix(c, [60, 42, 26], plankEdge * (1 - frame) * (1 - diag));
    return { c, h: (frame || diag ? 0.8 : 0.2) + grain * 0.15 - plankEdge * 0.6 };
  }, 3.0); },
  metal: S => { const { n1, n2 } = N; const sc = 64 / S; return build(S, (x, y) => {
    const corr = Math.sin(x / S * Math.PI * 2 * 16) * 0.5 + 0.5; const rust = Math.max(0, fbm(n2, x * sc * 0.6, y * sc * 0.6, 5) - 0.5) * 2.2; const nz = fbm(n1, x * sc * 2, y * sc * 2, 3);
    let c: RGB = mix([120, 126, 128], [96, 100, 104], corr * 0.5 + nz * 0.3); c = mix(c, [128, 72, 40], Math.min(1, rust));
    return { c, h: corr * 1.2 + rust * 0.2 };
  }, 2.0); },
  barrel: () => { const { n1, n2 } = N; return build(256, (x, y) => {
    const band = (Math.abs(y / 256 - 0.33) < 0.02 || Math.abs(y / 256 - 0.66) < 0.02) ? 1 : 0; const rust = Math.max(0, fbm(n2, x * 0.1, y * 0.1, 4) - 0.55) * 2.5; const nz = fbm(n1, x * 0.2, y * 0.2, 3);
    let c: RGB = mix([62, 92, 74], [48, 74, 58], nz); c = mix(c, [120, 70, 38], Math.min(1, rust)); if (band) c = mul(c, 0.7);
    return { c, h: band * 0.8 + rust * 0.3 };
  }, 2.0); },
};

export function generateTextures(names: string[], size = 512): TextureSet {
  const out: TextureSet = {};
  for (const n of new Set(names)) { const g = GENS[n]; if (g) out[n] = g(size); }
  return out;
}

// ---- small sprite textures ----
function canvasTex(size: number, draw: (g: CanvasRenderingContext2D, s: number) => void, srgb = true) {
  const c = document.createElement('canvas'); c.width = c.height = size; draw(c.getContext('2d')!, size);
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t;
}
export function spriteTextures() {
  const soft = canvasTex(64, (g, s) => { const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,0.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, s, s); });
  const puff = canvasTex(128, (g, s) => {
    const r = seeded(7);
    for (let i = 0; i < 40; i++) { const x = s / 2 + (r() - 0.5) * s * 0.5, y = s / 2 + (r() - 0.5) * s * 0.5, rad = s * (0.12 + r() * 0.2); const gr = g.createRadialGradient(x, y, 0, x, y, rad); const a = 0.10 + r() * 0.08; gr.addColorStop(0, `rgba(255,255,255,${a})`); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, s, s); }
  });
  const flash = canvasTex(128, (g, s) => {
    g.translate(s / 2, s / 2);
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, s / 2); gr.addColorStop(0, 'rgba(255,250,220,1)'); gr.addColorStop(0.25, 'rgba(255,200,90,0.9)'); gr.addColorStop(1, 'rgba(255,120,20,0)'); g.fillStyle = gr;
    for (let i = 0; i < 7; i++) { g.rotate(Math.PI * 2 / 7 + 0.2); g.beginPath(); g.moveTo(0, -s * 0.07); g.lineTo(s * 0.5, 0); g.lineTo(0, s * 0.07); g.fill(); }
    g.beginPath(); g.arc(0, 0, s * 0.2, 0, Math.PI * 2); g.fill();
  });
  const hole = canvasTex(64, (g, s) => {
    const gr = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2); gr.addColorStop(0, 'rgba(10,8,6,1)'); gr.addColorStop(0.22, 'rgba(25,20,16,0.95)'); gr.addColorStop(0.4, 'rgba(60,50,40,0.6)'); gr.addColorStop(1, 'rgba(60,50,40,0)');
    g.fillStyle = gr; g.fillRect(0, 0, s, s);
  });
  return { soft, puff, flash, hole };
}

export function textTexture(text: string, opts: { w?: number; h?: number; font?: string; color?: string; bg?: string; stroke?: string } = {}) {
  const w = opts.w || 256, h = opts.h || 256;
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!;
  if (opts.bg) { g.fillStyle = opts.bg; g.fillRect(0, 0, w, h); }
  g.font = opts.font || `900 ${Math.floor(h * 0.75)}px "Chakra Petch", "Arial Black", sans-serif`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  if (opts.stroke) { g.strokeStyle = opts.stroke; g.lineWidth = h * 0.05; g.strokeText(text, w / 2, h / 2 + h * 0.04); }
  g.fillStyle = opts.color || '#fff'; g.fillText(text, w / 2, h / 2 + h * 0.04);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
