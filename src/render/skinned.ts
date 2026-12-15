// Skinned characters (Sketchfab models, Mixamo rigs) + first-person skinned arms.
// - Animation clips come from one donor rig and are retargeted by bone base name.
// - Third person: locomotion/reload/death clips, spine aim, weapon parented to the right hand.
// - First person: generic two-bone IK on any arm rig + procedural finger grip.
import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { solveIK, CharState, CharModelLike, Look } from './characters';

export const CHAR_FILES: Record<string, string> = {
  swat_ct: 'assets/chars/swat_ct.json', swat_t: 'assets/chars/swat_t.json', donor: 'assets/chars/anims.json',
  armsCT: 'assets/chars/arms_ct.json', armsT: 'assets/chars/arms_t.json',
};
/** One soldier per team: classic black S.W.A.T. operator (Vanguard / CT), multicam remaster (Renegade / T). */
export const TEAM_CHARS: Record<'CT' | 'T', string> = { CT: 'swat_ct', T: 'swat_t' };
export function charIdFor(look: Look) { return TEAM_CHARS[look.id.startsWith('V') ? 'CT' : 'T']; }

/** "mixamorig:LeftHand_011" → three sanitises to "mixamorigLeftHand_011" → "LeftHand" */
export const boneBase = (n: string) => n.replace(/^.*?(mixamorig|mott_var01)/, '').replace(/_\d+$/, '').replace(/^[:_]+/, '');

const CLIP_NAMES = { idle: 'idle simple', walk: 'simple walk', run: 'run', cidle: 'crouch idle', cwalk: 'walk crouch', jump: 'jump', death: 'simple death', cdeath: 'crouch death', reload: 'reload idle', rwalk: 'reload walk', rrun: 'reload run', rcrouch: 'reload crouch', shoot: 'simple shoot', cshoot: 'crouch shoot' } as const;
type ClipKey = keyof typeof CLIP_NAMES | 'aim';

export interface CharTemplate { root: THREE.Group; scale: number; clips: Partial<Record<ClipKey, THREE.AnimationClip>>; weaponOffset: THREE.Matrix4; id: string }

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _m = new THREE.Matrix4();

/** Bones by canonical name. anyNode: also plain nodes (the clip-only donor file has no skin, so no THREE.Bone). */
function bonesByBase(root: THREE.Object3D, anyNode = false) {
  const m = new Map<string, THREE.Bone>(); root.traverse((o: any) => { if (o.isBone || (anyNode && !o.isMesh && o !== root)) { const b = boneBase(o.name); if (b && !m.has(b)) m.set(b, o); } }); return m;
}

/** Rotate a bone so that its child (at childWorld) moves toward targetWorld (minimal rotation, keeps twist). */
function aimBone(bone: THREE.Object3D, childWorld: THREE.Vector3, targetWorld: THREE.Vector3) {
  const p = bone.getWorldPosition(new THREE.Vector3());
  const a = childWorld.clone().sub(p).normalize(), b = targetWorld.clone().sub(p).normalize();
  if (a.lengthSq() < 1e-8 || b.lengthSq() < 1e-8) return;
  const qw = new THREE.Quaternion().setFromUnitVectors(a, b);
  rotateWorld(bone, qw);
}
/** Apply a world-space rotation to a bone about its own pivot. */
function rotateWorld(bone: THREE.Object3D, qw: THREE.Quaternion) {
  const parentQ = bone.parent ? bone.parent.getWorldQuaternion(new THREE.Quaternion()) : new THREE.Quaternion();
  const inv = parentQ.clone().invert();
  bone.quaternion.premultiply(inv.multiply(qw).multiply(parentQ));
  bone.updateMatrixWorld(true);
}

const UP = new THREE.Vector3(0, 1, 0);
/** Facing (forward) of a rigged character in its scene's world space: up × (right shoulder − left shoulder). */
function facingOf(B: Map<string, THREE.Bone>) {
  const l = B.get('LeftArm') || B.get('LeftShoulder'), r = B.get('RightArm') || B.get('RightShoulder');
  if (!l || !r) return new THREE.Vector3(0, 0, 1);
  const right = r.getWorldPosition(new THREE.Vector3()).sub(l.getWorldPosition(new THREE.Vector3())); right.y = 0; right.normalize();
  return UP.clone().cross(right).normalize();
}
function floorOf(B: Map<string, THREE.Bone>) {
  let y = Infinity; for (const n of ['LeftToeBase', 'RightToeBase', 'LeftFoot', 'RightFoot']) { const b = B.get(n); if (b) y = Math.min(y, b.getWorldPosition(_v).y); }
  return y === Infinity ? 0 : y;
}

/**
 * World-space retargeting: every frame of the donor clip is sampled, each bone's world rotation is
 * expressed as a delta from the donor's rest pose and re-applied on top of the target's rest pose.
 * Works between rigs whose bind orientations / parent chains differ (different FBX→glTF pipelines).
 */
function retargetClips(donorScene: THREE.Object3D, clips: THREE.AnimationClip[], target: THREE.Object3D, keepRootMotion: (name: string) => boolean) {
  donorScene.updateMatrixWorld(true); target.updateMatrixWorld(true);
  const DB = bonesByBase(donorScene, true), TB = bonesByBase(target);
  const dRest = new Map<string, THREE.Quaternion>(); for (const [k, b] of DB) dRest.set(k, b.getWorldQuaternion(new THREE.Quaternion()));
  const tBones: THREE.Bone[] = []; target.traverse((o: any) => { if (o.isBone) tBones.push(o); });
  // every node below the skeleton root, parent-first, so non-bone helpers (e.g. FBX scale-compensation nodes) follow their parents
  const skelRoot = (() => { let r: THREE.Object3D = tBones[0]; while (r.parent && (r.parent as any).isBone) r = r.parent; return r.parent || r; })();
  const tNodes: THREE.Object3D[] = []; skelRoot.traverse(o => { if (o !== skelRoot && !(o as any).isMesh && !(o as any).isSkinnedMesh) tNodes.push(o); });
  const tRestW = new Map<THREE.Object3D, THREE.Quaternion>(); for (const b of tNodes) tRestW.set(b, b.getWorldQuaternion(new THREE.Quaternion()));
  const tParentW = new Map<THREE.Object3D, THREE.Quaternion>(); for (const b of tNodes) tParentW.set(b, b.parent ? b.parent.getWorldQuaternion(new THREE.Quaternion()) : new THREE.Quaternion());
  // facing alignment donor → target (rotation about Y)
  const fd = facingOf(DB), ft = facingOf(TB); const A = new THREE.Quaternion().setFromUnitVectors(fd, ft); const Ai = A.clone().invert();
  const dHips = DB.get('Hips')!, tHips = TB.get('Hips')!;
  const dFloor = floorOf(DB), tFloor = floorOf(TB);
  const dHip0 = dHips.getWorldPosition(new THREE.Vector3()), tHip0 = tHips.getWorldPosition(new THREE.Vector3());
  const ratio = (tHip0.y - tFloor) / Math.max(1e-6, dHip0.y - dFloor);
  const tHipParentInv = tHips.parent!.matrixWorld.clone().invert();
  const restLocal = new Map<THREE.Object3D, THREE.Quaternion>(); for (const b of tNodes) restLocal.set(b, b.quaternion.clone());
  // rest-pose correction (e.g. A-pose vs T-pose): rotate each target bone so its direction matches the donor's rest direction
  const corr = new Map<THREE.Bone, THREE.Quaternion>();
  const childOf = (bone: THREE.Object3D) => {
    const kids = bone.children.filter((c: any) => c.isBone && DB.has(boneBase(c.name))) as THREE.Bone[]; if (!kids.length) return null;
    const base = boneBase(bone.name); const pref = base === 'Hips' || /Spine/.test(base) ? /Spine|Neck/ : /Hand$/.test(base) ? /HandMiddle1$/ : null;
    return (pref && kids.find(k => pref.test(boneBase(k.name)))) || kids[0];
  };
  for (const b of tBones) {
    const base = boneBase(b.name); const db = DB.get(base); const tc = childOf(b); if (!db || !tc || base === 'Hips') continue;
    const dc = DB.get(boneBase(tc.name)); if (!dc) continue;
    const dDir = dc.getWorldPosition(new THREE.Vector3()).sub(db.getWorldPosition(new THREE.Vector3())).applyQuaternion(A).normalize();
    const tDir = tc.getWorldPosition(new THREE.Vector3()).sub(b.getWorldPosition(new THREE.Vector3())).normalize();
    if (dDir.lengthSq() > 0.5 && tDir.lengthSq() > 0.5) corr.set(b, new THREE.Quaternion().setFromUnitVectors(tDir, dDir));
  }
  const dMixer = new THREE.AnimationMixer(donorScene); const out: THREE.AnimationClip[] = [];
  const FPS = 30;
  for (const clip of clips) {
    const n = Math.max(2, Math.round(clip.duration * FPS) + 1); const times = new Float32Array(n);
    const qv = new Map<THREE.Bone, Float32Array>(); for (const b of tBones) qv.set(b, new Float32Array(n * 4));
    const pv = new Float32Array(n * 3);
    const act = dMixer.clipAction(clip); act.play(); const root = keepRootMotion(clip.name);
    for (let f = 0; f < n; f++) {
      const t = Math.min(clip.duration, f / FPS); times[f] = t; act.time = t; dMixer.update(0); donorScene.updateMatrixWorld(true);
      const world = new Map<THREE.Object3D, THREE.Quaternion>();
      for (const b of tNodes) {
        const pW = (b.parent && world.get(b.parent)) || tParentW.get(b)!;
        const base = (b as any).isBone ? boneBase(b.name) : ''; const db = base ? DB.get(base) : undefined; let W: THREE.Quaternion;
        if (db) { const Qd = db.getWorldQuaternion(new THREE.Quaternion()); W = A.clone().multiply(Qd).multiply(dRest.get(base)!.clone().invert()).multiply(Ai); const c = corr.get(b as THREE.Bone); if (c) W.multiply(c); W.multiply(tRestW.get(b)!); }
        else W = pW.clone().multiply(restLocal.get(b)!);
        world.set(b, W); const arr = qv.get(b as THREE.Bone); if (arr) pW.clone().invert().multiply(W).toArray(arr, f * 4);
      }
      const d = dHips.getWorldPosition(new THREE.Vector3()).sub(dHip0).applyQuaternion(A).multiplyScalar(ratio);
      if (!root) { d.x = 0; d.z = 0; }
      tHip0.clone().add(d).applyMatrix4(tHipParentInv).toArray(pv, f * 3);
    }
    act.stop(); dMixer.uncacheClip(clip);
    const tracks: THREE.KeyframeTrack[] = [];
    for (const b of tBones) tracks.push(new THREE.QuaternionKeyframeTrack(b.name + '.quaternion', times, qv.get(b)!));
    tracks.push(new THREE.VectorKeyframeTrack(tHips.name + '.position', times, pv));
    out.push(new THREE.AnimationClip(clip.name, clip.duration, tracks));
  }
  return { clips: out, facing: ft };
}

export class CharacterLibrary {
  templates: Record<string, CharTemplate> = {};
  arms: Record<string, { root: THREE.Group; cfg: ArmCfg }> = {};
  loaded = false;

  /** gltfs: parsed GLTF results by id (swat_ct, swat_t, donor = clips only, armsCT, armsT). */
  build(gltfs: Record<string, any>) {
    const donor = gltfs.donor; if (!donor) return;
    const want = Object.entries(CLIP_NAMES) as [ClipKey, string][];
    const srcClips = want.map(([, n]) => donor.animations.find((a: THREE.AnimationClip) => a.name === n)).filter(Boolean) as THREE.AnimationClip[];
    const donorScene: THREE.Object3D = SkeletonUtils.clone(donor.scene); // pristine rest pose for sampling
    for (const id of [TEAM_CHARS.CT, TEAM_CHARS.T]) {
      const g = gltfs[id]; if (!g) continue;
      const scene: THREE.Object3D = g.scene;
      scene.traverse((o: any) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; const ms = Array.isArray(o.material) ? o.material : [o.material]; for (const m of ms) { m.side = THREE.FrontSide; if (m.transparent && m.opacity > 0.95) m.transparent = false; } } });
      const tb = bonesByBase(scene);
      const rt = retargetClips(donorScene, srcClips, scene, n => /death/.test(n));
      const clips: Partial<Record<ClipKey, THREE.AnimationClip>> = {};
      for (const [k, name] of want) { const c = rt.clips.find(c => c.name === name); if (c) clips[k] = c; }
      // rifle "ready" stance = first frames of the shooting clip (the donor idle is unarmed)
      if (clips.shoot) clips.aim = THREE.AnimationUtils.subclip(clips.shoot, 'aim', 0, 2, 30);
      // normalise: 1.8 m tall, feet at 0, facing -Z
      const root = new THREE.Group(); const inner = new THREE.Group(); inner.add(scene); root.add(inner); inner.rotation.y = Math.PI - Math.atan2(rt.facing.x, rt.facing.z);
      // measure in the idle pose
      const mixer = new THREE.AnimationMixer(scene); const pose = clips.aim || clips.idle; if (pose) { mixer.clipAction(pose).play(); mixer.update(0.01); }
      root.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(root, true); const h = box.max.y - box.min.y;
      const s = 1.78 / Math.max(0.01, h); inner.scale.setScalar(s); root.updateMatrixWorld(true);
      const box2 = new THREE.Box3().setFromObject(root, true); inner.position.y -= box2.min.y;
      inner.position.x -= (box2.min.x + box2.max.x) / 2; inner.position.z -= (box2.min.z + box2.max.z) / 2;
      root.updateMatrixWorld(true);
      // weapon calibration from the idle (rifle) pose
      const rh = tb.get('RightHand'), lh = tb.get('LeftHand'), mid = tb.get('RightHandMiddle1') || tb.get('RightHandIndex1');
      const off = new THREE.Matrix4();
      if (rh && lh) {
        const hp = rh.getWorldPosition(new THREE.Vector3()), lp = lh.getWorldPosition(new THREE.Vector3());
        const mp = mid ? mid.getWorldPosition(new THREE.Vector3()) : hp.clone();
        const grip = hp.clone().lerp(mp, 0.55);
        const f = lp.clone().sub(grip).normalize().lerp(new THREE.Vector3(0, 0, -1), 0.35).normalize();
        const Z = f.clone().negate(); const X = new THREE.Vector3(0, 1, 0).cross(Z).normalize(); const Y = Z.clone().cross(X);
        const W = new THREE.Matrix4().makeBasis(X, Y, Z).setPosition(grip);
        off.copy(rh.matrixWorld).invert().multiply(W);
      }
      mixer.stopAllAction(); mixer.uncacheRoot(scene);
      this.templates[id] = { root, scale: s, clips, weaponOffset: off, id };
    }
    for (const id of ['armsCT', 'armsT']) { const g = gltfs[id]; if (g) this.arms[id] = { root: g.scene, cfg: MIXAMO_ARMS }; }
    this.loaded = Object.keys(this.templates).length > 0;
  }
}
export const charLib = new CharacterLibrary();

// ---------------------------------------------------------------- third person
export class SkinnedCharacter implements CharModelLike {
  root = new THREE.Group(); body: THREE.Object3D; mixer: THREE.AnimationMixer;
  bones: Map<string, THREE.Bone>; actions: Partial<Record<ClipKey, THREE.AnimationAction>> = {};
  current: ClipKey | null = null; dead = false; weapon: THREE.Object3D | null = null; muzzleLocal = new THREE.Vector3();
  private kick = 0; private tmpl: CharTemplate; private legYaw = 0; private aimPitch = 0;

  constructor(id: string) {
    const t = charLib.templates[id]; this.tmpl = t;
    this.body = SkeletonUtils.clone(t.root); this.root.add(this.body);
    this.body.traverse((o: any) => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
    const scene = this.body.children[0].children[0];
    this.mixer = new THREE.AnimationMixer(scene); this.bones = bonesByBase(scene);
    for (const k of Object.keys(t.clips) as ClipKey[]) { const a = this.mixer.clipAction(t.clips[k]!); this.actions[k] = a; if (k === 'death' || k === 'cdeath' || k === 'jump') { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; } }
    this.play(this.actions.aim ? 'aim' : 'idle', 0);
  }
  private play(k: ClipKey, fade = 0.2, timeScale = 1) {
    const a = this.actions[k]; if (!a) return; a.timeScale = timeScale;
    if (this.current === k) return;
    const prev = this.current ? this.actions[this.current] : null;
    a.reset().setEffectiveWeight(1).fadeIn(fade).play(); if (prev) prev.fadeOut(fade);
    this.current = k;
  }
  setWeapon(obj: THREE.Object3D | null, ..._unused: number[]) {
    if (this.weapon) this.weapon.removeFromParent(); this.weapon = obj; const rh = this.bones.get('RightHand');
    if (obj && rh) {
      // the calibrated offset already cancels the bone's world scale, so the weapon keeps real size
      const holder = new THREE.Group(); holder.matrixAutoUpdate = false; holder.matrix.copy(this.tmpl.weaponOffset);
      holder.add(obj); rh.add(holder); this.weapon = holder;
      obj.traverse((o: any) => { if (o.isMesh) o.castShadow = true; });
    }
  }
  die(fromRight: boolean) { this.dead = true; this.play(this.current === 'cidle' || this.current === 'cwalk' ? 'cdeath' : 'death', 0.12); void fromRight; }
  revive() { this.dead = false; this.current = null; this.mixer.stopAllAction(); this.play(this.actions.aim ? 'aim' : 'idle', 0); if (this.weapon) this.weapon.visible = true; }
  fire() { this.kick = 1; }

  update(s: CharState & { reloading?: boolean }) {
    if (!this.dead) {
      const sp = s.speed;
      if (!s.onGround) this.play('jump', 0.1);
      else if (s.crouch > 0.5 || s.planting > 0) this.play(s.reload > 0 && this.actions.rcrouch ? 'rcrouch' : sp > 0.4 ? 'cwalk' : 'cidle', 0.2, sp > 0.4 ? Math.min(1.6, sp / 1.6) : 1);
      else if (s.reload > 0) this.play(sp > 4 ? 'rrun' : sp > 0.4 ? 'rwalk' : 'reload', 0.2);
      else if (sp > 3.9) this.play('run', 0.2, Math.min(1.4, sp / 5.4));
      else if (sp > 0.4) this.play('walk', 0.2, Math.min(1.8, sp / 2.2) * (this.backwards(s) ? -1 : 1));
      else this.play(this.actions.aim ? 'aim' : 'idle', 0.25);
    }
    this.mixer.update(s.dt);
    this.body.updateMatrixWorld(true);
    if (this.weapon) this.weapon.visible = !this.dead && !((s.planting ?? 0) > 0);
    if (this.dead) return;
    // lower body faces the movement direction, upper body keeps aiming forward
    const hips = this.bones.get('Hips'), spine = this.bones.get('Spine'), sp1 = this.bones.get('Spine1'), sp2 = this.bones.get('Spine2');
    let target = 0;
    if (s.speed > 0.4 && s.onGround) { let a = Math.atan2(s.moveX, -s.moveZ); if (Math.abs(a) > 1.9) a = a > 0 ? a - Math.PI : a + Math.PI; target = THREE.MathUtils.clamp(a, -1.1, 1.1); }
    this.legYaw += (target - this.legYaw) * Math.min(1, s.dt * 8);
    const up = _v.set(0, 1, 0);
    if (hips && Math.abs(this.legYaw) > 1e-3) { rotateWorld(hips, _q.setFromAxisAngle(up, -this.legYaw)); if (spine) rotateWorld(spine, _q.setFromAxisAngle(up, this.legYaw)); }
    // aim pitch spread over the spine; recoil kick
    this.kick = Math.max(0, this.kick - s.dt * 10); this.aimPitch += (s.pitch - this.aimPitch) * Math.min(1, s.dt * 15);
    const right = _w.set(1, 0, 0).applyQuaternion(this.root.getWorldQuaternion(_q2));
    const per = (this.aimPitch + this.kick * 0.06) / 3;
    for (const b of [spine, sp1, sp2]) if (b) rotateWorld(b, _q.setFromAxisAngle(right, per));
  }
  private backwards(s: CharState) { return Math.atan2(s.moveX, -s.moveZ) > 1.9 || Math.atan2(s.moveX, -s.moveZ) < -1.9; }
  muzzleWorld(out: THREE.Vector3, muzzle: THREE.Vector3) {
    if (!this.weapon) return out.setFromMatrixPosition(this.root.matrixWorld).setY(out.y + 1.4);
    const obj = this.weapon.children[0] || this.weapon; return out.copy(muzzle).applyMatrix4(obj.matrixWorld);
  }
}

// ---------------------------------------------------------------- first person arms
export type GripKind = 'rifle' | 'pistol' | 'knife' | 'c4' | 'nade';
export interface ArmCfg { L: string[]; R: string[]; fingersL: string[][]; fingersR: string[][]; thumbL: string[]; thumbR: string[]; mixamo: boolean; curl: number }
const fingerSet = (side: 'Left' | 'Right') => ['Index', 'Middle', 'Ring', 'Pinky'].map(f => [1, 2, 3].map(i => `${side}Hand${f}${i}`));
export const MIXAMO_ARMS: ArmCfg = {
  L: ['LeftArm', 'LeftForeArm', 'LeftHand'], R: ['RightArm', 'RightForeArm', 'RightHand'],
  fingersL: fingerSet('Left'), fingersR: fingerSet('Right'), thumbL: ['LeftHandThumb1', 'LeftHandThumb2', 'LeftHandThumb3'], thumbR: ['RightHandThumb1', 'RightHandThumb2', 'RightHandThumb3'], mixamo: true, curl: 1,
};

interface Side { palmLen: number; upper: THREE.Bone; fore: THREE.Bone; hand: THREE.Bone; fingers: THREE.Bone[][]; thumb: THREE.Bone[]; l1: number; l2: number; palmLocal: THREE.Vector3; fingerLocal: THREE.Vector3; curl: { b: THREE.Bone; axis: THREE.Vector3 }[][]; thumbCurl: { b: THREE.Bone; axis: THREE.Vector3 }[] }

export class FPArms {
  group = new THREE.Group(); scene: THREE.Object3D; ok = false; curl = 1; debug: any = null;
  shoulder = { L: new THREE.Vector3(-0.17, -0.30, 0.06), R: new THREE.Vector3(0.17, -0.30, 0.06) };
  private sides: Record<'L' | 'R', Side> = {} as any; private bind = new Map<THREE.Bone, THREE.Quaternion>();
  private bindPos = new Map<THREE.Bone, THREE.Vector3>();

  constructor(kind: 'armsCT' | 'armsT') {
    const src = charLib.arms[kind]; if (!src) { this.scene = new THREE.Group(); return; }
    this.scene = SkeletonUtils.clone(src.root); const cfg = src.cfg; this.curl = cfg.curl;
    this.scene.traverse((o: any) => { if (o.isMesh) { o.frustumCulled = false; o.castShadow = false; const ms = Array.isArray(o.material) ? o.material : [o.material]; for (const m of ms) m.side = THREE.DoubleSide; } });
    const B = bonesByBase(this.scene); const get = (n: string) => B.get(n);
    // orientation + scale so that shoulders sit just below/behind the camera
    const holder = new THREE.Group(); holder.add(this.scene); this.group.add(holder); holder.updateMatrixWorld(true);
    const sh = (s: 'L' | 'R') => get((s === 'L' ? cfg.L : cfg.R)[0]);
    const uL = sh('L'), uR = sh('R'); if (!uL || !uR) return;
    const pL = uL.getWorldPosition(new THREE.Vector3()), pR = uR.getWorldPosition(new THREE.Vector3());
    const handL = get(cfg.L[2])!.getWorldPosition(new THREE.Vector3()), handR = get(cfg.R[2])!.getWorldPosition(new THREE.Vector3());
    const x = pR.clone().sub(pL).normalize();
    let fwd: THREE.Vector3;
    fwd = facingOf(B); void handL; void handR;
    fwd.sub(x.clone().multiplyScalar(fwd.dot(x))).normalize();
    const up = x.clone().cross(fwd).normalize(); // (x, up, -fwd) is a right-handed basis
    const from = new THREE.Matrix4().makeBasis(x, up, fwd.clone().negate());
    holder.quaternion.setFromRotationMatrix(from).invert(); holder.updateMatrixWorld(true);
    // scale: upper+fore ≈ 0.70 m (view-model arms are slightly long so both hands reach a rifle)
    const len = get(cfg.R[0])!.getWorldPosition(new THREE.Vector3()).distanceTo(get(cfg.R[1])!.getWorldPosition(new THREE.Vector3())) + get(cfg.R[1])!.getWorldPosition(new THREE.Vector3()).distanceTo(get(cfg.R[2])!.getWorldPosition(new THREE.Vector3()));
    holder.scale.setScalar(0.70 / Math.max(1e-4, len)); holder.updateMatrixWorld(true);
    const mid = get(cfg.L[0])!.getWorldPosition(new THREE.Vector3()).add(get(cfg.R[0])!.getWorldPosition(new THREE.Vector3())).multiplyScalar(0.5);
    const spread = get(cfg.L[0])!.getWorldPosition(new THREE.Vector3()).distanceTo(get(cfg.R[0])!.getWorldPosition(new THREE.Vector3()));
    holder.position.copy(new THREE.Vector3(0, -0.30, 0.06).sub(mid)); void spread;
    holder.updateMatrixWorld(true);
    // keep the hands life-size (wrist → middle knuckle ≈ 10 cm) even though the arm chain is stretched for reach
    for (const s of ['L', 'R'] as const) {
      const hand = get((s === 'L' ? cfg.L : cfg.R)[2]), mid = get(s === 'L' ? 'LeftHandMiddle1' : 'RightHandMiddle1');
      if (hand && mid) { const d = hand.getWorldPosition(new THREE.Vector3()).distanceTo(mid.getWorldPosition(new THREE.Vector3())); if (d > 0.105) hand.scale.multiplyScalar(0.1 / d); }
    }
    holder.updateMatrixWorld(true);
    this.scene.traverse((o: any) => { if (o.isBone) { this.bind.set(o, o.quaternion.clone()); this.bindPos.set(o, o.position.clone()); } });
    for (const s of ['L', 'R'] as const) {
      const names = s === 'L' ? cfg.L : cfg.R; const upper = get(names[0])!, fore = get(names[1])!, hand = get(names[2])!;
      const fingers = (s === 'L' ? cfg.fingersL : cfg.fingersR).map(ch => ch.map(get).filter(Boolean) as THREE.Bone[]).filter(ch => ch.length);
      const thumb = (s === 'L' ? cfg.thumbL : cfg.thumbR).map(get).filter(Boolean) as THREE.Bone[];
      const wp = (b: THREE.Object3D) => b.getWorldPosition(new THREE.Vector3());
      const l1 = wp(upper).distanceTo(wp(fore)), l2 = wp(fore).distanceTo(wp(hand));
      const hq = hand.getWorldQuaternion(new THREE.Quaternion()); const hqi = hq.clone().invert();
      const midBase = fingers[1]?.[0] || fingers[0]?.[0]; const fingerW = midBase ? wp(midBase).sub(wp(hand)).normalize() : wp(hand).sub(wp(fore)).normalize();
      // palm normal: perpendicular to fingers, pointing away from the back of the hand (towards the thumb side curl)
      const idx = fingers[0]?.[0], pky = fingers[fingers.length - 1]?.[0];
      let palmW = idx && pky ? wp(idx).sub(wp(pky)).cross(fingerW).normalize() : new THREE.Vector3(0, -1, 0);
      if (s === 'L') palmW.negate();
      const th = thumb[0]; if (th) { const tw = wp(th).sub(wp(hand)); if (tw.dot(palmW) < -0.0) { /* thumb sits slightly on the palm side */ } }
      const curlAxisW = fingerW.clone().cross(palmW).normalize();
      const curl = fingers.map(ch => ch.map(b => { const bq = b.getWorldQuaternion(new THREE.Quaternion()).invert(); const ax = curlAxisW.clone().applyQuaternion(bq).normalize(); return { b, axis: ax }; }));
      // make sure positive rotation curls towards the palm
      for (const ch of curl) for (const c of ch) {
        const child = c.b.children.find((o: any) => o.isBone) as THREE.Bone | undefined; if (!child) continue;
        const before = wp(child).sub(wp(c.b)); const q0 = c.b.quaternion.clone();
        c.b.quaternion.multiply(_q.setFromAxisAngle(c.axis, 0.3)); c.b.updateMatrixWorld(true);
        const after = wp(child).sub(wp(c.b)); c.b.quaternion.copy(q0); c.b.updateMatrixWorld(true);
        if (after.dot(palmW) < before.dot(palmW)) c.axis.negate();
      }
      const thumbCurl = thumb.map(b => { const bq = b.getWorldQuaternion(new THREE.Quaternion()).invert(); return { b, axis: curlAxisW.clone().applyQuaternion(bq).normalize() }; });
      this.sides[s] = { palmLen: midBase ? wp(midBase).distanceTo(wp(hand)) : 0.08, upper, fore, hand, fingers, thumb, l1, l2, palmLocal: palmW.clone().applyQuaternion(hqi).normalize(), fingerLocal: fingerW.clone().applyQuaternion(hqi).normalize(), curl, thumbCurl };
    }
    this.ok = true;
  }

  /**
   * Targets (palm centres) and the weapon orientation are in the arms group's parent space (the view-model sway group).
   * grip: how the hands hold the item — rifle/pistol (right on the grip, left under the handguard), knife, c4, nade.
   */
  solve(handR: THREE.Vector3, handL: THREE.Vector3, leftVisible: boolean, weaponQuat: THREE.Quaternion, grip: GripKind = 'rifle', press = 0) {
    if (!this.ok) return;
    for (const [b, q] of this.bind) { b.quaternion.copy(q); b.position.copy(this.bindPos.get(b)!); }
    this.group.updateMatrixWorld(true);
    const parent = this.group.parent!; const toWorld = (p: THREE.Vector3) => p.clone().applyMatrix4(parent.matrixWorld);
    const wq = parent.getWorldQuaternion(new THREE.Quaternion()).multiply(weaponQuat);
    const wf = new THREE.Vector3(0, 0, -1).applyQuaternion(wq), wu = new THREE.Vector3(0, 1, 0).applyQuaternion(wq), wr = new THREE.Vector3(1, 0, 0).applyQuaternion(wq);
    const V = (f: number, u: number, r: number) => wf.clone().multiplyScalar(f).addScaledVector(wu, u).addScaledVector(wr, r).normalize();
    for (const s of ['R', 'L'] as const) {
      const S = this.sides[s];
      if (s === 'L') this.setSideVisible('L', leftVisible);
      if (s === 'L' && !leftVisible) continue;
      // knuckle direction + palm normal per grip type
      let fingerDir: THREE.Vector3, palmDir: THREE.Vector3, curl = 1;
      if (grip === 'knife' && s === 'R') { fingerDir = V(0.25, 0.85, -0.45); palmDir = V(0, 0, -1); curl = 1.15; }
      else if (grip === 'c4') { if (s === 'R') { fingerDir = V(0.7, -0.25, -0.65); palmDir = V(0.1, -1, 0); curl = 0.35 - press * 0.2; } else { fingerDir = V(0.75, 0.2, 0.35); palmDir = V(0, 0.25, 1); curl = 0.75; } }
      else if (grip === 'nade' && s === 'R') { fingerDir = V(0.55, 0.65, -0.35); palmDir = V(0.4, 0, -1); curl = 0.9; }
      else if (s === 'R') { fingerDir = V(0.9, -0.3, -0.12); palmDir = V(0, -0.15, -1); }
      else if (grip === 'pistol') { fingerDir = V(0.55, 0.15, 0.8); palmDir = V(0.15, 0.6, -0.8); curl = 0.85; }
      else { fingerDir = V(0.65, 0.1, 0.7); palmDir = V(0, 1, -0.25); }
      // the IK drives the wrist: step back from the palm centre along the knuckles and off the palm surface
      const palmC = toWorld(s === 'R' ? handR : handL);
      // C4: keep the right palm beside the keypad so only the fingertips cover it and the display stays readable
      if (grip === 'c4' && s === 'R') palmC.addScaledVector(wr, 0.08).addScaledVector(wf, 0.03).addScaledVector(wu, 0.025);
      const target = palmC.addScaledVector(fingerDir, -S.palmLen * 0.55).addScaledVector(palmDir, -0.018);
      // pin the shoulder joint (the cut arm meshes are weighted to the arm chain only)
      const shW = this.group.localToWorld(this.shoulder[s].clone()); S.upper.position.copy(S.upper.parent!.worldToLocal(shW)); S.upper.updateMatrixWorld(true);
      const sh = S.upper.getWorldPosition(new THREE.Vector3()); const sgn = s === 'R' ? 1 : -1;
      const camQ = parent.getWorldQuaternion(new THREE.Quaternion());
      const pole = new THREE.Vector3(sgn * 0.8, -0.7, 0.1).applyQuaternion(camQ).normalize();
      const elbow = solveIK(sh, target, S.l1, S.l2, pole, new THREE.Vector3());
      aimBone(S.upper, S.fore.getWorldPosition(new THREE.Vector3()), elbow);
      aimBone(S.fore, S.hand.getWorldPosition(new THREE.Vector3()), target);
      const Xd = fingerDir, Zd = palmDir.clone().sub(Xd.clone().multiplyScalar(palmDir.dot(Xd))).normalize(), Yd = Zd.clone().cross(Xd);
      const Xl = S.fingerLocal, Zl = S.palmLocal.clone().sub(Xl.clone().multiplyScalar(S.palmLocal.dot(Xl))).normalize(), Yl = Zl.clone().cross(Xl);
      const Rd = new THREE.Matrix4().makeBasis(Xd, Yd, Zd), Rl = new THREE.Matrix4().makeBasis(Xl, Yl, Zl);
      const want = new THREE.Quaternion().setFromRotationMatrix(Rd.multiply(Rl.transpose()));
      const parentQ = S.hand.parent!.getWorldQuaternion(new THREE.Quaternion());
      S.hand.quaternion.copy(parentQ.invert().multiply(want)); S.hand.updateMatrixWorld(true);
      // fingers wrap the grip
      const k = curl * this.curl; const angs = [0.95, 1.15, 0.75];
      S.curl.forEach((ch, fi) => ch.forEach((c, i) => c.b.quaternion.multiply(_q.setFromAxisAngle(c.axis, angs[i] * k * (grip === 'c4' && s === 'R' && fi === 0 ? 0.2 : 1)))));
      S.thumbCurl.forEach((c, i) => c.b.quaternion.multiply(_q.setFromAxisAngle(c.axis, [0.35, 0.45, 0.35][i] * k)));
      S.upper.updateMatrixWorld(true);
      if (this.debug) { const hq = S.hand.getWorldQuaternion(new THREE.Quaternion()); this.debug[s] = { fingerWant: fingerDir.toArray().map(v => +v.toFixed(2)), fingerGot: S.fingerLocal.clone().applyQuaternion(hq).toArray().map(v => +v.toFixed(2)), palmGot: S.palmLocal.clone().applyQuaternion(hq).toArray().map(v => +v.toFixed(2)) }; }
    }
  }
  private hiddenL = false;
  private setSideVisible(s: 'L', v: boolean) {
    if (this.hiddenL === !v) return; this.hiddenL = !v;
    // hide the left arm by collapsing its upper bone (keeps a single skinned mesh)
    const S = this.sides[s]; S.upper.scale.setScalar(v ? 1 : 0.0001);
  }
}
