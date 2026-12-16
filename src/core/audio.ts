// Procedural audio: every sound is synthesised at load (no audio files), played
// through HRTF panners for 3D positioning. Mixer groups: master, sfx, ui, ambience.
import * as THREE from 'three';

const SR = 44100;
type Buf = Float32Array;

function noise(n: number) { const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = Math.random() * 2 - 1; return a; }
function lp(a: Buf, fc: number) { const k = 1 - Math.exp(-2 * Math.PI * fc / SR); let y = 0; for (let i = 0; i < a.length; i++) { y += k * (a[i] - y); a[i] = y; } return a; }
function hp(a: Buf, fc: number) { const k = Math.exp(-2 * Math.PI * fc / SR); let y = 0, x0 = 0; for (let i = 0; i < a.length; i++) { const x = a[i]; y = k * (y + x - x0); x0 = x; a[i] = y; } return a; }
function bp(a: Buf, f: number, q: number) { // RBJ biquad band-pass
  const w = 2 * Math.PI * f / SR, al = Math.sin(w) / (2 * q), cs = Math.cos(w);
  const b0 = al, b2 = -al, a0 = 1 + al, a1 = -2 * cs, a2 = 1 - al; let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < a.length; i++) { const x = a[i]; const y = (b0 * x + b2 * x2 - a1 * y1 - a2 * y2) / a0; x2 = x1; x1 = x; y2 = y1; y1 = y; a[i] = y; } return a;
}
function env(a: Buf, att: number, dec: number, start = 0) { const s0 = Math.floor(start * SR); for (let i = 0; i < a.length; i++) { const t = (i - s0) / SR; a[i] *= t < 0 ? 0 : t < att ? t / att : Math.exp(-(t - att) / dec); } return a; }
function sine(n: number, f0: number, f1: number, dec: number, start = 0) { const a = new Float32Array(n); let ph = 0; const s0 = Math.floor(start * SR); for (let i = s0; i < n; i++) { const t = (i - s0) / SR; const f = f1 + (f0 - f1) * Math.exp(-t * 18); ph += 2 * Math.PI * f / SR; a[i] = Math.sin(ph) * Math.exp(-t / dec); } return a; }
function addTo(dst: Buf, src: Buf, g = 1, off = 0) { const o = Math.floor(off * SR); for (let i = 0; i < src.length && i + o < dst.length; i++) dst[i + o] += src[i] * g; return dst; }
function norm(a: Buf, peak = 0.9) { let m = 0; for (const v of a) m = Math.max(m, Math.abs(v)); if (m > 0) for (let i = 0; i < a.length; i++) a[i] *= peak / m; return a; }
function reverb(a: Buf, mix: number, size = 1) { const d = [1557, 1617, 1491, 1422].map(v => Math.floor(v * size)); const out = new Float32Array(a.length); for (const dl of d) { const buf = new Float32Array(dl); let p = 0; for (let i = 0; i < a.length; i++) { const y = buf[p]; buf[p] = a[i] + y * 0.78; p = (p + 1) % dl; out[i] += y * 0.25; } } for (let i = 0; i < a.length; i++) a[i] = a[i] + out[i] * mix; return a; }

interface GunP { dur: number; lp: number; bpF: number; bpQ: number; dec: number; thumpF: number; thump: number; crack: number; tail: number; tailLp: number; tailDec: number; mech?: number }
const GUNS: Record<string, GunP> = {
  ak: { dur: 1.1, lp: 3200, bpF: 900, bpQ: 0.9, dec: 0.045, thumpF: 70, thump: 1.1, crack: 0.5, tail: 0.5, tailLp: 900, tailDec: 0.35 },
  m4: { dur: 1.0, lp: 4200, bpF: 1300, bpQ: 1.0, dec: 0.035, thumpF: 85, thump: 0.8, crack: 0.6, tail: 0.42, tailLp: 1200, tailDec: 0.3 },
  awp: { dur: 2.0, lp: 2600, bpF: 600, bpQ: 0.7, dec: 0.09, thumpF: 55, thump: 1.6, crack: 0.9, tail: 0.8, tailLp: 700, tailDec: 0.8 },
  ssg: { dur: 1.5, lp: 4800, bpF: 1600, bpQ: 1.1, dec: 0.05, thumpF: 75, thump: 0.9, crack: 1.0, tail: 0.6, tailLp: 1300, tailDec: 0.55 },
  smg: { dur: 0.7, lp: 4500, bpF: 1500, bpQ: 1.2, dec: 0.03, thumpF: 95, thump: 0.6, crack: 0.4, tail: 0.3, tailLp: 1400, tailDec: 0.2 },
  pistol: { dur: 0.8, lp: 5000, bpF: 1700, bpQ: 1.1, dec: 0.03, thumpF: 100, thump: 0.6, crack: 0.7, tail: 0.35, tailLp: 1500, tailDec: 0.25 },
  deagle: { dur: 1.3, lp: 3600, bpF: 950, bpQ: 0.8, dec: 0.06, thumpF: 62, thump: 1.4, crack: 1.0, tail: 0.65, tailLp: 900, tailDec: 0.5 },
  shotgun: { dur: 1.5, lp: 2400, bpF: 520, bpQ: 0.6, dec: 0.08, thumpF: 52, thump: 1.7, crack: 0.5, tail: 0.75, tailLp: 650, tailDec: 0.6 },
  lmg: { dur: 1.1, lp: 3000, bpF: 820, bpQ: 0.85, dec: 0.05, thumpF: 66, thump: 1.2, crack: 0.55, tail: 0.55, tailLp: 850, tailDec: 0.4 },
  smg45: { dur: 0.8, lp: 3800, bpF: 1100, bpQ: 1.0, dec: 0.035, thumpF: 80, thump: 0.8, crack: 0.45, tail: 0.35, tailLp: 1100, tailDec: 0.25 },
};

function synthGun(p: GunP) {
  const n = Math.floor(p.dur * SR); const out = new Float32Array(n);
  addTo(out, env(lp(noise(n), p.lp), 0.0008, p.dec), 1.0);
  addTo(out, env(bp(noise(n), p.bpF, p.bpQ), 0.0005, p.dec * 0.8), 0.9);
  addTo(out, sine(n, p.thumpF * 2.2, p.thumpF, 0.09), p.thump);
  addTo(out, env(hp(noise(Math.floor(0.006 * SR)), 3000), 0.0002, 0.0015), p.crack);
  addTo(out, env(lp(noise(n), p.tailLp), 0.02, p.tailDec, 0.012), p.tail * 0.5);
  return norm(reverb(out, 0.25, 1.2), 0.95);
}
function synthSuppressed(f = 1400, body = 600) {
  const n = Math.floor(0.5 * SR); const out = new Float32Array(n);
  addTo(out, env(bp(noise(n), f, 0.8), 0.001, 0.035), 1);
  addTo(out, env(lp(noise(n), body), 0.001, 0.05), 0.6);
  addTo(out, env(bp(noise(Math.floor(0.03 * SR)), 3500, 3), 0.0005, 0.006), 0.6, 0.02); // slide
  return norm(reverb(out, 0.12), 0.7);
}
function click(f: number, dec: number, g = 1, n = 0.12) { const a = env(bp(noise(Math.floor(n * SR)), f, 4), 0.0003, dec); for (let i = 0; i < a.length; i++) a[i] *= g; return a; }
function seq(len: number, parts: [Buf, number, number][]) { const out = new Float32Array(Math.floor(len * SR)); for (const [b, t, g] of parts) addTo(out, b, g, t); return norm(out, 0.8); }
function step(kind: string) {
  const n = Math.floor(0.22 * SR); const out = new Float32Array(n);
  if (kind === 'hard') { addTo(out, env(bp(noise(n), 1800, 1.4), 0.001, 0.02), 1); addTo(out, env(lp(noise(n), 400), 0.002, 0.03), 0.8); addTo(out, env(bp(noise(n), 3200, 2), 0.001, 0.012), 0.4, 0.035); }
  if (kind === 'soft') { addTo(out, env(lp(noise(n), 900), 0.004, 0.045), 1); addTo(out, env(bp(noise(n), 2500, 0.7), 0.01, 0.03), 0.35); }
  if (kind === 'metal') { addTo(out, env(bp(noise(n), 2400, 6), 0.001, 0.06), 1); addTo(out, sine(n, 900, 620, 0.07), 0.3); addTo(out, env(lp(noise(n), 500), 0.001, 0.03), 0.6); }
  if (kind === 'wood') { addTo(out, env(bp(noise(n), 700, 2.5), 0.001, 0.05), 1); addTo(out, sine(n, 240, 180, 0.05), 0.5); }
  if (kind === 'water') { addTo(out, env(bp(noise(n), 1100, 0.6), 0.01, 0.08), 1); addTo(out, env(hp(noise(n), 4000), 0.02, 0.06), 0.4); }
  return norm(out, 0.8);
}
function tone(f: number, dur: number, vol = 1, type: 'sine' | 'square' = 'sine') { const n = Math.floor(dur * SR); const a = new Float32Array(n); for (let i = 0; i < n; i++) { const t = i / SR; const s = Math.sin(2 * Math.PI * f * t); a[i] = (type === 'square' ? Math.sign(s) * 0.4 : s) * Math.min(1, t / 0.003) * Math.min(1, (dur - t) / 0.01) * vol; } return a; }
function explosion(big: boolean) {
  const d = big ? 3.5 : 2.2; const n = Math.floor(d * SR); const out = new Float32Array(n);
  addTo(out, env(lp(noise(n), big ? 500 : 800), 0.003, big ? 0.6 : 0.35), 1.2);
  addTo(out, sine(n, 90, 32, big ? 0.6 : 0.35), 1.4);
  addTo(out, env(bp(noise(n), 1200, 0.6), 0.001, 0.05), 0.8);
  addTo(out, env(lp(noise(n), 2000), 0.1, big ? 1.2 : 0.6, 0.15), 0.25);
  return norm(reverb(out, 0.35, 1.5), 1);
}

export class Audio {
  ctx: AudioContext | null = null; master!: GainNode; sfx!: GainNode; ui!: GainNode; amb!: GainNode;
  bufs: Record<string, AudioBuffer[]> = {};
  ready = false; private ambSrc: AudioBufferSourceNode | null = null; private ringGain: GainNode | null = null;
  vol = { master: 0.8, sfx: 1, ui: 0.7, amb: 0.5 };

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    try { this.ctx = new (window.AudioContext || (window as any).webkitAudioContext)(); } catch { return; }
    const c = this.ctx;
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -12; comp.ratio.value = 4; comp.connect(c.destination);
    this.master = c.createGain(); this.master.connect(comp);
    this.sfx = c.createGain(); this.sfx.connect(this.master); this.ui = c.createGain(); this.ui.connect(this.master); this.amb = c.createGain(); this.amb.connect(this.master);
    this.setVolumes(this.vol);
    const mk = (name: string, ...arrs: Buf[]) => { this.bufs[name] = arrs.map(a => { const b = c.createBuffer(1, a.length, SR); b.copyToChannel(a as any, 0); return b; }); };
    for (const k in GUNS) mk(k, synthGun(GUNS[k]), synthGun({ ...GUNS[k], bpF: GUNS[k].bpF * 1.08, thumpF: GUNS[k].thumpF * 0.95 }), synthGun({ ...GUNS[k], bpF: GUNS[k].bpF * 0.93 }));
    mk('usps', synthSuppressed(), synthSuppressed());
    mk('m4s', synthSuppressed(1050, 450), synthSuppressed(1150, 480));
    mk('pump', seq(0.45, [[click(1700, 0.02), 0, 1], [env(bp(noise(Math.floor(0.1 * SR)), 1300, 1.5), 0.005, 0.03), 0.02, 0.6], [click(2300, 0.015), 0.2, 1.1], [click(900, 0.03), 0.21, 0.8]]));
    mk('shell', seq(0.25, [[click(2600, 0.01), 0, 1], [click(1100, 0.02), 0.03, 0.8]]));
    for (const s of ['hard', 'soft', 'metal', 'wood', 'water']) mk('step_' + s, step(s), step(s), step(s), step(s));
    mk('knife', norm(env(bp(noise(Math.floor(0.3 * SR)), 2200, 0.5), 0.06, 0.06)), norm(env(bp(noise(Math.floor(0.3 * SR)), 1800, 0.5), 0.05, 0.07)));
    mk('knifehit', seq(0.3, [[click(900, 0.04), 0, 1], [env(lp(noise(Math.floor(0.2 * SR)), 500), 0.001, 0.04), 0, 1]]));
    mk('throw', norm(env(bp(noise(Math.floor(0.35 * SR)), 900, 0.6), 0.08, 0.08)));
    mk('magout', seq(0.25, [[click(2200, 0.01), 0, 1], [click(900, 0.03), 0.04, 0.8]]));
    mk('magin', seq(0.3, [[click(1500, 0.015), 0, 1], [click(3000, 0.008), 0.06, 1.2], [click(700, 0.03), 0.07, 0.7]]));
    mk('bolt', seq(0.4, [[click(2600, 0.01), 0, 1], [env(bp(noise(Math.floor(0.12 * SR)), 1800, 2), 0.005, 0.03), 0.03, 0.6], [click(3400, 0.008), 0.16, 1.3], [click(1200, 0.02), 0.17, 0.8]]));
    mk('slide', seq(0.3, [[click(3000, 0.01), 0, 1], [click(4200, 0.006), 0.1, 1.2]]));
    mk('draw', seq(0.4, [[env(bp(noise(Math.floor(0.2 * SR)), 1200, 0.7), 0.03, 0.05), 0, 0.5], [click(2800, 0.01), 0.15, 1]]));
    mk('dry', click(3500, 0.006, 1, 0.05));
    mk('zoom', seq(0.15, [[click(2500, 0.01), 0, 1]]));
    mk('beep', tone(2600, 0.09, 0.7)); mk('key', tone(1850, 0.07, 0.5, 'square'));
    mk('armed', seq(0.6, [[tone(1300, 0.12, 0.7), 0, 1], [tone(1900, 0.2, 0.7), 0.15, 1]]));
    mk('defuse', seq(0.5, [[click(2000, 0.02), 0, 1], [click(1400, 0.03), 0.18, 1], [click(2400, 0.02), 0.33, 1]]));
    mk('defused', seq(0.7, [[tone(1900, 0.12), 0, 1], [tone(1300, 0.25), 0.15, 1]]));
    mk('c4boom', explosion(true)); mk('heboom', explosion(false));
    mk('flashbang', norm(reverb(addTo(env(hp(noise(Math.floor(1.2 * SR)), 1200), 0.001, 0.12), sine(Math.floor(1.2 * SR), 200, 80, 0.1), 0.5), 0.3)));
    mk('smoke', norm(env(bp(noise(Math.floor(2.5 * SR)), 3000, 0.4), 0.3, 1.2), 0.4));
    mk('bounce', click(1100, 0.03, 1, 0.1));
    mk('hit', seq(0.2, [[env(lp(noise(Math.floor(0.15 * SR)), 700), 0.001, 0.03), 0, 1], [click(1800, 0.01), 0, 0.4]]));
    mk('helmet', seq(0.5, [[tone(3400, 0.35, 0.6), 0, 1], [tone(5100, 0.25, 0.3), 0, 1], [click(4000, 0.005), 0, 1]]));
    mk('headshot', seq(0.25, [[env(lp(noise(Math.floor(0.2 * SR)), 1200), 0.001, 0.04), 0, 1], [click(2500, 0.008), 0, 0.8]]));
    mk('land', norm(env(lp(noise(Math.floor(0.2 * SR)), 300), 0.002, 0.05)));
    mk('jump', norm(env(bp(noise(Math.floor(0.15 * SR)), 1500, 0.7), 0.02, 0.04), 0.4));
    mk('ui_hover', tone(1400, 0.03, 0.25)); mk('ui_click', seq(0.08, [[tone(900, 0.04, 0.5), 0, 1], [tone(1350, 0.03, 0.4), 0.03, 1]]));
    mk('buy', seq(0.3, [[tone(1800, 0.05, 0.5), 0, 1], [tone(2400, 0.08, 0.5), 0.06, 1], [click(3000, 0.01), 0.0, 0.5]]));
    mk('round', seq(0.9, [[env(bp(noise(Math.floor(0.12 * SR)), 2000, 0.8), 0.005, 0.03), 0, 0.7], [tone(880, 0.12, 0.5), 0.1, 1], [tone(1320, 0.18, 0.5), 0.25, 1]]));
    mk('win', seq(1.6, [[tone(523, 0.25, 0.4), 0, 1], [tone(659, 0.25, 0.4), 0.2, 1], [tone(784, 0.5, 0.45), 0.4, 1], [tone(1046, 0.7, 0.35), 0.6, 1]]));
    mk('lose', seq(1.6, [[tone(440, 0.3, 0.4), 0, 1], [tone(370, 0.3, 0.4), 0.25, 1], [tone(311, 0.8, 0.4), 0.5, 1]]));
    mk('kill', seq(0.2, [[tone(1600, 0.06, 0.35), 0, 1], [tone(2100, 0.08, 0.3), 0.05, 1]]));
    mk('ring', tone(3600, 3.0, 0.25));
    mk('pickup', seq(0.2, [[click(2000, 0.01), 0, 1], [click(1200, 0.02), 0.05, 1]]));
    // wind ambience loop
    const wn = Math.floor(8 * SR); const w = lp(noise(wn), 380); for (let i = 0; i < wn; i++) w[i] *= 0.55 + 0.45 * Math.sin(i / SR * 0.7) * Math.sin(i / SR * 0.23 + 1);
    const fade = Math.floor(0.5 * SR); for (let i = 0; i < fade; i++) { const k = i / fade; w[i] = w[i] * k + w[wn - fade + i] * (1 - k); }
    mk('wind', norm(w.subarray(0, wn - fade), 0.5));
    this.ready = true;
  }

  setVolumes(v: { master: number; sfx: number; ui: number; amb: number }) {
    this.vol = v; if (!this.ctx) return;
    this.master.gain.value = v.master; this.sfx.gain.value = v.sfx; this.ui.gain.value = v.ui; this.amb.gain.value = v.amb;
  }

  listener(cam: THREE.Camera) {
    if (!this.ctx) return; const L = this.ctx.listener; const p = new THREE.Vector3(), f = new THREE.Vector3(), u = new THREE.Vector3();
    cam.getWorldPosition(p); cam.getWorldDirection(f); u.set(0, 1, 0).applyQuaternion(cam.quaternion);
    const t = this.ctx.currentTime;
    if (L.positionX) { L.positionX.setValueAtTime(p.x, t); L.positionY.setValueAtTime(p.y, t); L.positionZ.setValueAtTime(p.z, t); L.forwardX.setValueAtTime(f.x, t); L.forwardY.setValueAtTime(f.y, t); L.forwardZ.setValueAtTime(f.z, t); L.upX.setValueAtTime(u.x, t); L.upY.setValueAtTime(u.y, t); L.upZ.setValueAtTime(u.z, t); }
    else { (L as any).setPosition(p.x, p.y, p.z); (L as any).setOrientation(f.x, f.y, f.z, u.x, u.y, u.z); }
  }

  play(name: string, pos?: THREE.Vector3 | null, o: { vol?: number; rate?: number; group?: 'sfx' | 'ui'; range?: number; delay?: number } = {}) {
    if (!this.ctx || !this.ready) return; const list = this.bufs[name]; if (!list) return;
    const c = this.ctx; const src = c.createBufferSource(); src.buffer = list[Math.floor(Math.random() * list.length)];
    src.playbackRate.value = (o.rate || 1) * (0.97 + Math.random() * 0.06);
    const g = c.createGain(); g.gain.value = o.vol ?? 1; src.connect(g);
    if (pos) {
      const p = c.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = o.range ? o.range * 0.08 : 2.5; p.rolloffFactor = 1.1; p.maxDistance = 200;
      p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z; g.connect(p); p.connect(o.group === 'ui' ? this.ui : this.sfx);
    } else g.connect(o.group === 'ui' ? this.ui : this.sfx);
    src.start(c.currentTime + (o.delay || 0));
  }

  ambience(on: boolean) {
    if (!this.ctx || !this.ready) return;
    if (on && !this.ambSrc) { const s = this.ctx.createBufferSource(); s.buffer = this.bufs.wind[0]; s.loop = true; s.connect(this.amb); s.start(); this.ambSrc = s; }
    if (!on && this.ambSrc) { this.ambSrc.stop(); this.ambSrc = null; }
  }
  ring(intensity: number) {
    if (!this.ctx || !this.ready || intensity < 0.2) return;
    const s = this.ctx.createBufferSource(); s.buffer = this.bufs.ring[0]; const g = this.ctx.createGain(); g.gain.value = 0.35 * intensity;
    g.gain.setTargetAtTime(0, this.ctx.currentTime + 0.5, 0.8 * intensity); s.connect(g); g.connect(this.master); s.start();
    // muffle the sfx bus while deafened
    this.sfx.gain.cancelScheduledValues(this.ctx.currentTime); this.sfx.gain.setValueAtTime(this.vol.sfx * (1 - 0.8 * intensity), this.ctx.currentTime); this.sfx.gain.linearRampToValueAtTime(this.vol.sfx, this.ctx.currentTime + 2.5 * intensity);
  }
}
export const audio = new Audio();
