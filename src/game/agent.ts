// Agent = any player or bot. Movement follows a Source-style model so that
// counter-strafing, air-strafing and crouch-jumping feel familiar.
import * as THREE from 'three';
import { WeaponDef, WEAPONS, Side, UNITS } from '../data/weapons';
import { World, Box } from '../world/world';
import { CharModelLike, Look } from '../render/characters';

export interface Cmd {
  fwd: number; side: number; jump: boolean; crouch: boolean; walk: boolean;
  attack: boolean; attack2: boolean; attackPressed: boolean; attack2Pressed: boolean;
  reload: boolean; use: boolean; usePressed: boolean; drop: boolean; inspect: boolean; slot: string | null;
  yaw: number; pitch: number;
}
export const emptyCmd = (): Cmd => ({ fwd: 0, side: 0, jump: false, crouch: false, walk: false, attack: false, attack2: false, attackPressed: false, attack2Pressed: false, reload: false, use: false, usePressed: false, drop: false, inspect: false, slot: null, yaw: 0, pitch: 0 });

export interface WeaponInst { def: WeaponDef; mag: number; reserve: number }
export const newWeapon = (id: string): WeaponInst => { const d = WEAPONS[id]; return { def: d, mag: d.mag, reserve: d.reserve }; };

export type SlotKey = 'primary' | 'secondary' | 'knife' | 'nade' | 'c4';

export const PHYS = {
  gravity: 800 * UNITS, jump: 301.99 * UNITS, accel: 5.5, airAccel: 12, friction: 5.2, stop: 80 * UNITS, airCap: 30 * UNITS,
  half: 0.41, stand: 1.83, duck: 1.37, eyeStand: 1.63, eyeDuck: 1.17, step: 0.46, walkMul: 0.52, duckMul: 0.34,
  // CS2 stamina (jump / landing slowdown): sv_staminamax 80, sv_staminajumpcost 0.08, sv_staminalandcost 0.05, sv_staminarecoveryrate 60
  staminaMax: 80, staminaJump: 0.08, staminaLand: 0.05, staminaRecover: 60,
  // being shot slows you down (tagging): speed × 0.5, recovering at +0.4/s (CS velocity modifier)
  tagMin: 0.5, tagRecover: 0.4,
  // duck spam: every crouch toggle costs duck speed, recovers over time (CS duck speed 8 → min 1.5)
  duckSpeedMax: 8, duckSpeedMin: 1.5, duckSpeedCost: 2, duckSpeedRecover: 3,
};

let NEXT_ID = 1;
export class Agent {
  id = NEXT_ID++;
  isBot: boolean; name: string; team: Side; squad: 0 | 1; look: Look;
  pos = new THREE.Vector3(); prev = new THREE.Vector3(); vel = new THREE.Vector3();
  yaw = 0; pitch = 0; crouching = false; duck = 0; onGround = false; wasOnGround = true; fallSpeed = 0;
  alive = false; hp = 100; armor = 0; helmet = false; kit = false; money = 800;
  inv: { primary: WeaponInst | null; secondary: WeaponInst | null; knife: WeaponInst; nades: string[]; c4: boolean };
  slot: SlotKey = 'knife'; lastSlot: SlotKey = 'secondary'; nadeIdx = 0;
  nextFire = 0; reloadUntil = 0; reloadStart = 0; drawUntil = 0; shots = 0; lastShot = -9; fireInacc = 0;
  recoil = new THREE.Vector2(); viewPunch = new THREE.Vector2(); scope = 0; knifeAlt = false;
  stats = { kills: 0, deaths: 0, assists: 0, score: 0, mvps: 0, hs: 0, damage: 0, roundKills: 0 };
  dmgFrom = new Map<number, number>();
  model: CharModelLike | null = null;
  brain: any = null;
  flashUntil = 0; flashDur = 0;
  plantT = 0; defuseT = 0; hostageT = 0; carrying: any = null;
  stepDist = 0; lastStepSurf = '';
  stamina = 0; velMod = 1; duckSpeed = PHYS.duckSpeedMax; lastCrouch = false;
  lastDamagedBy = 0; lastHurt = -9;
  dummy = false; passive = false; armsLevel = 0; respawnAt = 0; spawnProtect = 0;
  cmd: Cmd = emptyCmd();
  lastWeaponId = '';

  constructor(name: string, team: Side, squad: 0 | 1, isBot: boolean, look: Look) {
    this.name = name; this.team = team; this.squad = squad; this.isBot = isBot; this.look = look;
    this.inv = { primary: null, secondary: null, knife: newWeapon('knife'), nades: [], c4: false };
  }

  get eyeHeight() { return PHYS.eyeStand + (PHYS.eyeDuck - PHYS.eyeStand) * this.duck; }
  get height() { return PHYS.stand + (PHYS.duck - PHYS.stand) * this.duck; }
  eye(out: THREE.Vector3) { return out.set(this.pos.x, this.pos.y + this.eyeHeight, this.pos.z); }
  forward(out: THREE.Vector3, yaw = this.yaw, pitch = this.pitch) { const cp = Math.cos(pitch); return out.set(-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp); }

  current(): WeaponInst | null {
    switch (this.slot) {
      case 'primary': return this.inv.primary; case 'secondary': return this.inv.secondary; case 'knife': return this.inv.knife;
      case 'nade': { const id = this.inv.nades[this.nadeIdx % Math.max(1, this.inv.nades.length)]; return id ? { def: WEAPONS[id], mag: 1, reserve: 0 } : null; }
      case 'c4': return this.inv.c4 ? { def: WEAPONS.c4, mag: 1, reserve: 0 } : null;
    }
  }
  has(slot: SlotKey) { return slot === 'knife' || (slot === 'primary' && !!this.inv.primary) || (slot === 'secondary' && !!this.inv.secondary) || (slot === 'nade' && this.inv.nades.length > 0) || (slot === 'c4' && this.inv.c4); }
  bestSlot(): SlotKey { return this.inv.primary ? 'primary' : this.inv.secondary ? 'secondary' : 'knife'; }
  maxSpeed() {
    const w = this.current(); let u = w ? w.def.speed : 250; if (w && this.scope > 0 && w.def.scopedSpeed) u = w.def.scopedSpeed;
    if (this.carrying) u *= 0.8; return u * UNITS;
  }
  speed2D() { return Math.hypot(this.vel.x, this.vel.z); }

  /** Hitboxes (axis aligned) for bullet tests. */
  hitboxes(out: { g: 'head' | 'chest' | 'stomach' | 'legs'; x0: number; y0: number; z0: number; x1: number; y1: number; z1: number }[]) {
    out.length = 0; const k = this.height / PHYS.stand; const { x, y, z } = this.pos;
    const fx = -Math.sin(this.yaw) * 0.05 * this.duck, fz = -Math.cos(this.yaw) * 0.05 * this.duck;
    out.push({ g: 'head', x0: x - 0.13 + fx, y0: y + 1.49 * k, z0: z - 0.13 + fz, x1: x + 0.13 + fx, y1: y + 1.79 * k, z1: z + 0.13 + fz });
    out.push({ g: 'chest', x0: x - 0.25, y0: y + 1.12 * k, z0: z - 0.2, x1: x + 0.25, y1: y + 1.49 * k, z1: z + 0.2 });
    out.push({ g: 'stomach', x0: x - 0.22, y0: y + 0.86 * k, z0: z - 0.18, x1: x + 0.22, y1: y + 1.12 * k, z1: z + 0.18 });
    out.push({ g: 'legs', x0: x - 0.2, y0: y, z0: z - 0.16, x1: x + 0.2, y1: y + 0.86 * k, z1: z + 0.16 });
    return out;
  }
}

// ---------------- movement ----------------
const tmpBoxes: Box[] = [];
function overlaps(world: World, x: number, y: number, z: number, h: number, half = PHYS.half) {
  return world.query(x - half, y + 0.001, z - half, x + half, y + h, z + half, tmpBoxes).length > 0;
}

/** Move along one horizontal axis; returns false if blocked. */
function slideAxis(world: World, a: Agent, axis: 'x' | 'z', d: number) {
  if (d === 0) return true;
  const h = a.height, half = PHYS.half; const p = a.pos;
  const nx = axis === 'x' ? p.x + d : p.x, nz = axis === 'z' ? p.z + d : p.z;
  const hits = world.query(nx - half, p.y + 0.001, nz - half, nx + half, p.y + h, nz + half, tmpBoxes);
  if (!hits.length) { p[axis] += d; return true; }
  // clamp to the nearest face
  let lim = d > 0 ? Infinity : -Infinity;
  for (const b of hits) { if (d > 0) lim = Math.min(lim, (axis === 'x' ? b.x0 : b.z0) - half - 1e-4); else lim = Math.max(lim, (axis === 'x' ? b.x1 : b.z1) + half + 1e-4); }
  const cur = p[axis]; const nv = d > 0 ? Math.max(cur, Math.min(cur + d, lim)) : Math.min(cur, Math.max(cur + d, lim));
  p[axis] = nv; return false;
}

function tryMove(world: World, a: Agent, dx: number, dz: number) {
  const bx = slideAxis(world, a, 'x', dx); const bz = slideAxis(world, a, 'z', dz);
  if (!bx) a.vel.x = 0; if (!bz) a.vel.z = 0;
  return bx && bz;
}

export function moveAgent(world: World, a: Agent, wishFwd: number, wishSide: number, wishSpeed: number, jump: boolean, dt: number): { landed: number; jumped: boolean } {
  const res = { landed: 0, jumped: false };
  // crouch transitions (feet anchored on ground, head anchored in the air → crouch-jump)
  // timers: stamina, tagging, duck speed
  a.stamina = Math.max(0, a.stamina - PHYS.staminaRecover * dt);
  a.velMod = Math.min(1, a.velMod + PHYS.tagRecover * dt);
  if (a.crouching !== a.lastCrouch) { a.duckSpeed = Math.max(PHYS.duckSpeedMin, a.duckSpeed - PHYS.duckSpeedCost); a.lastCrouch = a.crouching; }
  a.duckSpeed = Math.min(PHYS.duckSpeedMax, a.duckSpeed + PHYS.duckSpeedRecover * dt);
  if (a.onGround) wishSpeed *= a.velMod;
  const target = a.crouching ? 1 : 0;
  if (target !== a.duck) {
    const prevH = a.height; let nd = a.duck + Math.sign(target - a.duck) * dt * a.duckSpeed / 8 / 0.12; nd = Math.max(0, Math.min(1, nd));
    if (nd < a.duck) { // standing up needs head room
      const testH = PHYS.stand + (PHYS.duck - PHYS.stand) * nd;
      if (!a.onGround) { const dh = testH - prevH; if (!overlaps(world, a.pos.x, a.pos.y - dh, a.pos.z, testH) && a.pos.y - dh > world.floorH(a.pos.x, a.pos.z) - 0.01) { a.pos.y -= dh; a.duck = nd; } }
      else if (!overlaps(world, a.pos.x, a.pos.y, a.pos.z, testH)) a.duck = nd;
    } else {
      if (!a.onGround) a.pos.y += prevH - (PHYS.stand + (PHYS.duck - PHYS.stand) * nd);
      a.duck = nd;
    }
  }
  // wish direction in world space
  const sy = Math.sin(a.yaw), cy = Math.cos(a.yaw);
  let wx = -sy * wishFwd + cy * wishSide, wz = -cy * wishFwd - sy * wishSide;
  const wl = Math.hypot(wx, wz); if (wl > 1e-4) { wx /= wl; wz /= wl; } else { wx = wz = 0; }
  if (wl < 1e-4) wishSpeed = 0;
  if (a.onGround) {
    // friction
    const sp = Math.hypot(a.vel.x, a.vel.z);
    if (sp > 1e-4) { const control = Math.max(sp, PHYS.stop); const ns = Math.max(0, sp - control * PHYS.friction * dt); a.vel.x *= ns / sp; a.vel.z *= ns / sp; }
    // stamina slowdown (frame-rate independent form of the Source/CS code, reference 70 fps)
    if (a.stamina > 0) { const ratio = Math.pow((PHYS.staminaMax - a.stamina) / PHYS.staminaMax, dt * 70); a.vel.x *= ratio; a.vel.z *= ratio; }
    accelerate(a, wx, wz, wishSpeed, PHYS.accel, dt, Infinity);
    if (jump) {
      const ratio = a.stamina > 0 ? (PHYS.staminaMax - a.stamina) / PHYS.staminaMax : 1;   // tired legs jump lower
      a.vel.y = PHYS.jump * ratio; a.onGround = false; res.jumped = true;
      a.stamina = Math.min(PHYS.staminaMax, a.stamina + PHYS.staminaJump * PHYS.jump / UNITS);
    }
  } else {
    accelerate(a, wx, wz, wishSpeed, PHYS.airAccel, dt, PHYS.airCap);
  }
  if (!a.onGround) a.vel.y -= PHYS.gravity * dt;
  // horizontal move with step-up
  const dx = a.vel.x * dt, dz = a.vel.z * dt;
  const sx = a.pos.x, sz = a.pos.z, sY = a.pos.y, svx = a.vel.x, svz = a.vel.z;
  const clean = tryMove(world, a, dx, dz);
  if (!clean && a.onGround) {
    const ax = a.pos.x, az = a.pos.z, avx = a.vel.x, avz = a.vel.z; const d1 = (ax - sx) ** 2 + (az - sz) ** 2;
    a.pos.set(sx, sY, sz); a.vel.x = svx; a.vel.z = svz;
    if (!overlaps(world, sx, sY + PHYS.step, sz, a.height)) {
      a.pos.y += PHYS.step; tryMove(world, a, dx, dz);
      // drop back down
      const down = world.query(a.pos.x - PHYS.half, a.pos.y - PHYS.step - 0.01, a.pos.z - PHYS.half, a.pos.x + PHYS.half, a.pos.y + 0.001, a.pos.z + PHYS.half, tmpBoxes);
      let top = -Infinity; for (const b of down) top = Math.max(top, b.y1);
      const d2 = (a.pos.x - sx) ** 2 + (a.pos.z - sz) ** 2;
      if (top > -Infinity && top <= a.pos.y && d2 > d1 + 1e-6) a.pos.y = top;
      else { a.pos.set(ax, sY, az); a.vel.x = avx; a.vel.z = avz; }
    } else { a.pos.set(ax, sY, az); a.vel.x = avx; a.vel.z = avz; }
  }
  // vertical
  const dy = a.vel.y * dt;
  if (dy !== 0 || !a.onGround) {
    const ny = a.pos.y + dy; const half = PHYS.half - 0.01;
    const hits = world.query(a.pos.x - half, Math.min(a.pos.y, ny), a.pos.z - half, a.pos.x + half, Math.max(a.pos.y, ny) + a.height, a.pos.z + half, tmpBoxes);
    if (dy < 0) {
      let top = -Infinity; for (const b of hits) if (b.y1 <= a.pos.y + 0.02) top = Math.max(top, b.y1);
      if (top > -Infinity && ny <= top) { a.pos.y = top; a.fallSpeed = -a.vel.y; a.vel.y = 0; a.onGround = true; } else { a.pos.y = ny; a.onGround = false; }
    } else {
      let bot = Infinity; for (const b of hits) if (b.y0 >= a.pos.y + a.height - 0.02) bot = Math.min(bot, b.y0);
      if (bot < Infinity && ny + a.height >= bot) { a.pos.y = bot - a.height; a.vel.y = 0; } else a.pos.y = ny;
      a.onGround = false;
    }
  }
  // ground probe (walk off ledges, stick to stairs going down)
  if (a.onGround || a.vel.y <= 0) {
    const half = PHYS.half - 0.01;
    const hits = world.query(a.pos.x - half, a.pos.y - PHYS.step - 0.02, a.pos.z - half, a.pos.x + half, a.pos.y + 0.02, a.pos.z + half, tmpBoxes);
    let top = -Infinity; for (const b of hits) if (b.y1 <= a.pos.y + 0.02) top = Math.max(top, b.y1);
    if (top > -Infinity && (a.pos.y - top) < 0.03) { a.pos.y = top; if (!a.onGround) { a.fallSpeed = -a.vel.y; } a.onGround = true; a.vel.y = 0; }
    else if (top > -Infinity && a.wasOnGround && !res.jumped && (a.pos.y - top) <= PHYS.step + 0.01) { a.pos.y = top; a.onGround = true; a.vel.y = 0; }
    else if (!res.jumped) a.onGround = false;
  }
  if (a.onGround && !a.wasOnGround) { res.landed = a.fallSpeed; a.stamina = Math.min(PHYS.staminaMax, a.stamina + PHYS.staminaLand * a.fallSpeed / UNITS); }
  a.wasOnGround = a.onGround;
  if (a.pos.y < -20) { a.pos.y = 0; a.vel.set(0, 0, 0); }
  return res;
}

function accelerate(a: Agent, wx: number, wz: number, wishSpeed: number, accel: number, dt: number, cap: number) {
  const cur = a.vel.x * wx + a.vel.z * wz; const add = Math.min(wishSpeed, cap) - cur; if (add <= 0) return;
  const acc = Math.min(accel * wishSpeed * dt, add); a.vel.x += acc * wx; a.vel.z += acc * wz;
}

