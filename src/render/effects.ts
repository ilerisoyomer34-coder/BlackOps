// Pooled visual effects: particles (single draw call), tracers, bullet decals,
// smoke volumes, explosions, world muzzle flashes.
import * as THREE from 'three';
import { Surface } from '../data/maps';

const MAXP = 2400;

export class Effects {
  group = new THREE.Group();
  private pPos = new Float32Array(MAXP * 3); private pCol = new Float32Array(MAXP * 4); private pSize = new Float32Array(MAXP);
  private pVel = new Float32Array(MAXP * 3); private pLife = new Float32Array(MAXP); private pMax = new Float32Array(MAXP); private pGrav = new Float32Array(MAXP);
  private pGrow = new Float32Array(MAXP); private pBase = new Float32Array(MAXP * 4); private pDrag = new Float32Array(MAXP); private pNext = 0;
  private points: THREE.Points; private geo: THREE.BufferGeometry;
  private smokeGeo: THREE.BufferGeometry; private smokePts: THREE.Points;
  private sPos: Float32Array; private sCol: Float32Array; private sSize: Float32Array; private smokes: { x: number; y: number; z: number; t0: number; dur: number; seeds: Float32Array }[] = [];
  private tracers: { m: THREE.Mesh; life: number }[] = []; private tracerI = 0;
  private decals: THREE.Mesh[] = []; private decalI = 0;
  private flashes: { s: THREE.Sprite; life: number }[] = [];
  private lights: { l: THREE.PointLight; life: number; max: number }[] = [];
  blood = true;

  constructor(private tex: { soft: THREE.Texture; puff: THREE.Texture; flash: THREE.Texture; hole: THREE.Texture }) {
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pPos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.pCol, 4).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('size', new THREE.BufferAttribute(this.pSize, 1).setUsage(THREE.DynamicDrawUsage));
    const pm = (map: THREE.Texture, blending: THREE.Blending) => new THREE.ShaderMaterial({
      uniforms: { map: { value: map }, scale: { value: 600 } }, transparent: true, depthWrite: false, blending,
      vertexShader: 'attribute float size; attribute vec4 color; varying vec4 vC; uniform float scale; void main(){ vC=color; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_PointSize = size*scale/max(-mv.z,0.1); gl_Position=projectionMatrix*mv; }',
      fragmentShader: 'uniform sampler2D map; varying vec4 vC; void main(){ vec4 t=texture2D(map,gl_PointCoord); gl_FragColor=vec4(vC.rgb*t.rgb, vC.a*t.a); if(gl_FragColor.a<0.004) discard; }',
    });
    this.points = new THREE.Points(this.geo, pm(tex.soft, THREE.NormalBlending)); this.points.frustumCulled = false; this.points.renderOrder = 5; this.group.add(this.points);
    // smoke grenades use their own large-sprite buffer
    const SM = 8 * 60; this.sPos = new Float32Array(SM * 3); this.sCol = new Float32Array(SM * 4); this.sSize = new Float32Array(SM);
    this.smokeGeo = new THREE.BufferGeometry();
    this.smokeGeo.setAttribute('position', new THREE.BufferAttribute(this.sPos, 3).setUsage(THREE.DynamicDrawUsage));
    this.smokeGeo.setAttribute('color', new THREE.BufferAttribute(this.sCol, 4).setUsage(THREE.DynamicDrawUsage));
    this.smokeGeo.setAttribute('size', new THREE.BufferAttribute(this.sSize, 1).setUsage(THREE.DynamicDrawUsage));
    this.smokePts = new THREE.Points(this.smokeGeo, pm(tex.puff, THREE.NormalBlending)); this.smokePts.frustumCulled = false; this.smokePts.renderOrder = 6; this.group.add(this.smokePts);
    // tracers
    const tg = new THREE.CylinderGeometry(0.008, 0.008, 1, 4, 1, true); tg.translate(0, 0.5, 0); tg.rotateX(-Math.PI / 2);
    const tm = new THREE.MeshBasicMaterial({ color: 0xffe2a0, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
    for (let i = 0; i < 40; i++) { const m = new THREE.Mesh(tg, tm.clone()); m.visible = false; this.group.add(m); this.tracers.push({ m, life: 0 }); }
    // decals
    const dg = new THREE.PlaneGeometry(0.09, 0.09);
    const dm = new THREE.MeshBasicMaterial({ map: tex.hole, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
    for (let i = 0; i < 160; i++) { const m = new THREE.Mesh(dg, dm); m.visible = false; this.group.add(m); this.decals.push(m); }
    for (let i = 0; i < 12; i++) { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex.flash, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); s.visible = false; this.group.add(s); this.flashes.push({ s, life: 0 }); }
    for (let i = 0; i < 4; i++) { const l = new THREE.PointLight(0xffb060, 0, 9, 2); this.group.add(l); this.lights.push({ l, life: 0, max: 0.06 }); }
  }

  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, r: number, g: number, b: number, a: number, grav = 9.8, grow = 0, drag = 0.5) {
    const i = this.pNext; this.pNext = (this.pNext + 1) % MAXP;
    this.pPos.set([x, y, z], i * 3); this.pVel.set([vx, vy, vz], i * 3); this.pLife[i] = life; this.pMax[i] = life; this.pSize[i] = size; this.pGrav[i] = grav; this.pGrow[i] = grow; this.pDrag[i] = drag;
    this.pBase.set([r, g, b, a], i * 4); this.pCol.set([r, g, b, a], i * 4);
  }

  impact(p: THREE.Vector3, n: THREE.Vector3, surf: Surface, decal = true) {
    const dust: Record<string, number[]> = { sand: [0.78, 0.68, 0.52], dirt: [0.5, 0.4, 0.3], grass: [0.45, 0.42, 0.3], stone: [0.7, 0.66, 0.6], concrete: [0.72, 0.72, 0.7], tile: [0.75, 0.62, 0.5], wood: [0.55, 0.42, 0.3], metal: [1, 0.8, 0.4], water: [0.8, 0.9, 1], asphalt: [0.4, 0.4, 0.4], carpet: [0.5, 0.5, 0.55], cobble: [0.6, 0.58, 0.55], snow: [0.95, 0.97, 1] };
    const c = dust[surf] || dust.stone;
    for (let i = 0; i < 7; i++) {
      const s = 1.2 + Math.random() * 2;
      this.emit(p.x, p.y, p.z, n.x * s + (Math.random() - 0.5) * 1.2, n.y * s + Math.random() * 1.2, n.z * s + (Math.random() - 0.5) * 1.2, 0.5 + Math.random() * 0.5, 0.06 + Math.random() * 0.06, c[0], c[1], c[2], 0.55, 2.5, 0.25, 2);
    }
    if (surf === 'metal') for (let i = 0; i < 6; i++) { const s = 3 + Math.random() * 4; this.emit(p.x, p.y, p.z, n.x * s + (Math.random() - 0.5) * 3, n.y * s + Math.random() * 2, n.z * s + (Math.random() - 0.5) * 3, 0.25, 0.018, 1.4, 1.0, 0.5, 1, 9.8, 0, 0.2); }
    if (surf === 'wood') for (let i = 0; i < 3; i++) this.emit(p.x, p.y, p.z, n.x * 2 + (Math.random() - 0.5) * 2, 1 + Math.random() * 2, n.z * 2 + (Math.random() - 0.5) * 2, 0.8, 0.025, 0.5, 0.36, 0.22, 1, 9.8, 0, 0.1);
    if (decal && surf !== 'water') {
      const d = this.decals[this.decalI]; this.decalI = (this.decalI + 1) % this.decals.length;
      d.visible = true; d.position.copy(p).addScaledVector(n, 0.005); d.lookAt(p.x + n.x, p.y + n.y, p.z + n.z); d.rotateZ(Math.random() * 6.28); d.scale.setScalar(0.7 + Math.random() * 0.5);
    }
  }
  hitPuff(p: THREE.Vector3, dir: THREE.Vector3, head: boolean) {
    const c = this.blood ? [0.55, 0.06, 0.05] : [0.75, 0.75, 0.72];
    for (let i = 0; i < (head ? 10 : 6); i++) this.emit(p.x, p.y, p.z, dir.x * 1.5 + (Math.random() - 0.5) * 1.5, 0.5 + Math.random() * 1.2, dir.z * 1.5 + (Math.random() - 0.5) * 1.5, 0.35 + Math.random() * 0.3, 0.07 + Math.random() * 0.05, c[0], c[1], c[2], 0.7, 3, 0.3, 2);
  }
  tracer(from: THREE.Vector3, to: THREE.Vector3) {
    const t = this.tracers[this.tracerI]; this.tracerI = (this.tracerI + 1) % this.tracers.length;
    const L = from.distanceTo(to); if (L < 1) return;
    t.m.visible = true; t.m.position.copy(from); t.m.lookAt(to); t.m.scale.set(1, 1, Math.min(L, 6)); t.life = 0.06;
    (t.m.userData as any).from = from.clone(); (t.m.userData as any).dir = to.clone().sub(from).normalize(); (t.m.userData as any).L = L; (t.m.userData as any).d = 0;
  }
  muzzle(p: THREE.Vector3, size = 0.35) {
    const f = this.flashes.find(f => f.life <= 0) || this.flashes[0]; f.s.visible = true; f.s.position.copy(p); f.s.scale.setScalar(size); f.life = 0.05; f.s.material.rotation = Math.random() * 6;
    this.light(p, 2.5, 0.05, 0xffb060, 8);
  }
  light(p: THREE.Vector3, intensity: number, life: number, color = 0xffb060, dist = 9) {
    const L = this.lights.reduce((a, b) => a.life < b.life ? a : b); L.l.position.copy(p); L.l.color.setHex(color); L.l.intensity = intensity; L.l.distance = dist; L.life = life; L.max = life;
  }
  explosion(p: THREE.Vector3, big = false) {
    const k = big ? 3 : 1;
    for (let i = 0; i < 40 * k; i++) { const a = Math.random() * 6.28, e = Math.random() * 1.4, s = (3 + Math.random() * 6) * (big ? 1.6 : 1); this.emit(p.x, p.y + 0.2, p.z, Math.cos(a) * Math.cos(e) * s, Math.sin(e) * s, Math.sin(a) * Math.cos(e) * s, 0.4 + Math.random() * 0.4, 0.3 * k, 1.5, 0.9, 0.4, 1, 2, 1.5, 3); }
    for (let i = 0; i < 26 * k; i++) { const a = Math.random() * 6.28, s = 1 + Math.random() * 3; this.emit(p.x, p.y + 0.3, p.z, Math.cos(a) * s, 1 + Math.random() * 2.5, Math.sin(a) * s, 1.8 + Math.random() * 1.5, 0.6 * k, 0.35, 0.32, 0.3, 0.6, -0.5, 1.4, 1.2); }
    for (let i = 0; i < 30; i++) { const a = Math.random() * 6.28, s = 6 + Math.random() * 8; this.emit(p.x, p.y + 0.2, p.z, Math.cos(a) * s, 3 + Math.random() * 5, Math.sin(a) * s, 0.8, 0.03, 1.5, 1.1, 0.6, 1, 9.8, 0, 0.3); }
    this.light(p, big ? 60 : 18, 0.25, 0xffa040, big ? 40 : 14);
  }
  flashbang(p: THREE.Vector3) { for (let i = 0; i < 18; i++) this.emit(p.x, p.y, p.z, (Math.random() - 0.5) * 3, Math.random() * 2, (Math.random() - 0.5) * 3, 0.3, 0.4, 2, 2, 2, 1, 0, 2, 2); this.light(p, 60, 0.18, 0xffffff, 25); }
  smoke(p: THREE.Vector3, dur: number, now: number) {
    const seeds = new Float32Array(60 * 4); for (let i = 0; i < 60; i++) { const u = Math.random() * 2 - 1, a = Math.random() * 6.28, r = Math.cbrt(Math.random()); seeds.set([Math.sqrt(1 - u * u) * Math.cos(a) * r, Math.abs(u) * r * 0.8 + 0.15, Math.sqrt(1 - u * u) * Math.sin(a) * r, Math.random()], i * 4); }
    if (this.smokes.length >= 8) this.smokes.shift();
    this.smokes.push({ x: p.x, y: p.y, z: p.z, t0: now, dur, seeds });
  }
  sparksBomb(p: THREE.Vector3) { this.emit(p.x, p.y + 0.15, p.z, 0, 0.2, 0, 0.15, 0.06, 2, 0.2, 0.1, 1, 0, 0, 1); }

  update(dt: number, now: number) {
    for (let i = 0; i < MAXP; i++) {
      if (this.pLife[i] <= 0) { this.pCol[i * 4 + 3] = 0; continue; }
      this.pLife[i] -= dt; const t = 1 - this.pLife[i] / this.pMax[i];
      const d = Math.exp(-this.pDrag[i] * dt);
      this.pVel[i * 3] *= d; this.pVel[i * 3 + 2] *= d; this.pVel[i * 3 + 1] = this.pVel[i * 3 + 1] * d - this.pGrav[i] * dt;
      this.pPos[i * 3] += this.pVel[i * 3] * dt; this.pPos[i * 3 + 1] += this.pVel[i * 3 + 1] * dt; this.pPos[i * 3 + 2] += this.pVel[i * 3 + 2] * dt;
      if (this.pPos[i * 3 + 1] < 0.01) { this.pPos[i * 3 + 1] = 0.01; this.pVel[i * 3 + 1] *= -0.3; }
      this.pSize[i] += this.pGrow[i] * dt; this.pCol[i * 4 + 3] = this.pBase[i * 4 + 3] * (1 - t) * (1 - t * 0.2);
      this.pCol[i * 4] = this.pBase[i * 4]; this.pCol[i * 4 + 1] = this.pBase[i * 4 + 1]; this.pCol[i * 4 + 2] = this.pBase[i * 4 + 2];
    }
    (this.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true; (this.geo.attributes.color as THREE.BufferAttribute).needsUpdate = true; (this.geo.attributes.size as THREE.BufferAttribute).needsUpdate = true;
    // smokes
    this.sCol.fill(0); let k = 0;
    for (const s of this.smokes) {
      const age = now - s.t0; if (age > s.dur + 3) continue;
      const grow = Math.min(1, age / 1.8); const fade = age > s.dur ? Math.max(0, 1 - (age - s.dur) / 3) : 1;
      for (let i = 0; i < 60; i++) {
        const sx = s.seeds[i * 4], sy = s.seeds[i * 4 + 1], sz = s.seeds[i * 4 + 2], ph = s.seeds[i * 4 + 3];
        const R = 3.3 * (0.35 + 0.65 * grow); const wob = Math.sin(now * 0.4 + ph * 20) * 0.15;
        this.sPos.set([s.x + sx * R + wob, s.y + sy * R * 1.1, s.z + sz * R - wob], k * 3);
        const shade = 0.72 + ph * 0.18; this.sCol.set([shade, shade, shade * 1.02, 0.72 * fade], k * 4); this.sSize[k] = 2.6 + ph * 1.6; k++;
      }
    }
    (this.smokeGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true; (this.smokeGeo.attributes.color as THREE.BufferAttribute).needsUpdate = true; (this.smokeGeo.attributes.size as THREE.BufferAttribute).needsUpdate = true;
    for (const t of this.tracers) {
      if (t.life <= 0) { t.m.visible = false; continue; }
      t.life -= dt; const u = t.m.userData as any; u.d += dt * 450; if (u.d > u.L) { t.m.visible = false; t.life = 0; continue; }
      t.m.position.copy(u.from).addScaledVector(u.dir, u.d); t.m.scale.z = Math.min(6, u.L - u.d);
    }
    for (const f of this.flashes) { if (f.life > 0) { f.life -= dt; if (f.life <= 0) f.s.visible = false; } }
    for (const L of this.lights) { if (L.life > 0) { L.life -= dt; L.l.intensity *= Math.max(0, L.life / L.max); if (L.life <= 0) L.l.intensity = 0; } }
  }

  setScale(h: number) { (this.points.material as THREE.ShaderMaterial).uniforms.scale.value = h * 0.5; (this.smokePts.material as THREE.ShaderMaterial).uniforms.scale.value = h * 0.5; }
  clearRound() { this.smokes.length = 0; for (const d of this.decals) d.visible = false; this.pLife.fill(0); }
}
