// Core services: event bus, versioned settings (SaveService), input router.

type Handler = (data: any) => void;
export class EventBus {
  private map = new Map<string, Handler[]>();
  on(ev: string, fn: Handler) { (this.map.get(ev) || this.map.set(ev, []).get(ev)!).push(fn); return () => this.off(ev, fn); }
  off(ev: string, fn: Handler) { const l = this.map.get(ev); if (l) this.map.set(ev, l.filter(f => f !== fn)); }
  emit(ev: string, data?: any) { const l = this.map.get(ev); if (l) for (const f of l.slice()) f(data); }
}
export const bus = new EventBus();

// ---------------- Settings ----------------
export interface Crosshair { style: 'classic' | 'dot' | 'cross'; color: string; size: number; gap: number; thick: number; dot: boolean; outline: boolean; dynamic: boolean }
export interface Settings {
  version: number;
  sens: number; zoomSens: number; invertY: boolean; rawInput: boolean;
  fov: number; vmFov: number; quality: 'low' | 'medium' | 'high'; renderScale: number;
  /** character / arm texture set: '4k' original (≈1.5 GB VRAM), '2k', '1k' */
  texQuality: '4k' | '2k' | '1k';
  master: number; sfx: number; ui: number; ambience: number;
  crosshair: Crosshair;
  shake: boolean; flashReduce: boolean; blood: boolean; hudScale: number; colorblind: 'none' | 'deut' | 'prot' | 'trit';
  showFps: boolean; playerName: string;
  keys: Record<string, string>;
  /** touch controls (phones / tablets) */
  touchSens: number; touchScale: number; touchOpacity: number; touchLeftFire: boolean; touchAutoCrouch: boolean;
}

export const DEFAULT_KEYS: Record<string, string> = {
  forward: 'KeyW', back: 'KeyS', left: 'KeyA', right: 'KeyD', jump: 'Space', crouch: 'ControlLeft', walk: 'ShiftLeft',
  reload: 'KeyR', use: 'KeyE', drop: 'KeyG', inspect: 'KeyF', slot1: 'Digit1', slot2: 'Digit2', slot3: 'Digit3', slot4: 'Digit4',
  slot5: 'Digit5', lastWeapon: 'KeyQ', buy: 'KeyB', scores: 'Tab', map: 'KeyM',
};
export const KEY_LABELS: Record<string, string> = {
  forward: 'İleri', back: 'Geri', left: 'Sol', right: 'Sağ', jump: 'Zıpla', crouch: 'Çömel', walk: 'Yavaş yürü', reload: 'Doldur',
  use: 'Etkileşim / Kur / Çöz', drop: 'Silahı bırak', inspect: 'Silahı incele', slot1: 'Birincil silah', slot2: 'İkincil silah',
  slot3: 'Bıçak', slot4: 'El bombaları', slot5: 'Bomba', lastWeapon: 'Önceki silah', buy: 'Satın alma', scores: 'Skor tablosu', map: 'Büyük harita',
};

const SETTINGS_KEY = 'tacticalstrike.settings';
const SETTINGS_VERSION = 1;
/** Phone / tablet: coarse pointer or a mobile user agent. */
export function isMobileDevice() {
  const nav: any = typeof navigator !== 'undefined' ? navigator : {};
  const coarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
  return /Android|iPhone|iPad|iPod|Mobile/i.test(nav.userAgent || '') || (coarse && (nav.maxTouchPoints || 0) > 0) || (/Macintosh/.test(nav.userAgent || '') && (nav.maxTouchPoints || 0) > 1);
}
/** 4K on desktops with plenty of memory, 2K elsewhere (phones/tablets: 1K). */
export function autoTexQuality(): '4k' | '2k' | '1k' {
  const nav: any = typeof navigator !== 'undefined' ? navigator : {};
  if (isMobileDevice()) return '1k';
  return (nav.deviceMemory ?? 8) >= 8 ? '4k' : '2k';
}
export function defaultSettings(): Settings {
  return {
    version: SETTINGS_VERSION, sens: 1.6, zoomSens: 1, invertY: false, rawInput: true, fov: 90, vmFov: 64,
    // phones: no real-time sun shadows, ~1.5× pixel ratio, 1K soldier textures
    quality: isMobileDevice() ? 'low' : 'medium', renderScale: isMobileDevice() ? 0.75 : 1, texQuality: autoTexQuality(),
    master: 0.8, sfx: 1, ui: 0.7, ambience: 0.5,
    crosshair: { style: 'classic', color: '#5cff7a', size: 5, gap: 3, thick: 2, dot: false, outline: true, dynamic: false },
    shake: true, flashReduce: false, blood: true, hudScale: 1, colorblind: 'none', showFps: false, playerName: 'Oyuncu',
    keys: { ...DEFAULT_KEYS },
    touchSens: 1, touchScale: 1, touchOpacity: 0.55, touchLeftFire: true, touchAutoCrouch: false,
  };
}
export function loadSettings(): Settings {
  const d = defaultSettings();
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return d;
    const s = JSON.parse(raw);
    if (!s || typeof s !== 'object' || s.version !== SETTINGS_VERSION) return d;
    return { ...d, ...s, crosshair: { ...d.crosshair, ...(s.crosshair || {}) }, keys: { ...d.keys, ...(s.keys || {}) } };
  } catch { return d; }
}
export function saveSettings(s: Settings) { try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(s)); } catch { /* storage unavailable */ } }

export function loadStats(): any { try { return JSON.parse(localStorage.getItem('tacticalstrike.stats') || 'null') || { v: 1, matches: 0, wins: 0, kills: 0, deaths: 0, hs: 0 }; } catch { return { v: 1, matches: 0, wins: 0, kills: 0, deaths: 0, hs: 0 }; } }
export function saveStats(s: any) { try { localStorage.setItem('tacticalstrike.stats', JSON.stringify(s)); } catch { /* ignore */ } }

// ---------------- Input ----------------
export class Input {
  down = new Set<string>();
  pressed = new Set<string>();       // action pressed this tick (consumed)
  mouse = { dx: 0, dy: 0, left: false, right: false, leftPressed: false, rightPressed: false, wheel: 0 };
  locked = false;
  enabled = false;
  /** touch: held actions, one-shot actions, analog move stick (x = right, y = forward, -1..1) */
  touch = false; virt = new Set<string>(); virtHit = new Set<string>(); axis = { x: 0, y: 0 };
  onKeyAny: ((code: string) => boolean) | null = null; // capture for rebinding
  constructor(public settings: Settings, private el: HTMLElement) {
    addEventListener('keydown', e => {
      if (this.onKeyAny && this.onKeyAny(e.code)) { e.preventDefault(); return; }
      if (!this.enabled) return;
      if (e.code === 'Tab' || (e.ctrlKey && e.code !== 'ControlLeft') ) e.preventDefault();
      if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
      if (!e.repeat) { this.down.add(e.code); this.pressed.add(e.code); }
    });
    addEventListener('keyup', e => { this.down.delete(e.code); });
    addEventListener('blur', () => { this.down.clear(); this.mouse.left = this.mouse.right = false; });
    el.addEventListener('mousedown', e => {
      if (!this.enabled || !this.locked) return;
      if (e.button === 0) { this.mouse.left = true; this.mouse.leftPressed = true; }
      if (e.button === 2) { this.mouse.right = true; this.mouse.rightPressed = true; }
    });
    addEventListener('mouseup', e => { if (e.button === 0) this.mouse.left = false; if (e.button === 2) this.mouse.right = false; });
    addEventListener('mousemove', e => { if (this.locked && this.enabled) { this.mouse.dx += e.movementX; this.mouse.dy += e.movementY; } });
    addEventListener('wheel', e => { if (this.locked && this.enabled) this.mouse.wheel += Math.sign(e.deltaY); }, { passive: true });
    el.addEventListener('contextmenu', e => e.preventDefault());
    document.addEventListener('pointerlockchange', () => { this.locked = document.pointerLockElement === el; if (!this.locked) { this.down.clear(); this.mouse.left = this.mouse.right = false; } bus.emit('pointerlock', this.locked); });
  }
  key(action: string) { return this.down.has(this.settings.keys[action]) || this.virt.has(action); }
  hit(action: string) { const c = this.settings.keys[action]; if (this.pressed.has(c)) { this.pressed.delete(c); return true; } if (this.virtHit.has(action)) { this.virtHit.delete(action); return true; } return false; }
  /** Touch devices have no pointer lock: "locked" simply means the game owns the screen. Emitted async like the real event. */
  private setTouchLock(on: boolean) { if (this.locked === on) return; this.locked = on; if (!on) { this.virt.clear(); this.axis.x = this.axis.y = 0; this.mouse.left = this.mouse.right = false; } setTimeout(() => bus.emit('pointerlock', on), 0); }
  async lock() {
    if (this.touch) { this.setTouchLock(true); return; }
    try {
      const p: any = (this.el as any).requestPointerLock(this.settings.rawInput ? { unadjustedMovement: true } : undefined);
      if (p && p.catch) await p.catch(() => (this.el as any).requestPointerLock());
    } catch { try { (this.el as any).requestPointerLock(); } catch { /* refused */ } }
  }
  unlock() { if (this.touch) { this.setTouchLock(false); return; } if (document.pointerLockElement) document.exitPointerLock(); }
  endTick() { this.pressed.clear(); this.virtHit.clear(); this.mouse.leftPressed = false; this.mouse.rightPressed = false; this.mouse.wheel = 0; }
}

// ---------------- helpers ----------------
export const clamp = (v: number, a: number, b: number) => v < a ? a : v > b ? b : v;
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const rand = (a: number, b: number) => a + Math.random() * (b - a);
export function seeded(seed: number) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
export function gauss() { let u = 0, v = 0; while (u === 0) u = Math.random(); v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
export function angDiff(a: number, b: number) { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; }
