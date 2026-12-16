// Skinned characters (Sketchfab models, Mixamo rigs) + first-person skinned arms.
// - Animation clips come from one donor rig and are retargeted by bone base name.
// - Third person: locomotion/reload/death clips, spine aim, weapon parented to the right hand.
// - First person: generic two-bone IK on any arm rig + procedural finger grip.
import * as THREE from 'three';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { solveIK, CharState, CharModelLike, Look } from './characters';
import { HAND_ANCHORS, HandAnchors } from '../data/weapons';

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

export interface CharTemplate {
  root: THREE.Group; scale: number; clips: Partial<Record<ClipKey, THREE.AnimationClip>>; weaponOffset: THREE.Matrix4; id: string;
  /** lower-body (hips + legs) and upper-body (spine and above) halves of every clip, for layered playback */
  lower: Partial<Record<ClipKey, THREE.AnimationClip>>; upper: Partial<Record<ClipKey, THREE.AnimationClip>>;
  /** ground speed (m/s) the locomotion clips were authored at — playback is phase-matched so feet don't slide */
  gait: { walk: number; run: number; cwalk: number };
}
const LOWER_BONES = /^(Hips|(Left|Right)(UpLeg|Leg|Foot|ToeBase|Toe_End))$/;
function splitClip(clip: THREE.AnimationClip, lower: boolean) {
  const tracks = clip.tracks.filter(t => { const n = t.name.slice(0, t.name.lastIndexOf('.')); return LOWER_BONES.test(boneBase(n)) === lower; });
  return new THREE.AnimationClip(clip.name + (lower ? '#lo' : '#up'), clip.duration, tracks.map(t => t.clone()));
}
/** Authored ground speed of a locomotion clip: backward speed of the planted (lower) foot, root space. */
function gaitSpeed(scene: THREE.Object3D, root: THREE.Object3D, clip: THREE.AnimationClip, B: Map<string, THREE.Bone>) {
  const mixer = new THREE.AnimationMixer(scene); const act = mixer.clipAction(clip); act.play();
  const L = B.get('LeftFoot'), R = B.get('RightFoot'); if (!L || !R) return 1.4;
  const inv = new THREE.Matrix4(); const n = 40; let prev: [THREE.Vector3, THREE.Vector3] | null = null; let sum = 0, cnt = 0;
  for (let i = 0; i <= n; i++) {
    act.time = clip.duration * i / n; mixer.update(0); root.updateMatrixWorld(true); inv.copy(root.matrixWorld).invert();
    const l = L.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv), r = R.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv);
    if (prev) { const planted = l.y < r.y ? 0 : 1; const cur = planted ? r : l; const dz = cur.z - prev[planted].z; sum += Math.abs(dz); cnt++; }
    prev = [l, r];
  }
  act.stop(); mixer.uncacheRoot(scene);
  return cnt ? (sum / cnt) / (clip.duration / n) : 1.4;
}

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
        const f = lp.clone().sub(grip).normalize();
        const Z = f.clone().negate(); const X = new THREE.Vector3(0, 1, 0).cross(Z).normalize(); const Y = Z.clone().cross(X);
        const W = new THREE.Matrix4().makeBasis(X, Y, Z).setPosition(grip);
        off.copy(rh.matrixWorld).invert().multiply(W);
      }
      mixer.stopAllAction(); mixer.uncacheRoot(scene);
      const lower: CharTemplate['lower'] = {}, upper: CharTemplate['upper'] = {};
      for (const k of Object.keys(clips) as ClipKey[]) { lower[k] = splitClip(clips[k]!, true); upper[k] = splitClip(clips[k]!, false); }
      const gs = (c?: THREE.AnimationClip, d = 1.4) => c ? THREE.MathUtils.clamp(gaitSpeed(scene, root, c, tb), 0.5, 8) : d;
      const gait = { walk: gs(lower.walk, 1.5), run: gs(lower.run, 4.5), cwalk: gs(lower.cwalk, 1.2) };
      this.templates[id] = { root, scale: s, clips, weaponOffset: off, id, lower, upper, gait };
    }
    for (const id of ['armsCT', 'armsT']) { const g = gltfs[id]; if (g) this.arms[id] = { root: g.scene, cfg: MIXAMO_ARMS }; }
    this.loaded = Object.keys(this.templates).length > 0;
  }
}
export const charLib = new CharacterLibrary();

// ---------------------------------------------------------------- third person
/**
 * Layered third-person character (CS-style):
 *  - lower body: procedural, foot-planted gait for any direction (feet stay locked on the ground during stance,
 *    swing on arcs with toe-off / heel-strike, two-bone leg IK, knees forward), pelvis bob / sway / twist, lean into
 *    acceleration, turn-in-place steps, landing dip; idle / crouch-idle / jump clips as the base pose;
 *  - upper body: rifle stance, reload (timed to the weapon), planting;
 *  - aim solver: the spine is rotated until the weapon's barrel points exactly along the agent's view (yaw+pitch);
 *  - full-body death.
 */
/** One leg of the procedural gait: bones, lengths and rest measurements (root frame of the idle pose). */
interface LegRig { up: THREE.Bone; knee: THREE.Bone; foot: THREE.Bone; toe?: THREE.Bone; l1: number; l2: number; side: number; idle: THREE.Vector3; ankleH: number; toeLen: number; idleYaw: number }
/** Foot state: planted contact point (world) or a swing from → target. */
interface FootSt { pos: THREE.Vector3; yaw: number; planted: boolean; from: THREE.Vector3; fromYaw: number; t: number; dur: number; lift: number; pitch: number; u0: number }
const smoother = (u: number) => u * u * u * (u * (u * 6 - 15) + 10);
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const wrapPi = (a: number) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

export class SkinnedCharacter implements CharModelLike {
  static dbg = { noAim: false };
  root = new THREE.Group(); body: THREE.Object3D; mixer: THREE.AnimationMixer;
  bones: Map<string, THREE.Bone>; dead = false; weapon: THREE.Object3D | null = null; muzzleLocal = new THREE.Vector3();
  private tmpl: CharTemplate; private lo: Partial<Record<ClipKey, THREE.AnimationAction>> = {}; private up: Partial<Record<ClipKey, THREE.AnimationAction>> = {};
  private full: Partial<Record<ClipKey, THREE.AnimationAction>> = {};
  private phase = 0; private legYaw = 0; private back = 0; private moveW = 0; private runW = 0; private crouchW = 0; private airW = 0;
  private reloadW = 0; private plantW = 0; private deathW = 0; private kick = 0; private wasAir = false; private deathKey: ClipKey = 'death';
  private aimPitch = 0;
  private legs: LegRig[] = []; private feet: FootSt[] = []; private gaitInit = false; private hipsRestY = 0;
  private prevVel = new THREE.Vector3(); private acc = new THREE.Vector3(); private lean = new THREE.Vector2(); private landDip = 0; private idleT = 0;
  private bodyYaw = 0; private moving = false; private gaitInfo = { ph0: 0 };

  constructor(id: string) {
    const t = charLib.templates[id]; this.tmpl = t;
    this.body = SkeletonUtils.clone(t.root); this.root.add(this.body);
    this.body.traverse((o: any) => { if (o.isMesh) { o.castShadow = true; o.frustumCulled = false; } });
    const scene = this.body.children[0].children[0];
    this.mixer = new THREE.AnimationMixer(scene); this.bones = bonesByBase(scene);
    const mk = (c: THREE.AnimationClip | undefined, loop = true) => { if (!c) return undefined; const a = this.mixer.clipAction(c); if (!loop) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; } a.enabled = true; a.setEffectiveWeight(0); a.play(); return a; };
    for (const k of ['idle', 'walk', 'run', 'cidle', 'cwalk'] as ClipKey[]) this.lo[k] = mk(t.lower[k]);
    for (const k of ['walk', 'run', 'cwalk'] as ClipKey[]) if (this.lo[k]) this.lo[k]!.timeScale = 0; // phase-driven
    this.lo.jump = mk(t.lower.jump, false);
    for (const k of ['aim', 'cidle', 'reload'] as ClipKey[]) this.up[k] = mk(t.upper[k]);
    if (this.up.reload) this.up.reload.timeScale = 0;
    for (const k of ['death', 'cdeath'] as ClipKey[]) { this.full[k] = mk(t.clips[k], false); if (this.full[k]) this.full[k]!.paused = true; }
    this.measureLegs();
  }
  /** Leg lengths and the idle stance, measured once in the idle pose (root at the origin, facing -Z). */
  private measureLegs() {
    const lo = this.lo.idle, up = this.up.aim; if (!lo) return;
    lo.setEffectiveWeight(1); up?.setEffectiveWeight(1); this.mixer.update(0); this.root.updateMatrixWorld(true);
    const P = (b: THREE.Object3D) => b.getWorldPosition(new THREE.Vector3());
    for (const [side, n] of [[-1, 'Left'], [1, 'Right']] as [number, string][]) {
      const up = this.bones.get(n + 'UpLeg'), knee = this.bones.get(n + 'Leg'), foot = this.bones.get(n + 'Foot'), toe = this.bones.get(n + 'ToeBase');
      if (!up || !knee || !foot) { this.legs = []; break; }
      const f = P(foot), tp = toe ? P(toe) : f.clone().add(new THREE.Vector3(0, -f.y * 0.6, -0.12));
      const dir = tp.clone().sub(f).setY(0);
      this.legs.push({ up, knee, foot, toe, l1: P(up).distanceTo(P(knee)), l2: P(knee).distanceTo(f), side, idle: new THREE.Vector3(f.x, 0, f.z), ankleH: f.y, toeLen: tp.distanceTo(f), idleYaw: Math.atan2(-dir.x, -dir.z) });
    }
    const h = this.bones.get('Hips'); if (h) this.hipsRestY = P(h).y;
    lo.setEffectiveWeight(0); up?.setEffectiveWeight(0); this.mixer.update(0);
  }
  private anchors: HandAnchors | null = null; private leftW = 0;
  setWeapon(obj: THREE.Object3D | null, _len?: number, _grip?: number, _left?: number, defId?: string) {
    if (this.weapon) this.weapon.removeFromParent(); this.weapon = obj; const rh = this.bones.get('RightHand');
    this.anchors = (defId && HAND_ANCHORS[defId]) || null;
    // the hand closes on the real pistol grip of this model, not on the model origin
    if (obj && this.anchors) obj.position.set(-this.anchors.R.p[0], -this.anchors.R.p[1], -this.anchors.R.p[2]);
    if (obj && rh) {
      // the calibrated offset already cancels the bone's world scale, so the weapon keeps real size
      const holder = new THREE.Group(); holder.matrixAutoUpdate = false; holder.matrix.copy(this.tmpl.weaponOffset);
      holder.add(obj); rh.add(holder); this.weapon = holder;
      obj.traverse((o: any) => { if (o.isMesh) o.castShadow = true; });
    }
  }
  die(fromRight: boolean) {
    this.dead = true; this.deathW = 0; this.deathKey = this.crouchW > 0.5 && this.full.cdeath ? 'cdeath' : 'death';
    const a = this.full[this.deathKey]; if (a) { a.reset(); a.paused = false; a.play(); }
    void fromRight;
  }
  revive() {
    this.dead = false; this.deathW = 0; this.gaitInit = false;
    for (const k of ['death', 'cdeath'] as ClipKey[]) { const a = this.full[k]; if (a) { a.setEffectiveWeight(0); a.paused = true; } }
    if (this.weapon) this.weapon.visible = true;
  }
  fire() { this.kick = 1; }

  update(s: CharState & { reloadP?: number }) {
    const dt = Math.min(0.05, s.dt), k = (rate: number) => 1 - Math.exp(-dt * rate);
    // ---------------- locomotion state (local velocity: x right, -z forward)
    const ang = Math.atan2(s.moveX, -s.moveZ);                        // 0 = forward, +π/2 = right
    const moving = s.speed > 0.35 && s.onGround;
    this.moveW += ((moving ? clamp01(s.speed / 1.2) : 0) - this.moveW) * k(10);
    this.crouchW += (clamp01(Math.max(s.crouch, s.planting)) - this.crouchW) * k(14);
    this.runW += (clamp01((s.speed - 2.2) / 2.6) - this.runW) * k(8);
    // pelvis turns partly toward the movement (strafe / diagonal), never past ±30°; backpedal keeps the hips square
    let yawT = 0;
    if (moving) { const a = Math.abs(ang) <= Math.PI / 2 ? ang : wrapPi(ang - Math.sign(ang) * Math.PI); yawT = THREE.MathUtils.clamp(a * 0.42, -0.52, 0.52) * clamp01(s.speed / 1.5); }
    this.legYaw += (yawT - this.legYaw) * k(7);
    // ---------------- air
    const inAir = !s.onGround;
    if (inAir && !this.wasAir && this.lo.jump) { this.lo.jump.reset(); this.lo.jump.play(); this.lo.jump.time = Math.min(0.25, this.lo.jump.getClip().duration * 0.2); }
    if (!inAir && this.wasAir) this.landDip = Math.min(1, 0.35 + this.prevVel.length() * 0.02);
    this.wasAir = inAir;
    this.airW += ((inAir ? 1 : 0) - this.airW) * k(inAir ? 14 : 9);
    // ---------------- upper
    const reloading = (s.reloadP ?? -1) >= 0 && (s.reloadP ?? -1) < 1;
    this.reloadW += ((reloading ? 1 : 0) - this.reloadW) * k(10);
    this.plantW += ((s.planting > 0 ? 1 : 0) - this.plantW) * k(8);
    this.deathW = this.dead ? Math.min(1, this.deathW + dt / 0.12) : 0;
    const live = 1 - this.deathW;
    // ---------------- clip weights: the lower body only provides the standing / crouching base pose and the jump
    const ground = 1 - this.airW, cr = this.crouchW;
    const W = (a: THREE.AnimationAction | undefined, w: number) => { if (a) a.setEffectiveWeight(Math.max(0, w) * live); };
    const procedural = this.legs.length === 2;
    if (procedural) {
      W(this.lo.idle, ground * (1 - cr)); W(this.lo.cidle, ground * cr); W(this.lo.walk, 0); W(this.lo.run, 0); W(this.lo.cwalk, 0);
    } else {
      const mv = this.moveW;
      W(this.lo.idle, ground * (1 - mv) * (1 - cr)); W(this.lo.cidle, ground * (1 - mv) * cr);
      W(this.lo.walk, ground * mv * (1 - cr) * (1 - this.runW)); W(this.lo.run, ground * mv * (1 - cr) * this.runW); W(this.lo.cwalk, ground * mv * cr);
      this.phase = (this.phase + dt * s.speed / 1.6) % 1; for (const kk of ['walk', 'run', 'cwalk'] as ClipKey[]) { const a = this.lo[kk]; if (a) a.time = this.phase * a.getClip().duration; }
    }
    W(this.lo.jump, this.airW);
    const rl = this.reloadW * (1 - this.plantW), pl = this.plantW;
    W(this.up.reload, rl); W(this.up.cidle, pl); W(this.up.aim, 1 - rl - pl);
    if (this.up.reload && reloading) this.up.reload.time = THREE.MathUtils.clamp(s.reloadP!, 0, 0.999) * this.up.reload.getClip().duration;
    const da = this.full[this.deathKey]; if (da) da.setEffectiveWeight(this.deathW);
    this.mixer.update(dt);
    this.body.updateMatrixWorld(true);
    if (this.weapon) this.weapon.visible = !this.dead && !(s.planting > 0);
    if (this.dead) { this.gaitInit = false; return; }
    // ---------------- procedural layer
    const hips = this.bones.get('Hips');
    // velocity / acceleration in world space (lean into speed changes)
    const rq = this.root.getWorldQuaternion(_q2);
    const vel = _w.set(s.moveX, 0, s.moveZ); { const l = vel.length(); vel.multiplyScalar(l > 1e-4 ? s.speed / l : 0).applyQuaternion(rq); }
    if (s.onGround) { this.acc.lerp(_v.copy(vel).sub(this.prevVel).divideScalar(Math.max(dt, 1e-3)), k(6)); }
    this.prevVel.copy(vel);
    if (hips && Math.abs(this.legYaw) > 1e-3) rotateWorld(hips, _q.setFromAxisAngle(UP, -this.legYaw * (1 - this.airW * 0.5)));
    if (procedural && hips) this.gait(s, hips, vel, rq, dt, ground * live);
    this.aimPitch += (s.pitch - this.aimPitch) * k(18);
    if (s.firing > 0.8) this.kick = 1; else this.kick = Math.max(0, this.kick - dt * 9);
    if (!SkinnedCharacter.dbg.noAim) this.solveAim(Math.max(rl, pl));
    // chest rolls a little with each step (the aim solver keeps the barrel on target, the shoulders still move)
    const chest = this.bones.get('Spine2');
    if (procedural && chest && this.moving) {
      const g = this.gaitInfo; const roll = (0.035 * this.runW + 0.015) * (1 - this.crouchW * 0.6) * Math.sin(2 * Math.PI * g.ph0) * this.moveW;
      rotateWorld(chest, _q.setFromAxisAngle(_v.set(0, 0, -1).applyQuaternion(this.root.getWorldQuaternion(_q2)), roll));
    }
    // support hand on the weapon (handguard / fore-grip / cupping the pistol hand)
    this.leftW += ((this.anchors?.L && this.weapon && !reloading && !(s.planting > 0) ? 1 : 0) - this.leftW) * k(10);
    if (this.leftW > 0.02) this.solveLeftHand(this.leftW);
  }

  /**
   * Procedural gait. A shared phase drives both feet half a cycle apart: during stance a foot stays locked to its
   * ground contact, during swing it travels on an arc to where it must land so that it is centred under the hip
   * half-way through the next stance (so nothing slides at any speed or direction). Standing still, feet only step
   * when the body has turned or drifted too far from them. Cadence, stride, duty factor, lift, pelvis bob and lean all
   * follow the speed (walk → run) and crouch.
   */
  private gait(s: CharState, hips: THREE.Bone, vel: THREE.Vector3, rq: THREE.Quaternion, dt: number, w: number) {
    const root = this.root, ground = root.position.y; const sp = vel.length();
    const rootYaw = new THREE.Euler().setFromQuaternion(rq, 'YXZ').y;
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(rq), right = new THREE.Vector3(1, 0, 0).applyQuaternion(rq);
    const cr = this.crouchW, run = this.runW * (1 - cr);
    const moving = sp > 0.35 && s.onGround;
    // stride and cadence
    const stepLen = THREE.MathUtils.lerp(THREE.MathUtils.clamp(0.25 + 0.155 * sp, 0.35, 1.2), THREE.MathUtils.clamp(0.25 + 0.12 * sp, 0.28, 0.5), cr);
    const fc = moving ? sp / (2 * stepLen) : 0;                       // full cycles per second
    const duty = THREE.MathUtils.lerp(THREE.MathUtils.lerp(0.52, 0.3, run), 0.6, cr);
    const lift = THREE.MathUtils.lerp(0.075, 0.3, run) * (1 - 0.35 * cr);
    const T = fc > 0 ? 1 / fc : 1, Tsw = (1 - duty) * T, Tst = duty * T;
    const hipYaw = rootYaw + this.legYaw;
    const neutral = (L: LegRig, out: THREE.Vector3) => {
      // walking/running: feet under the hips, a little apart; standing: the idle stance (rotated with the body)
      const m = this.moving ? 1 : 0;
      const lx = THREE.MathUtils.lerp(L.idle.x, L.side * 0.1, m), lz = THREE.MathUtils.lerp(L.idle.z, 0, m);
      const c = Math.cos(hipYaw), si = Math.sin(hipYaw);
      return out.set(root.position.x + lx * c + lz * si, ground, root.position.z - lx * si + lz * c);
    };
    const footYawTarget = (L: LegRig) => hipYaw * 0.65 + rootYaw * 0.35 + (this.moving ? -L.side * 0.12 : L.idleYaw);
    // ---------------- init / teleport
    const tooFar = this.feet.length === 2 && this.feet.some(f => Math.hypot(f.pos.x - root.position.x, f.pos.z - root.position.z) > 1.6);
    if (!this.gaitInit || tooFar) {
      this.feet = this.legs.map(L => { const p = neutral(L, new THREE.Vector3()); const y = footYawTarget(L); return { pos: p, yaw: y, planted: true, from: p.clone(), fromYaw: y, t: 1, dur: 0.3, lift: 0.06, pitch: 0, u0: -1 }; });
      this.gaitInit = true; this.phase = 0;
    }
    // ---------------- phase & triggers
    const wasMoving = this.moving; this.moving = moving;
    if (moving && !wasMoving) {
      // start with the foot that is further behind relative to the motion, so the first step goes forward
      const back = this.feet.map(f => _v.copy(f.pos).sub(root.position).dot(vel));
      const first = back[0] < back[1] ? 0 : 1; this.phase = (duty + 1 - first * 0.5 - 0.02) % 1;
    }
    if (moving) this.phase = (this.phase + fc * dt) % 1;
    for (let i = 0; i < 2; i++) {
      const F = this.feet[i], L = this.legs[i];
      let remain = 0;                                               // seconds until this foot lands
      if (moving) {
        // the phase owns the feet: swing window ψ ∈ [duty, 1), stance window ψ ∈ [0, duty)
        const psi = (this.phase + i * 0.5) % 1;
        if (psi >= duty) {
          const u = (psi - duty) / (1 - duty);
          if (F.planted && u < 0.85) { F.planted = false; F.from.copy(F.pos); F.fromYaw = F.yaw; F.lift = lift; F.u0 = u; }
          if (!F.planted) { F.t = clamp01((u - F.u0) / Math.max(0.05, 1 - F.u0)); remain = (1 - u) * Tsw; }
        } else if (!F.planted) { F.t = 1; }                        // stance has begun: land now
      } else if (F.planted) {
        // standing: step when the body turned or drifted away from this foot (one foot at a time)
        const other = this.feet[1 - i]; const tgt = neutral(L, _v);
        const drift = Math.hypot(F.pos.x - tgt.x, F.pos.z - tgt.z), turn = Math.abs(wrapPi(F.yaw - footYawTarget(L)));
        if (other.planted && (drift > 0.17 || turn > 0.62) && s.onGround) { F.planted = false; F.from.copy(F.pos); F.fromYaw = F.yaw; F.t = 0; F.dur = 0.26; F.lift = 0.05; F.u0 = -1; }
      } else {
        if (F.u0 >= 0) { F.u0 = -1; F.from.copy(F.pos); F.fromYaw = F.yaw; F.t = 0; F.dur = 0.22; F.lift = Math.min(F.lift, 0.06); }   // stopped mid-stride: finish the step
        F.t = Math.min(1, F.t + dt / Math.max(0.08, F.dur)); remain = (1 - F.t) * F.dur;
      }
      // swing
      if (!F.planted) {
        const tgt = neutral(L, new THREE.Vector3());
        if (moving) tgt.addScaledVector(vel, remain + Tst * 0.5);
        const kick = moving ? run : 0;                               // running: heel kicks up behind, then the knee drives forward
        const u = smoother(Math.pow(F.t, 1 - 0.3 * kick));             // running: the foot comes forward under the hips early…
        F.pos.lerpVectors(F.from, tgt, u); F.pos.y = ground + F.lift * Math.pow(Math.sin(Math.PI * Math.pow(F.t, 0.8 - 0.1 * kick)), 0.85);   // …folded high (heel to the seat)
        F.yaw = F.fromYaw + wrapPi(footYawTarget(L) - F.fromYaw) * u;
        // toe-off (heel up) early in the swing, toes up for the heel strike at the end (runners land flatter)
        F.pitch = F.t < 0.35 ? -0.55 * (1 - F.t / 0.35) : 0.28 * (1 - run * 0.6) * smoother(clamp01((F.t - 0.35) / 0.5));
        if (F.t >= 1) { F.planted = true; F.pos.copy(tgt).setY(ground); }
      } else {
        // stance: heel peels off just before the toe-off
        const ph = moving ? (this.phase + i * 0.5) % 1 : 0;
        const pre = moving ? clamp01((ph - (duty - 0.16)) / 0.16) * (ph < duty ? 1 : 0) : 0;
        F.pitch += ((pre > 0 ? -0.55 * pre : 0) - F.pitch) * Math.min(1, dt * 18);
        F.pos.y += (ground - F.pos.y) * Math.min(1, dt * 20);   // stairs / slopes: settle onto the current floor
      }
    }
    // ---------------- pelvis: lower with speed, bob twice per cycle, sway over the stance foot, twist, lean
    const ph0 = this.phase - duty * 0.5; this.gaitInfo.ph0 = ph0;
    const bobAmp = this.moving ? THREE.MathUtils.lerp(0.018, 0.045, run) * (1 - 0.5 * cr) : 0;
    const down = this.moveW * THREE.MathUtils.lerp(0.045, 0.075, run) * (1 - cr) + bobAmp * (1 + Math.cos(4 * Math.PI * ph0)) * 0.5;
    this.landDip = Math.max(0, this.landDip - dt * 3.2);
    const dip = Math.sin(Math.min(1, this.landDip) * Math.PI) * 0.09;
    const sway = this.moving ? -0.022 * (1 - run) * (1 - cr * 0.5) * Math.cos(2 * Math.PI * ph0) : 0;
    const hp = hips.getWorldPosition(new THREE.Vector3());
    hp.y -= (down + dip) * w; hp.addScaledVector(right, sway * w);
    // keep the hips within reach of both planted feet (crouch / stairs)
    for (let i = 0; i < 2; i++) {
      const L = this.legs[i], F = this.feet[i]; if (!F.planted) continue;
      const reach = (L.l1 + L.l2) * 0.995; const hipJ = L.up.getWorldPosition(new THREE.Vector3()); hipJ.y -= (down + dip) * w;
      const dy = hipJ.y - (F.pos.y + L.ankleH); const maxH = Math.sqrt(Math.max(0.01, reach * reach - dy * dy));
      const hx = F.pos.x - hipJ.x, hz = F.pos.z - hipJ.z, hd = Math.hypot(hx, hz);
      if (hd > maxH) { const k2 = maxH / hd; F.pos.x = hipJ.x + hx * k2; F.pos.z = hipJ.z + hz * k2; }   // stretched past reach: the planted foot drags
    }
    hips.parent!.worldToLocal(hp); hips.position.copy(hp);
    hips.updateMatrixWorld(true);
    const twist = this.moving ? 0.1 * (1 - cr) * Math.sin(2 * Math.PI * ph0) : 0;
    const accF = this.acc.dot(fwd), accR = this.acc.dot(right), vF = vel.dot(fwd), vR = vel.dot(right);
    const leanF = THREE.MathUtils.clamp(accF * 0.018 + vF * 0.022, -0.12, 0.2), leanR = THREE.MathUtils.clamp(accR * 0.012 + vR * 0.012, -0.12, 0.12);
    this.lean.x += (leanF - this.lean.x) * Math.min(1, dt * 6); this.lean.y += (leanR - this.lean.y) * Math.min(1, dt * 6);
    rotateWorld(hips, _q.setFromAxisAngle(UP, twist * w));
    rotateWorld(hips, _q.setFromAxisAngle(right, -this.lean.x * w));
    rotateWorld(hips, _q.setFromAxisAngle(fwd, -this.lean.y * w));
    // ---------------- legs: two-bone IK onto the feet, knees forward (slightly out), foot pitch / yaw
    for (let i = 0; i < 2; i++) {
      const L = this.legs[i], F = this.feet[i];
      const q0 = [L.up.quaternion.clone(), L.knee.quaternion.clone(), L.foot.quaternion.clone()];
      const hipJ = L.up.getWorldPosition(new THREE.Vector3());
      const fy = F.yaw; const dir = new THREE.Vector3(-Math.sin(fy), 0, -Math.cos(fy));
      const side = new THREE.Vector3(-dir.z, 0, dir.x);                 // dir × up
      const A0 = F.pos.clone().setY(F.pos.y + L.ankleH);
      let ankle: THREE.Vector3;
      if (F.pitch < 0) { const T = F.pos.clone().addScaledVector(dir, L.toeLen * 0.8); ankle = T.clone().add(A0.clone().sub(T).applyAxisAngle(side, F.pitch)); }
      else { const H = F.pos.clone().addScaledVector(dir, -0.04); ankle = H.clone().add(A0.clone().sub(H).applyAxisAngle(side, F.pitch)); }
      const kneeDir = dir.clone().addScaledVector(side, L.side * -0.18).normalize();
      const knee = solveIK(hipJ, ankle, L.l1, L.l2, kneeDir, new THREE.Vector3());
      aimBone(L.up, L.knee.getWorldPosition(new THREE.Vector3()), knee);
      aimBone(L.knee, L.foot.getWorldPosition(new THREE.Vector3()), ankle);
      if (L.toe) {
        const drop = Math.min(L.ankleH - 0.02, L.toeLen * 0.9);
        const toeVec = dir.clone().multiplyScalar(Math.sqrt(Math.max(1e-4, L.toeLen * L.toeLen - drop * drop))).addScaledVector(UP, -drop).applyAxisAngle(side, F.pitch);
        aimBone(L.foot, L.toe.getWorldPosition(new THREE.Vector3()), L.foot.getWorldPosition(new THREE.Vector3()).add(toeVec));
      }
      if (w < 0.999) { L.up.quaternion.slerpQuaternions(q0[0], L.up.quaternion.clone(), w); L.knee.quaternion.slerpQuaternions(q0[1], L.knee.quaternion.clone(), w); L.foot.quaternion.slerpQuaternions(q0[2], L.foot.quaternion.clone(), w); L.up.updateMatrixWorld(true); }
    }
  }

  private solveLeftHand(w: number) {
    const A = this.anchors, L = A?.L; const obj = this.weapon?.children[0]; if (!A || !L || !obj) return;
    const up = this.bones.get('LeftArm'), fore = this.bones.get('LeftForeArm'), hand = this.bones.get('LeftHand'); if (!up || !fore || !hand) return;
    obj.updateWorldMatrix(true, false); const M = obj.matrixWorld;
    const P = (v: number[]) => new THREE.Vector3(v[0], v[1], v[2]).applyMatrix4(M), D = (v: number[]) => new THREE.Vector3(v[0], v[1], v[2]).transformDirection(M).normalize();
    const fwd = D([0, 0, -1]), upW = D([0, 1, 0]), right = D([1, 0, 0]);
    let palm: THREE.Vector3;
    if (L.type === 'under') palm = P(L.p!).addScaledVector(upW, -0.03);
    else if (L.type === 'vgrip') palm = P(L.p!).addScaledVector(right, -0.03);
    else palm = P(A.R.p).addScaledVector(right, -0.04).addScaledVector(upW, -0.01);
    const wrist = palm.addScaledVector(fwd, -0.05).addScaledVector(right, -0.02);   // hand bone sits behind/outside the palm centre
    const sh = up.getWorldPosition(new THREE.Vector3()), el0 = fore.getWorldPosition(new THREE.Vector3()), h0 = hand.getWorldPosition(new THREE.Vector3());
    const l1 = sh.distanceTo(el0), l2 = el0.distanceTo(h0);
    const target = h0.clone().lerp(wrist, w);
    const rq = this.root.getWorldQuaternion(new THREE.Quaternion());
    const pole = new THREE.Vector3(-1, -1.1, 0.25).applyQuaternion(rq).normalize();
    const elbow = solveIK(sh, target, l1, l2, pole, new THREE.Vector3());
    aimBone(up, fore.getWorldPosition(new THREE.Vector3()), elbow);
    aimBone(fore, hand.getWorldPosition(new THREE.Vector3()), target);
  }

  /** Rotate the spine chain so the barrel points along the view direction (root yaw + aim pitch). */
  private solveAim(chestMode = 0) {
    const chain = ['Spine', 'Spine1', 'Spine2'].map(n => this.bones.get(n)).filter(Boolean) as THREE.Bone[]; if (!chain.length) return;
    const rq = this.root.getWorldQuaternion(new THREE.Quaternion());
    const pitch = (this.aimPitch + this.kick * 0.05) * (1 - chestMode * 0.7);
    const want = new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(1, 0, 0), pitch).applyQuaternion(rq).normalize();
    const fwd = new THREE.Vector3(), chest = new THREE.Vector3();
    const L = this.bones.get('LeftArm'), R = this.bones.get('RightArm');
    for (let it = 0; it < 2; it++) {
      // chest facing from the shoulder line (used while the rifle is busy: reload / plant)
      if (L && R) { chest.copy(R.getWorldPosition(_w)).sub(L.getWorldPosition(new THREE.Vector3())); chest.set(chest.z, 0, -chest.x).normalize(); }
      if (this.weapon && chestMode < 0.999) { this.weapon.updateWorldMatrix(true, false); fwd.setFromMatrixColumn(this.weapon.matrixWorld, 2).negate().normalize(); fwd.lerp(chest, chestMode).normalize(); }
      else fwd.copy(chest);
      const full = new THREE.Quaternion().setFromUnitVectors(fwd, want);
      const ang = 2 * Math.acos(THREE.MathUtils.clamp(full.w, -1, 1)); if (ang < 1e-3) break;
      const lim = Math.min(1, 1.4 / ang);                               // never twist more than ~80° in one go
      for (const b of chain) rotateWorld(b, new THREE.Quaternion().slerp(full, lim / chain.length));
    }
  }
  muzzleWorld(out: THREE.Vector3, muzzle: THREE.Vector3) {
    if (!this.weapon) return out.setFromMatrixPosition(this.root.matrixWorld).setY(out.y + 1.4);
    const obj = this.weapon.children[0] || this.weapon; return out.copy(muzzle).applyMatrix4(obj.matrixWorld);
  }
}
// ---------------------------------------------------------------- first person arms
export type GripKind = 'rifle' | 'pistol' | 'knife' | 'c4' | 'nade';
/** Exact hand placement (world space): palm centre, knuckle direction, palm normal, finger curl, index on the trigger. */
export interface HandSpec { palm: THREE.Vector3; finger: THREE.Vector3; normal: THREE.Vector3; curl: number; trigger?: boolean }
/** The SWAT CT model's sleeve (texture × 0.33 colour factor) and glove textures are close to black, so in first person
 *  they read as flat black shapes. Lift them once (materials are shared by every FP arms instance, not the 3rd-person body):
 *  the fabric and glove detail becomes visible while they stay dark tactical colours. */
function liftFPArmsCT(m: any) {
  if (m.userData.fpLift) return; m.userData.fpLift = true;
  if (/uniform/i.test(m.name)) m.color.setScalar(1.0);          // was 0.33: dark grey fabric with visible folds
  else if (/glove/i.test(m.name)) m.color.setScalar(2.4);       // texture mean ~34/255 → ~70/255
  m.needsUpdate = true;
}
export interface ArmCfg { L: string[]; R: string[]; fingersL: string[][]; fingersR: string[][]; thumbL: string[]; thumbR: string[]; mixamo: boolean; curl: number }
const fingerSet = (side: 'Left' | 'Right') => ['Index', 'Middle', 'Ring', 'Pinky'].map(f => [1, 2, 3].map(i => `${side}Hand${f}${i}`));
export const MIXAMO_ARMS: ArmCfg = {
  L: ['LeftArm', 'LeftForeArm', 'LeftHand'], R: ['RightArm', 'RightForeArm', 'RightHand'],
  fingersL: fingerSet('Left'), fingersR: fingerSet('Right'), thumbL: ['LeftHandThumb1', 'LeftHandThumb2', 'LeftHandThumb3'], thumbR: ['RightHandThumb1', 'RightHandThumb2', 'RightHandThumb3'], mixamo: true, curl: 1,
};

interface Side { palmLen: number; upper: THREE.Bone; fore: THREE.Bone; hand: THREE.Bone; fingers: THREE.Bone[][]; thumb: THREE.Bone[]; l1: number; l2: number; palmLocal: THREE.Vector3; fingerLocal: THREE.Vector3; curl: { b: THREE.Bone; axis: THREE.Vector3 }[][]; thumbCurl: { b: THREE.Bone; axis: THREE.Vector3 }[] }

export class FPArms {
  group = new THREE.Group(); scene: THREE.Object3D; ok = false; curl = 1; debug: any = null;
  shoulder = { L: new THREE.Vector3(-0.2, -0.36, 0.04), R: new THREE.Vector3(0.2, -0.36, 0.04) };
  private sides: Record<'L' | 'R', Side> = {} as any; private bind = new Map<THREE.Bone, THREE.Quaternion>();
  private bindPos = new Map<THREE.Bone, THREE.Vector3>();

  constructor(kind: 'armsCT' | 'armsT') {
    const src = charLib.arms[kind]; if (!src) { this.scene = new THREE.Group(); return; }
    this.scene = SkeletonUtils.clone(src.root); const cfg = src.cfg; this.curl = cfg.curl;
    this.scene.traverse((o: any) => { if (o.isMesh) { o.frustumCulled = false; o.castShadow = false; const ms = Array.isArray(o.material) ? o.material : [o.material]; for (const m of ms) { m.side = THREE.DoubleSide; if (kind === 'armsCT') liftFPArmsCT(m); } } });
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
  solve(handR: THREE.Vector3, handL: THREE.Vector3, leftVisible: boolean, weaponQuat: THREE.Quaternion, grip: GripKind = 'rifle', press = 0, magGrip = 0, spec?: { R?: HandSpec; L?: HandSpec }) {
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
      else { fingerDir = V(0.25, 0.05, 0.97); palmDir = V(0, 1, -0.05); curl = 0.9; }   // CS grip: palm under the handguard, fingers across and up its right side, thumb forward along the left
      const sp = spec?.[s];
      if (sp) { fingerDir = sp.finger.clone(); palmDir = sp.normal.clone(); curl = sp.curl; }
      const ov = (FPArms as any).dbgOverride?.[s]; if (ov) { fingerDir = V(...(ov.f as [number, number, number])); palmDir = V(...(ov.p as [number, number, number])); curl = ov.curl; }
      // reload: the support hand wraps the magazine from its left side (palm toward the mag, knuckles forward-up)
      if (s === 'L' && magGrip > 0) { fingerDir.lerp(V(0.8, 0.45, 0.15), magGrip).normalize(); palmDir.lerp(V(0.1, -0.1, 1), magGrip).normalize(); curl = THREE.MathUtils.lerp(curl, 0.8, magGrip); }
      // the IK drives the wrist: step back from the palm centre along the knuckles and off the palm surface
      let palmC = toWorld(s === 'R' ? handR : handL);
      if (sp) palmC = s === 'L' && magGrip > 0 ? sp.palm.clone().lerp(palmC, magGrip) : sp.palm.clone();
      // C4: keep the right palm beside the keypad so only the fingertips cover it and the display stays readable
      if (grip === 'c4' && s === 'R') palmC.addScaledVector(wr, 0.08).addScaledVector(wf, 0.03).addScaledVector(wu, 0.025);
      if (!sp && s === 'L' && (grip === 'rifle') && magGrip < 0.5) palmC.addScaledVector(wr, -0.012).addScaledVector(wu, -0.014);
      const target = palmC.addScaledVector(fingerDir, -S.palmLen * 0.55).addScaledVector(palmDir, -0.018);
      // pin the shoulder joint (the cut arm meshes are weighted to the arm chain only)
      const shW = this.group.localToWorld(this.shoulder[s].clone()); S.upper.position.copy(S.upper.parent!.worldToLocal(shW)); S.upper.updateMatrixWorld(true);
      const sh = S.upper.getWorldPosition(new THREE.Vector3()); const sgn = s === 'R' ? 1 : -1;
      const camQ = parent.getWorldQuaternion(new THREE.Quaternion());
      const pole = (s === 'R' ? new THREE.Vector3(0.75, -0.8, 0) : new THREE.Vector3(-0.55, -1, 0)).applyQuaternion(camQ).normalize(); void sgn;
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
      const trig = sp?.trigger && magGrip < 0.5;   // index finger rests on the trigger, straighter than the others
      S.curl.forEach((ch, fi) => ch.forEach((c, i) => c.b.quaternion.multiply(_q.setFromAxisAngle(c.axis, angs[i] * k * (grip === 'c4' && s === 'R' && fi === 0 ? 0.2 : trig && fi === 0 ? [0.55, 0.5, 0.35][i] : 1)))));
      S.thumbCurl.forEach((c, i) => c.b.quaternion.multiply(_q.setFromAxisAngle(c.axis, (sp ? [0.55, 0.6, 0.45][i] : [0.35, 0.45, 0.35][i]) * k)));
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
