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
