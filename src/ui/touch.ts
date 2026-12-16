// Touch controls for phones / tablets (landscape).
//  - left side: floating analog stick (pushing lightly = slow walk, accurate like holding Shift)
//  - right side: drag anywhere to look; the fire buttons also steer while held (fire + drag)
//  - buttons: fire (right + optional left), aim/scope, jump, crouch (toggle), reload, use (hold), buy, scoreboard (hold), pause
//  - weapon bar: tap a slot to switch; tapping the current slot again inspects
import { Input, Settings, clamp } from '../core/core';
import type { Game } from '../game/game';
import { WEAPONS } from '../data/weapons';

type Role = 'joy' | 'look' | 'fire' | 'fireL' | 'aim' | 'use' | 'scores';
const ICON: Record<string, string> = {
  fire: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5" stroke="currentColor" stroke-width="2"/></svg>',
  aim: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="2.5" fill="currentColor"/></svg>',
  jump: '<svg viewBox="0 0 24 24"><path d="M12 4l7 8h-4v7H9v-7H5z" fill="currentColor"/></svg>',
  crouch: '<svg viewBox="0 0 24 24"><path d="M12 20l-7-8h4V5h6v7h4z" fill="currentColor"/></svg>',
  reload: '<svg viewBox="0 0 24 24"><path d="M19 8a8 8 0 1 0 1 6h-2.6A5.5 5.5 0 1 1 16.4 9L13 12h8V4z" fill="currentColor"/></svg>',
  use: '<b>E</b>', buy: '<b>$</b>', scores: '<svg viewBox="0 0 24 24"><path d="M4 6h16v2H4zm0 5h16v2H4zm0 5h16v2H4z" fill="currentColor"/></svg>',
  pause: '<svg viewBox="0 0 24 24"><path d="M7 5h4v14H7zm6 0h4v14h-4z" fill="currentColor"/></svg>',
};

export class TouchControls {
  root: HTMLDivElement; private joyBase: HTMLDivElement; private joyKnob: HTMLDivElement; private bar: HTMLDivElement;
  private roles = new Map<number, { role: Role; x: number; y: number; ox: number; oy: number; el?: HTMLElement }>();
  private crouchOn = false; private barKey = ''; active = false;
  onPause: () => void = () => { };
  onSlot: (slot: string) => void = () => { };

  constructor(private input: Input, private settings: Settings) {
    const r = this.root = document.createElement('div'); r.id = 'touch';
    r.innerHTML = `
      <div class="joy" id="tJoyBase"><div class="knob" id="tJoyKnob"></div></div>
      <button class="tb fire" data-b="fire">${ICON.fire}</button>
      <button class="tb fireL" data-b="fireL">${ICON.fire}</button>
      <button class="tb aim" data-b="aim">${ICON.aim}</button>
      <button class="tb jump" data-b="jump">${ICON.jump}</button>
      <button class="tb crouch" data-b="crouch">${ICON.crouch}</button>
      <button class="tb reload" data-b="reload">${ICON.reload}</button>
      <button class="tb use" data-b="use">${ICON.use}</button>
      <button class="tb sm buy" data-b="buy">${ICON.buy}</button>
      <button class="tb sm scores" data-b="scores">${ICON.scores}</button>
      <button class="tb sm pause" data-b="pause">${ICON.pause}</button>
      <div class="wbar" id="tBar"></div>`;
    document.getElementById('hud')!.after(r);
    this.joyBase = r.querySelector('#tJoyBase')!; this.joyKnob = r.querySelector('#tJoyKnob')!; this.bar = r.querySelector('#tBar')!;
    const opt = { passive: false } as AddEventListenerOptions;
    r.addEventListener('touchstart', e => this.start(e), opt);
    r.addEventListener('touchmove', e => this.move(e), opt);
    r.addEventListener('touchend', e => this.end(e), opt);
    r.addEventListener('touchcancel', e => this.end(e), opt);
    r.addEventListener('contextmenu', e => e.preventDefault());
    this.bar.addEventListener('click', e => { const b = (e.target as HTMLElement).closest('[data-slot]') as HTMLElement | null; if (b) this.onSlot(b.dataset.slot!); });
    this.applyLayout();
  }

  applyLayout() {
    const s = this.settings; const auto = clamp(Math.min(innerHeight / 400, innerWidth / 820), 0.8, 1.5);
    this.root.style.setProperty('--ts', String(s.touchScale * auto));
    this.root.style.setProperty('--to', String(s.touchOpacity));
    this.root.classList.toggle('noLeftFire', !s.touchLeftFire);
  }
  show(on: boolean) {
    this.active = on; this.root.classList.toggle('on', on);
    if (!on) this.releaseAll();
  }
  private releaseAll() {
    this.roles.clear(); this.input.virt.clear(); this.input.axis.x = this.input.axis.y = 0; this.input.mouse.left = this.input.mouse.right = false;
    this.crouchOn = false; this.root.querySelector('.crouch')?.classList.remove('lit'); this.joyKnob.style.transform = ''; this.joyBase.classList.remove('live');
    this.root.querySelectorAll('.tb.down').forEach(b => b.classList.remove('down'));
  }

  private lookGain() { return 0.25 / (0.022 * this.settings.sens) * this.settings.touchSens; }   // ≈0.25° per pixel at sensitivity 1

  private start(e: TouchEvent) {
    e.preventDefault(); if (!this.active) return;
    const W = innerWidth;
    for (const t of Array.from(e.changedTouches)) {
      const btn = (t.target as HTMLElement).closest?.('[data-b]') as HTMLElement | null;
      const slot = (t.target as HTMLElement).closest?.('[data-slot]') as HTMLElement | null;
      if (slot) { this.onSlot(slot.dataset.slot!); continue; }
      const rec = { role: 'look' as Role, x: t.clientX, y: t.clientY, ox: t.clientX, oy: t.clientY, el: btn || undefined };
      if (btn) {
        const b = btn.dataset.b!; btn.classList.add('down');
        if (b === 'fire' || b === 'fireL') { rec.role = b; this.input.mouse.left = true; this.input.mouse.leftPressed = true; }
        else if (b === 'aim') { rec.role = 'aim'; this.input.mouse.right = true; this.input.mouse.rightPressed = true; }
        else if (b === 'use') { rec.role = 'use'; this.input.virt.add('use'); this.input.virtHit.add('use'); }
        else if (b === 'scores') { rec.role = 'scores'; this.input.virt.add('scores'); }
        else {
          if (b === 'jump') this.input.virtHit.add('jump');
          if (b === 'reload') this.input.virtHit.add('reload');
          if (b === 'buy') this.input.virtHit.add('buy');
          if (b === 'crouch') { this.crouchOn = !this.crouchOn; btn.classList.toggle('lit', this.crouchOn); if (this.crouchOn) this.input.virt.add('crouch'); else this.input.virt.delete('crouch'); }
          if (b === 'pause') this.onPause();
          setTimeout(() => btn.classList.remove('down'), 120); continue;
        }
        this.roles.set(t.identifier, rec); continue;
      }
      if (t.clientX < W * 0.42) {
        // floating stick: the base jumps under the thumb
        rec.role = 'joy'; this.joyBase.classList.add('live');
        this.joyBase.style.left = `${t.clientX}px`; this.joyBase.style.top = `${t.clientY}px`; this.joyBase.style.bottom = 'auto';
      }
      this.roles.set(t.identifier, rec);
    }
  }
  private move(e: TouchEvent) {
    e.preventDefault(); if (!this.active) return;
    for (const t of Array.from(e.changedTouches)) {
      const r = this.roles.get(t.identifier); if (!r) continue;
      if (r.role === 'joy') {
        const R = 52 * parseFloat(this.root.style.getPropertyValue('--ts') || '1');
        let dx = t.clientX - r.ox, dy = t.clientY - r.oy; const d = Math.hypot(dx, dy);
        if (d > R) { dx *= R / d; dy *= R / d; }
        this.joyKnob.style.transform = `translate(${dx}px,${dy}px)`;
        const m = Math.min(1, d / R); const dead = 0.14;
        const k = m < dead ? 0 : (m - dead) / (1 - dead) / Math.max(1e-6, m);
        this.input.axis.x = clamp(dx / R * k, -1, 1); this.input.axis.y = clamp(-dy / R * k, -1, 1);
        // light push = walk (accurate, quiet) like holding Shift
        if (m > dead && m < 0.62) this.input.virt.add('walk'); else this.input.virt.delete('walk');
      } else if (r.role === 'look' || r.role === 'fire' || r.role === 'fireL' || r.role === 'aim') {
        const g = this.lookGain();
        this.input.mouse.dx += (t.clientX - r.x) * g; this.input.mouse.dy += (t.clientY - r.y) * g;
      }
      r.x = t.clientX; r.y = t.clientY;
    }
  }
  private end(e: TouchEvent) {
    e.preventDefault();
    for (const t of Array.from(e.changedTouches)) {
      const r = this.roles.get(t.identifier); if (!r) continue; this.roles.delete(t.identifier);
      r.el?.classList.remove('down');
      if (r.role === 'joy') { this.input.axis.x = this.input.axis.y = 0; this.input.virt.delete('walk'); this.joyKnob.style.transform = ''; this.joyBase.classList.remove('live'); this.joyBase.removeAttribute('style'); }
      if (r.role === 'fire' || r.role === 'fireL') { if (![...this.roles.values()].some(x => x.role === 'fire' || x.role === 'fireL')) this.input.mouse.left = false; }
      if (r.role === 'aim') this.input.mouse.right = false;
      if (r.role === 'use') this.input.virt.delete('use');
      if (r.role === 'scores') this.input.virt.delete('scores');
    }
  }

  /** Called every frame while in a match: weapon bar + contextual button states. */
  update(g: Game) {
    const p = g.player; const order: [string, string][] = [['primary', '1'], ['secondary', '2'], ['knife', '3'], ['nade', '4'], ['c4', '5']];
    const inv = p.inv; const nade = inv.nades[p.nadeIdx % Math.max(1, inv.nades.length)];
    const nameOf: Record<string, string> = { primary: inv.primary?.def.name || '', secondary: inv.secondary?.def.name || '', knife: inv.knife?.def.name || 'Bıçak', nade: nade ? (WEAPONS[nade]?.name || 'Bomba') + (inv.nades.length > 1 ? ` +${inv.nades.length - 1}` : '') : '', c4: 'C4' };
    const items = order.filter(([s]) => p.has(s as any)).map(([s]) => [s, nameOf[s]] as [string, string]);
    const key = items.map(i => i.join(':')).join('|') + '#' + p.slot;
    if (key !== this.barKey) {
      this.barKey = key;
      this.bar.innerHTML = items.map(([s, n]) => `<button data-slot="${s}" class="${s === p.slot ? 'on' : ''}">${n}</button>`).join('');
    }
    const w = p.current(); this.root.classList.toggle('scoped', !!w?.def.scope);
    this.root.classList.toggle('dead', !p.alive);
  }
}

/** Fullscreen + landscape lock (Android Chrome); must run inside a tap. iOS ignores both: the installed app is already full screen. */
export function enterImmersive() {
  const el: any = document.documentElement;
  try {
    if (!document.fullscreenElement && el.requestFullscreen) {
      const p = el.requestFullscreen({ navigationUI: 'hide' });
      p?.then?.(() => (screen.orientation as any)?.lock?.('landscape').catch(() => { })).catch(() => { });
    } else (screen.orientation as any)?.lock?.('landscape').catch(() => { });
  } catch { /* not supported */ }
}
