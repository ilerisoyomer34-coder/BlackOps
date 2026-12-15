// Bot AI. MapIntel derives routes / holds automatically from any map's nav grid,
// TeamBrain coordinates each side, botThink produces one Cmd per tick per bot.
// Bots only use legal information: vision cone + line of sight (smoke aware) + hearing.
import * as THREE from 'three';
import type { Game } from './game';
import { Agent, Cmd, emptyCmd, SlotKey } from './agent';
import { DIFFICULTY } from '../data/rules';
import { WEAPONS, Side } from '../data/weapons';
import { angDiff, clamp, gauss, rand } from '../core/core';

type V3 = THREE.Vector3;
interface Spot { pos: V3; look: V3 }

export class MapIntel {
  routes: Record<string, V3[][]> = {};
  ctHolds: Record<string, Spot[]> = {};
  tHolds: Record<string, Spot[]> = {};
  entries: Record<string, V3[]> = {};
  dmSpawns: V3[] = []; roam: V3[] = []; dummySpots: V3[] = [];
  hostageGuards: Spot[] = [];
  ms = 0;

  constructor(g: Game) {
    const t0 = performance.now(); const W = g.world, N = g.nav;
    const centroid = (l: V3[]) => l.length ? l.reduce((a, b) => a.add(b), new THREE.Vector3()).multiplyScalar(1 / l.length) : new THREE.Vector3();
    // spawn / roam points every ~5 m on ground-level walkable cells
    for (let k = 0; k < N.walk.length; k++) {
      const i = k % N.w, j = Math.floor(k / N.w); if (i % 10 || j % 10 || !N.walk[k]) continue;
      const p = new THREE.Vector3(N.cx(k), N.height[k], N.cz(k)); this.roam.push(p);
      let open = true; for (let d = -2; d <= 2 && open; d++) for (let e = -2; e <= 2; e++) { const kk = (j + d) * N.w + (i + e); if (!N.walk[kk]) { open = false; break; } }
      if (open && N.height[k] < 1) this.dmSpawns.push(p);
    }
    if (!this.dmSpawns.length) this.dmSpawns = W.spawns.T.concat(W.spawns.CT);
    if (g.map.mode === 'training') { this.dummySpots = W.spawns.T.slice(); }
    const tsp = centroid(W.spawns.T.map(v => v.clone())), csp = centroid(W.spawns.CT.map(v => v.clone()));
    // T routes: up to 3 distinct paths per site using a growing penalty field
    for (const site of W.sites) {
      const pen = new Float32Array(N.walk.length); const raws: number[][] = []; this.routes[site.id] = [];
      for (let r = 0; r < 4 && this.routes[site.id].length < 3; r++) {
        const raw: number[] = []; const path = N.findPath(tsp.x, tsp.z, site.center.x, site.center.z, undefined, pen, raw); if (!path) break;
        const overlap = raws.length ? Math.max(...raws.map(o => { const s = new Set(o); return raw.filter(k => s.has(k)).length / raw.length; })) : 0;
        if (overlap < 0.7) { this.routes[site.id].push(this.densify(path)); raws.push(raw); }
        for (const k of raw) { const i = k % N.w, j = Math.floor(k / N.w); for (let d = -8; d <= 8; d++) for (let e = -8; e <= 8; e++) { const ii = i + e, jj = j + d; if (ii >= 0 && jj >= 0 && ii < N.w && jj < N.h) pen[jj * N.w + ii] += 2.5; } }
      }
      // entry points: where each route enters the site area
      const ents: V3[] = [];
      for (const route of this.routes[site.id]) { const e = route.find(p => this.nearSite(g, p, site.id, 2)); if (e) ents.push(e.clone()); }
      const ctPath = N.findPath(csp.x, csp.z, site.center.x, site.center.z);
      const ctEntry = ctPath?.find(p => this.nearSite(g, new THREE.Vector3(p.x, p.y, p.z), site.id, 2));
      this.entries[site.id] = ents;
      this.ctHolds[site.id] = this.pickHolds(g, site.id, ents.length ? ents : [site.center], 4);
      this.tHolds[site.id] = this.pickHolds(g, site.id, ctEntry ? [new THREE.Vector3(ctEntry.x, ctEntry.y, ctEntry.z)] : [csp], 4);
    }
    for (const h of W.hostages) {
      const path = N.findPath(csp.x, csp.z, h.x, h.z); const look = path && path.length > 2 ? new THREE.Vector3(path[Math.max(0, path.length - 4)].x, 1, path[Math.max(0, path.length - 4)].z) : csp;
      for (let i = 0; i < 3; i++) { const k = N.nearest(h.x + rand(-5, 5), h.z + rand(-5, 5)); if (k >= 0) this.hostageGuards.push({ pos: new THREE.Vector3(N.cx(k), N.height[k], N.cz(k)), look }); }
    }
    this.ms = performance.now() - t0;
  }
  private densify(path: { x: number; y: number; z: number }[]) {
    const out: V3[] = []; for (let i = 0; i < path.length; i++) {
      const p = new THREE.Vector3(path[i].x, path[i].y, path[i].z);
      if (i > 0) { const q = out[out.length - 1]; const d = q.distanceTo(p); const n = Math.floor(d / 10); for (let s = 1; s <= n; s++) out.push(q.clone().lerp(p, s / (n + 1))); }
      out.push(p);
    } return out;
  }
  private nearSite(g: Game, p: V3, id: string, pad: number) { const s = g.world.sites.find(s => s.id === id)!; return g.world.inRect(p.x, p.z, s.rect, pad); }
  private pickHolds(g: Game, siteId: string, targets: V3[], count: number): Spot[] {
    const W = g.world, N = g.nav; const s = W.sites.find(s => s.id === siteId)!; const r = W.rectWorld(s.rect);
    const cands: { p: V3; score: number; look: V3 }[] = [];
    for (let z = r.z0 - 6; z <= r.z1 + 6; z += 1.5) for (let x = r.x0 - 6; x <= r.x1 + 6; x += 1.5) {
      const k = N.idx(x, z); if (!N.walk[k]) continue; const p = new THREE.Vector3(N.cx(k), N.height[k], N.cz(k));
      let vis = 0, best: V3 | null = null, bd = 1e9;
      for (const t of targets) { const d = p.distanceTo(t); if (d < 5 || d > 26) continue; if (W.los(p.x, p.y + 1.6, p.z, t.x, t.y + 1.2, t.z, 0, false)) { vis++; if (d < bd) { bd = d; best = t; } } }
      if (!vis || !best) continue;
      let cover = 0; const i0 = k % N.w, j0 = Math.floor(k / N.w); for (let d = -3; d <= 3; d++) for (let e = -3; e <= 3; e++) { const kk = (j0 + d) * N.w + (i0 + e); if (kk >= 0 && kk < N.walk.length && !N.walk[kk]) cover++; }
      cands.push({ p, look: best.clone().setY(best.y + 1.2), score: vis * 2 + Math.min(cover, 18) * 0.12 - Math.abs(bd - 13) * 0.06 + Math.random() * 0.4 });
    }
    cands.sort((a, b) => b.score - a.score); const out: Spot[] = [];
    for (const c of cands) { if (out.every(o => o.pos.distanceTo(c.p) > 4)) out.push({ pos: c.p, look: c.look }); if (out.length >= count) break; }
    if (!out.length) out.push({ pos: s.center.clone(), look: (targets[0] || s.center).clone().setY(1.2) });
    return out;
  }
}

// ---------------------------------------------------------------- team coordination
export class TeamBrain {
  site = 'A'; route = 0; lastEnemy: { pos: V3; t: number } | null = null; rotated = false; plantedReact = false; startDelay = 0; executeAt = 0;
  constructor(public side: Side) { }
  newRound(g: Game) {
    this.rotated = false; this.plantedReact = false; this.lastEnemy = null;
    const bots = g.agents.filter(a => a.isBot && a.team === this.side && !a.dummy);
    const sites = g.world.sites.filter(s => g.rules.sites.includes(s.id)).map(s => s.id);
    if (g.isHostageMode) {
      bots.forEach((b, i) => {
        if (this.side === 'T') { const gs = g.intel.hostageGuards[i % Math.max(1, g.intel.hostageGuards.length)]; setPlan(b, gs ? { kind: 'hold', target: gs.pos, look: gs.look } : { kind: 'roam' }); }
        else setPlan(b, i < 3 ? { kind: 'hostage' } : { kind: 'support' });
      });
      return;
    }
    if (!sites.length || !g.rules.roundBased) { bots.forEach(b => setPlan(b, { kind: 'roam' })); return; }
    if (this.side === 'T') {
      this.site = sites[Math.floor(Math.random() * sites.length)];
      const routes = g.intel.routes[this.site] || []; this.route = Math.floor(Math.random() * Math.max(1, routes.length));
      const slowRound = Math.random() < 0.35; this.executeAt = g.time + g.rules.freezeTime + (slowRound ? rand(18, 35) : 0);
      bots.forEach((b, i) => {
        let ri = this.route; if (bots.length >= 4 && i === bots.length - 1 && routes.length > 1) ri = (this.route + 1) % routes.length; // lurker
        const pts = routes[ri] || [];
        setPlan(b, { kind: 'route', pts, idx: 0, site: this.site, startAt: g.time + g.rules.freezeTime + rand(0, 2.5), waitIdx: slowRound ? Math.floor(pts.length * 0.55) : -1 });
      });
    } else {
      bots.forEach((b, i) => {
        const id = sites[i % sites.length]; const holds = g.intel.ctHolds[id] || []; const h = holds[Math.floor(i / sites.length) % Math.max(1, holds.length)];
        setPlan(b, h ? { kind: 'hold', target: h.pos, look: h.look, site: id } : { kind: 'roam' });
      });
    }
  }
  update(g: Game, _dt: number) {
    const bots = g.agents.filter(a => a.isBot && a.alive && a.team === this.side && !a.dummy);
    const b = g.bomb;
    if (b.state === 'planted' && !this.plantedReact && g.isBombMode) {
      this.plantedReact = true;
      if (this.side === 'CT') bots.forEach(x => setPlan(x, { kind: 'retake' }));
      else { const holds = g.intel.tHolds[b.site] || []; bots.forEach((x, i) => { const h = holds[i % Math.max(1, holds.length)]; setPlan(x, h ? { kind: 'hold', target: h.pos, look: h.look } : { kind: 'goto', target: b.pos.clone() }); }); }
    }
    if (this.side === 'T' && b.state === 'dropped' && g.isBombMode) {
      const has = bots.some(x => x.brain.plan?.kind === 'pickup');
      if (!has && bots.length) { const n = bots.slice().sort((p, q) => p.pos.distanceTo(b.pos) - q.pos.distanceTo(b.pos))[0]; setPlan(n, { kind: 'pickup' }); }
    }
    if (this.side === 'T' && b.state === 'carried' && b.carrier && b.carrier.isBot) {
      const c = b.carrier; if (c.brain.plan?.kind === 'pickup' || (c.brain.plan?.kind !== 'route' && c.brain.plan?.kind !== 'plant')) {
        const routes = g.intel.routes[this.site] || []; const pts = routes[this.route] || [];
        let idx = 0, bd = 1e9; pts.forEach((p, i) => { const d = p.distanceTo(c.pos); if (d < bd) { bd = d; idx = i; } });
        setPlan(c, { kind: 'route', pts, idx, site: this.site, startAt: 0, waitIdx: -1 });
      }
    }
    // CT rotation on contact
    if (this.side === 'CT' && this.lastEnemy && !this.rotated && g.time - this.lastEnemy.t < 1 && g.isBombMode && b.state !== 'planted') {
      const site = g.world.sites.find(s => g.world.inRect(this.lastEnemy!.pos.x, this.lastEnemy!.pos.z, s.rect, 8));
      if (site) {
        this.rotated = true; const holds = g.intel.ctHolds[site.id] || [];
        bots.forEach((x, i) => { if (x.brain.plan?.site !== site.id && Math.random() < 0.7) { const h = holds[(i + 1) % Math.max(1, holds.length)]; if (h) setPlan(x, { kind: 'hold', target: h.pos, look: h.look, site: site.id }); } });
      }
    }
  }
  report(pos: V3, t: number) { this.lastEnemy = { pos: pos.clone(), t }; }
}

function setPlan(a: Agent, plan: any) { if (!a.brain) a.brain = {}; a.brain.plan = plan; a.brain.path = null; a.brain.arrived = false; }

// ---------------------------------------------------------------- buying
export function botBuy(g: Game, a: Agent, halfStart: boolean) {
  const r = g.rules; const tryBuy = (id: string) => g.buy(a, id) === null;
  if (r.mode === 'armsrace') return;
  if (r.ffa || r.mode === 'practice') {
    const pool = ['ak47', 'm4a4', 'm4a1s', 'ak47', 'galil', 'famas', 'aug', 'awp', 'mp9', 'mp7', 'ump45', 'p90', 'mac10', 'ssg08', 'xm1014', 'nova', 'm249']; const id = pool[Math.floor(Math.random() * pool.length)];
    if (!a.inv.primary) { a.inv.primary = { def: WEAPONS[id], mag: WEAPONS[id].mag, reserve: WEAPONS[id].reserve }; }
    a.armor = 100; a.helmet = true; a.slot = a.bestSlot(); g.equipModel(a); return;
  }
  const side = a.team; const pick = <T>(l: T[]) => l[Math.floor(Math.random() * l.length)];
  const rifle = side === 'T' ? 'ak47' : pick(['m4a4', 'm4a1s']); const cheapRifle = side === 'T' ? 'galil' : 'famas';
  const smg = side === 'T' ? pick(['mac10', 'mac10', 'ump45', 'mp7', 'p90']) : pick(['mp9', 'mp9', 'ump45', 'mp7', 'p90']);
  const pistolRound = halfStart;
  const mates = g.agents.filter(o => o.team === side && o !== a);
  if (!a.inv.primary && !pistolRound) {
    const m = a.money;
    if (m >= 5750 && Math.random() < 0.22 && !mates.some(o => o.inv.primary?.def.id === 'awp')) tryBuy('awp');
    else if (m >= 7000 && Math.random() < 0.04) tryBuy('m249');
    else if (side === 'CT' && m >= WEAPONS.aug.price + 650 && Math.random() < 0.18) tryBuy('aug');
    else if (m >= WEAPONS[rifle].price + 650) tryBuy(rifle);
    else if (m >= WEAPONS[cheapRifle].price + 650 && Math.random() < 0.65) tryBuy(cheapRifle);
    else if (m >= 2350 && Math.random() < 0.25) tryBuy('ssg08');
    else if (m >= 1700 && Math.random() < 0.12) tryBuy(Math.random() < 0.6 ? 'nova' : 'xm1014');
    else if (m >= WEAPONS[smg].price + 650 && (g.lossStreak[side] >= 2 || Math.random() < 0.35)) tryBuy(smg);
  }
  // pistol upgrades: pistol rounds and saves
  if (!a.inv.primary && a.money >= 700 && Math.random() < (pistolRound ? 0.35 : 0.5)) {
    const pistols = side === 'T' ? ['p250', 'tec9', 'deagle'] : ['p250', 'fiveseven', 'deagle']; const id = pick(pistols);
    if (a.money >= WEAPONS[id].price + (pistolRound ? 0 : 300)) tryBuy(id);
  }
  if (a.money >= 1000 && !pistolRound) tryBuy('helmet'); else if (a.money >= 650 && (pistolRound ? Math.random() < 0.5 : true)) tryBuy('kevlar');
  if (side === 'CT' && a.money >= 400 && Math.random() < (pistolRound ? 0.3 : 0.5)) tryBuy('kit');
  if (!pistolRound) {
    if (a.money >= 300 && Math.random() < 0.6) tryBuy('smoke');
    if (a.money >= 200 && Math.random() < 0.6) tryBuy('flash');
    if (a.money >= 300 && Math.random() < 0.4) tryBuy('he');
  }
  a.slot = a.bestSlot(); g.equipModel(a);
}

// ---------------------------------------------------------------- per-bot thinking
const _e = new THREE.Vector3(), _t = new THREE.Vector3(), _d = new THREE.Vector3();

export function botThink(g: Game, a: Agent, dt: number): Cmd {
  const B = a.brain; const D = DIFFICULTY[g.cfg.difficulty]; const now = g.time; const c = emptyCmd();
  if (B.aimYaw === undefined) { B.aimYaw = a.yaw; B.aimPitch = 0; B.perceiveAt = 0; B.err = new THREE.Vector3(); B.errAt = 0; B.stuck = { t: now, p: a.pos.clone(), n: 0 }; B.plan = B.plan || { kind: 'roam' }; }
  B.recoilMul = 1 - D.sprayCtrl; B.spreadMul = 1;
  const frozen = g.state === 'freeze' || g.state === 'halftime' || g.state === 'roundEnd' && !g.rules.roundBased;
  const flashed = now < a.flashUntil;
  let wantYaw = B.aimYaw, wantPitch = B.aimPitch; let turnMul = 1;
  // ---------------- perception
  if (now >= B.perceiveAt && !frozen) {
    B.perceiveAt = now + 0.1; const eye = a.eye(_e); const fov = D.fov * Math.PI / 180 / 2;
    let best: Agent | null = null, bd = 1e9;
    if (!flashed) for (const o of g.agents) {
      if (!o.alive || !g.enemies(a, o) || o.dummy && !a.dummy && false) continue;
      const head = _t.set(o.pos.x, o.pos.y + o.eyeHeight, o.pos.z); const dist = head.distanceTo(eye); if (dist > 95) continue;
      const yawTo = Math.atan2(-(head.x - eye.x), -(head.z - eye.z));
      const known = B.target === o && now - B.seenAt < 1.0;
      if (Math.abs(angDiff(B.aimYaw, yawTo)) > fov && dist > 2.5 && !known) continue;
      const chest = o.pos.y + o.height * 0.65;
      if (!g.world.los(eye.x, eye.y, eye.z, head.x, head.y, head.z, now) && !g.world.los(eye.x, eye.y, eye.z, head.x, chest, head.z, now)) continue;
      const score = dist * (known ? 0.5 : 1); if (score < bd) { bd = score; best = o; }
    }
    if (best) {
      if (B.target !== best || now - B.seenAt > 1.2) {
        B.target = best; B.engagedAt = now; B.reactAt = now + D.reaction * rand(0.75, 1.35) * (bd > 40 ? 1.25 : 1);
        B.aimHead = Math.random() < D.headChance; B.burst = 0;
      }
      B.seenAt = now; B.lastSeenPos = best.pos.clone();
      g.brains[a.team].report(best.pos, now);
    } else if (B.target && (!B.target.alive || now - B.seenAt > 2.5)) B.target = null;
  }
  const tgt: Agent | null = B.target && B.target.alive ? B.target : null;
  const visible = !!tgt && now - B.seenAt < 0.15;
  const w = a.current();
  // weapon management
  if (!frozen && w) {
    const prim = a.inv.primary, sec = a.inv.secondary;
    if (a.slot === 'nade' && !B.throwing) c.slot = a.bestSlot();
    if (a.slot === 'knife' && (prim || sec) && !(g.mode === 'armsrace')) c.slot = a.bestSlot();
    if (a.slot === 'c4' && B.plan?.kind !== 'plant') c.slot = a.bestSlot();
    if (a.slot === 'primary' && prim && prim.mag === 0 && prim.reserve === 0 && sec) c.slot = 'secondary';
    if (visible && a.slot === 'primary' && prim && prim.mag === 0 && sec && sec.mag > 0 && g.cfg.difficulty >= 2 && tgt && tgt.pos.distanceTo(a.pos) < 15) c.slot = 'secondary';
    if (!tgt && w.def.mag > 0 && w.mag < w.def.mag * 0.45 && now - (B.seenAt || -9) > 2.5 && (w.reserve > 0 || g.rules.infiniteAmmo)) c.reload = true;
  }
  // ---------------- combat
  let moveGoal: V3 | null = null; let combatMove = false;
  if (tgt && !frozen && !a.passive && !flashed) {
    const eye = a.eye(_e); const dist = tgt.pos.distanceTo(a.pos);
    if (visible) {
      if (now > B.errAt) { const k = D.aimErr * (1 + 2.2 * Math.exp(-(now - B.engagedAt) / 0.9)) * Math.min(1.6, 0.6 + dist / 25); B.err.set(gauss() * k, gauss() * k * 0.6, gauss() * k); B.errAt = now + rand(0.25, 0.55); }
      const ty = B.aimHead ? tgt.pos.y + tgt.eyeHeight - 0.02 : tgt.pos.y + tgt.height * 0.66;
      _t.set(tgt.pos.x + tgt.vel.x * 0.06, ty, tgt.pos.z + tgt.vel.z * 0.06).add(B.err);
      _d.subVectors(_t, eye); wantYaw = Math.atan2(-_d.x, -_d.z); wantPitch = Math.atan2(_d.y, Math.hypot(_d.x, _d.z));
      const errAng = Math.hypot(angDiff(B.aimYaw, wantYaw), B.aimPitch - wantPitch); const tol = Math.atan2(0.32, dist) * 1.4 + 0.012;
      const wantFire = now >= B.reactAt && errAng < tol && w && w.def.category !== 'grenade' && w.def.category !== 'c4';
      if (wantFire && w) {
        const d = w.def;
        if (d.category === 'knife') { c.attack = dist < 2; }
        else if (d.auto) {
          const maxBurst = dist > 30 ? 2 : dist > 16 ? 5 : 30;
          if (now >= (B.burstPause || 0)) { c.attack = true; if (a.lastShot === now - 0 || g.time - a.lastShot < d.cycle * 0.6) { } B.burstCount = (B.burstCount || 0); if (a.shots >= maxBurst) { B.burstPause = now + rand(0.22, 0.42); c.attack = false; } }
        } else { c.attackPressed = now >= (B.semiAt || 0); c.attack = c.attackPressed; if (c.attackPressed) B.semiAt = now + d.cycle + rand(0.05, 0.2) + (d.category === 'sniper' ? 0.2 : 0); }
        if (d.scope && a.scope === 0 && dist > 8) c.attack2Pressed = true;
      }
      // combat movement
      combatMove = true;
      if (w && w.def.category === 'knife') { moveGoal = tgt.pos.clone(); }
      else {
        const stopToShoot = dist > 7 && (c.attack || c.attackPressed);
        if (!stopToShoot && D.strafe) {
          if (now > (B.strafeUntil || 0)) { B.strafeDir = Math.random() < 0.5 ? -1 : 1; B.strafeUntil = now + rand(0.25, 0.7); }
          c.side = B.strafeDir; if (Math.random() < 0.004 && g.cfg.difficulty === 3) c.crouch = true;
        }
        if (dist < 12 && a.hp > 40) c.crouch = c.crouch || (stopToShoot && Math.random() < 0.3 && g.cfg.difficulty >= 1);
      }
    } else if (B.lastSeenPos) {
      _d.subVectors(B.lastSeenPos, a.pos); wantYaw = Math.atan2(-_d.x, -_d.z); wantPitch = 0; turnMul = 0.8;
      if (g.cfg.difficulty >= 2 && a.hp > 50 && now - B.seenAt < 4 && B.plan?.kind !== 'hold') moveGoal = B.lastSeenPos;
    }
  } else if (a.passive && tgt && visible) { _d.subVectors(tgt.pos, a.pos); wantYaw = Math.atan2(-_d.x, -_d.z); }
  if (flashed) { wantYaw = B.aimYaw + Math.sin(now * 3) * 0.6; wantPitch = -0.2; c.side = Math.sin(now * 2) > 0 ? 1 : -1; }
  // reacting to damage / sounds when no target
  if (!tgt && !frozen && !flashed) {
    if (B.hurtBy && now - B.hurtBy.t < 1.2) { _d.subVectors(B.hurtBy.agent.pos, a.pos); wantYaw = Math.atan2(-_d.x, -_d.z); wantPitch = 0; turnMul = 1.2; }
    else if (B.heard && now - B.heard.t < 1.5) { _d.subVectors(B.heard.pos, a.pos); wantYaw = Math.atan2(-_d.x, -_d.z); wantPitch = 0; turnMul = 0.7; }
  }
  // ---------------- objectives / navigation
  if (!frozen && !combatMove) moveGoal = moveGoal || objective(g, a, B, c, D);
  if (frozen) { c.fwd = 0; c.side = 0; }
  let moving = false;
  if (moveGoal && !frozen) moving = steer(g, a, B, moveGoal, c);
  if (moving && !tgt && !(B.heard && now - B.heard.t < 1.5) && !(B.hurtBy && now - B.hurtBy.t < 1.2) && !B.lookOverride) {
    const nxt = B.path?.[B.pathIdx]; if (nxt) { _d.set(nxt.x - a.pos.x, 0, nxt.z - a.pos.z); if (_d.lengthSq() > 0.01) { wantYaw = Math.atan2(-_d.x, -_d.z); wantPitch = 0; turnMul = 0.6; } }
  }
  if (B.lookOverride) { _d.subVectors(B.lookOverride, a.eye(_e)); wantYaw = Math.atan2(-_d.x, -_d.z); wantPitch = Math.atan2(_d.y, Math.hypot(_d.x, _d.z)); B.lookOverride = null; turnMul = 0.5; }
  // ---------------- aim turning (rate limited + smoothed)
  const maxTurn = D.turn * Math.PI / 180 * dt * turnMul * (flashed ? 0.4 : 1);
  const dy = angDiff(B.aimYaw, wantYaw), dp = wantPitch - B.aimPitch;
  const smooth = 1 - Math.exp(-dt * (visible ? 14 : 7));
  B.aimYaw += clamp(dy * smooth * 1.6, -maxTurn, maxTurn); B.aimPitch += clamp(dp * smooth * 1.6, -maxTurn, maxTurn);
  c.yaw = B.aimYaw; c.pitch = B.aimPitch;
  // convert planned world movement to local fwd/side happens in steer(); passive bots walk
  if (a.passive) { c.walk = true; c.attack = c.attackPressed = false; }
  if (a.flashUntil > now) { c.attack = false; c.attackPressed = false; }
  if (frozen) { c.attack = c.attackPressed = false; }
  return c;
}

/** Decide where the bot wants to go for its current plan; may set use/attack for objectives. */
function objective(g: Game, a: Agent, B: any, c: Cmd, D: any): V3 | null {
  const P = B.plan || { kind: 'roam' }; const now = g.time; void D;
  switch (P.kind) {
    case 'route': {
      if (now < (P.startAt || 0)) return null;
      const pts: V3[] = P.pts || []; if (!pts.length) { B.plan = { kind: 'roam' }; return null; }
      if (P.waitIdx >= 0 && P.idx >= P.waitIdx && now < g.brains.T.executeAt) { B.lookOverride = pts[Math.min(P.idx + 2, pts.length - 1)].clone().setY(pts[P.idx].y + 1.5); return pts[P.waitIdx]; }
      // grenades before entering the site
      if (P.idx >= pts.length - 3 && !B.threwNade && a.inv.nades.length && Math.random() < 0.6) { B.throwing = true; }
      if (B.throwing) {
        const site = g.world.sites.find(s => s.id === P.site); if (!site || !a.inv.nades.length) { B.throwing = false; B.threwNade = true; }
        else {
          if (a.slot !== 'nade') { c.slot = 'nade'; return null; }
          B.lookOverride = site.center.clone().setY(site.center.y + 7);
          if (g.time > a.drawUntil + 0.2 && Math.abs(angDiff(B.aimYaw, Math.atan2(-(site.center.x - a.pos.x), -(site.center.z - a.pos.z)))) < 0.15) { c.attackPressed = true; B.throwing = false; B.threwNade = true; }
          return null;
        }
      }
      const tgt = pts[Math.min(P.idx, pts.length - 1)];
      if (a.pos.distanceTo(tgt) < 2.2 && P.idx < pts.length - 1) P.idx++;
      if (P.idx >= pts.length - 1 && a.pos.distanceTo(pts[pts.length - 1]) < 3) {
        if (a.inv.c4) { const site = g.world.sites.find(s => s.id === P.site); const spot = site?.plant[Math.floor(Math.random() * site.plant.length)]; B.plan = { kind: 'plant', target: spot ? spot.clone() : tgt.clone(), site: P.site }; B.path = null; }
        else { const holds = g.intel.tHolds[P.site] || []; const h = holds[Math.floor(Math.random() * Math.max(1, holds.length))]; B.plan = h ? { kind: 'hold', target: h.pos, look: h.look, site: P.site } : { kind: 'roam' }; B.path = null; }
      }
      return tgt;
    }
    case 'plant': {
      if (!a.inv.c4) { B.plan = { kind: 'roam' }; return null; }
      const site = g.world.siteAt(a.pos.x, a.pos.z);
      if (site && a.pos.distanceTo(P.target) < 1.6) { if (a.slot !== 'c4') c.slot = 'c4'; else c.attack = true; c.crouch = true; return null; }
      return P.target;
    }
    case 'hold': {
      const d = a.pos.distanceTo(P.target);
      if (d < 1.0 || (B.arrived && d < 3)) { B.arrived = true; B.lookOverride = P.look.clone().add(new THREE.Vector3(Math.sin(now * 0.7 + a.id) * 1.5, 0, Math.cos(now * 0.5 + a.id) * 1.5)); if ((a.id + Math.floor(now / 6)) % 3 === 0) c.crouch = true; return null; }
      return P.target;
    }
    case 'retake': {
      const b = g.bomb; if (b.state !== 'planted') { B.plan = { kind: 'roam' }; return null; }
      const enemyNear = g.agents.some(o => o.alive && o.team === 'T' && B.target === o && now - B.seenAt < 3);
      const d = a.pos.distanceTo(b.pos);
      const mates = g.agents.filter(o => o.alive && o.team === 'CT' && o.isBot && o.brain?.plan?.kind === 'retake');
      const isDefuser = mates.sort((p, q) => p.pos.distanceTo(b.pos) - q.pos.distanceTo(b.pos))[0] === a;
      if (isDefuser && d < 1.4 && (!enemyNear || b.explodeAt - now < (a.kit ? 6 : 11))) { c.use = true; B.lookOverride = b.pos.clone(); return null; }
      return isDefuser ? b.pos : b.pos.clone().add(new THREE.Vector3(Math.sin(a.id) * 3, 0, Math.cos(a.id) * 3));
    }
    case 'pickup': { if (g.bomb.state !== 'dropped') { B.plan = { kind: 'roam' }; return null; } return g.bomb.pos; }
    case 'goto': return P.target;
    case 'hostage': {
      if (a.carrying) { const rz = g.world.rescue[0]; if (!rz) return null; const w = g.world.rectWorld(rz); return new THREE.Vector3((w.x0 + w.x1) / 2, 0, (w.z0 + w.z1) / 2); }
      const h = g.hostages.filter(h => !h.carrier && !h.rescued).sort((p, q) => p.pos.distanceTo(a.pos) - q.pos.distanceTo(a.pos))[0];
      if (!h) { B.plan = { kind: 'support' }; return null; }
      if (h.pos.distanceTo(a.pos) < 1.6) { c.use = true; return null; }
      return h.pos;
    }
    case 'support': {
      const lead = g.agents.find(o => o.alive && o.team === a.team && o !== a && (o.carrying || o.brain?.plan?.kind === 'hostage'));
      if (lead) { return a.pos.distanceTo(lead.pos) > 4 ? lead.pos : null; }
      B.plan = { kind: 'roam' }; return null;
    }
    case 'roam': default: {
      if (!B.roamTarget || a.pos.distanceTo(B.roamTarget) < 2 || now > (B.roamUntil || 0)) {
        const pts = g.intel.roam; B.roamTarget = pts[Math.floor(Math.random() * pts.length)].clone(); B.roamUntil = now + 25;
        if (g.rules.roundBased && g.isBombMode && a.team === 'CT') { const s = g.world.sites[Math.floor(Math.random() * g.world.sites.length)]; if (s) B.roamTarget = s.center.clone(); }
      }
      return B.roamTarget;
    }
  }
}

/** Path following with stuck recovery. Writes fwd/side into the cmd. */
function steer(g: Game, a: Agent, B: any, goal: V3, c: Cmd): boolean {
  const now = g.time;
  if (!B.path || !B.pathGoal || B.pathGoal.distanceTo(goal) > 1.5 || now > B.repathAt) {
    B.path = g.nav.findPath(a.pos.x, a.pos.z, goal.x, goal.z, a.pos.y); B.pathIdx = 1; B.pathGoal = goal.clone(); B.repathAt = now + rand(2.5, 4.5);
    if (!B.path) { B.repathAt = now + 1; return false; }
  }
  const path = B.path; if (!path.length) return false;
  while (B.pathIdx < path.length - 1 && Math.hypot(path[B.pathIdx].x - a.pos.x, path[B.pathIdx].z - a.pos.z) < 0.75) B.pathIdx++;
  const n = path[Math.min(B.pathIdx, path.length - 1)];
  const dx = n.x - a.pos.x, dz = n.z - a.pos.z; const dist = Math.hypot(dx, dz);
  if (B.pathIdx >= path.length - 1 && dist < 0.5) return false;
  const ux = dx / dist, uz = dz / dist; const sy = Math.sin(a.yaw), cy = Math.cos(a.yaw);
  c.fwd = -(ux * sy + uz * cy); c.side = ux * cy - uz * sy;
  // stuck detection
  if (now - B.stuck.t > 1.0) {
    const moved = a.pos.distanceTo(B.stuck.p);
    if (moved < 0.3) {
      B.stuck.n++;
      if (B.stuck.n === 1) c.jump = true;
      else if (B.stuck.n === 2) { B.path = null; B.repathAt = 0; }
      else if (B.stuck.n >= 3) {
        B.stuck.n = 0; if (B.path && B.pathIdx < B.path.length - 1) B.pathIdx++; B.repathAt = 0;
        if (g.autoTest) g.stuckLog.push({ name: a.name, t: Math.round(now), pos: `${a.pos.x.toFixed(1)},${a.pos.z.toFixed(1)}` });
        if (B.plan?.kind === 'roam') B.roamTarget = null;
      }
    } else B.stuck.n = 0;
    B.stuck.t = now; B.stuck.p.copy(a.pos);
  }
  return true;
}

export type { SlotKey };
