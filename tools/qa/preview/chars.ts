import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { CHAR_FILES, charLib, SkinnedCharacter, FPArms } from '../src/render/skinned';
const W = 1400, H = 520;
const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); r.setSize(W, H); document.body.appendChild(r.domElement);
r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x8a9aa8);
scene.add(new THREE.HemisphereLight(0xffffff, 0x445566, 1.6)); const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(3, 6, 4); scene.add(sun);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshStandardMaterial({ color: 0x6b6458 })); floor.rotation.x = -Math.PI / 2; scene.add(floor);
const cam = new THREE.PerspectiveCamera(30, W / H, 0.01, 100);
(window as any).boot = async () => {
  const loader = new GLTFLoader(); const g: Record<string, any> = {};
  for (const [k, f] of Object.entries(CHAR_FILES)) { const t = await (await fetch('assets/chars/' + f.split('/').pop())).arrayBuffer(); g[k] = await loader.parseAsync(t, 'assets/chars/tex/' + ((window as any).tier || '1k') + '/'); }
  charLib.build(g); (window as any).lib = charLib; return Object.fromEntries(Object.entries(charLib.templates).map(([k, t]) => [k, Object.keys(t.clips)]));
};
let objs: THREE.Object3D[] = [];
const clear = () => { for (const o of objs) o.removeFromParent(); objs = []; };
/** lineup: ids x states */
(window as any).lineup = (spec: { id: string; state: any; t: number; yaw?: number; weapon?: boolean }[], camSpec: any) => {
  clear(); let x = -(spec.length - 1) * 0.6;
  for (const s of spec) {
    const c = new SkinnedCharacter(s.id); c.root.position.set(x, 0, 0); c.root.rotation.y = s.yaw ?? 0; scene.add(c.root); objs.push(c.root); x += 1.2;
    if (s.weapon !== false) { const gun = new THREE.Group(); const body = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.08, 0.75), new THREE.MeshStandardMaterial({ color: 0x222222 })); body.position.z = -0.25; gun.add(body); const grip = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.12, 0.04), new THREE.MeshStandardMaterial({ color: 0xaa2222 })); grip.position.y = -0.06; gun.add(grip); c.setWeapon(gun); }
    if (s.state.dead) c.die(true);
    const st = { speed: 0, moveX: 0, moveZ: -1, crouch: 0, pitch: 0, onGround: true, dt: 1 / 30, firing: 0, reload: 0, planting: 0, ...s.state };
    if ((s as any).clip) { (c as any).current = (s as any).clip; c.mixer.stopAllAction(); const a = (c as any).actions[(s as any).clip]; a.reset().play(); }
    for (let t = 0; t < s.t; t += 1 / 30) { if ((s as any).clip) { c.mixer.update(1 / 30); c.body.updateMatrixWorld(true); } else c.update(st); }
    if (c.weapon) { c.weapon.updateWorldMatrix(true, false); const f = new THREE.Vector3().setFromMatrixColumn(c.weapon.matrixWorld, 2).negate().normalize(); const want = new THREE.Vector3(0, 0, -1).applyAxisAngle(new THREE.Vector3(1, 0, 0), st.pitch || 0).applyQuaternion(c.root.quaternion); (window as any).aimErr = ((window as any).aimErr || []).concat([+(f.angleTo(want) * 57.3).toFixed(1)]); }
  }
  cam.position.set(camSpec?.x ?? 0, camSpec?.y ?? 1.2, camSpec?.z ?? 9); cam.lookAt(camSpec?.tx ?? 0, camSpec?.ty ?? 0.9, 0);
  r.render(scene, cam); console.log('[aimErr] ' + JSON.stringify((window as any).aimErr)); (window as any).aimErr = []; return r.domElement.toDataURL('image/jpeg', 0.85);
};
(window as any).arms = (kind: 'armsCT' | 'armsT', hr: number[], hl: number[], left = true, look?: number[]) => {
  clear(); const vcam = new THREE.PerspectiveCamera(look ? 22 : 60, W / H, 0.01, 10); const vs = new THREE.Scene(); vs.background = new THREE.Color(0x8a9aa8);
  vs.add(new THREE.HemisphereLight(0xffffff, 0x445566, 1.8)); const d = new THREE.DirectionalLight(0xffffff, 2); d.position.set(1, 2, 1); vs.add(d);
  const sway = new THREE.Group(); vcam.add(sway); vs.add(vcam);
  const a = new FPArms(kind); sway.add(a.group);
  const gun = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.06, 0.7), new THREE.MeshStandardMaterial({ color: 0x555555 })); gun.position.set(hr[0], hr[1] + 0.005, hr[2] - 0.25); sway.add(gun);
  vs.updateMatrixWorld(true);
  a.debug = {}; a.solve(new THREE.Vector3(...hr), new THREE.Vector3(...hl), left, new THREE.Quaternion());
  let rc = vcam; if (look) { rc = new THREE.PerspectiveCamera(24, W / H, 0.01, 10); rc.position.set(look[0], look[1], look[2]); rc.lookAt(new THREE.Vector3(...hl)); vs.add(rc); }
  r.render(vs, rc);
  const S = (a as any).sides; const loc = (o: THREE.Object3D) => sway.worldToLocal(o.getWorldPosition(new THREE.Vector3())).toArray().map(v => +v.toFixed(3));
  const dbg = S.R ? { R: { sh: loc(S.R.upper), el: loc(S.R.fore), hand: loc(S.R.hand), l1: S.R.l1, l2: S.R.l2 }, L: { sh: loc(S.L.upper), el: loc(S.L.fore), hand: loc(S.L.hand) } } : null;
  return { img: r.domElement.toDataURL('image/jpeg', 0.85), ok: a.ok, dbg: { ...dbg, d: a.debug } };
};
(window as any).dbg = SkinnedCharacter.dbg;
(window as any).setOverride = (o: any) => { (FPArms as any).dbgOverride = o; };
(window as any).ready = true;
(window as any).probe = (id: string, clip: string) => {
  const t = charLib.templates[id]; const c = new SkinnedCharacter(id); scene.add(c.root); c.root.updateMatrixWorld(true);
  const hp = (n: string) => { const b = c.bones.get(n)!; return b.getWorldPosition(new THREE.Vector3()).toArray().map(v => +v.toFixed(2)); };
  const rest = { hips: hp('Hips'), head: hp('Head') };
  // check duplicate names
  const names: Record<string, number> = {}; c.body.traverse(o => { names[o.name] = (names[o.name] || 0) + 1; });
  const dups = Object.entries(names).filter(([, n]) => n > 1).map(([k]) => k).slice(0, 8);
  const a = c.mixer.clipAction((t.clips as any)[clip]); c.mixer.stopAllAction(); a.play(); c.mixer.update(0.2); c.root.updateMatrixWorld(true);
  const an = { hips: hp('Hips'), head: hp('Head') };
  const tracks = (t.clips as any)[clip].tracks.slice(0, 3).map((k: any) => k.name);
  const hipsBone = c.bones.get('Hips')!; const isBone = (hipsBone as any).isBone; const parentChain: string[] = []; let o: any = hipsBone; while (o) { parentChain.push(o.name + (o.isBone ? '*' : '')); o = o.parent; }
  scene.remove(c.root); return { rest, an, dups, tracks, isBone, parentChain };
};
(window as any).bones = (kind: string) => {
  const src = (charLib as any).arms[kind].root as THREE.Object3D; src.updateMatrixWorld(true); const out: string[] = [];
  const walk = (o: THREE.Object3D, d: number) => { if ((o as any).isBone) out.push(' '.repeat(d) + o.name + ' ' + o.getWorldPosition(new THREE.Vector3()).toArray().map(v => v.toFixed(2)).join(',')); for (const c of o.children) walk(c, (o as any).isBone ? d + 1 : d); };
  walk(src, 0); return out.join('\n');
};

/** Film strip of a moving character: frames side by side; also reports foot sliding (planted-foot speed). */
(window as any).film = (o: { id: string; speed: number; dir: number; crouch?: number; frames: number; every: number; cam: number[]; jump?: boolean; turn?: number; weapon?: string; fov?: number; w?: number; h?: number }) => {
  clear();
  const c = new SkinnedCharacter(o.id); scene.add(c.root); objs.push(c.root);
  const gun = new THREE.Group(); const body = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.08, 0.75), new THREE.MeshStandardMaterial({ color: 0x222222 })); body.position.z = -0.25; gun.add(body);
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.12, 0.04), new THREE.MeshStandardMaterial({ color: 0xaa2222 })); grip.position.y = -0.06; gun.add(grip); c.setWeapon(gun);
  const dt = 1 / 64; let x = 0, z = 0, vy = 0, y = 0, onGround = true; const fw = o.w || 260, fh = o.h || 420;
  const out = document.createElement('canvas'); out.width = fw * o.frames; out.height = fh; const ctx2 = out.getContext('2d')!;
  r.setSize(fw, fh); const cam2 = new THREE.PerspectiveCamera(o.fov || 30, fw / fh, 0.05, 100);
  const feet = ['LeftFoot', 'RightFoot'].map(n => c.bones.get(n)!); let prev: THREE.Vector3[] | null = null; let slide = 0, slideN = 0;
  let frame = 0; const total = o.frames * o.every + 64;
  for (let i = 0; i < total; i++) {
    const t = i * dt; const ramp = Math.min(1, t / 0.4);
    const sp = o.speed * ramp; const vx = Math.sin(o.dir) * sp, vz = -Math.cos(o.dir) * sp;   // local: dir 0 = forward (-Z)
    if (o.jump && i === 70) { vy = 301.99 * 0.0254; onGround = false; }
    if (!onGround) { vy -= 800 * 0.0254 * dt; y += vy * dt; if (y <= 0) { y = 0; vy = 0; onGround = true; } }
    x += vx * dt; z += vz * dt; c.root.position.set(x, y, z); c.root.rotation.y = (o.turn || 0) * t;
    c.update({ speed: sp, moveX: vx, moveZ: vz, crouch: o.crouch || 0, pitch: 0, onGround, dt, firing: 0, reload: 0, planting: 0 } as any);
    c.root.updateMatrixWorld(true);
    const fp = feet.map(f => f.getWorldPosition(new THREE.Vector3()));
    const st = (c as any).feet as any[]; if (prev && i > 64 && onGround && st && st.length === 2) for (let k = 0; k < 2; k++) { if (st[k].planted && (c as any)._wasPl?.[k]) { slide += Math.hypot(fp[k].x - prev[k].x, fp[k].z - prev[k].z) / dt; slideN++; } }
    (c as any)._wasPl = st ? st.map((f: any) => f.planted) : null;
    prev = fp;
    if (i >= 64 && (i - 64) % o.every === 0 && frame < o.frames) {
      cam2.position.set(x + o.cam[0], o.cam[1], z + o.cam[2]); cam2.lookAt(x, 0.9, z);
      r.render(scene, cam2); ctx2.drawImage(r.domElement, frame * fw, 0); frame++;
    }
  }
  r.setSize(W, H);
  return { img: out.toDataURL('image/jpeg', 0.85), slide: +(slide / Math.max(1, slideN)).toFixed(3), speed: o.speed };
};
(window as any).gaitDebug = (o: { id: string; speed: number; dir: number; n: number; crouch?: number }) => {
  clear(); const c = new SkinnedCharacter(o.id); scene.add(c.root); objs.push(c.root);
  const dt = 1 / 64; let z = 0, x = 0; const rows: any[] = [];
  for (let i = 0; i < o.n; i++) {
    const sp = o.speed * Math.min(1, i * dt / 0.4); const vx = Math.sin(o.dir) * sp, vz = -Math.cos(o.dir) * sp; x += vx * dt; z += vz * dt; c.root.position.set(x, 0, z);
    c.update({ speed: sp, moveX: vx, moveZ: vz, crouch: o.crouch || 0, pitch: 0, onGround: true, dt, firing: 0, reload: 0, planting: 0 } as any);
    const g: any = c as any; const P = (b: any) => b.getWorldPosition(new THREE.Vector3());
    if (i % 4 === 0) rows.push({ i, ph: +g.phase.toFixed(2), f: g.feet.map((f: any, k: number) => ({ pl: f.planted ? 1 : 0, t: +f.t.toFixed(2), dz: +(f.pos.z - z).toFixed(2), dx: +(f.pos.x - x).toFixed(2), y: +f.pos.y.toFixed(2), boneDz: +(P(g.legs[k].foot).z - z).toFixed(2), boneY: +P(g.legs[k].foot).y.toFixed(2) })) });
  }
  const g: any = c as any; return { legs: g.legs.map((L: any) => ({ l1: +L.l1.toFixed(3), l2: +L.l2.toFixed(3), side: L.side, idle: L.idle.toArray().map((v: number) => +v.toFixed(3)), ankleH: +L.ankleH.toFixed(3), toeLen: +L.toeLen.toFixed(3), idleYaw: +L.idleYaw.toFixed(2) })), hipsY: g.hipsRestY, rows };
};
(window as any).perf = (n: number) => {
  clear(); const cs: SkinnedCharacter[] = [];
  for (let i = 0; i < n; i++) { const c = new SkinnedCharacter(i % 2 ? 'swat_t' : 'swat_ct'); c.root.position.set(i, 0, 0); scene.add(c.root); objs.push(c.root); cs.push(c); }
  const dt = 1 / 64; let z = 0; const t0 = performance.now(); const F = 300;
  for (let f = 0; f < F; f++) { z -= 5 * dt; cs.forEach((c, i) => { c.root.position.z = z; c.update({ speed: 5, moveX: Math.sin(f * 0.01 + i) * 2, moveZ: -4.5, crouch: 0, pitch: 0, onGround: true, dt, firing: 0, reload: 0, planting: 0 } as any); }); }
  return +((performance.now() - t0) / F).toFixed(3);
};
/** Third-person check with the real weapon rigs (rest pose like Assets.adoptRig). */
(window as any).loadWeapon = async (id: string, tier = '1k') => {
  const t = await (await fetch(`assets/models/vm_${id}.json`)).arrayBuffer();
  const g: any = await new GLTFLoader().parseAsync(t, `assets/models/tex/${tier}/`);
  const scene: THREE.Object3D = g.scene; const draw = g.animations.find((a: any) => a.name === 'draw');
  if (draw) { const mx = new THREE.AnimationMixer(scene); const act = mx.clipAction(draw); act.play(); mx.setTime(draw.duration - 1e-4); const saved: any[] = []; scene.traverse(o => saved.push([o, o.position.clone(), o.quaternion.clone(), o.scale.clone()])); act.stop(); mx.uncacheRoot(scene); for (const [o, p, q, s] of saved) { o.position.copy(p); o.quaternion.copy(q); o.scale.copy(s); } }
  const W = scene.getObjectByName('W'); if (W) { W.position.set(0, 0, 0); W.rotation.set(0, 0, 0); }
  scene.traverse((o: any) => { if (o.name === 'SHELL') o.visible = false; });
  (window as any).wpn = (window as any).wpn || {}; (window as any).wpn[id] = scene; return true;
};
(window as any).tpLine = (list: { id: string; w: string; state?: any; yaw?: number; t?: number }[], camSpec: any) => {
  clear(); let x = -(list.length - 1) * 0.7;
  for (const s of list) {
    const c = new SkinnedCharacter(s.id); c.root.position.set(x, 0, 0); c.root.rotation.y = s.yaw ?? 0; scene.add(c.root); objs.push(c.root); x += 1.4;
    const tmpl = (window as any).wpn[s.w]; if (tmpl) c.setWeapon(SkeletonUtilsClone(tmpl), 0, 0, 0, s.w);
    const st = { speed: 0, moveX: 0, moveZ: -1, crouch: 0, pitch: 0, onGround: true, dt: 1 / 60, firing: 0, reload: 0, planting: 0, ...(s.state || {}) };
    let z = 0; for (let t = 0; t < (s.t ?? 1); t += 1 / 60) { z += st.moveZ * (st.speed ? 1 : 0) / 60; if (st.speed) c.root.position.z = z; c.update(st); }
  }
  cam.position.set(camSpec?.x ?? 0, camSpec?.y ?? 1.3, camSpec?.z ?? 6); cam.lookAt(camSpec?.tx ?? 0, camSpec?.ty ?? 1.1, camSpec?.tz ?? 0);
  r.render(scene, cam); return r.domElement.toDataURL('image/jpeg', 0.88);
};
import * as SkeletonUtils2 from 'three/examples/jsm/utils/SkeletonUtils.js';
const SkeletonUtilsClone = (o: THREE.Object3D) => SkeletonUtils2.clone(o);
(window as any).wbox = () => objs.map(o => { const b = new THREE.Box3(); let n = 0; o.traverse((m: any) => { if (m.isMesh && !m.isSkinnedMesh) { b.expandByObject(m); n++; } }); return { n, min: b.min.toArray().map(v => +v.toFixed(2)), max: b.max.toArray().map(v => +v.toFixed(2)) }; });
