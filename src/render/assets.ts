// Asset loading + normalisation of the supplied GLB weapons into a common frame:
// muzzle → -Z, up → +Y, metres, right-hand grip at origin.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { WEAPONS, WeaponDef } from '../data/weapons';
import { CHAR_FILES, charLib } from './skinned';

// Animated rigs exported from Blender (see /blender/make_vm.py): already normalised.
export const MODEL_FILES: Record<string, string> = {
  ak47: 'assets/models/vm_ak47.json', m4a4: 'assets/models/vm_m4a4.json', awp: 'assets/models/vm_awp.json', usps: 'assets/models/vm_usps.json',
  ssg08: 'assets/models/vm_ssg08.json', mp9: 'assets/models/vm_mp9.json', karambit: 'assets/models/vm_karambit.json', bomb: 'assets/models/vm_c4.json',
};
/** Sketchfab weapon pack (tools/blender/make_vm2.py): one self-contained file per texture tier, assets/models/<tier>/vm_<id>.json. */
/** Every asset URL carries the asset hash, so a new build never meets an older copy in a browser cache. */
const ASSET_V = typeof __ASSET_V__ === 'string' ? __ASSET_V__ : '';
export const ver = (u: string) => (!ASSET_V || /^(data|blob):/.test(u) || !u.includes('assets/')) ? u : u + (u.includes('?') ? '&' : '?') + 'v=' + ASSET_V;
export const TIERED_WEAPONS = ['glock', 'p250', 'fiveseven', 'tec9', 'deagle', 'mac10', 'mp7', 'ump45', 'p90', 'galil', 'famas', 'm4a1s', 'aug', 'nova', 'xm1014', 'm249', 'he', 'flash', 'smoke'];
for (const id of TIERED_WEAPONS) MODEL_FILES[id] = `assets/models/2k/vm_${id}.json`;
const RIG_OF: Record<string, string> = { ak47: 'ak47', m4a4: 'm4a4', awp: 'awp', usps: 'usps', ssg08: 'ssg08', mp9: 'mp9', karambit: 'knife', bomb: 'c4' };
for (const id of TIERED_WEAPONS) RIG_OF[id] = id;

// rotation (Y) that brings each model's muzzle to -Z, plus material tweaks
const FIX: Record<string, { rotY: number; rotX?: number; rotZ?: number; rough?: number; metal?: number; noEmissive?: boolean; hide?: string[] }> = {
  ak47: { rotY: -Math.PI / 2, rough: 0.55 },
  m4a4: { rotY: Math.PI, rough: 0.6 },
  awp: { rotY: Math.PI, rough: 0.45, metal: 0.1 },
  usps: { rotY: Math.PI, rough: 0.45 },
  ssg08: { rotY: Math.PI, rough: 0.55 },
  mp9: { rotY: Math.PI, noEmissive: true, rough: 0.5, metal: 0.5 },
  karambit: { rotY: 0, rough: 0.28 },
  bomb: { rotY: 0, hide: ['Material.009'] },
};

export interface ModelInfo { template: THREE.Object3D; length: number; height: number; muzzle: THREE.Vector3; bounds: THREE.Box3 }

export class Assets {
  models: Record<string, ModelInfo> = {};
  raw: Record<string, THREE.Object3D> = {};
  thumbs: Record<string, string> = {};
  vmRigs: Record<string, { scene: THREE.Object3D; clips: THREE.AnimationClip[] }> = {};
  env!: THREE.Texture;
  bombClip: THREE.AnimationClip | null = null;
  credits: { id: string; kind: 'weapon' | 'char'; title: string; author: string; license: string; source: string }[] = [];

  texTier: '4k' | '2k' | '1k' = '2k';
  async load(renderer: THREE.WebGLRenderer, onProgress: (f: number, label: string) => void) {
    const pm = new THREE.PMREMGenerator(renderer);
    this.env = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose();
    const manager = new THREE.LoadingManager(); manager.setURLModifier(ver);
    const loader = new GLTFLoader(manager);
    const files: Record<string, string> = { ...MODEL_FILES }; for (const [k, v] of Object.entries(CHAR_FILES)) files['char:' + k] = v;
    for (const id of TIERED_WEAPONS) files[id] = `assets/models/${this.texTier}/vm_${id}.json`;
    const ids = Object.keys(files); const total: Record<string, number> = {}; const got: Record<string, number> = {};
    const charGltf: Record<string, any> = {};
    const report = () => { let a = 0, b = 0; for (const k of ids) { a += got[k] || 0; b += total[k] || 400000; } onProgress(Math.min(1, a / b), `${(a / 1048576).toFixed(1)} / ${(b / 1048576).toFixed(1)} MB`); };
    await Promise.all(ids.map(async id => {
      try {
        const res = await fetch(ver(files[id]));
        if (!res.ok) throw new Error(res.status + '');
        total[id] = +(res.headers.get('content-length') || 0) || 500000;
        const reader = res.body!.getReader(); const chunks: Uint8Array[] = []; got[id] = 0;
        for (;;) { const { done, value } = await reader.read(); if (done) break; chunks.push(value); got[id] += value.length; report(); }
        const buf = new Uint8Array(got[id]); let o = 0; for (const c of chunks) { buf.set(c, o); o += c.length; }
        const isChar = id.startsWith('char:');
        // the first eight weapons keep separate texture files: 4k = originals, 2k / 1k = downscaled copies (tools/tier_old.py)
        const texBase = isChar ? `assets/chars/tex/${this.texTier}/` : (this.texTier === '4k' || TIERED_WEAPONS.includes(id)) ? 'assets/models/' : `assets/models/${this.texTier}/`;
        const gltf: any = await loader.parseAsync(buf.buffer, texBase);
        const ex = gltf.parser.json.asset?.extras || {};
        const credit = (kind: 'weapon' | 'char') => { if (ex.author && !this.credits.some(c => c.source && c.source === ex.source)) this.credits.push({ id, kind, title: ex.title || id, author: ex.author, license: ex.license || '-', source: ex.source || '' }); };
        if (isChar) { credit('char'); charGltf[id.slice(5)] = gltf; return; }
        credit('weapon');
        this.raw[id] = gltf.scene;
        this.adoptRig(id, gltf);
      } catch (e) {
        console.warn('model failed', id, e); // game still runs with placeholders
      }
    }));
    try { charLib.build(charGltf); } catch (e) { console.warn('character library failed', e); }
    this.buildPlaceholders();
  }

  /** Blender rigs: fix materials, register clips and use the rest pose as the world model. */
  private adoptRig(id: string, gltf: any) {
    const fix = FIX[id] || { rotY: 0 }; const scene: THREE.Object3D = gltf.scene;
    scene.traverse((o: any) => {
      if (!o.isMesh) return; o.castShadow = true; o.receiveShadow = false;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (fix.rough !== undefined) m.roughness = fix.rough; if (fix.metal !== undefined) m.metalness = fix.metal;
        if (fix.noEmissive) { m.emissive?.setRGB(0, 0, 0); m.emissiveMap = null; }
        if (m.name === 'blinker') { m.emissive = new THREE.Color(1, 0.05, 0); m.emissiveIntensity = 0.3; o.userData.blinker = true; }
        m.side = THREE.FrontSide; m.needsUpdate = true;
      }
    });
    // Exported node transforms reflect the NLA stack at frame 0; every clip ends in the rest pose,
    // so evaluate the end of 'draw' to bake the rest pose into the template.
    const draw = gltf.animations.find((a: THREE.AnimationClip) => a.name === 'draw');
    if (draw) {
      const mx = new THREE.AnimationMixer(scene); const act = mx.clipAction(draw); act.play(); mx.setTime(draw.duration - 1e-4);
      const saved: [THREE.Object3D, THREE.Vector3, THREE.Quaternion, THREE.Vector3][] = [];
      scene.traverse(o => saved.push([o, o.position.clone(), o.quaternion.clone(), o.scale.clone()]));
      act.stop(); mx.uncacheRoot(scene);   // stopping restores the exported state…
      for (const [o, p, q, sc] of saved) { o.position.copy(p); o.quaternion.copy(q); o.scale.copy(sc); } // …so re-apply the rest pose
    }
    const W = scene.getObjectByName('W'); if (W) { W.position.set(0, 0, 0); W.rotation.set(0, 0, 0); W.scale.set(1, 1, 1); }
    scene.updateMatrixWorld(true);
    const b = new THREE.Box3(); scene.traverse((o: any) => { if (o.isMesh) b.expandByObject(o); });
    const mz = scene.getObjectByName('MUZZLE'); const muzzle = mz ? mz.getWorldPosition(new THREE.Vector3()) : new THREE.Vector3(0, 0, b.min.z);
    this.models[id] = { template: scene, length: b.max.z - b.min.z, height: b.max.y - b.min.y, muzzle, bounds: b };
    this.vmRigs[RIG_OF[id]] = { scene, clips: gltf.animations };
  }

  private normalise(id: string, gltf: any) {
    const fix = FIX[id] || { rotY: 0 };
    const scene: THREE.Object3D = gltf.scene;
    if (id === 'usps') { // its root carries a skewed pose; replace with the standard Z-up → Y-up matrix
      const root = scene.getObjectByName('Sketchfab_model');
      if (root) { root.matrix.set(1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1); root.matrix.decompose(root.position, root.quaternion, root.scale); }
    }
    if (id === 'bomb' && gltf.animations[0]) { const mixer = new THREE.AnimationMixer(scene); mixer.clipAction(gltf.animations[0]).play(); mixer.setTime(0); }
    scene.traverse((o: any) => {
      if (!o.isMesh) return;
      o.castShadow = true; o.receiveShadow = false;
      const mats = Array.isArray(o.material) ? o.material : [o.material];
      for (const m of mats) {
        if (fix.hide && fix.hide.includes(m.name)) o.visible = false;
        if (fix.rough !== undefined) m.roughness = fix.rough;
        if (fix.metal !== undefined) m.metalness = fix.metal;
        if (fix.noEmissive) { m.emissive?.setRGB(0, 0, 0); m.emissiveMap = null; }
        m.envMapIntensity = 1.0; m.side = THREE.FrontSide;
        if (m.name === 'blinker') { m.emissive = new THREE.Color(1, 0.05, 0); m.emissiveIntensity = 2; o.userData.blinker = true; }
        m.needsUpdate = true;
      }
    });
    const holder = new THREE.Group(); const inner = new THREE.Group(); inner.add(scene); holder.add(inner);
    inner.rotation.set(fix.rotX || 0, fix.rotY, fix.rotZ || 0); holder.updateMatrixWorld(true);
    const box = new THREE.Box3(); scene.traverse((o: any) => { if (o.isMesh && o.visible) box.expandByObject(o); });
    const size = box.getSize(new THREE.Vector3());
    const def = Object.values(WEAPONS).find(w => w.model === id);
    const length = def ? def.length : 0.3; const s = length / size.z; inner.scale.setScalar(s);
    holder.updateMatrixWorld(true);
    const b2 = new THREE.Box3(); scene.traverse((o: any) => { if (o.isMesh && o.visible) b2.expandByObject(o); });
    const grip = def ? def.grip : [0.5, 0.5];
    const gx = (b2.min.x + b2.max.x) / 2, gz = b2.min.z + grip[0] * (b2.max.z - b2.min.z), gy = b2.min.y + grip[1] * (b2.max.y - b2.min.y);
    inner.position.set(-gx, -gy, -gz);
    holder.updateMatrixWorld(true);
    const b3 = new THREE.Box3(); scene.traverse((o: any) => { if (o.isMesh && o.visible) b3.expandByObject(o); });
    const muzzle = new THREE.Vector3(0, (b3.min.y + b3.max.y) / 2 + (b3.max.y - b3.min.y) * 0.18, b3.min.z);
    this.models[id] = { template: holder, length: b3.max.z - b3.min.z, height: b3.max.y - b3.min.y, muzzle, bounds: b3 };
  }

  /** Procedural stand-ins for items without a supplied model (marked as temporary in the manifest). */
  private buildPlaceholders() {
    const std = (c: number, r = 0.5, m = 0.3) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
    const box = (w: number, h: number, d: number, mat: THREE.Material, x = 0, y = 0, z = 0, rx = 0) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.rotation.x = rx; m.castShadow = true; return m; };
    // Glock-18 placeholder (polymer frame, steel slide)
    const g = new THREE.Group(); const slide = std(0x2a2c30, 0.35, 0.8), frame = std(0x16171a, 0.7, 0.1);
    g.add(box(0.03, 0.032, 0.19, slide, 0, 0.032, -0.06));
    g.add(box(0.028, 0.022, 0.17, frame, 0, 0.006, -0.055));
    g.add(box(0.027, 0.11, 0.045, frame, 0, -0.045, 0.012, -0.28));
    g.add(box(0.008, 0.03, 0.04, frame, 0, -0.012, -0.03));
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.02, 10), std(0x0a0a0a)); barrel.rotation.x = Math.PI / 2; barrel.position.set(0, 0.034, -0.158); g.add(barrel);
    this.models.glock = { template: g, length: 0.19, height: 0.14, muzzle: new THREE.Vector3(0, 0.034, -0.16), bounds: new THREE.Box3(new THREE.Vector3(-0.02, -0.1, -0.16), new THREE.Vector3(0.02, 0.05, 0.04)) };
    // Grenades
    const nade = (body: THREE.Material, kind: string) => {
      const n = new THREE.Group();
      if (kind === 'he') { const s = new THREE.Mesh(new THREE.SphereGeometry(0.034, 16, 12), body); s.scale.set(1, 1.15, 1); n.add(s); }
      else { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, kind === 'smoke' ? 0.12 : 0.1, 16), body); n.add(c); }
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.03, 10), std(0x777b80, 0.4, 0.9)); top.position.y = kind === 'smoke' ? 0.07 : 0.055; n.add(top);
      const lever = box(0.008, 0.07, 0.012, std(0x8a8d90, 0.4, 0.9), 0.03, 0.03, 0); lever.rotation.z = 0.15; n.add(lever);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.014, 0.0025, 6, 16), std(0xaaaaaa, 0.3, 1)); ring.position.set(-0.015, 0.075, 0); n.add(ring);
      n.traverse((o: any) => { if (o.isMesh) o.castShadow = true; });
      return n;
    };
    this.models.he = { template: nade(std(0x4b5a32, 0.6, 0.2), 'he'), length: 0.11, height: 0.1, muzzle: new THREE.Vector3(), bounds: new THREE.Box3() };
    this.models.flash = { template: nade(std(0x8c9096, 0.4, 0.6), 'flash'), length: 0.11, height: 0.1, muzzle: new THREE.Vector3(), bounds: new THREE.Box3() };
    this.models.smoke = { template: nade(std(0x5d6a62, 0.5, 0.4), 'smoke'), length: 0.12, height: 0.12, muzzle: new THREE.Vector3(), bounds: new THREE.Box3() };
  }

  /** Live LCD on the C4 display (canvas texture laid onto the screen area found by raycast). */
  attachLCD(obj: THREE.Object3D) {
    obj.updateMatrixWorld(true);
    const meshes: THREE.Object3D[] = []; obj.traverse((o: any) => { if (o.isMesh) meshes.push(o); });
    const inv = new THREE.Matrix4().copy(obj.matrixWorld).invert();
    const local = new THREE.Vector3(0.009, 0.5, -0.069); const from = local.clone().applyMatrix4(obj.matrixWorld);
    const rc = new THREE.Raycaster(from, new THREE.Vector3(0, -1, 0).transformDirection(obj.matrixWorld), 0, 2);
    const hit = rc.intersectObjects(meshes, true)[0]; const y = hit ? hit.point.clone().applyMatrix4(inv).y : 0.035;
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64; const g = cv.getContext('2d')!;
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.092, 0.022), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4 }));
    m.rotation.x = -Math.PI / 2; m.position.set(0.009, y + 0.0015, -0.069); obj.add(m);
    const set = (text: string, on = true) => {
      g.fillStyle = on ? '#c8d84a' : '#56602a'; g.fillRect(0, 0, 256, 64);
      g.fillStyle = '#11160a'; g.font = '900 58px "Courier New", monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(text, 128, 38); tex.needsUpdate = true;
    };
    set('-------'); return { set };
  }

  modelFor(def: WeaponDef): ModelInfo | null {
    const key = def.model || def.id; return this.models[key] || this.models[def.id] || null;
  }
  instance(def: WeaponDef): THREE.Object3D {
    const info = this.modelFor(def);
    if (!info) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.06, def.length), new THREE.MeshStandardMaterial({ color: 0x333333 })); return m; }
    return SkeletonUtils.clone(info.template);
  }

  /** Small preview images for menus (buy menu / inventory). */
  /** Buy-menu and inventory pictures: made once at build time (tools/thumbs.mjs → assets/thumbs/<id>.webp), so phones
   *  do not open a second WebGL context holding a copy of every weapon texture. */
  useStaticThumbs() {
    for (const def of Object.values(WEAPONS)) if (this.modelFor(def)) this.thumbs[def.id] = ver(`assets/thumbs/${def.id}.webp`);
  }

  makeThumbs() {
    const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    r.setSize(320, 140); r.outputColorSpace = THREE.SRGBColorSpace; r.toneMapping = THREE.ACESFilmicToneMapping;
    const scene = new THREE.Scene(); scene.environment = this.env;
    scene.add(new THREE.HemisphereLight(0xffffff, 0x444444, 1.2)); const dl = new THREE.DirectionalLight(0xffffff, 2); dl.position.set(1, 2, 3); scene.add(dl);
    const cam = new THREE.OrthographicCamera(-1, 1, 0.44, -0.44, 0.01, 20);
    for (const def of Object.values(WEAPONS)) {
      const info = this.modelFor(def); if (!info) continue;
      const o = this.instance(def); const holder = new THREE.Group(); holder.add(o); scene.add(holder);
      holder.rotation.y = def.id === 'c4' ? 0.6 : -Math.PI / 2; holder.rotation.x = def.id === 'c4' ? 0.7 : 0;
      holder.updateMatrixWorld(true);
      const b = new THREE.Box3().setFromObject(holder); const c = b.getCenter(new THREE.Vector3()); const s = b.getSize(new THREE.Vector3());
      holder.position.sub(c); const k = Math.max(s.x / 1.8, s.y / 0.8, 0.0001);
      cam.left = -k; cam.right = k; cam.top = k * 0.44; cam.bottom = -k * 0.44; cam.position.set(0, 0, 5); cam.lookAt(0, 0, 0); cam.updateProjectionMatrix();
      r.render(scene, cam); this.thumbs[def.id] = r.domElement.toDataURL('image/png');
      scene.remove(holder);
    }
    r.dispose(); r.forceContextLoss();
  }
}
