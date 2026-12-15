// World: turns a MapDef into render meshes, collision boxes, raycast and lookups.
import * as THREE from 'three';
import { MapDef, Surface, Rect } from '../data/maps';
import { generateTextures, textTexture, TextureSet } from './textures';
import { seeded } from '../core/core';

export const CELL = 2;

export interface Box { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number; surf: Surface; kind: 'ground' | 'wall' | 'floor' | 'prop' | 'roof' | 'clip' }
export interface Cell { open: boolean; floor: Surface; h: number; roof: boolean; ch: string; arch: boolean }
export interface SiteInfo { id: 'A' | 'B'; cells: [number, number][]; center: THREE.Vector3; rect: Rect; plant: THREE.Vector3[] }
export interface RayHit { t: number; nx: number; ny: number; nz: number; surf: Surface; box: Box | null }

class GeoBuilder {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; col: number[] = []; idx: number[] = [];
  quad(p: number[][], n: number[], uvs: number[][], c: number[]) {
    const b = this.pos.length / 3;
    for (let i = 0; i < 4; i++) { this.pos.push(...p[i]); this.nor.push(...n); this.uv.push(...uvs[i]); this.col.push(c[i], c[i], c[i]); }
    this.idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx); g.computeBoundingSphere(); return g;
  }
}

type Faces = { px?: boolean; nx?: boolean; py?: boolean; ny?: boolean; pz?: boolean; nz?: boolean };
interface BoxOpts { scale?: number; unitUV?: boolean; tint?: number; aoFloor?: number | null; faces?: Faces; jitter?: number }

function addBox(gb: GeoBuilder, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, o: BoxOpts = {}) {
  const s = o.scale || 4, t = o.tint ?? 1, F = o.faces || {};
  const on = (k: keyof Faces) => F[k] !== false;
  const U = (a: number, b: number, a0: number, a1: number, b0: number, b1: number) => o.unitUV ? [(a - a0) / (a1 - a0), (b - b0) / (b1 - b0)] : [a / s, b / s];
  const ao = (y: number) => {
    if (o.aoFloor == null) return t;
    const d = y - o.aoFloor; return t * (d <= 0.01 ? 0.55 : d < 1.4 ? 0.55 + 0.45 * (d / 1.4) : 1);
  };
  // vertical faces split at aoFloor+1.4 for a contact-shadow gradient
  const ys = o.aoFloor != null && y1 - y0 > 1.6 && Math.abs(y0 - o.aoFloor) < 0.01 ? [y0, y0 + 1.4, y1] : [y0, y1];
  for (let i = 0; i < ys.length - 1; i++) {
    const a = ys[i], b = ys[i + 1], ca = ao(a), cb = ao(b);
    if (on('pz')) gb.quad([[x0, a, z1], [x1, a, z1], [x1, b, z1], [x0, b, z1]], [0, 0, 1], [U(x0, a, x0, x1, y0, y1), U(x1, a, x0, x1, y0, y1), U(x1, b, x0, x1, y0, y1), U(x0, b, x0, x1, y0, y1)], [ca, ca, cb, cb]);
    if (on('nz')) gb.quad([[x1, a, z0], [x0, a, z0], [x0, b, z0], [x1, b, z0]], [0, 0, -1], [U(-x1, a, -x1, -x0, y0, y1), U(-x0, a, -x1, -x0, y0, y1), U(-x0, b, -x1, -x0, y0, y1), U(-x1, b, -x1, -x0, y0, y1)], [ca, ca, cb, cb]);
    if (on('px')) gb.quad([[x1, a, z1], [x1, a, z0], [x1, b, z0], [x1, b, z1]], [1, 0, 0], [U(-z1, a, -z1, -z0, y0, y1), U(-z0, a, -z1, -z0, y0, y1), U(-z0, b, -z1, -z0, y0, y1), U(-z1, b, -z1, -z0, y0, y1)], [ca, ca, cb, cb]);
    if (on('nx')) gb.quad([[x0, a, z0], [x0, a, z1], [x0, b, z1], [x0, b, z0]], [-1, 0, 0], [U(z0, a, z0, z1, y0, y1), U(z1, a, z0, z1, y0, y1), U(z1, b, z0, z1, y0, y1), U(z0, b, z0, z1, y0, y1)], [ca, ca, cb, cb]);
  }
  const ct = t;
  if (on('py')) gb.quad([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], [0, 1, 0], [U(x0, z1, x0, x1, z0, z1), U(x1, z1, x0, x1, z0, z1), U(x1, z0, x0, x1, z0, z1), U(x0, z0, x0, x1, z0, z1)], [ct, ct, ct, ct]);
  if (on('ny')) gb.quad([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0], [U(x0, z0, x0, x1, z0, z1), U(x1, z0, x0, x1, z0, z1), U(x1, z1, x0, x1, z0, z1), U(x0, z1, x0, x1, z0, z1)], [ct * 0.7, ct * 0.7, ct * 0.7, ct * 0.7]);
}

export class World {
  def: MapDef;
  cells: Cell[][] = [];
  boxes: Box[] = [];
  group = new THREE.Group();
  tex!: TextureSet;
  mats: Record<string, THREE.MeshStandardMaterial> = {};
  minX: number; minZ: number; maxX: number; maxZ: number;
  sunDir: THREE.Vector3;
  sun!: THREE.DirectionalLight;
  hemi!: THREE.HemisphereLight;
  private bp = new Map<number, number[]>(); private bpSize = 4; private stamp = 0; private stamps!: Uint32Array;
  smokes: { x: number; y: number; z: number; r: number; until: number }[] = [];

  sites: SiteInfo[] = [];
  spawns: { T: THREE.Vector3[]; CT: THREE.Vector3[] } = { T: [], CT: [] };
  buyZones: { T: Rect; CT: Rect } = { T: [0, 0, 0, 0], CT: [0, 0, 0, 0] };
  hostages: THREE.Vector3[] = [];
  rescue: Rect[] = [];
  water: THREE.Mesh[] = [];

  constructor(def: MapDef) {
    this.def = def;
    this.cols = def.grid[0].length; this.rows = def.grid.length;
    this.minX = -this.cols * CELL / 2; this.maxX = -this.minX;
    this.minZ = -this.rows * CELL / 2; this.maxZ = -this.minZ;
    this.sunDir = new THREE.Vector3(...def.theme.sun).normalize();
  }
  cols: number; rows: number;

  // cell <-> world
  wx(c: number) { return this.minX + c * CELL + CELL / 2; }
  wz(r: number) { return this.minZ + r * CELL + CELL / 2; }
  cellAt(x: number, z: number): [number, number] { return [Math.floor((x - this.minX) / CELL), Math.floor((z - this.minZ) / CELL)]; }
  cell(c: number, r: number): Cell | null { return (r >= 0 && r < this.rows && c >= 0 && c < this.cols) ? this.cells[r][c] : null; }
  toWorld(cr: [number, number], y = 0) { return new THREE.Vector3(this.wx(cr[0]), y + this.floorH(this.wx(cr[0]), this.wz(cr[1])), this.wz(cr[1])); }
  rectWorld(r: Rect) { return { x0: this.minX + r[0] * CELL, z0: this.minZ + r[1] * CELL, x1: this.minX + (r[2] + 1) * CELL, z1: this.minZ + (r[3] + 1) * CELL }; }
  inRect(x: number, z: number, r: Rect, pad = 0) { const w = this.rectWorld(r); return x >= w.x0 - pad && x <= w.x1 + pad && z >= w.z0 - pad && z <= w.z1 + pad; }
  floorH(x: number, z: number) { const [c, r] = this.cellAt(x, z); const ce = this.cell(c, r); return ce && ce.open ? ce.h : 0; }
  siteAt(x: number, z: number): SiteInfo | null { const [c, r] = this.cellAt(x, z); const ce = this.cell(c, r); if (!ce) return null; return this.sites.find(s => s.id === ce.ch) || null; }
  inRescue(x: number, z: number) { return this.rescue.some(r => this.inRect(x, z, r, 0.5)); }

  private parseGrid() {
    const th = this.def.theme;
    const PROPS = 'xXoph';
    for (let r = 0; r < this.rows; r++) {
      const row: Cell[] = [];
      for (let c = 0; c < this.cols; c++) {
        const ch = this.def.grid[r][c] || '#';
        const cell: Cell = { open: ch !== '#', floor: th.floorA, h: 0, roof: false, ch, arch: false };
        if (ch === ',') cell.floor = th.floorB;
        else if (ch === ':') cell.floor = th.floorC;
        else if (ch === 'A' || ch === 'B') cell.floor = th.site;
        else if (ch === 'C') cell.floor = th.floorB;
        else if (ch === '=' || ch === 'H') { cell.floor = th.floorB; cell.roof = ch === '='; }
        else if (ch === '~') cell.floor = 'water';
        else if (ch === 'R') cell.floor = th.floorB;
        else if (ch === '^') { cell.arch = true; }
        else if (ch >= '1' && ch <= '9') { cell.h = (+ch) * 0.45; cell.floor = th.raised; }
        row.push(cell);
      }
      this.cells.push(row);
    }
    for (const z of this.def.raise || []) for (let r = z.r[1]; r <= z.r[3]; r++) for (let c = z.r[0]; c <= z.r[2]; c++) { const ce = this.cell(c, r); if (ce && ce.open) ce.h = z.h; }
    for (const q of this.def.roofs || []) for (let r = q[1]; r <= q[3]; r++) for (let c = q[0]; c <= q[2]; c++) { const ce = this.cell(c, r); if (ce && ce.open) ce.roof = true; }
    // props / arches / spawns inherit floor height + surface from neighbours
    for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) {
      const ce = this.cells[r][c]; if (!PROPS.includes(ce.ch) && ce.ch !== '^' && ce.ch !== 'T' && ce.ch !== 'C' && ce.ch !== 'H' && ce.ch !== 'R') continue;
      const hs: number[] = []; const fl: Surface[] = []; let roofN = 0;
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const o = this.cell(c + dc, r + dr); if (o && o.open && !PROPS.includes(o.ch)) { hs.push(o.h); fl.push(o.floor); if (o.roof) roofN++; } }
      if (hs.length) { hs.sort((a, b) => a - b); ce.h = hs[hs.length >> 1]; if (PROPS.includes(ce.ch) || ce.ch === '^') ce.floor = fl[0]; if (roofN >= 2 && ce.ch !== '^') ce.roof = true; }
    }
    // derived gameplay data
    const siteCells: Record<string, [number, number][]> = { A: [], B: [] };
    const sp: Record<string, [number, number][]> = { T: [], C: [] };
    for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) {
      const ch = this.cells[r][c].ch;
      if (ch === 'A' || ch === 'B') siteCells[ch].push([c, r]);
      if (ch === 'T' || ch === 'C') sp[ch].push([c, r]);
      if (ch === 'H') this.hostages.push(new THREE.Vector3(this.wx(c), this.cells[r][c].h, this.wz(r)));
    }
    for (const id of ['A', 'B'] as const) {
      const cl = siteCells[id]; if (!cl.length) continue;
      const rect: Rect = [Math.min(...cl.map(v => v[0])), Math.min(...cl.map(v => v[1])), Math.max(...cl.map(v => v[0])), Math.max(...cl.map(v => v[1]))];
      const cx = cl.reduce((a, v) => a + v[0], 0) / cl.length, cr = cl.reduce((a, v) => a + v[1], 0) / cl.length;
      const plant = cl.filter((_, i) => i % 3 === 0).map(v => new THREE.Vector3(this.wx(v[0]), this.cells[v[1]][v[0]].h, this.wz(v[1])));
      this.sites.push({ id, cells: cl, rect, center: new THREE.Vector3(this.minX + (cx + 0.5) * CELL, 0, this.minZ + (cr + 0.5) * CELL), plant });
    }
    const toV = (v: [number, number]) => new THREE.Vector3(this.wx(v[0]), this.cells[v[1]][v[0]].h, this.wz(v[1]));
    this.spawns.T = sp.T.map(toV); this.spawns.CT = sp.C.map(toV);
    const bb = (l: [number, number][], pad: number): Rect => l.length ? [Math.min(...l.map(v => v[0])) - pad, Math.min(...l.map(v => v[1])) - pad, Math.max(...l.map(v => v[0])) + pad, Math.max(...l.map(v => v[1])) + pad] : [0, 0, 0, 0];
    this.buyZones = { T: bb(sp.T, 3), CT: bb(sp.C, 3) };
    // rescue zones: connected clusters of R cells
    const seen = new Set<string>();
    for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) {
      if (this.cells[r][c].ch !== 'R' || seen.has(c + ',' + r)) continue;
      const q: [number, number][] = [[c, r]]; const cl: [number, number][] = []; seen.add(c + ',' + r);
      while (q.length) { const [a, b] = q.pop()!; cl.push([a, b]); for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = (a + dc) + ',' + (b + dr); const o = this.cell(a + dc, b + dr); if (o && o.ch === 'R' && !seen.has(k)) { seen.add(k); q.push([a + dc, b + dr]); } } }
      this.rescue.push(bb(cl, 0));
    }
  }

  build(quality: string) {
    const th = this.def.theme;
    this.parseGrid();
    const surfs = new Set<string>([th.wall, 'stone', 'crate', 'barrel', 'metal', 'wood', 'concrete']);
    for (const row of this.cells) for (const c of row) if (c.open) surfs.add(c.floor);
    this.tex = generateTextures([...surfs], quality === 'low' ? 256 : 512);
    const tint = new THREE.Color(...th.wallTint);
    const mk = (k: string, rough = 0.92, ns = 1) => {
      if (!this.tex[k]) return;
      const m = new THREE.MeshStandardMaterial({ map: this.tex[k].map, normalMap: this.tex[k].normal, normalScale: new THREE.Vector2(ns, ns), roughness: rough, metalness: 0, vertexColors: true });
      this.mats[k] = m; return m;
    };
    for (const k of surfs) mk(k, k === 'tile' ? 0.8 : k === 'water' ? 0.15 : k === 'metal' ? 0.6 : 0.93, k === 'sand' || k === 'grass' ? 0.8 : 1);
    this.mats.wall = this.mats[th.wall]; this.mats.wall.color = tint;
    const ct = this.tex.concrete || this.tex[th.floorB];
    this.mats.ceil = new THREE.MeshStandardMaterial({ map: ct?.map, color: 0xdedcd6, emissive: 0x4a4844, roughness: 0.95, vertexColors: true });
    this.mats.lamp = new THREE.MeshBasicMaterial({ color: 0xfff4dc, vertexColors: true }) as any;
    if (this.mats.metal) this.mats.metal.metalness = 0.35;
    if (this.mats.water) { this.mats.water.metalness = 0.1; this.mats.water.transparent = false; }

    const B: Record<string, GeoBuilder> = {};
    const gb = (k: string) => (B[k] ||= new GeoBuilder());
    const rnd = seeded(1337 + this.def.id.charCodeAt(2) * 31);
    const PROPS = 'xXoph';

    this.boxes.push({ x0: this.minX - 20, y0: -2, z0: this.minZ - 20, x1: this.maxX + 20, y1: 0, z1: this.maxZ + 20, surf: th.floorA, kind: 'ground' });

    const closed = (c: number, r: number) => { const ce = this.cell(c, r); return !ce || !ce.open; };
    // Ground-level floors with corner AO
    for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) {
      const ce = this.cells[r][c]; if (!ce.open || ce.h > 0) continue;
      const x0 = this.minX + c * CELL, z0 = this.minZ + r * CELL, x1 = x0 + CELL, z1 = z0 + CELL;
      const cornerAO = (dc: number, dr: number) => { let n = 0; if (closed(c + dc, r)) n++; if (closed(c, r + dr)) n++; if (closed(c + dc, r + dr)) n++; return 1 - n * 0.15; };
      const dim = ce.roof ? 0.8 : 1;
      const col = [cornerAO(-1, 1) * dim, cornerAO(1, 1) * dim, cornerAO(1, -1) * dim, cornerAO(-1, -1) * dim];
      const s = ce.floor === 'tile' || ce.floor === 'cobble' ? 4 : 6;
      gb(ce.floor).quad([[x0, 0, z1], [x1, 0, z1], [x1, 0, z0], [x0, 0, z0]], [0, 1, 0], [[x0 / s, z1 / s], [x1 / s, z1 / s], [x1 / s, z0 / s], [x0 / s, z0 / s]], col);
    }
    // Raised floors
    for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) {
      const ce = this.cells[r][c]; if (!ce.open || ce.h <= 0) continue;
      const x0 = this.minX + c * CELL, z0 = this.minZ + r * CELL, x1 = x0 + CELL, z1 = z0 + CELL;
      this.boxes.push({ x0, y0: 0, z0, x1, y1: ce.h, z1, surf: ce.floor, kind: 'floor' });
      const nb = (dc: number, dr: number) => { const o = this.cell(c + dc, r + dr); return !!o && o.open && o.h >= ce.h - 0.001; };
      addBox(gb('stone'), x0, 0, z0, x1, ce.h, z1, { scale: 2, faces: { ny: false, py: false, px: !nb(1, 0), nx: !nb(-1, 0), pz: !nb(0, 1), nz: !nb(0, -1) }, aoFloor: 0 });
      gb(ce.floor).quad([[x0, ce.h, z1], [x1, ce.h, z1], [x1, ce.h, z0], [x0, ce.h, z0]], [0, 1, 0], [[x0 / 4, z1 / 4], [x1 / 4, z1 / 4], [x1 / 4, z0 / 4], [x0 / 4, z0 / 4]], [ce.roof ? 0.8 : 1, ce.roof ? 0.8 : 1, ce.roof ? 0.8 : 1, ce.roof ? 0.8 : 1]);
    }
    // Walls (greedy merged, max 5x5 for skyline variety)
    const used: boolean[][] = this.cells.map(row => row.map(() => false));
    for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) {
      if (this.cells[r][c].open || used[r][c]) continue;
      let w = 1; while (c + w < this.cols && w < 5 && !this.cells[r][c + w].open && !used[r][c + w]) w++;
      let h = 1; outer: while (r + h < this.rows && h < 5) { for (let k = 0; k < w; k++) if (this.cells[r + h][c + k].open || used[r + h][c + k]) break outer; h++; }
      for (let rr = r; rr < r + h; rr++) for (let cc = c; cc < c + w; cc++) used[rr][cc] = true;
      const x0 = this.minX + c * CELL, z0 = this.minZ + r * CELL, x1 = x0 + w * CELL, z1 = z0 + h * CELL;
      const border = r === 0 || c === 0 || r + h >= this.rows || c + w >= this.cols;
      const top = Math.round((th.wallMin + (border ? 2.5 : 0) + rnd() * (th.wallMax - th.wallMin)) * 2) / 2;
      this.boxes.push({ x0, y0: 0, z0, x1, y1: top, z1, surf: th.wall === 'metalwall' ? 'metal' : 'stone', kind: 'wall' });
      addBox(gb(th.wall), x0, 0, z0, x1, top, z1, { scale: 4, aoFloor: 0, tint: 0.9 + rnd() * 0.12, faces: { ny: false } });
      addBox(gb('stone'), x0 - 0.06, 0, z0 - 0.06, x1 + 0.06, 0.5, z1 + 0.06, { scale: 2, faces: { ny: false, py: false }, aoFloor: 0 });
      addBox(gb('stone'), x0 - 0.14, top - 0.05, z0 - 0.14, x1 + 0.14, top + 0.22, z1 + 0.14, { scale: 2 });
    }
    // Roofs
    for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) {
      const ce = this.cells[r][c]; if (!ce.open || !ce.roof) continue;
      const x0 = this.minX + c * CELL, z0 = this.minZ + r * CELL, x1 = x0 + CELL, z1 = z0 + CELL, y = ce.h + 3.4;
      this.boxes.push({ x0, y0: y, z0, x1, y1: y + 0.4, z1, surf: 'metal', kind: 'roof' });
      addBox(gb(th.roof === 'metal' ? 'metal' : 'concrete'), x0, y, z0, x1, y + 0.4, z1, { scale: 2, tint: 0.8, faces: { ny: false } });
      // lit ceiling underside + fixtures so interiors read as rooms, not voids
      gb('ceil').quad([[x0, y - 0.005, z0], [x1, y - 0.005, z0], [x1, y - 0.005, z1], [x0, y - 0.005, z1]], [0, -1, 0], [[x0 / 2, z0 / 2], [x1 / 2, z0 / 2], [x1 / 2, z1 / 2], [x0 / 2, z1 / 2]], [1, 1, 1, 1]);
      if (th.roof === 'metal' && (c + r) % 3 === 0) addBox(gb('wood'), x0, y - 0.22, z0 + 0.85, x1, y - 0.005, z0 + 1.15, { scale: 2, tint: 0.75 });
      if ((c * 7 + r * 3) % 4 === 0) { const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2; gb('lamp').quad([[cx - 0.5, y - 0.03, cz - 0.22], [cx + 0.5, y - 0.03, cz - 0.22], [cx + 0.5, y - 0.03, cz + 0.22], [cx - 0.5, y - 0.03, cz + 0.22]], [0, -1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], [1, 1, 1, 1]); }
    }
    // Arches (doorway lintels)
    for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) {
      const ce = this.cells[r][c]; if (!ce.arch) continue;
      const x0 = this.minX + c * CELL, z0 = this.minZ + r * CELL, x1 = x0 + CELL, z1 = z0 + CELL, b = ce.h + 3.1;
      this.boxes.push({ x0, y0: b, z0, x1, y1: b + 3.4, z1, surf: 'stone', kind: 'wall' });
      addBox(gb(th.wall), x0, b + 0.4, z0, x1, b + 3.4, z1, { scale: 4, tint: 0.95 });
      addBox(gb('stone'), x0, b, z0, x1, b + 0.4, z1, { scale: 2 });
    }
    // Props
    for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) {
      const ce = this.cells[r][c]; if (!PROPS.includes(ce.ch)) continue;
      const cx = this.wx(c), cz = this.wz(r), base = ce.h; const t = ce.ch;
      if (t === 'x' || t === 'X') {
        const hs = t === 'x' ? 0.7 : 0.88, ht = t === 'x' ? 1.1 : 2.2;
        this.boxes.push({ x0: cx - hs, y0: base, z0: cz - hs, x1: cx + hs, y1: base + ht, z1: cz + hs, surf: 'wood', kind: 'prop' });
        addBox(gb('crate'), cx - hs, base, cz - hs, cx + hs, base + 1.1, cz + hs, { unitUV: true, tint: 0.85 + rnd() * 0.15, faces: { ny: false } });
        if (t === 'X') { const o = (rnd() - 0.5) * 0.12; addBox(gb('crate'), cx - hs + o, base + 1.1, cz - hs - o, cx + hs + o, base + 2.2, cz + hs - o, { unitUV: true, tint: 0.85 + rnd() * 0.15, faces: { ny: false } }); }
      } else if (t === 'p') {
        this.boxes.push({ x0: cx - 0.6, y0: base, z0: cz - 0.5, x1: cx + 0.6, y1: base + 0.16, z1: cz + 0.5, surf: 'wood', kind: 'prop' });
        addBox(gb('wood'), cx - 0.6, base, cz - 0.5, cx + 0.6, base + 0.16, cz + 0.5, { scale: 1, tint: 0.8 });
      } else if (t === 'h') {
        // low wall spans the cell along the axis with open neighbours on both sides
        const ew = !!(this.cell(c - 1, r)?.open && this.cell(c + 1, r)?.open); const hx = ew ? 1.0 : 0.25, hz = ew ? 0.25 : 1.0;
        this.boxes.push({ x0: cx - hx, y0: base, z0: cz - hz, x1: cx + hx, y1: base + 1.05, z1: cz + hz, surf: 'concrete', kind: 'prop' });
        addBox(gb('concrete'), cx - hx, base, cz - hz, cx + hx, base + 1.05, cz + hz, { scale: 2, tint: 0.95, faces: { ny: false } });
      } else if (t === 'o') {
        this.boxes.push({ x0: cx - 0.33, y0: base, z0: cz - 0.33, x1: cx + 0.33, y1: base + 0.95, z1: cz + 0.33, surf: 'metal', kind: 'prop' });
        const m = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.95, 18), new THREE.MeshStandardMaterial({ map: this.tex.barrel.map, normalMap: this.tex.barrel.normal, roughness: 0.6, metalness: 0.2 }));
        m.position.set(cx, base + 0.475, cz); m.castShadow = m.receiveShadow = true; this.group.add(m);
      }
    }
    // Water surface (visual)
    if (this.mats.water) {
      const wm = new THREE.MeshStandardMaterial({ color: 0x3f6b66, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.55, envMapIntensity: 1.5 });
      for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) if (this.cells[r][c].ch === '~') {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(CELL, CELL), wm); m.rotation.x = -Math.PI / 2; m.position.set(this.wx(c), 0.06, this.wz(r)); this.group.add(m); this.water.push(m);
      }
    }
    // Skyline
    for (let i = 0; i < 70; i++) {
      const side = i % 4; const t = rnd(); const dist = 6 + rnd() * 26; const w = 6 + rnd() * 12, dep = 6 + rnd() * 12, h = th.wallMax + rnd() * 14;
      let x = 0, z = 0;
      if (side === 0) { x = this.minX + t * (this.maxX - this.minX); z = this.minZ - dist; }
      if (side === 1) { x = this.minX + t * (this.maxX - this.minX); z = this.maxZ + dist; }
      if (side === 2) { z = this.minZ + t * (this.maxZ - this.minZ); x = this.minX - dist; }
      if (side === 3) { z = this.minZ + t * (this.maxZ - this.minZ); x = this.maxX + dist; }
      addBox(gb(th.wall), x - w / 2, 0, z - dep / 2, x + w / 2, h, z + dep / 2, { scale: 4, tint: 0.75 + rnd() * 0.2, faces: { ny: false } });
    }
    for (const k in B) {
      const mat = this.mats[k] || this.mats.wall;
      const mesh = new THREE.Mesh(B[k].build(), mat);
      mesh.castShadow = !['sand', 'tile', 'concrete', 'grass', 'asphalt', 'carpet', 'water', 'dirt', 'cobble', 'snow', 'ceil', 'lamp'].includes(k);
      if (k === 'lamp') mesh.receiveShadow = false;
      mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; mesh.updateMatrix(); this.group.add(mesh);
    }
    // Signs
    for (const s of this.def.signs || []) {
      const t = textTexture(s.text, { w: 512, h: 256, color: 'rgba(40,24,16,0.82)', font: `900 190px "Chakra Petch", "Arial Black", sans-serif` });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(s.size * 2, s.size), new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 1, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
      const x = this.minX + s.at[0] * CELL + CELL / 2, z = this.minZ + s.at[1] * CELL + CELL / 2; const off = 0.07; m.position.set(x, s.y, z);
      if (s.face === 's') m.position.z += off; if (s.face === 'n') { m.rotation.y = Math.PI; m.position.z -= off; }
      if (s.face === 'e') { m.rotation.y = Math.PI / 2; m.position.x += off; } if (s.face === 'w') { m.rotation.y = -Math.PI / 2; m.position.x -= off; }
      this.group.add(m);
    }
    for (const site of this.sites) {
      const t = textTexture(site.id, { w: 256, h: 256, color: 'rgba(150,30,20,0.55)' });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(3, 3), new THREE.MeshStandardMaterial({ map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, roughness: 1 }));
      const [c, r] = this.cellAt(site.center.x, site.center.z); const h = this.cell(c, r)?.h || 0;
      m.rotation.x = -Math.PI / 2; m.position.set(site.center.x, h + 0.02, site.center.z); this.group.add(m);
    }
    for (const rz of this.rescue) {
      const w = this.rectWorld(rz); const m = new THREE.Mesh(new THREE.PlaneGeometry(w.x1 - w.x0, w.z1 - w.z0), new THREE.MeshBasicMaterial({ color: 0x3fa7ff, transparent: true, opacity: 0.18, depthWrite: false }));
      m.rotation.x = -Math.PI / 2; m.position.set((w.x0 + w.x1) / 2, 0.03, (w.z0 + w.z1) / 2); this.group.add(m);
    }
    this.buildBroadphase();
    this.buildSkyAndLights(quality);
  }

  private buildSkyAndLights(quality: string) {
    const th = this.def.theme;
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { sunDir: { value: this.sunDir.clone() }, zen: { value: new THREE.Color(...th.zenith) }, hor: { value: new THREE.Color(...th.horizon) } },
      vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_Position = p.xyww; }',
      fragmentShader: `uniform vec3 sunDir; uniform vec3 zen; uniform vec3 hor; varying vec3 vDir;
        void main(){ float h = clamp(vDir.y,0.0,1.0); vec3 gnd = hor*0.72;
          vec3 c = mix(hor, zen, pow(h,0.55)); if(vDir.y<0.0) c = mix(hor,gnd,clamp(-vDir.y*4.0,0.0,1.0));
          float s = max(dot(normalize(vDir), normalize(sunDir)),0.0);
          c += vec3(1.0,0.86,0.6)*pow(s,8.0)*0.35 + vec3(1.0,0.95,0.85)*pow(s,900.0)*4.0;
          gl_FragColor = vec4(c,1.0); }`,
    });
    const skyMesh = new THREE.Mesh(new THREE.SphereGeometry(600, 32, 16), skyMat); skyMesh.frustumCulled = false; skyMesh.renderOrder = -10; this.group.add(skyMesh);
    this.hemi = new THREE.HemisphereLight(th.hemiSky, th.hemiGround, th.hemiIntensity); this.group.add(this.hemi);
    const s = new THREE.DirectionalLight(th.sunColor, th.sunIntensity);
    s.position.copy(this.sunDir).multiplyScalar(140); s.target.position.set(0, 0, 0);
    s.castShadow = quality !== 'low';
    const ms = quality === 'high' ? 4096 : 2048; s.shadow.mapSize.set(ms, ms);
    const ext = Math.max(this.maxX, this.maxZ) + 8; Object.assign(s.shadow.camera, { left: -ext, right: ext, top: ext, bottom: -ext, near: 10, far: 320 });
    s.shadow.bias = -0.0004; s.shadow.normalBias = 0.05;
    this.sun = s; this.group.add(s); this.group.add(s.target);
  }

  private buildBroadphase() {
    const S = this.bpSize;
    this.boxes.forEach((b, i) => {
      if (b.kind === 'ground') return;
      for (let gx = Math.floor(b.x0 / S); gx <= Math.floor(b.x1 / S); gx++) for (let gz = Math.floor(b.z0 / S); gz <= Math.floor(b.z1 / S); gz++) {
        const k = (gx + 1000) * 4096 + (gz + 1000); (this.bp.get(k) || this.bp.set(k, []).get(k)!).push(i);
      }
    });
    this.stamps = new Uint32Array(this.boxes.length);
  }

  /** Boxes overlapping an AABB (ground slab always included). */
  query(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, out: Box[] = []): Box[] {
    out.length = 0; const S = this.bpSize; this.stamp++;
    const g = this.boxes[0]; if (y0 < g.y1 && y1 > g.y0) out.push(g);
    for (let gx = Math.floor(x0 / S); gx <= Math.floor(x1 / S); gx++) for (let gz = Math.floor(z0 / S); gz <= Math.floor(z1 / S); gz++) {
      const l = this.bp.get((gx + 1000) * 4096 + (gz + 1000)); if (!l) continue;
      for (const i of l) {
        if (this.stamps[i] === this.stamp) continue; this.stamps[i] = this.stamp;
        const b = this.boxes[i];
        if (b.x0 < x1 && b.x1 > x0 && b.y0 < y1 && b.y1 > y0 && b.z0 < z1 && b.z1 > z0) out.push(b);
      }
    }
    return out;
  }

  /** Ray vs all static boxes. */
  raycast(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, maxT: number): RayHit | null {
    let best: RayHit | null = null; let bestT = maxT;
    const ix = 1 / (dx || 1e-9), iy = 1 / (dy || 1e-9), iz = 1 / (dz || 1e-9);
    for (const b of this.boxes) {
      let t1 = (b.x0 - ox) * ix, t2 = (b.x1 - ox) * ix; let tmin = Math.min(t1, t2), tmax = Math.max(t1, t2); let ax = 0;
      t1 = (b.y0 - oy) * iy; t2 = (b.y1 - oy) * iy; let a = Math.min(t1, t2), c = Math.max(t1, t2);
      if (a > tmin) { tmin = a; ax = 1; } if (c < tmax) tmax = c;
      t1 = (b.z0 - oz) * iz; t2 = (b.z1 - oz) * iz; a = Math.min(t1, t2); c = Math.max(t1, t2);
      if (a > tmin) { tmin = a; ax = 2; } if (c < tmax) tmax = c;
      if (tmax < Math.max(tmin, 0) || tmin > bestT || tmin < 0) continue;
      bestT = tmin;
      const n = [0, 0, 0]; n[ax] = ax === 0 ? -Math.sign(dx) : ax === 1 ? -Math.sign(dy) : -Math.sign(dz);
      let surf = b.surf;
      if (b.kind === 'ground') { const [cc, rr] = this.cellAt(ox + dx * tmin, oz + dz * tmin); const ce = this.cell(cc, rr); surf = ce ? ce.floor : 'sand'; }
      best = { t: tmin, nx: n[0], ny: n[1], nz: n[2], surf, box: b };
    }
    return best;
  }

  /** Line of sight test including smoke volumes. */
  los(ax: number, ay: number, az: number, bx: number, by: number, bz: number, now: number, smoke = true) {
    const dx = bx - ax, dy = by - ay, dz = bz - az; const L = Math.hypot(dx, dy, dz); if (L < 1e-4) return true;
    const h = this.raycast(ax, ay, az, dx / L, dy / L, dz / L, L);
    if (h && h.t < L - 0.05) return false;
    if (smoke) for (const s of this.smokes) {
      if (s.until < now) continue;
      const fx = ax - s.x, fy = ay - s.y, fz = az - s.z; const ux = dx / L, uy = dy / L, uz = dz / L;
      const bq = fx * ux + fy * uy + fz * uz; const cq = fx * fx + fy * fy + fz * fz - s.r * s.r; const disc = bq * bq - cq;
      if (cq < 0) return false;
      if (disc > 0) { const t = -bq - Math.sqrt(disc); if (t > 0 && t < L) return false; }
    }
    return true;
  }

  surfaceUnder(x: number, y: number, z: number): Surface {
    const l = this.query(x - 0.3, y - 0.15, z - 0.3, x + 0.3, y + 0.05, z + 0.3);
    let best: Box | null = null; for (const b of l) if (b.kind !== 'ground' && (!best || b.y1 > best.y1)) best = b;
    if (best && best.y1 > y - 0.15) return best.surf;
    const [c, r] = this.cellAt(x, z); const ce = this.cell(c, r); return ce ? ce.floor : 'sand';
  }

  callout(x: number, z: number) {
    const [c, r] = this.cellAt(x, z);
    for (const co of this.def.callouts || []) { const q = co.r; if (c >= q[0] && c <= q[2] && r >= q[1] && r <= q[3]) return co.name; }
    return '';
  }

  /** Static overview image for the radar. */
  radarCanvas(ppm: number) {
    const W = (this.maxX - this.minX) * ppm, H = (this.maxZ - this.minZ) * ppm;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d')!;
    g.clearRect(0, 0, W, H);
    const cs = CELL * ppm;
    for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) {
      const ce = this.cells[r][c]; if (!ce.open) continue;
      const v = ce.roof ? 92 : 128 + ce.h * 30; g.fillStyle = `rgb(${v + 20},${v + 12},${v})`; g.fillRect(c * cs, r * cs, cs + 0.5, cs + 0.5);
    }
    // outlines
    g.strokeStyle = 'rgba(255,240,210,0.65)'; g.lineWidth = Math.max(1, ppm * 0.6);
    for (let r = 0; r < this.rows; r++) for (let c = 0; c < this.cols; c++) {
      const ce = this.cells[r][c]; if (!ce.open) continue;
      const cl = (cc: number, rr: number) => { const o = this.cell(cc, rr); return !o || !o.open; };
      g.beginPath();
      if (cl(c - 1, r)) { g.moveTo(c * cs, r * cs); g.lineTo(c * cs, (r + 1) * cs); }
      if (cl(c + 1, r)) { g.moveTo((c + 1) * cs, r * cs); g.lineTo((c + 1) * cs, (r + 1) * cs); }
      if (cl(c, r - 1)) { g.moveTo(c * cs, r * cs); g.lineTo((c + 1) * cs, r * cs); }
      if (cl(c, r + 1)) { g.moveTo(c * cs, (r + 1) * cs); g.lineTo((c + 1) * cs, (r + 1) * cs); }
      g.stroke();
    }
    g.fillStyle = 'rgba(70,55,40,0.85)';
    for (const b of this.boxes) if (b.kind === 'prop') g.fillRect((b.x0 - this.minX) * ppm, (b.z0 - this.minZ) * ppm, (b.x1 - b.x0) * ppm, (b.z1 - b.z0) * ppm);
    for (const site of this.sites) {
      g.fillStyle = 'rgba(220,70,50,0.22)';
      for (const [c, r] of site.cells) g.fillRect(c * cs, r * cs, cs + 0.5, cs + 0.5);
      g.fillStyle = 'rgba(255,120,90,0.95)'; g.font = `800 ${Math.round(ppm * 7)}px "Chakra Petch", sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(site.id, (site.center.x - this.minX) * ppm, (site.center.z - this.minZ) * ppm);
    }
    for (const rz of this.rescue) { const w = this.rectWorld(rz); g.fillStyle = 'rgba(60,160,255,0.35)'; g.fillRect((w.x0 - this.minX) * ppm, (w.z0 - this.minZ) * ppm, (w.x1 - w.x0) * ppm, (w.z1 - w.z0) * ppm); }
    return cv;
  }
}
