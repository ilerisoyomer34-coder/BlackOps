// Procedural humanoid characters with a shared joint layout (2-bone IK legs/arms).
// 12 variants: 6 Vanguard (navy/grey) + 6 Renegade (earth tones), distinct silhouettes.
import * as THREE from 'three';

export interface Look {
  id: string; name: string;
  uniform: number; pants: number; vest: number; skin: number; glove: number; boot: number;
  head: 'helmet' | 'visor' | 'cap' | 'hood' | 'wrap' | 'beanie' | 'beret';
  headColor: number; accent: number; scarf?: number; backpack?: boolean; pads?: boolean;
}

export const LOOKS: Record<'CT' | 'T', Look[]> = {
  CT: [
    { id: 'V01', name: 'Lacivert kasklı operatör', uniform: 0x243552, pants: 0x1f2c44, vest: 0x5b6472, skin: 0xc99a7a, glove: 0x15181d, boot: 0x111318, head: 'helmet', headColor: 0x1d2a40, accent: 0x9fb4d8 },
    { id: 'V02', name: 'Gri vizörlü koruma', uniform: 0x3a3f47, pants: 0x30343a, vest: 0x22262c, skin: 0xb8876a, glove: 0x0f1114, boot: 0x0d0e10, head: 'visor', headColor: 0x2a2e35, accent: 0x7f8ea6 },
    { id: 'V03', name: 'Hafif şehir operatörü', uniform: 0x5a6b80, pants: 0x3c4656, vest: 0x2e3a4c, skin: 0xd7a988, glove: 0x23262b, boot: 0x1a1c20, head: 'cap', headColor: 0x1e2838, accent: 0xb9c6da },
    { id: 'V04', name: 'Zırhlı operatör', uniform: 0x1e2533, pants: 0x1a202b, vest: 0x3c4250, skin: 0xa77a5f, glove: 0x101215, boot: 0x0c0d10, head: 'helmet', headColor: 0x2c3240, accent: 0x6f7b90, pads: true },
    { id: 'V05', name: 'Orman ekipmanlı operatör', uniform: 0x2d3a3a, pants: 0x263130, vest: 0x4a5a44, skin: 0xc4957a, glove: 0x1a1d18, boot: 0x14150f, head: 'helmet', headColor: 0x36423a, accent: 0x8fa38a, backpack: true },
    { id: 'V06', name: 'Kış ekipmanlı operatör', uniform: 0x8c96a4, pants: 0x6f7886, vest: 0x2e3746, skin: 0xe0b497, glove: 0x22252b, boot: 0x2a2d33, head: 'beanie', headColor: 0x2b3446, accent: 0xdfe6f0 },
  ],
  T: [
    { id: 'R01', name: 'Kum tonlu saha karakteri', uniform: 0xa0845c, pants: 0x6e5a3e, vest: 0x5b4a33, skin: 0xb07e5c, glove: 0x3a2e22, boot: 0x2b2118, head: 'wrap', headColor: 0xc7b089, accent: 0xd8c29a, scarf: 0xb59b70 },
    { id: 'R02', name: 'Koyu kapüşonlu karakter', uniform: 0x3d3128, pants: 0x2f2a25, vest: 0x5a4a36, skin: 0x9c6d52, glove: 0x1e1915, boot: 0x17130f, head: 'hood', headColor: 0x352a22, accent: 0x8a6a48 },
    { id: 'R03', name: 'Kahverengi ceketli karakter', uniform: 0x6b4a2f, pants: 0x3f3a33, vest: 0x4a3a28, skin: 0xc18d6b, glove: 0x2a2018, boot: 0x1f1913, head: 'cap', headColor: 0x4b3b2a, accent: 0xb58c5c },
    { id: 'R04', name: 'Yeşil yelekli karakter', uniform: 0x5f5a44, pants: 0x48463a, vest: 0x4f5a34, skin: 0xa8775a, glove: 0x23241c, boot: 0x1c1c16, head: 'beret', headColor: 0x3f4a2a, accent: 0x9aa36e, backpack: true },
    { id: 'R05', name: 'Gri atkılı karakter', uniform: 0x7a6a52, pants: 0x4c4438, vest: 0x5d503c, skin: 0xb5866a, glove: 0x2c2620, boot: 0x221c16, head: 'wrap', headColor: 0x6d6a66, accent: 0xa9a49c, scarf: 0x77736c },
    { id: 'R06', name: 'Kışlık saha karakteri', uniform: 0x5a4636, pants: 0x3e342b, vest: 0x6d5a44, skin: 0xd0a080, glove: 0x2a221b, boot: 0x241d17, head: 'beanie', headColor: 0x6b2e22, accent: 0xc9b9a2, scarf: 0x8a3a2a },
  ],
};
export const HOSTAGE_LOOK: Look = { id: 'H', name: 'Rehine', uniform: 0xd8d2c4, pants: 0x4a5160, vest: 0xd8d2c4, skin: 0xc99a7a, glove: 0xc99a7a, boot: 0x2a2a2a, head: 'wrap', headColor: 0x3a3028, accent: 0xffffff };

const matCache = new Map<string, THREE.MeshStandardMaterial>();
function mat(color: number, rough = 0.85, metal = 0) {
  const k = `${color}_${rough}_${metal}`; let m = matCache.get(k);
  if (!m) { m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal }); matCache.set(k, m); }
  return m;
}
const CYL = new THREE.CylinderGeometry(1, 1, 1, 10, 1); CYL.translate(0, 0.5, 0);
const CYLT = new THREE.CylinderGeometry(0.82, 1, 1, 10, 1); CYLT.translate(0, 0.5, 0); // tapered
const SPH = new THREE.SphereGeometry(1, 14, 10);
const BOX = new THREE.BoxGeometry(1, 1, 1);
const HEMI = new THREE.SphereGeometry(1, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55);

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _up = new THREE.Vector3(0, 1, 0), _q = new THREE.Quaternion();

/** Orient a unit-height cylinder mesh from a to b. */
function limb(m: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3, r: number) {
  _a.subVectors(b, a); const L = _a.length(); if (L < 1e-5) return;
  m.position.copy(a); _q.setFromUnitVectors(_up, _a.multiplyScalar(1 / L)); m.quaternion.copy(_q); m.scale.set(r, L, r);
}
/** Analytic two-bone IK. Returns the middle joint position in `out`. */
export function solveIK(root: THREE.Vector3, target: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3, out: THREE.Vector3) {
  _a.subVectors(target, root); let d = _a.length(); const maxD = l1 + l2 - 1e-3; if (d > maxD) { _a.multiplyScalar(maxD / d); d = maxD; }
  d = Math.max(d, Math.abs(l1 - l2) + 1e-3);
  const dir = _a.clone().normalize();
  const cosA = (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d); const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  _b.copy(pole).sub(dir.clone().multiplyScalar(pole.dot(dir))).normalize(); // pole projected
  out.copy(root).addScaledVector(dir, l1 * cosA).addScaledVector(_b, l1 * sinA);
  return out;
}

export interface CharState { speed: number; moveX: number; moveZ: number; crouch: number; pitch: number; onGround: boolean; dt: number; firing: number; reload: number; planting: number }

/** Common surface of the procedural and the skinned (Sketchfab) characters. */
export interface CharModelLike {
  root: THREE.Group; weapon: THREE.Object3D | null; dead: boolean; muzzleLocal: THREE.Vector3;
  setWeapon(obj: THREE.Object3D | null, len: number, gripFrac: number, leftFrac: number, defId?: string): void;
  die(fromRight: boolean): void; revive(): void; update(s: CharState): void; muzzleWorld(out: THREE.Vector3, muzzle: THREE.Vector3): THREE.Vector3;
}

export class CharacterModel implements CharModelLike {
  root = new THREE.Group();          // at feet, rotated by yaw
  body = new THREE.Group();          // tilts on death
  parts: Record<string, THREE.Mesh> = {};
  weapon: THREE.Object3D | null = null; weaponLen = 0.8; leftFrac = 0.33; gripFrac = 0.6; oneHanded = false;
  phase = 0; dead = false; deathT = 0; deathDir = 1; deathRoll = 0;
  headGroup = new THREE.Group();
  muzzleLocal = new THREE.Vector3();
  look: Look;

  constructor(look: Look) {
    this.look = look; const L = look;
    this.root.rotation.order = 'YXZ'; this.root.add(this.body);
    const add = (name: string, geo: THREE.BufferGeometry, m: THREE.Material) => { const o = new THREE.Mesh(geo, m); o.castShadow = true; o.receiveShadow = true; this.body.add(o); this.parts[name] = o; return o; };
    // legs
    for (const s of ['L', 'R']) {
      add('thigh' + s, CYLT, mat(L.pants)); add('shin' + s, CYLT, mat(L.pants)); add('knee' + s, SPH, mat(L.pants));
      add('boot' + s, BOX, mat(L.boot, 0.7)); add('upper' + s, CYLT, mat(L.uniform)); add('fore' + s, CYLT, mat(L.uniform));
      add('elbow' + s, SPH, mat(L.uniform)); add('hand' + s, SPH, mat(L.glove, 0.7)); add('shoulder' + s, SPH, mat(L.pads ? L.vest : L.uniform));
    }
    add('pelvis', BOX, mat(L.pants)); add('torso', BOX, mat(L.uniform)); add('vest', BOX, mat(L.vest, 0.9));
    add('pouchL', BOX, mat(L.vest, 0.9)); add('pouchR', BOX, mat(L.vest, 0.9)); add('belt', BOX, mat(0x1b1712, 0.6));
    add('neck', CYL, mat(L.skin, 0.6));
    if (L.backpack) add('pack', BOX, mat(L.accent === 0x9aa36e ? 0x4a4a32 : 0x2f3a36, 0.9));
    if (L.scarf) add('scarf', new THREE.TorusGeometry(0.085, 0.035, 8, 16), mat(L.scarf, 0.95));
    // head group
    this.body.add(this.headGroup);
    const head = new THREE.Mesh(SPH, mat(L.skin, 0.6)); head.scale.set(0.105, 0.12, 0.11); head.castShadow = true; this.headGroup.add(head);
    const hg = (geo: THREE.BufferGeometry, m: THREE.Material, p: number[], s: number[], r: number[] = [0, 0, 0]) => { const o = new THREE.Mesh(geo, m); o.position.set(p[0], p[1], p[2]); o.scale.set(s[0], s[1], s[2]); o.rotation.set(r[0], r[1], r[2]); o.castShadow = true; this.headGroup.add(o); return o; };
    const hc = mat(L.headColor, 0.7);
    switch (L.head) {
      case 'helmet': hg(HEMI, hc, [0, 0.02, 0], [0.135, 0.13, 0.145]); hg(BOX, mat(0x111111, 0.4), [0, 0.06, -0.12], [0.08, 0.03, 0.03]); hg(BOX, mat(L.glove), [0, -0.075, -0.1], [0.1, 0.045, 0.04]); break;
      case 'visor': hg(HEMI, hc, [0, 0.02, 0], [0.138, 0.135, 0.148]); hg(BOX, mat(0x6f8090, 0.1, 0.6), [0, 0.0, -0.118], [0.2, 0.085, 0.03], [0.15, 0, 0]); break;
      case 'cap': hg(HEMI, hc, [0, 0.035, 0], [0.118, 0.1, 0.122]); hg(BOX, hc, [0, 0.045, -0.13], [0.15, 0.012, 0.09]); hg(BOX, mat(0x0d0d0d, 0.3), [0, 0.0, -0.105], [0.14, 0.03, 0.02]); break;
      case 'hood': hg(SPH, hc, [0, 0.02, 0.02], [0.15, 0.165, 0.155]); hg(BOX, mat(0x0d0b09), [0, -0.01, -0.105], [0.13, 0.17, 0.03]); break;
      case 'wrap': hg(SPH, hc, [0, 0.03, 0.005], [0.125, 0.11, 0.128]); hg(BOX, mat(L.scarf || L.headColor, 0.95), [0, -0.06, -0.08], [0.17, 0.08, 0.08]); break;
      case 'beanie': hg(HEMI, hc, [0, 0.03, 0], [0.122, 0.12, 0.125]); hg(BOX, mat(0x101010, 0.3), [0, -0.0, -0.105], [0.13, 0.035, 0.02]); break;
      case 'beret': hg(SPH, hc, [0.02, 0.085, 0], [0.13, 0.035, 0.13], [0, 0, 0.2]); hg(BOX, mat(0x0d0d0d, 0.3), [0, 0.0, -0.105], [0.14, 0.03, 0.02]); break;
    }
    // eyes (for readability at distance)
    hg(BOX, mat(0x101010, 0.3), [0.04, 0.02, -0.103], [0.02, 0.012, 0.005]); hg(BOX, mat(0x101010, 0.3), [-0.04, 0.02, -0.103], [0.02, 0.012, 0.005]);
  }

  setWeapon(obj: THREE.Object3D | null, len: number, gripFrac: number, leftFrac: number) {
    if (this.weapon) this.body.remove(this.weapon);
    this.weapon = obj; this.weaponLen = len; this.gripFrac = gripFrac; this.leftFrac = leftFrac; this.oneHanded = leftFrac < 0;
    if (obj) { obj.traverse((o: any) => { if (o.isMesh) { o.castShadow = true; } }); this.body.add(obj); }
  }

  die(fromRight: boolean) { this.dead = true; this.deathT = 0; this.deathDir = 1; this.deathRoll = (fromRight ? 1 : -1) * (0.2 + Math.random() * 0.3); }
  revive() { this.dead = false; this.deathT = 0; this.body.rotation.set(0, 0, 0); this.body.position.set(0, 0, 0); if (this.weapon) this.weapon.visible = true; }

  // scratch
  private v = { hipL: new THREE.Vector3(), hipR: new THREE.Vector3(), footL: new THREE.Vector3(), footR: new THREE.Vector3(), kneeL: new THREE.Vector3(), kneeR: new THREE.Vector3(), shL: new THREE.Vector3(), shR: new THREE.Vector3(), handL: new THREE.Vector3(), handR: new THREE.Vector3(), elL: new THREE.Vector3(), elR: new THREE.Vector3(), tmp: new THREE.Vector3() };

  update(s: CharState) {
    const v = this.v; const P = this.parts;
    if (this.dead) {
      this.deathT = Math.min(1, this.deathT + s.dt * 2.2); const e = 1 - Math.pow(1 - this.deathT, 3);
      this.body.rotation.x = e * Math.PI / 2 * 0.97; this.body.rotation.z = this.deathRoll * e; this.body.position.y = e * 0.12;
      if (this.weapon) this.weapon.visible = false;
    }
    const cr = s.crouch;
    const hipY = 0.93 - cr * 0.36;
    // gait
    const spd = s.onGround ? s.speed : 0; const amp = Math.min(1, spd / 5.2);
    this.phase += (spd * s.dt) / 1.5 * Math.PI * 2;
    let mx = s.moveX, mz = s.moveZ; const ml = Math.hypot(mx, mz); if (ml > 1e-3) { mx /= ml; mz /= ml; } else { mx = 0; mz = -1; }
    const stride = 0.34 * amp * (1 - cr * 0.4);
    const air = s.onGround ? 0 : 1;
    for (const [side, sgn, ph] of [['L', -1, 0], ['R', 1, Math.PI]] as [string, number, number][]) {
      const hip = side === 'L' ? v.hipL : v.hipR; const foot = side === 'L' ? v.footL : v.footR; const knee = side === 'L' ? v.kneeL : v.kneeR;
      hip.set(sgn * 0.1, hipY, 0);
      const sw = Math.sin(this.phase + ph), lift = Math.max(0, Math.cos(this.phase + ph)) * 0.13 * amp;
      foot.set(sgn * (0.12 + cr * 0.05) + mx * sw * stride, 0.06 + lift + air * 0.18, mz * sw * stride + (cr ? -cr * 0.12 * (side === 'L' ? 1 : -0.6) : 0) + air * (side === 'L' ? -0.12 : 0.05));
      solveIK(hip, foot, 0.47, 0.46, _c.set(0, 0, -1), knee);
      limb(P['thigh' + side], hip, knee, 0.075); limb(P['shin' + side], knee, foot, 0.06);
      P['knee' + side].position.copy(knee); P['knee' + side].scale.setScalar(0.063);
      const b = P['boot' + side]; b.position.set(foot.x, foot.y - 0.02, foot.z - 0.04); b.scale.set(0.11, 0.09, 0.27);
    }
    // torso
    const lean = cr * 0.25 + 0.05; const bob = Math.abs(Math.sin(this.phase)) * 0.025 * amp;
    const chestY = hipY + 0.52 + bob - cr * 0.04;
    P.pelvis.position.set(0, hipY + 0.03, 0); P.pelvis.scale.set(0.34, 0.18, 0.22);
    P.belt.position.set(0, hipY + 0.11, 0); P.belt.scale.set(0.36, 0.05, 0.24);
    P.torso.position.set(0, hipY + 0.33 + bob, -lean * 0.15); P.torso.scale.set(0.4, 0.46, 0.23); P.torso.rotation.x = -lean * 0.6;
    P.vest.position.set(0, hipY + 0.36 + bob, -lean * 0.15 - 0.012); P.vest.scale.set(0.43, 0.38, 0.27); P.vest.rotation.x = -lean * 0.6;
    P.pouchL.position.set(-0.11, hipY + 0.25 + bob, -lean * 0.15 - 0.15); P.pouchL.scale.set(0.09, 0.11, 0.05);
    P.pouchR.position.set(0.11, hipY + 0.25 + bob, -lean * 0.15 - 0.15); P.pouchR.scale.set(0.09, 0.11, 0.05);
    if (P.pack) { P.pack.position.set(0, hipY + 0.38 + bob, 0.2); P.pack.scale.set(0.32, 0.38, 0.16); P.pack.rotation.x = -lean * 0.6; }
    const neckBase = _a.set(0, chestY, -lean * 0.28); const headC = _b.set(0, chestY + 0.17, -lean * 0.32);
    limb(P.neck, neckBase, headC, 0.05);
    this.headGroup.position.copy(headC); this.headGroup.rotation.x = -s.pitch * 0.6;
    if (P.scarf) { P.scarf.position.set(0, chestY + 0.03, -lean * 0.28); P.scarf.rotation.x = Math.PI / 2; }
    // arms + weapon
    v.shL.set(-0.215, chestY - 0.06, -lean * 0.25); v.shR.set(0.215, chestY - 0.06, -lean * 0.25);
    const pitch = this.dead ? 0 : s.pitch;
    const aimC = _c.set(0.0, chestY - 0.12, -lean * 0.25); // rotation pivot near sternum
    const rot = (p: THREE.Vector3) => { // rotate offset around pivot by pitch (about X)
      const y = p.y - aimC.y, z = p.z - aimC.z; const cp = Math.cos(pitch), sp = Math.sin(pitch);
      p.set(p.x, aimC.y + y * cp - z * sp, aimC.z + y * sp + z * cp); return p;
    };
    const recoil = s.firing * 0.04, rl = s.reload;
    if (this.oneHanded) {
      v.handR.set(0.16, chestY - 0.16, -0.42 + recoil); rot(v.handR);
      v.handL.set(-0.2, hipY + 0.1, -0.06);
    } else {
      v.handR.set(0.13, chestY - 0.2, -0.24 + recoil); rot(v.handR);
    }
    if (s.planting > 0) { v.handR.set(0.08, hipY - 0.25, -0.35); v.handL.set(-0.08, hipY - 0.25, -0.35); }
    if (this.weapon) {
      this.weapon.position.copy(v.handR);
      this.weapon.rotation.set(pitch - rl * 0.6, 0, rl * 0.5);
      this.weapon.visible = !this.dead && s.planting <= 0;
      if (!this.oneHanded) {
        const along = (this.gripFrac - this.leftFrac) * this.weaponLen;
        v.handL.set(0, -0.03, -along).applyEuler(this.weapon.rotation).add(this.weapon.position);
        if (rl > 0) v.handL.lerp(_a.set(-0.05, hipY + 0.3, -0.25), Math.sin(rl * Math.PI));
      }
    }
    for (const [side, sh, hand, el, sgn] of [['L', v.shL, v.handL, v.elL, -1], ['R', v.shR, v.handR, v.elR, 1]] as [string, THREE.Vector3, THREE.Vector3, THREE.Vector3, number][]) {
      solveIK(sh, hand, 0.29, 0.28, _a.set(sgn * 0.7, -0.6, 0.3).normalize(), el);
      limb(P['upper' + side], sh, el, 0.058); limb(P['fore' + side], el, hand, 0.05);
      P['elbow' + side].position.copy(el); P['elbow' + side].scale.setScalar(0.052);
      P['hand' + side].position.copy(hand); P['hand' + side].scale.set(0.048, 0.055, 0.06);
      P['shoulder' + side].position.copy(sh); P['shoulder' + side].scale.setScalar(L_PAD(this.look));
    }
  }

  /** Approximate muzzle position in world space for tracers / flashes. */
  muzzleWorld(out: THREE.Vector3, muzzle: THREE.Vector3) {
    if (!this.weapon) return out.setFromMatrixPosition(this.root.matrixWorld).setY(out.y + 1.4);
    return out.copy(muzzle).applyMatrix4(this.weapon.matrixWorld);
  }
}
const L_PAD = (l: Look) => l.pads ? 0.085 : 0.066;
