// Navigation grid (0.5 m) baked from collision boxes + A* with path smoothing.
import { World } from './world';

const RES = 0.5, AGENT_R = 0.42, CLEAR = 1.75, STEP = 0.5, DROP = 1.0;

class Heap {
  a: number[] = []; f: Float32Array;
  constructor(f: Float32Array) { this.f = f; }
  push(i: number) { const a = this.a; a.push(i); let k = a.length - 1; while (k > 0) { const p = (k - 1) >> 1; if (this.f[a[p]] <= this.f[a[k]]) break; [a[p], a[k]] = [a[k], a[p]]; k = p; } }
  pop() { const a = this.a; const top = a[0]; const last = a.pop()!; if (a.length) { a[0] = last; let k = 0; for (;;) { const l = k * 2 + 1, r = l + 1; let m = k; if (l < a.length && this.f[a[l]] < this.f[a[m]]) m = l; if (r < a.length && this.f[a[r]] < this.f[a[m]]) m = r; if (m === k) break; [a[m], a[k]] = [a[k], a[m]]; k = m; } } return top; }
  get size() { return this.a.length; }
}

export class NavGrid {
  w: number; h: number; x0: number; z0: number;
  height: Float32Array; walk: Uint8Array; cost: Float32Array;
  private g: Float32Array; private f: Float32Array; private from: Int32Array; private closed: Uint32Array; private open: Uint32Array; private gen = 0;
  bakeMs = 0; walkable = 0;

  constructor(public world: World) {
    this.x0 = world.minX; this.z0 = world.minZ;
    this.w = Math.round((world.maxX - world.minX) / RES); this.h = Math.round((world.maxZ - world.minZ) / RES);
    const n = this.w * this.h;
    this.height = new Float32Array(n); this.walk = new Uint8Array(n); this.cost = new Float32Array(n);
    this.g = new Float32Array(n); this.f = new Float32Array(n); this.from = new Int32Array(n); this.closed = new Uint32Array(n); this.open = new Uint32Array(n);
  }

  bake() {
    const t0 = performance.now(); const W = this.world; const tmp: any[] = [];
    for (let j = 0; j < this.h; j++) for (let i = 0; i < this.w; i++) {
      const cx = this.x0 + (i + 0.5) * RES, cz = this.z0 + (j + 0.5) * RES; const k = j * this.w + i;
      const boxes = W.query(cx - AGENT_R, -1, cz - AGENT_R, cx + AGENT_R, 12, cz + AGENT_R, tmp);
      const cands = [0]; for (const b of boxes) if (b.kind !== 'ground') cands.push(b.y1);
      cands.sort((a, b) => a - b);
      let ok = -1;
      for (const hgt of cands) {
        if (hgt > 3) break;
        let valid = true;
        for (const b of boxes) { if (b.kind === 'ground') continue; if (!(b.y1 <= hgt + 0.01 || b.y0 >= hgt + CLEAR)) { valid = false; break; } }
        if (valid) { ok = hgt; break; }
      }
      this.walk[k] = ok >= 0 ? 1 : 0; this.height[k] = ok >= 0 ? ok : 99;
    }
    // remove unreachable islands: flood from a known open cell (first spawn)
    const sp = W.spawns.T[0] || W.spawns.CT[0];
    const start = sp ? this.nearest(sp.x, sp.z) : this.nearest(0, 0);
    const seen = new Uint8Array(this.w * this.h); const q = [start]; seen[start] = 1;
    while (q.length) { const k = q.pop()!; for (const [n] of this.neighbors(k)) if (!seen[n]) { seen[n] = 1; q.push(n); } }
    let cnt = 0;
    for (let k = 0; k < seen.length; k++) { if (!seen[k]) this.walk[k] = 0; else cnt++; }
    this.walkable = cnt;
    // wall-proximity cost so bots keep to the middle of corridors
    for (let j = 0; j < this.h; j++) for (let i = 0; i < this.w; i++) {
      const k = j * this.w + i; if (!this.walk[k]) continue; let near = 0;
      for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) { const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= this.w || jj >= this.h || !this.walk[jj * this.w + ii]) near++; }
      this.cost[k] = 1 + near * 0.12;
    }
    this.bakeMs = performance.now() - t0;
  }

  idx(x: number, z: number) { const i = Math.min(this.w - 1, Math.max(0, Math.floor((x - this.x0) / RES))); const j = Math.min(this.h - 1, Math.max(0, Math.floor((z - this.z0) / RES))); return j * this.w + i; }
  cx(k: number) { return this.x0 + ((k % this.w) + 0.5) * RES; }
  cz(k: number) { return this.z0 + (Math.floor(k / this.w) + 0.5) * RES; }

  *neighbors(k: number): Generator<[number, number]> {
    const i = k % this.w, j = Math.floor(k / this.w); const h0 = this.height[k];
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue; const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= this.w || jj >= this.h) continue;
      const n = jj * this.w + ii; if (!this.walk[n]) continue;
      const dh = this.height[n] - h0; if (dh > STEP || dh < -DROP) continue;
      if (di && dj) { const a = j * this.w + ii, b = jj * this.w + i; if (!this.walk[a] || !this.walk[b]) continue; }
      yield [n, di && dj ? 1.4142 : 1];
    }
  }

  /** Nearest walkable cell to a point (spiral search). */
  nearest(x: number, z: number, y?: number): number {
    const k0 = this.idx(x, z); if (this.walk[k0] && (y === undefined || Math.abs(this.height[k0] - y) < 1.2)) return k0;
    const i0 = k0 % this.w, j0 = Math.floor(k0 / this.w);
    for (let r = 1; r < 24; r++) {
      let best = -1, bd = 1e9;
      for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
        if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue; const ii = i0 + di, jj = j0 + dj;
        if (ii < 0 || jj < 0 || ii >= this.w || jj >= this.h) continue; const k = jj * this.w + ii; if (!this.walk[k]) continue;
        if (y !== undefined && Math.abs(this.height[k] - y) > 1.2) continue;
        const d = di * di + dj * dj; if (d < bd) { bd = d; best = k; }
      }
      if (best >= 0) return best;
    }
    return -1;
  }

  findPath(sx: number, sz: number, ex: number, ez: number, sy?: number, penalty?: Float32Array, rawOut?: number[]): { x: number; z: number; y: number }[] | null {
    const s = this.nearest(sx, sz, sy), e = this.nearest(ex, ez); if (s < 0 || e < 0) return null;
    this.gen++; const G = this.gen; const heap = new Heap(this.f);
    const ei = e % this.w, ej = Math.floor(e / this.w);
    const hfn = (k: number) => { const dx = Math.abs(k % this.w - ei), dz = Math.abs(Math.floor(k / this.w) - ej); return (dx + dz) + (1.4142 - 2) * Math.min(dx, dz); };
    this.g[s] = 0; this.f[s] = hfn(s); this.from[s] = -1; this.open[s] = G; heap.push(s);
    let found = false, iter = 0;
    while (heap.size && iter++ < 60000) {
      const k = heap.pop(); if (this.closed[k] === G) continue; this.closed[k] = G;
      if (k === e) { found = true; break; }
      for (const [n, c] of this.neighbors(k)) {
        if (this.closed[n] === G) continue; const ng = this.g[k] + c * this.cost[n] * (penalty ? 1 + penalty[n] : 1);
        if (this.open[n] !== G || ng < this.g[n]) { this.open[n] = G; this.g[n] = ng; this.from[n] = k; this.f[n] = ng + hfn(n); heap.push(n); }
      }
    }
    if (!found) return null;
    const raw: number[] = []; for (let k = e; k !== -1; k = this.from[k]) raw.push(k); raw.reverse();
    if (rawOut) { rawOut.length = 0; rawOut.push(...raw); }
    // string pulling
    const out: { x: number; z: number; y: number }[] = [];
    let a = 0; out.push({ x: this.cx(raw[0]), z: this.cz(raw[0]), y: this.height[raw[0]] });
    while (a < raw.length - 1) {
      let b = raw.length - 1;
      while (b > a + 1 && !this.walkLine(raw[a], raw[b])) b--;
      out.push({ x: this.cx(raw[b]), z: this.cz(raw[b]), y: this.height[raw[b]] }); a = b;
    }
    out[out.length - 1] = { x: ex, z: ez, y: this.height[e] };
    return out;
  }

  walkLine(a: number, b: number) {
    const ax = this.cx(a), az = this.cz(a), bx = this.cx(b), bz = this.cz(b);
    const L = Math.hypot(bx - ax, bz - az); const n = Math.ceil(L / (RES * 0.5));
    let prevH = this.height[a];
    for (let s = 1; s <= n; s++) {
      const t = s / n; const x = ax + (bx - ax) * t, z = az + (bz - az) * t;
      // check the corridor width: center and two side samples
      for (const off of [0, -0.28, 0.28]) {
        const px = x + (-(bz - az) / L) * off, pz = z + ((bx - ax) / L) * off; const k = this.idx(px, pz);
        if (!this.walk[k]) return false; const dh = this.height[k] - prevH; if (off === 0) { if (dh > STEP || dh < -DROP) return false; }
      }
      prevH = this.height[this.idx(x, z)];
    }
    return true;
  }

  randomWalkable(rng = Math.random): number { for (let t = 0; t < 400; t++) { const k = Math.floor(rng() * this.walk.length); if (this.walk[k] && this.height[k] < 0.05) return k; } return this.nearest(0, 0); }
}
