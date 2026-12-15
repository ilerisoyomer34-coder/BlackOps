// First-person view model: arms + weapon rendered in their own scene/camera
// (separate FOV, never clips into walls). Plays Blender-authored clips when the
// weapon rig provides them (draw / reload / fire / inspect / plant), with
// procedural sway, bob and recoil layered on top.
import * as THREE from 'three';
import { WeaponDef, WEAPONS, HAND_ANCHORS } from '../data/weapons';
import { Assets } from './assets';
import { solveIK, Look } from './characters';
import { FPArms, GripKind, HandSpec, charLib } from './skinned';
import { clamp, lerp } from '../core/core';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

interface Rig {
  def: WeaponDef; holder: THREE.Group; weapon: THREE.Object3D;
  mixer: THREE.AnimationMixer | null; clips: Record<string, THREE.AnimationAction>;
  ikL: THREE.Object3D | null; ikR: THREE.Object3D | null; muzzle: THREE.Object3D | null; mag: THREE.Object3D | null;
  len: number; authored: boolean; ikLRest: THREE.Vector3 | null;
}

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Quaternion(), _up = new THREE.Vector3(0, 1, 0);

export class ViewModel {
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  rig: Rig | null = null;
  private rigs = new Map<string, Rig>();
  private sway = new THREE.Group();       // procedural layer (sway/bob/kick)
  private arms = new THREE.Group();
  private parts: Record<string, THREE.Mesh> = {};
  private sun: THREE.DirectionalLight; private hemi: THREE.HemisphereLight;
  flash: THREE.Sprite; flashT = 0; flashLight: THREE.PointLight;
  // animation state
  private kick = 0; private kickRot = 0; private swayX = 0; private swayY = 0; private bobT = 0; private land = 0;
  private drawT = 1; private drawDur = 0.6; private reloadT = -1; private reloadDur = 2.5; private inspectT = -1; private plantT = -1;
  private lower = 0; private strafe = 0; private vLag = 0;
  private keyPress = 0; private lcd: { set: (t: string, on?: boolean) => void } | null = null;
  hidden = false;
  look: Look | null = null;
  private fp: FPArms | null = null; private fpKind = '';

  constructor(private assets: Assets, flashTex: THREE.Texture) {
    this.camera = new THREE.PerspectiveCamera(64, 16 / 9, 0.01, 10);
    this.scene.add(this.camera); this.camera.add(this.sway); this.sway.add(this.arms);
    this.scene.environment = assets.env; this.scene.environmentIntensity = 0.55;
    this.hemi = new THREE.HemisphereLight(0xdfe8f5, 0x6b5a48, 1.0); this.scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xfff0d8, 2.2); this.sun.position.set(-1, 2, 1); this.scene.add(this.sun);
    this.flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    this.flash.visible = false; this.flash.renderOrder = 10;
    this.flashLight = new THREE.PointLight(0xffb060, 0, 2.5); this.camera.add(this.flashLight); this.flashLight.position.set(0.1, -0.05, -0.5);
  }

  setLook(look: Look) {
    this.look = look; this.arms.clear(); this.parts = {};
    // skinned gloved arms from the team's soldier model; procedural capsule arms only as a fallback
    const kind = look.id.startsWith('V') ? 'armsCT' : 'armsT';
    if (charLib.arms[kind]) {
      if (this.fpKind !== kind) { this.fp = new FPArms(kind as any); this.fpKind = kind; }
      if (this.fp!.ok) { this.arms.add(this.fp!.group); return; }
    }
    this.fp = null; this.fpKind = '';
    const m = (c: number, r = 0.8) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
    const sleeve = m(look.uniform, 0.9), glove = m(look.glove, 0.65), cuff = m(look.vest, 0.9), knuckle = m(0x202226, 0.4);
    const cyl = new THREE.CylinderGeometry(0.85, 1, 1, 18); cyl.translate(0, 0.5, 0);
    const sph = new THREE.SphereGeometry(1, 20, 14);
    const capX = new THREE.CapsuleGeometry(0.5, 1, 6, 12); capX.rotateZ(Math.PI / 2);   // length along X
    const capZ = new THREE.CapsuleGeometry(0.5, 1, 6, 12); capZ.rotateX(Math.PI / 2);   // length along Z
    for (const s of ['L', 'R']) {
      const add = (n: string, g: THREE.BufferGeometry, mm: THREE.Material) => { const o = new THREE.Mesh(g, mm); this.arms.add(o); this.parts[n + s] = o; return o; };
      add('upper', cyl, sleeve); add('fore', cyl, sleeve); add('elbow', sph, sleeve); add('cuff', cyl, cuff);
      add('palm', sph, glove); add('fingers', capX, glove); add('thumb', capZ, glove); add('knuckle', capX, knuckle); add('wrist', sph, glove);
    }
  }

  /** Build (once) and equip the rig for a weapon. */
  equip(def: WeaponDef, quick = false) {
    if (this.rig) this.sway.remove(this.rig.holder);
    let rig = this.rigs.get(def.id);
    if (!rig) { rig = this.buildRig(def); this.rigs.set(def.id, rig); }
    this.rig = rig; this.sway.add(rig.holder);
    this.drawDur = def.deploy; this.drawT = quick ? 1 : 0; this.reloadT = -1; this.inspectT = -1; this.plantT = -1;
    for (const a of Object.values(rig.clips)) a.stop();
    if (!quick) this.playClip('draw', def.deploy);
    this.flash.removeFromParent(); (rig.muzzle || rig.weapon).add(this.flash);
  }

  private buildRig(def: WeaponDef): Rig {
    const holder = new THREE.Group();
    const authoredInfo = this.assets.vmRigs?.[def.id];
    let weapon: THREE.Object3D; let mixer: THREE.AnimationMixer | null = null; const clips: Record<string, THREE.AnimationAction> = {};
    let ikL: THREE.Object3D | null = null, ikR: THREE.Object3D | null = null, muzzle: THREE.Object3D | null = null, mag: THREE.Object3D | null = null;
    if (authoredInfo) {
      weapon = SkeletonUtils.clone(authoredInfo.scene);
      mixer = new THREE.AnimationMixer(weapon);
      for (const clip of authoredInfo.clips) { const a = mixer.clipAction(clip); a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; clips[clip.name] = a; }
      ikL = weapon.getObjectByName('IK_L') || null; ikR = weapon.getObjectByName('IK_R') || null;
      muzzle = weapon.getObjectByName('MUZZLE') || null; mag = weapon.getObjectByName('MAG') || null;
    } else {
      weapon = this.assets.instance(def);
      const info = this.assets.modelFor(def);
      if (info) { muzzle = new THREE.Object3D(); muzzle.position.copy(info.muzzle); weapon.add(muzzle); }
    }
    weapon.traverse((o: any) => { if (o.isMesh) { o.castShadow = false; o.frustumCulled = false; } });
    holder.add(weapon);
    if (def.category === 'c4') this.lcd = this.assets.attachLCD(weapon);
    holder.position.set(...def.view.pos);
    if (def.view.rot) holder.rotation.set(...def.view.rot);
    if (def.category === 'grenade') holder.rotation.set(0.2, 0.1, 0.1);
    if (def.category === 'c4') holder.rotation.set(0.75, 0, 0);
    let ikLRest: THREE.Vector3 | null = null;
    if (ikL) { holder.updateMatrixWorld(true); ikLRest = holder.worldToLocal(ikL.getWorldPosition(new THREE.Vector3())); }
    return { def, holder, weapon, mixer, clips, ikL, ikR, muzzle, mag, len: this.assets.modelFor(def)?.length || def.length, authored: !!authoredInfo, ikLRest };
  }

  private playClip(name: string, duration: number) {
    const r = this.rig; if (!r || !r.mixer) return false; const a = r.clips[name]; if (!a) return false;
    for (const o of Object.values(r.clips)) if (o !== a) o.stop();
    a.reset(); a.timeScale = a.getClip().duration / Math.max(0.05, duration); a.play(); return true;
  }

  fire() {
    this.kick = 1; this.kickRot = 1; this.flashT = 0.05; this.inspectT = -1;
    const r = this.rig; if (r && r.clips.fire && this.reloadT < 0) this.playClip('fire', r.def.cycle * 0.9);
    this.flash.visible = !r?.def.suppressed && r?.def.category !== 'knife' && r?.def.category !== 'grenade';
    this.flash.scale.setScalar(r?.def.category === 'sniper' ? 0.22 : r?.def.category === 'pistol' ? 0.1 : 0.15);
    this.flash.material.rotation = Math.random() * Math.PI;
  }
  reload(duration: number) { this.reloadT = 0; this.reloadDur = duration; this.inspectT = -1; this.playClip('reload', duration); }
  cancelReload() { this.reloadT = -1; this.rig?.clips.reload?.stop(); }
  inspect() { if (this.reloadT >= 0 || this.drawT < 1) return; this.inspectT = 0; this.playClip('inspect', 3.4); }
  plant(duration: number) { this.plantT = 0; this.playClip('plant', duration); this.lcd?.set('-------'); }
  stopPlant() { this.plantT = -1; this.rig?.clips.plant?.stop(); this.lcd?.set('-------'); }
  keypad(n = 0) { this.keyPress = 1; this.lcd?.set('*'.repeat(n).padEnd(7, '-')); }
  landed(v: number) { this.land = Math.min(1, v / 8); }

  update(dt: number, ctx: { speed: number; onGround: boolean; crouch: number; mdx: number; mdy: number; walk: boolean; vmFov: number; aspect: number; sunDir: THREE.Vector3; light: number; strafe?: number; vy?: number }) {
    this.camera.fov = ctx.vmFov; this.camera.aspect = ctx.aspect; this.camera.updateProjectionMatrix();
    // lighting follows world sun (in camera space) and local light level
    this.sun.intensity = 0.6 + 1.8 * ctx.light; this.hemi.intensity = 0.55 + 0.5 * ctx.light;
    this.sun.position.copy(ctx.sunDir).multiplyScalar(3);
    const r = this.rig; if (!r) return;
    r.mixer?.update(dt);
    // procedural layers
    this.swayX = lerp(this.swayX, clamp(-ctx.mdx * 0.0009, -0.035, 0.035), 1 - Math.exp(-dt * 10));
    this.swayY = lerp(this.swayY, clamp(ctx.mdy * 0.0009, -0.035, 0.035), 1 - Math.exp(-dt * 10));
    // CS2-style weapon motion: bob tied to distance travelled (cl_bobcycle), small lateral/vertical amplitude
    // (cl_bobamt_lat/vert), the weapon lowers while running (cl_bob_lower_amt), rolls into strafes, lags vertical velocity
    const moving = ctx.onGround ? clamp(ctx.speed / 5.4, 0, 1.15) : 0;
    this.bobT += dt * ctx.speed * 1.75 * (ctx.onGround ? 1 : 0);
    const bx = Math.sin(this.bobT) * 0.0045 * moving, by = -Math.abs(Math.cos(this.bobT)) * 0.0032 * moving;
    this.lower = lerp(this.lower, moving, 1 - Math.exp(-dt * 6));
    this.strafe = lerp(this.strafe, clamp((ctx.strafe ?? 0) / 5.4, -1, 1), 1 - Math.exp(-dt * 7));
    this.vLag = lerp(this.vLag, clamp(-(ctx.vy ?? 0) * 0.0016, -0.022, 0.022), 1 - Math.exp(-dt * 9));
    const breathe = Math.sin(performance.now() * 0.0012) * 0.0018;
    this.kick = Math.max(0, this.kick - dt * 14); this.kickRot = Math.max(0, this.kickRot - dt * 10);
    this.land = Math.max(0, this.land - dt * 5);
    this.drawT = Math.min(1, this.drawT + dt / Math.max(0.05, this.drawDur));
    const kickK = r.def.category === 'sniper' ? 0.06 : r.def.category === 'pistol' ? 0.035 : r.def.category === 'knife' ? 0 : 0.022;
    this.sway.position.set(this.swayX + bx - this.strafe * 0.006, this.swayY + by + breathe - this.land * 0.03 - ctx.crouch * 0.008 - this.lower * 0.011 + this.vLag, this.kick * kickK + this.lower * 0.008);
    this.sway.rotation.set(this.kickRot * kickK * 1.6 + this.swayY * 2 - this.lower * 0.025, this.swayX * 2.5, this.swayX * 1.5 + bx * 2 - this.strafe * 0.045);
    const h = r.holder; h.position.set(...r.def.view.pos);
    const baseRot = r.def.view.rot ? r.def.view.rot : r.def.category === 'knife' ? [0.103, 0.249, 2.816] : r.def.category === 'c4' ? [0.75, 0, 0] : r.def.category === 'grenade' ? [0.2, 0.1, 0.1] : [0, 0, 0];
    h.rotation.set(baseRot[0], baseRot[1], baseRot[2]);
    // procedural fallbacks when no authored clip exists
    if (!r.authored || !r.clips.draw) { const e = 1 - Math.pow(1 - this.drawT, 3); h.position.y -= (1 - e) * 0.25; h.rotation.x += (1 - e) * -0.9; }
    if (this.reloadT >= 0) {
      this.reloadT += dt / this.reloadDur;
      if (!r.authored || !r.clips.reload) { const p = Math.sin(Math.min(1, this.reloadT) * Math.PI); h.rotation.x += -p * 0.35; h.rotation.z += p * 0.55; h.position.y -= p * 0.04; }
      if (this.reloadT >= 1) this.reloadT = -1;
    }
    if (this.inspectT >= 0) {
      this.inspectT += dt / 3.4;
      if (!r.authored || !r.clips.inspect) {
        const t = this.inspectT; const p = Math.sin(Math.min(1, t) * Math.PI);
        if (r.def.category === 'knife') { h.rotation.z += p * 1.2; h.rotation.y += Math.sin(t * Math.PI * 4) * p * 1.5; h.rotation.x += p * 0.4; }
        else { h.rotation.y += p * 0.9; h.rotation.z += p * 0.45; h.position.x -= p * 0.06; h.position.y += p * 0.02; }
      }
      if (this.inspectT >= 1) this.inspectT = -1;
    }
    if (this.plantT >= 0) { this.plantT += dt; }
    this.keyPress = Math.max(0, this.keyPress - dt * 8);
    // knife slash
    if (r.def.category === 'knife' && this.kickRot > 0) { const p = Math.sin(this.kickRot * Math.PI); h.rotation.z -= p * 1.1; h.rotation.y += p * 0.6; h.position.x -= p * 0.12; }
    if (r.def.category === 'grenade' && this.kickRot > 0) { h.position.z -= this.kickRot * 0.2; h.position.y += this.kickRot * 0.08; }
    // muzzle flash
    this.flashT -= dt; this.flash.visible = this.flash.visible && this.flashT > 0; this.flashLight.intensity = this.flashT > 0 && !r.def.suppressed ? 3 : 0;
    this.solveArms();
    this.sway.visible = !this.hidden;
  }

  private solveArms() {
    const r = this.rig!; const P = this.parts; if (!P.upperR && !this.fp) return;
    this.camera.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(this.sway.matrixWorld).invert();
    const toArms = (o: THREE.Object3D, out: THREE.Vector3) => out.setFromMatrixPosition(o.matrixWorld).applyMatrix4(inv);
    const hR = new THREE.Vector3(), hL = new THREE.Vector3();
    const one = r.def.view.leftHand < 0;
    if (r.ikR) toArms(r.ikR, hR); else hR.set(0, 0, 0).applyMatrix4(r.weapon.matrixWorld).applyMatrix4(inv);
    if (r.ikL) toArms(r.ikL, hL);
    else if (!one) {
      const along = (r.def.grip[0] - r.def.view.leftHand) * r.len;
      hL.set(0, -0.025, -along);
      if (this.reloadT >= 0 && !r.authored) { const p = Math.sin(Math.min(1, this.reloadT) * Math.PI); hL.lerp(_v.set(0, -0.16, -along * 0.4), p); }
      hL.applyMatrix4(r.weapon.matrixWorld).applyMatrix4(inv);
    }
    if (r.def.category === 'c4' && !r.ikL) { hL.set(-0.06, -0.02, 0.05).applyMatrix4(r.weapon.matrixWorld).applyMatrix4(inv); hR.set(0.06, 0.02, -0.02 - this.keyPress * 0.02).applyMatrix4(r.weapon.matrixWorld).applyMatrix4(inv); }
    const shR = new THREE.Vector3(0.24, -0.32, 0.18), shL = new THREE.Vector3(-0.24, -0.32, 0.18);
    const leftVis = r.ikL ? r.ikL.getWorldScale(_w).x > 0.3 : (!one || r.def.category === 'c4');
    if (this.fp) {
      const c = r.def.category; const grip: GripKind = c === 'knife' ? 'knife' : c === 'c4' ? 'c4' : c === 'grenade' ? 'nade' : c === 'pistol' ? 'pistol' : 'rifle';
      const wq = this.sway.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(r.weapon.getWorldQuaternion(new THREE.Quaternion()));
      this.fp.group.visible = !this.hidden;
      let mag = 0;
      if (r.ikL && r.ikLRest && this.reloadT >= 0) { const cur = r.holder.worldToLocal(r.ikL.getWorldPosition(new THREE.Vector3())); const d = cur.distanceTo(r.ikLRest); mag = clamp((d - 0.025) / 0.045, 0, 1); }
      const A = HAND_ANCHORS[r.def.id]; let spec: { R?: HandSpec; L?: HandSpec } | undefined; let lv = leftVis;
      if (A) {
        // hands placed on the measured grip / handguard of this model, in the animated rig root's frame
        const root = r.weapon.getObjectByName('W') || r.weapon; root.updateWorldMatrix(true, false); const M = root.matrixWorld;
        const P = (v: number[]) => new THREE.Vector3(v[0], v[1], v[2]).applyMatrix4(M), D = (v: number[]) => new THREE.Vector3(v[0], v[1], v[2]).transformDirection(M).normalize();
        const g = D(A.R.g), n = D(A.R.palm || [-1, 0, 0]), k = g.clone().cross(n).normalize();
        spec = { R: { palm: P(A.R.p).addScaledVector(n, -0.012).addScaledVector(k, -0.008), finger: k, normal: n, curl: 1, trigger: r.def.category !== 'knife' } };
        if (A.L) {
          lv = true; let L: HandSpec;
          if (A.L.type === 'under') { const nn = D([0, 1, 0]); L = { palm: P(A.L.p!).addScaledVector(nn, -0.012).addScaledVector(D([1, 0, 0]), -0.006), finger: D([0.97, 0.05, -0.25]), normal: nn, curl: 0.9 }; }
          else if (A.L.type === 'vgrip') { const nn = D([1, 0, 0]), gg = D(A.L.g!), kk = nn.clone().cross(gg).normalize(); L = { palm: P(A.L.p!).addScaledVector(nn, -0.012).addScaledVector(kk, -0.008), finger: kk, normal: nn, curl: 1 }; }
          else { const nn = D([1, 0.35, 0]), kk = nn.clone().cross(g).normalize(); L = { palm: P(A.R.p).addScaledVector(D([-1, 0, 0]), 0.034).addScaledVector(g, 0.012), finger: kk, normal: nn, curl: 0.85 }; }
          spec.L = L;
        }
      }
      this.fp.solve(hR, hL, lv, wq, grip, this.keyPress, mag, spec);
      return;
    }
    const sides: [string, THREE.Vector3, THREE.Vector3, number, boolean][] = [['R', shR, hR, 1, true], ['L', shL, hL, -1, leftVis]];
    for (const [s, sh, hand, sgn, vis] of sides) {
      for (const k of ['upper', 'fore', 'elbow', 'cuff', 'palm', 'fingers', 'thumb', 'knuckle', 'wrist']) P[k + s].visible = vis && !this.hidden;
      if (!vis) continue;
      const el = solveIK(sh, hand, 0.3, 0.27, _w.set(sgn * 0.8, -0.6, 0.2).normalize(), new THREE.Vector3());
      // wrist sits a bit behind the grip point along the forearm
      const dir = _v.subVectors(hand, el).normalize();
      const wrist = hand.clone().addScaledVector(dir, -0.07);
      this.seg(P['upper' + s], sh, el, 0.05); this.seg(P['fore' + s], el, wrist, 0.042);
      P['elbow' + s].position.copy(el); P['elbow' + s].scale.setScalar(0.048);
      const cuffStart = wrist.clone().addScaledVector(dir, -0.06); this.seg(P['cuff' + s], cuffStart, wrist.clone().addScaledVector(dir, 0.005), 0.047);
      P['wrist' + s].position.copy(wrist); P['wrist' + s].scale.setScalar(0.036);
      // hand: oriented along forearm, palm facing weapon (roll toward centre)
      const q = _q.setFromUnitVectors(new THREE.Vector3(0, 0, -1), dir);
      const roll = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), sgn * -0.9);
      const hq = q.clone().multiply(roll);
      const place = (m: THREE.Mesh, off: [number, number, number], sc: [number, number, number]) => { m.position.copy(new THREE.Vector3(...off).applyQuaternion(hq).add(hand)); m.quaternion.copy(hq); m.scale.set(...sc); };
      place(P['palm' + s], [0, 0, 0.005], [0.04, 0.019, 0.048]);
      place(P['fingers' + s], [sgn * -0.006, -0.024, -0.036], [0.036, 0.03, 0.03]);
      place(P['thumb' + s], [sgn * 0.034, -0.008, -0.022], [0.021, 0.021, 0.027]);
      place(P['knuckle' + s], [0, 0.014, -0.03], [0.034, 0.016, 0.02]);
    }
  }
  private seg(m: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3, r: number) {
    _v.subVectors(b, a); const L = _v.length(); m.position.copy(a); m.quaternion.setFromUnitVectors(_up, _v.multiplyScalar(1 / Math.max(L, 1e-5))); m.scale.set(r, L, r);
  }

  muzzleWorldInCamera(out: THREE.Vector3) { const r = this.rig; if (!r) return out.set(0.1, -0.1, -0.5); return out.setFromMatrixPosition((r.muzzle || r.weapon).matrixWorld); }
  get isInspecting() { return this.inspectT >= 0; }
  allDefs() { return Object.values(WEAPONS); }
}
