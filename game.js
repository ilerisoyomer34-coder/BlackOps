// =============================================================================
// BLACK OPS — Call of Duty style top-down mobile shooter
// Controls: Left joystick = move | Right joystick = aim + auto-fire
// Weapons: Tabanca / SMG / Tüfek / Pompalı / LMG / Keskin / El Bombası / Roket
// Special: Mayın (G key or mine button)
// =============================================================================

const W = 390;
const H = 844;

// ── Weapon definitions ────────────────────────────────────────────────────────
const WEAPONS = {
  pistol:  { name: 'Tabanca',    dmg: 22,  rate: 420,  speed: 520, mag: 12,  ammo: 60,  reload: 1200, spread: 0.06, pellets: 1, color: 0xffdd44, range: 380 },
  smg:     { name: 'SMG',        dmg: 18,  rate: 80,   speed: 620, mag: 35,  ammo: 175, reload: 1300, spread: 0.14, pellets: 1, color: 0x88ddff, range: 320 },
  ar:      { name: 'Tüfek',      dmg: 32,  rate: 110,  speed: 680, mag: 30,  ammo: 120, reload: 1700, spread: 0.05, pellets: 1, color: 0xff9900, range: 500 },
  shotgun: { name: 'Pompalı',    dmg: 18,  rate: 850,  speed: 440, mag: 8,   ammo: 40,  reload: 2000, spread: 0.28, pellets: 7, color: 0xff4400, range: 200 },
  lmg:     { name: 'LMG',        dmg: 26,  rate: 95,   speed: 640, mag: 80,  ammo: 320, reload: 3800, spread: 0.10, pellets: 1, color: 0x44aaff, range: 440 },
  sniper:  { name: 'Keskin',     dmg: 110, rate: 1500, speed: 960, mag: 5,   ammo: 25,  reload: 2600, spread: 0.01, pellets: 1, color: 0x44ffff, range: 700 },
  grenade: { name: 'El Bombası', dmg: 130, rate: 1800, speed: 220, mag: 4,   ammo: 16,  reload: 2200, spread: 0.03, pellets: 1, color: 0x88ff44, range: 480, isGrenade: true },
  rocket:  { name: 'Roket',      dmg: 90,  rate: 2200, speed: 340, mag: 3,   ammo: 12,  reload: 2800, spread: 0.02, pellets: 1, color: 0xff2200, range: 600 },
};

// ── Enemy types ───────────────────────────────────────────────────────────────
const ENEMY_TYPES = {
  soldier: { name: 'Asker',   hp: 55,  speed: 85,  dmg: 14, rate: 1100, color: 0x445566, size: 14, reward: 10 },
  heavy:   { name: 'Ağır',    hp: 180, speed: 52,  dmg: 28, rate: 1600, color: 0x884422, size: 18, reward: 25 },
  runner:  { name: 'Hızlı',   hp: 28,  speed: 165, dmg: 18, rate: 1800, color: 0x228844, size: 12, reward: 15 },
  sniper:  { name: 'Nişancı', hp: 70,  speed: 42,  dmg: 55, rate: 2200, color: 0x886644, size: 13, reward: 30 },
};

// ── Wave definitions ──────────────────────────────────────────────────────────
const WAVES = [
  [{ type:'soldier', n:5 }],
  [{ type:'soldier', n:7 }, { type:'runner', n:2 }],
  [{ type:'soldier', n:8 }, { type:'heavy', n:2 }],
  [{ type:'soldier', n:8 }, { type:'heavy', n:3 }, { type:'runner', n:3 }],
  [{ type:'soldier', n:10}, { type:'heavy', n:4 }, { type:'sniper', n:2 }],
  [{ type:'soldier', n:12}, { type:'heavy', n:5 }, { type:'sniper', n:3 }, { type:'runner', n:4 }],
  [{ type:'soldier', n:15}, { type:'heavy', n:6 }, { type:'sniper', n:4 }, { type:'runner', n:5 }],
];

// ── Map walls [x, y, w, h] ───────────────────────────────────────────────────
const MAP_WALLS = [
  [16, 66, W-32, 14], [16, H-80, W-32, 14], [16, 66, 14, H-146], [W-30, 66, 14, H-146],
  [125, 295, 55, 14], [210, 295, 55, 14],
  [125, 435, 55, 14], [210, 435, 55, 14],
  [125, 295, 14, 60], [125, 379, 14, 70],
  [251, 295, 14, 60], [251, 379, 14, 70],
  [55,  195, 50, 14], [285, 195, 50, 14], [155, 165, 80, 14],
  [55,  615, 50, 14], [285, 615, 50, 14], [155, 645, 80, 14],
  [16,  340, 60, 14], [314, 340, 60, 14],
  [16,  490, 60, 14], [314, 490, 60, 14],
  [82,  380, 28, 28], [280, 380, 28, 28],
  [155, 500, 28, 28], [207, 500, 28, 28],
  [155, 232, 28, 28], [207, 232, 28, 28],
];

const SPAWN_POINTS = [
  { x: 60,  y: 100 }, { x: 195, y: 85  }, { x: 330, y: 100 },
  { x: 40,  y: 420 }, { x: 350, y: 420 },
  { x: 60,  y: 720 }, { x: 330, y: 720 },
];

const PAL = {
  ground: 0x1a1f1a, groundLine: 0x1e241e,
  wall:   0x2a3030, wallTop: 0x3a4444,
  hud:    0x0a0f0a,
};

// =============================================================================
// SFX
// =============================================================================
const SFX = {
  _ctx: null,
  _get() {
    if (!this._ctx) try { this._ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch(e) {}
    if (this._ctx?.state === 'suspended') this._ctx.resume();
    return this._ctx;
  },
  _n(freq, vol, dur, type = 'square') {
    const ctx = this._get(); if (!ctx) return;
    const o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
    o.connect(f); f.connect(g); g.connect(ctx.destination);
    o.type = type; o.frequency.value = freq;
    f.type = 'lowpass'; f.frequency.value = 1200;
    const t = ctx.currentTime;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t+0.005);
    g.gain.exponentialRampToValueAtTime(0.001, t+dur);
    o.start(t); o.stop(t+dur+0.01);
  },
  shoot(weapon) {
    if (weapon === 'sniper') { this._n(200, 0.28, 0.18, 'sawtooth'); this._n(120, 0.18, 0.22, 'sine'); }
    else if (weapon === 'shotgun') { for(let i=0;i<4;i++) setTimeout(()=>this._n(80+i*20, 0.20, 0.09, 'square'), i*12); }
    else if (weapon === 'rocket') { this._n(100, 0.30, 0.35, 'sawtooth'); this._n(60, 0.22, 0.4, 'sine'); }
    else if (weapon === 'smg') { this._n(380, 0.10, 0.05, 'square'); }
    else if (weapon === 'lmg') { this._n(300, 0.14, 0.06, 'square'); this._n(180, 0.10, 0.07, 'sine'); }
    else if (weapon === 'grenade') { this._n(180, 0.18, 0.14, 'sawtooth'); this._n(90, 0.14, 0.18, 'sine'); }
    else { this._n(340, 0.15, 0.07, 'square'); this._n(200, 0.10, 0.09, 'sine'); }
    if (navigator.vibrate) navigator.vibrate(8);
  },
  explosion() { this._n(80, 0.35, 0.40, 'sawtooth'); this._n(50, 0.25, 0.50, 'sine'); if(navigator.vibrate)navigator.vibrate([40,10,60]); },
  bigExplosion() { this._n(60, 0.40, 0.55, 'sawtooth'); this._n(40, 0.30, 0.65, 'sine'); this._n(120, 0.20, 0.35, 'square'); if(navigator.vibrate)navigator.vibrate([60,20,100,20,60]); },
  mine() { this._n(900, 0.08, 0.04); this._n(700, 0.06, 0.06, 'sine'); if(navigator.vibrate)navigator.vibrate(12); },
  hit() { this._n(160, 0.18, 0.08, 'square'); if(navigator.vibrate)navigator.vibrate(15); },
  reload() { this._n(500, 0.10, 0.06); this._n(400, 0.08, 0.08, 'sine'); },
  pickup() { this._n(600, 0.12, 0.05); this._n(800, 0.10, 0.08); },
  death() { this._n(120, 0.25, 0.30, 'sawtooth'); this._n(80, 0.20, 0.45, 'sine'); if(navigator.vibrate)navigator.vibrate([50,20,80,20,120]); },
};

// =============================================================================
// BOOT SCENE
// =============================================================================
class BootScene extends Phaser.Scene {
  constructor() { super('Boot'); }
  create() {
    this.makePlayer();
    this.makeEnemies();
    this.makeBullets();
    this.makePickups();
    this.makeMine();
    this.makeExplosion();
    this.makeFlash();
    this.makeIcon();
    this.scene.start('Menu');
  }

  makePlayer() {
    const g = this.make.graphics({ add: false });
    g.fillStyle(0x000000, 0.22); g.fillEllipse(20, 22, 34, 14);
    g.fillStyle(0x2a4a2a); g.fillCircle(18, 18, 15);
    g.fillStyle(0x3a6a3a); g.fillCircle(18, 18, 12);
    g.fillStyle(0x1a2a1a); g.fillCircle(18, 15, 8);
    g.fillStyle(0x2a3a2a); g.fillCircle(16, 13, 5);
    g.fillStyle(0x1a3a1a, 0.6); g.fillRect(12, 18, 12, 8);
    g.lineStyle(1, 0x4a7a4a, 0.4); g.strokeCircle(18, 18, 12);
    g.generateTexture('player', 36, 36); g.destroy();
  }

  makeEnemies() {
    const configs = [
      { key:'enemy_soldier', body:0x445566, helm:0x2a3344, vest:0x334455, size:14 },
      { key:'enemy_heavy',   body:0x663322, helm:0x441100, vest:0x552211, size:18 },
      { key:'enemy_runner',  body:0x226644, helm:0x114422, vest:0x115533, size:12 },
      { key:'enemy_sniper',  body:0x887744, helm:0x664422, vest:0x775533, size:13 },
    ];
    configs.forEach(cfg => {
      const g = this.make.graphics({ add: false });
      const s = cfg.size;
      g.fillStyle(0x000000, 0.20); g.fillEllipse(s+3, s+4, s*2.2, s*0.8);
      g.fillStyle(cfg.body); g.fillCircle(s, s, s);
      g.fillStyle(cfg.helm); g.fillCircle(s, s-2, s*0.65);
      g.fillStyle(cfg.vest, 0.7); g.fillRect(s-s*0.4, s, s*0.8, s*0.5);
      g.lineStyle(1, 0xff0000, 0.5); g.strokeCircle(s, s, s);
      g.generateTexture(cfg.key, s*2+4, s*2+4); g.destroy();
    });
  }

  makeBullets() {
    [
      { key:'bullet_p',       c:0xffdd44 },
      { key:'bullet_e',       c:0xff4444 },
      { key:'bullet_sniper',  c:0x44ffff },
      { key:'bullet_rocket',  c:0xff6600 },
      { key:'bullet_smg',     c:0xaaddff },
      { key:'bullet_lmg',     c:0x44aaff },
      { key:'bullet_grenade', c:0x88ff44, big: true },
    ].forEach(({ key, c, big }) => {
      const g = this.make.graphics({ add: false });
      const r = big ? 8 : 5;
      g.fillStyle(c, 0.4); g.fillCircle(r, r, r);
      g.fillStyle(c); g.fillCircle(r, r, big ? 5 : 3);
      g.fillStyle(0xffffff, 0.7); g.fillCircle(r-1, r-1, big ? 2.5 : 1.5);
      g.generateTexture(key, r*2, r*2); g.destroy();
    });
  }

  makeMine() {
    // Mine pickup / placed mine
    const g = this.make.graphics({ add: false });
    g.fillStyle(0x222222); g.fillCircle(14, 14, 14);
    g.fillStyle(0x444444); g.fillCircle(14, 14, 10);
    g.fillStyle(0xffdd00); g.fillCircle(14, 14, 5);
    g.lineStyle(2, 0xff6600, 0.9);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      g.moveTo(14 + Math.cos(a) * 7, 14 + Math.sin(a) * 7);
      g.lineTo(14 + Math.cos(a) * 13, 14 + Math.sin(a) * 13);
    }
    g.strokePath();
    g.generateTexture('mine', 28, 28); g.destroy();

    // Mine pickup icon
    const g2 = this.make.graphics({ add: false });
    g2.fillStyle(0xffdd00, 0.3); g2.fillCircle(14, 14, 14);
    g2.fillStyle(0x333333); g2.fillCircle(14, 14, 10);
    g2.fillStyle(0xffaa00); g2.fillCircle(14, 14, 5);
    g2.generateTexture('pickup_mine', 28, 28); g2.destroy();
  }

  makePickups() {
    const g1 = this.make.graphics({ add: false });
    g1.fillStyle(0x22aa22); g1.fillRoundedRect(0, 0, 24, 24, 4);
    g1.fillStyle(0xffffff); g1.fillRect(10, 4, 4, 16); g1.fillRect(4, 10, 16, 4);
    g1.generateTexture('pickup_health', 24, 24); g1.destroy();

    const g2 = this.make.graphics({ add: false });
    g2.fillStyle(0xaa8822); g2.fillRoundedRect(0, 0, 24, 18, 3);
    g2.fillStyle(0xffd700); g2.fillRect(4, 6, 16, 6);
    g2.fillStyle(0x664400); g2.fillRect(4, 6, 3, 6); g2.fillRect(10, 6, 3, 6); g2.fillRect(16, 6, 3, 6);
    g2.generateTexture('pickup_ammo', 24, 18); g2.destroy();

    const g3 = this.make.graphics({ add: false });
    g3.fillStyle(0x2244aa); g3.fillRoundedRect(0, 0, 22, 26, 3);
    g3.fillStyle(0x4466cc); g3.fillRoundedRect(3, 3, 16, 10, 2);
    g3.fillStyle(0x3355bb); g3.fillRoundedRect(3, 15, 16, 8, 2);
    g3.generateTexture('pickup_armor', 22, 26); g3.destroy();

    const g4 = this.make.graphics({ add: false });
    g4.fillStyle(0xffd700, 0.3); g4.fillCircle(14, 14, 14);
    g4.fillStyle(0x888888); g4.fillRoundedRect(2, 10, 24, 8, 3);
    g4.fillStyle(0x666666); g4.fillRect(18, 8, 6, 4);
    g4.generateTexture('pickup_weapon', 28, 28); g4.destroy();
  }

  makeExplosion() {
    const g = this.make.graphics({ add: false });
    g.fillStyle(0xff8800, 0.8); g.fillCircle(20, 20, 20);
    g.fillStyle(0xffdd00, 0.7); g.fillCircle(20, 20, 13);
    g.fillStyle(0xffffff, 0.5); g.fillCircle(20, 20, 6);
    g.generateTexture('explosion', 40, 40); g.destroy();
  }

  makeFlash() {
    const g = this.make.graphics({ add: false });
    g.fillStyle(0xffffff, 0.8); g.fillCircle(6, 6, 6);
    g.generateTexture('flash', 12, 12); g.destroy();
  }

  makeIcon() {
    const g = this.make.graphics({ add: false });
    g.fillStyle(0x0d1117); g.fillRoundedRect(0,0,64,64,10);
    g.fillStyle(0x1a2a1a); g.fillRoundedRect(4,4,56,56,8);
    g.fillStyle(0x3a6a3a); g.fillCircle(32, 28, 14);
    g.fillStyle(0x1a3a1a); g.fillCircle(32, 24, 9);
    g.fillStyle(0x888888); g.fillRoundedRect(20, 36, 24, 8, 3); g.fillRect(40, 34, 8, 4);
    g.fillStyle(0xffdd44); g.fillCircle(44, 50, 5);
    g.generateTexture('icon', 64, 64); g.destroy();
  }
}

// =============================================================================
// MENU SCENE
// =============================================================================
class MenuScene extends Phaser.Scene {
  constructor() { super('Menu'); }

  create() {
    this.add.rectangle(W/2, H/2, W, H, 0x050a05);
    const g = this.add.graphics();
    g.lineStyle(1, 0x0a1a0a, 0.6);
    for (let y = 0; y < H; y += 4) { g.moveTo(0,y); g.lineTo(W,y); }
    g.strokePath();

    const card = this.add.rectangle(W/2, 190, 340, 150, 0x0a140a, 0.95);
    card.setStrokeStyle(2, 0x44ff44);
    this.add.text(W/2, 146, 'BLACK OPS', {
      fontSize: '54px', fontFamily: 'Arial Black', color: '#44ff44', fontStyle: 'bold',
    }).setOrigin(0.5);
    this.add.text(W/2, 208, 'TOP-DOWN SHOOTER', {
      fontSize: '20px', fontFamily: 'Arial Black', color: '#88cc88', letterSpacing: 3,
    }).setOrigin(0.5);
    this.add.text(W/2, 242, 'Mobile Edition', {
      fontSize: '15px', fontFamily: 'Arial', color: '#446644', fontStyle: 'italic',
    }).setOrigin(0.5);

    // Weapon showcase (2 columns)
    const weaponKeys = Object.keys(WEAPONS);
    weaponKeys.forEach((k, i) => {
      const w = WEAPONS[k];
      const col2 = i >= 4;
      const x = col2 ? W/2 + 8 : 16;
      const y = 290 + (i % 4) * 50;
      const row = this.add.rectangle(x + 82, y, 156, 42, 0x0a1a0a, 0.80);
      row.setStrokeStyle(1, 0x225522);
      const c = '#' + w.color.toString(16).padStart(6,'0');
      this.add.text(x + 8, y, w.name, { fontSize: '14px', fontFamily: 'Arial Black', color: c }).setOrigin(0, 0.5);
      this.add.text(x + 108, y, `${w.dmg}`, { fontSize: '13px', fontFamily: 'Arial', color: '#aaaaaa' }).setOrigin(0.5, 0.5);
      this.add.text(x + 148, y, `${w.mag}`, { fontSize: '13px', fontFamily: 'Arial', color: '#888888' }).setOrigin(0.5, 0.5);
    });
    // Headers
    this.add.text(W/4, 270, 'SİLAH  HASAR  ŞARJÖR', { fontSize: '10px', fontFamily: 'Arial', color: '#446644' }).setOrigin(0.5);
    this.add.text(W*3/4, 270, 'SİLAH  HASAR  ŞARJÖR', { fontSize: '10px', fontFamily: 'Arial', color: '#446644' }).setOrigin(0.5);

    // Mine info
    const mBg = this.add.rectangle(W/2, 540, 300, 36, 0x0a1a0a, 0.85);
    mBg.setStrokeStyle(1, 0xffaa00);
    this.add.text(W/2, 540, '💣  MAYYN: G tuşu veya düğmeye bas', {
      fontSize: '12px', fontFamily: 'Arial Black', color: '#ffaa00',
    }).setOrigin(0.5);

    const best = localStorage.getItem('blackOpsBest') || 0;
    const bBg = this.add.rectangle(W/2, 600, 240, 42, 0x0a1a0a, 0.85);
    bBg.setStrokeStyle(1, 0x44ff44, 0.6);
    this.add.text(W/2, 600, `⭐  EN İYİ: ${best} PUAN`, {
      fontSize: '18px', fontFamily: 'Arial Black', color: '#44ff44',
    }).setOrigin(0.5);

    const btn  = this.add.rectangle(W/2, 682, 280, 62, 0x226622);
    btn.setStrokeStyle(2, 0x44ff44, 0.8);
    const bTxt = this.add.text(W/2, 682, 'GÖREVE BAŞLA', {
      fontSize: '24px', fontFamily: 'Arial Black', color: '#ffffff', fontStyle: 'bold',
    }).setOrigin(0.5);
    this.tweens.add({ targets: [btn, bTxt], alpha: 0.4, duration: 700, yoyo: true, repeat: -1 });

    this.input.once('pointerdown', () => {
      this.cameras.main.fadeOut(200);
      this.time.delayedCall(200, () => this.scene.start('Game'));
    });
    this.cameras.main.fadeIn(350);
  }
}

// =============================================================================
// GAME SCENE
// =============================================================================
class GameScene extends Phaser.Scene {
  constructor() { super('Game'); }

  create() {
    this.score       = 0;
    this.wave        = 1;
    this.isOver      = false;
    this.waveActive  = false;
    this.waveKills   = 0;
    this.waveTotal   = 0;

    this.pHp         = 100;
    this.pArmor      = 0;
    this.pInvinc     = false;
    this.pAngle      = 0;
    this.px          = W / 2;
    this.py          = H * 0.72;
    this.curWeapon   = 'ar';
    this.weaponState = {};
    Object.keys(WEAPONS).forEach(k => {
      this.weaponState[k] = { ammo: WEAPONS[k].ammo, mag: WEAPONS[k].mag, reloading: false };
    });
    this.fireCd      = 0;

    // Mine system
    this.mineCount   = 3;
    this.mines       = [];
    this.mineCd      = 0;

    this.enemies     = [];
    this.pBullets    = [];
    this.eBullets    = [];
    this.pickups     = [];

    this.lJoy        = { active: false, pid: -1, bx: 0, by: 0, dx: 0, dy: 0 };
    this.rJoy        = { active: false, pid: -1, bx: 0, by: 0, dx: 0, dy: 0 };
    this.rightFiring = false;

    this.buildMap();
    this.buildPlayer();
    this.buildHUD();
    this.buildJoysticks();
    this.buildWeaponButtons();

    this.time.delayedCall(800, () => this.startWave(this.wave));
    this.cameras.main.fadeIn(300);
  }

  // ── Map ────────────────────────────────────────────────────────────────────
  buildMap() {
    this.add.rectangle(W/2, H/2, W, H, PAL.ground).setDepth(0);
    const gfx = this.add.graphics().setDepth(1);
    gfx.lineStyle(1, PAL.groundLine, 0.3);
    for (let x = 0; x < W; x += 32) { gfx.moveTo(x,0); gfx.lineTo(x,H); }
    for (let y = 0; y < H; y += 32) { gfx.moveTo(0,y); gfx.lineTo(W,y); }
    gfx.strokePath();

    this.wallBodies = this.physics.add.staticGroup();
    MAP_WALLS.forEach(([wx, wy, ww, wh]) => {
      gfx.fillStyle(0x000000, 0.30); gfx.fillRect(wx+3, wy+3, ww, wh);
      gfx.fillStyle(PAL.wall);   gfx.fillRect(wx, wy+wh, ww, 6);
      gfx.fillStyle(PAL.wallTop); gfx.fillRect(wx, wy, ww, wh);
      gfx.lineStyle(1, 0x556666, 0.4); gfx.strokeRect(wx, wy, ww, wh);
      const body = this.wallBodies.create(wx + ww/2, wy + wh/2, null);
      body.setVisible(false).setDisplaySize(ww, wh).refreshBody();
    });
  }

  // ── Player ─────────────────────────────────────────────────────────────────
  buildPlayer() {
    this.pShadow = this.add.ellipse(this.px+3, this.py+4, 30, 12, 0x000000, 0.25).setDepth(3);
    this.pSprite = this.add.image(this.px, this.py, 'player').setDepth(6);
    this.barrelGfx = this.add.graphics().setDepth(7);
    this.pBody = this.physics.add.image(this.px, this.py, 'player');
    this.pBody.setVisible(false).setCircle(13).setCollideWorldBounds(false).setDepth(6);
    this.physics.add.collider(this.pBody, this.wallBodies);
  }

  // ── HUD ────────────────────────────────────────────────────────────────────
  buildHUD() {
    // Bottom HUD — taller for 2 rows of weapon buttons
    this.add.rectangle(W/2, H-42, W, 84, PAL.hud, 0.94).setDepth(20);
    this.add.rectangle(W/2, H-84, W, 2, 0x224422).setDepth(21);

    // Top HUD bar
    this.add.rectangle(W/2, 33, W, 66, PAL.hud, 0.92).setDepth(20);
    this.add.rectangle(W/2, 66, W, 2, 0x224422).setDepth(21);

    this.add.rectangle(W/2, 22, 100, 28, 0x0a1a0a, 0.80).setDepth(20);
    this.waveTxt = this.add.text(W/2, 22, 'DALGA 1', {
      fontSize: '15px', fontFamily: 'Arial Black', color: '#44ff44',
    }).setOrigin(0.5).setDepth(21);

    this.scoreTxt = this.add.text(W-12, 22, '0', {
      fontSize: '22px', fontFamily: 'Arial Black', color: '#ffffff',
    }).setOrigin(1, 0.5).setDepth(21);

    this.add.text(14, 48, 'CAN', { fontSize:'10px', fontFamily:'Arial Black', color:'#22aa22' }).setDepth(21);
    this.add.rectangle(67, 48, 102, 10, 0x222222, 0.85).setDepth(20);
    this.hpFill = this.add.rectangle(16, 48, 100, 7, 0x22cc22).setOrigin(0, 0.5).setDepth(21);

    this.add.text(14, 61, 'ZIRH', { fontSize:'10px', fontFamily:'Arial Black', color:'#2244aa' }).setDepth(21);
    this.add.rectangle(67, 61, 102, 8, 0x222222, 0.85).setDepth(20);
    this.armorFill = this.add.rectangle(16, 61, 0, 5, 0x4466ff).setOrigin(0, 0.5).setDepth(21);

    this.killTxt = this.add.text(W/2-46, 48, 'DÜŞMAN: 0', {
      fontSize: '12px', fontFamily: 'Arial Black', color: '#ff4444',
    }).setOrigin(0, 0.5).setDepth(21);

    this.weaponNameTxt = this.add.text(W-14, 48, WEAPONS[this.curWeapon].name, {
      fontSize: '13px', fontFamily: 'Arial Black', color: '#ffdd44',
    }).setOrigin(1, 0.5).setDepth(21);

    this.ammoTxt = this.add.text(W-14, 62, '', {
      fontSize: '12px', fontFamily: 'Arial Black', color: '#cccccc',
    }).setOrigin(1, 0.5).setDepth(21);
    this.updateAmmoHUD();

    // Mine count HUD (top-left area)
    this.mineHudBg = this.add.rectangle(40, 78, 70, 18, 0x221100, 0.85).setDepth(20);
    this.mineTxt = this.add.text(40, 78, `MAYYN: ${this.mineCount}`, {
      fontSize: '11px', fontFamily: 'Arial Black', color: '#ffaa00',
    }).setOrigin(0.5).setDepth(21);

    // Reload bar
    this.reloadBg   = this.add.rectangle(W/2, H*0.5-28, 140, 14, 0x000000, 0.70).setDepth(18).setVisible(false);
    this.reloadFill = this.add.rectangle(W/2-69, H*0.5-28, 0, 10, 0xffdd44).setOrigin(0,0.5).setDepth(19).setVisible(false);
    this.reloadLbl  = this.add.text(W/2, H*0.5-28, 'YENİDEN DOLDURULUYOR', {
      fontSize:'11px', fontFamily:'Arial Black', color:'#ffdd44',
    }).setOrigin(0.5).setDepth(20).setVisible(false);

    // Kill feed
    this.killFeed = [];
    for (let i = 0; i < 4; i++) {
      this.killFeed.push(this.add.text(14, 90 + i * 18, '', {
        fontSize: '12px', fontFamily: 'Arial', color: '#ff8888',
      }).setDepth(21).setAlpha(0));
    }

    // Wave announcement
    this.waveAnn = this.add.text(W/2, H*0.42, '', {
      fontSize: '48px', fontFamily: 'Arial Black', color: '#44ff44',
      stroke: '#000000', strokeThickness: 5,
    }).setOrigin(0.5).setAlpha(0).setDepth(22);
  }

  updateHUD() {
    const hp = Math.max(0, this.pHp);
    this.hpFill.setScale(hp / 100, 1);
    this.hpFill.setFillStyle(hp > 50 ? 0x22cc22 : hp > 25 ? 0xeecc00 : 0xee2222);
    const armor = Math.max(0, this.pArmor);
    this.armorFill.setScale(armor / 100, 1);
    this.updateAmmoHUD();
    const alive = this.enemies.filter(e => e.alive).length;
    this.killTxt.setText(`DÜŞMAN: ${alive}`);
    this.mineTxt.setText(`MAYYN: ${this.mineCount}`);
  }

  updateAmmoHUD() {
    const ws = this.weaponState[this.curWeapon];
    const w  = WEAPONS[this.curWeapon];
    const magStr = ws.reloading ? 'DOLDURUYOR...' : `${ws.mag} / ${ws.ammo}`;
    this.ammoTxt.setText(magStr);
    this.weaponNameTxt.setText(w.name);
    this.weaponNameTxt.setColor('#' + w.color.toString(16).padStart(6,'0'));
  }

  addKillFeed(text) {
    this.killFeed.forEach((t, i) => { if(i < 3) { this.killFeed[3-i].setText(this.killFeed[2-i].text).setAlpha(this.killFeed[2-i].alpha * 0.8); } });
    this.killFeed[0].setText(text).setAlpha(1);
    this.tweens.add({ targets: this.killFeed[0], alpha: 0, duration: 3500, delay: 1500 });
  }

  // ── Joysticks ──────────────────────────────────────────────────────────────
  buildJoysticks() {
    const makeJoy = () => ({
      base:  this.add.circle(0,0,52,0xffffff,0.08).setDepth(25).setVisible(false),
      ring:  (() => { const c=this.add.circle(0,0,52,0,0).setDepth(25).setVisible(false); c.setStrokeStyle(1.5,0x44ff44,0.40); return c; })(),
      stick: this.add.circle(0,0,26,0x44ff44,0.50).setDepth(26).setVisible(false),
    });
    this.joyVisL = makeJoy();
    this.joyVisR = makeJoy();

    this.input.on('pointerdown', ptr => {
      if (this.isOver) return;
      const isLeft = ptr.x < W / 2;
      if (isLeft && this.lJoy.pid === -1) {
        this.lJoy.pid = ptr.id; this.lJoy.bx = ptr.x; this.lJoy.by = ptr.y;
        this.lJoy.dx  = 0; this.lJoy.dy = 0;
        [this.joyVisL.base, this.joyVisL.ring, this.joyVisL.stick].forEach(o => o.setPosition(ptr.x, ptr.y).setVisible(true));
      } else if (!isLeft && this.rJoy.pid === -1) {
        this.rJoy.pid = ptr.id; this.rJoy.bx = ptr.x; this.rJoy.by = ptr.y;
        this.rJoy.dx  = 0; this.rJoy.dy = 0;
        this.rightFiring = true;
        [this.joyVisR.base, this.joyVisR.ring, this.joyVisR.stick].forEach(o => o.setPosition(ptr.x, ptr.y).setVisible(true));
      }
    });

    this.input.on('pointermove', ptr => {
      const processJoy = (joy, vis) => {
        if (ptr.id !== joy.pid) return;
        const dx = ptr.x - joy.bx, dy = ptr.y - joy.by;
        const d  = Math.hypot(dx, dy), R = 50;
        const a  = Math.atan2(dy, dx);
        joy.dx = d > 6 ? Math.cos(a) : 0;
        joy.dy = d > 6 ? Math.sin(a) : 0;
        joy.active = d > 6;
        const cr = Math.min(d, R);
        vis.stick.setPosition(joy.bx + Math.cos(a)*cr, joy.by + Math.sin(a)*cr);
      };
      processJoy(this.lJoy, this.joyVisL);
      processJoy(this.rJoy, this.joyVisR);
    });

    const endJoy = ptr => {
      if (ptr.id === this.lJoy.pid) {
        this.lJoy.pid=-1; this.lJoy.active=false; this.lJoy.dx=0; this.lJoy.dy=0;
        [this.joyVisL.base, this.joyVisL.ring, this.joyVisL.stick].forEach(o=>o.setVisible(false));
      }
      if (ptr.id === this.rJoy.pid) {
        this.rJoy.pid=-1; this.rJoy.active=false; this.rJoy.dx=0; this.rJoy.dy=0;
        this.rightFiring = false;
        [this.joyVisR.base, this.joyVisR.ring, this.joyVisR.stick].forEach(o=>o.setVisible(false));
      }
    };
    this.input.on('pointerup', endJoy);
    this.input.on('pointerupoutside', endJoy);

    this.keys = this.input.keyboard.addKeys({
      w:'W',s:'S',a:'A',d:'D', up:'UP',down:'DOWN',left:'LEFT',right:'RIGHT',
      r:'R', g:'G', space:'SPACE',
      one:'ONE',two:'TWO',three:'THREE',four:'FOUR',five:'FIVE',six:'SIX',seven:'SEVEN',eight:'EIGHT',
    });
  }

  // ── Weapon Buttons (2 rows of 4) ──────────────────────────────────────────
  buildWeaponButtons() {
    const weaponKeys = Object.keys(WEAPONS); // 8 weapons
    // Row 1 (indices 0-3), Row 2 (indices 4-7)
    const rowXs = [49, 133, 217, 301];
    const rowYs = [H - 60, H - 28];

    this.weaponBtnObjects = {};

    weaponKeys.forEach((key, i) => {
      const row = Math.floor(i / 4);
      const col = i % 4;
      const bx  = rowXs[col];
      const by  = rowYs[row];
      const w   = WEAPONS[key];
      const bg  = this.add.rectangle(bx, by, 74, 24, 0x0a1a0a, 0.88).setDepth(22).setInteractive();
      bg.setStrokeStyle(1.5, key === this.curWeapon ? 0x44ff44 : 0x224422);
      const col2 = '#' + w.color.toString(16).padStart(6,'0');
      const t = this.add.text(bx, by, w.name.substring(0,7), {
        fontSize: '10px', fontFamily: 'Arial Black',
        color: key === this.curWeapon ? col2 : '#445544',
      }).setOrigin(0.5).setDepth(23);
      bg.on('pointerdown', () => this.switchWeapon(key));
      bg._wkey = key; bg._txt = t;
      this.weaponBtnObjects[key] = bg;
    });

    // Mine button — right side spanning both rows
    const mineBg = this.add.rectangle(360, H-44, 52, 52, 0x221100, 0.90).setDepth(22).setInteractive();
    mineBg.setStrokeStyle(1.5, 0xffaa00, 0.80);
    this.add.image(360, H-50, 'mine').setDepth(23).setScale(0.85);
    this.mineBtnTxt = this.add.text(360, H-26, `MAYYN\n[${this.mineCount}]`, {
      fontSize: '9px', fontFamily: 'Arial Black', color: '#ffaa00', align: 'center',
    }).setOrigin(0.5).setDepth(23);
    mineBg.on('pointerdown', () => this.dropMine());
  }

  switchWeapon(key) {
    if (key === this.curWeapon) return;
    this.curWeapon = key;
    Object.keys(WEAPONS).forEach(k => {
      const btn = this.weaponBtnObjects[k];
      if (!btn) return;
      const w = WEAPONS[k];
      const col = '#' + w.color.toString(16).padStart(6,'0');
      btn.setStrokeStyle(1.5, k === key ? 0x44ff44 : 0x224422);
      btn._txt.setColor(k === key ? col : '#445544');
    });
    this.updateAmmoHUD();
  }

  // ── Mine System ────────────────────────────────────────────────────────────
  dropMine() {
    if (this.mineCount <= 0 || this.mineCd > 0 || this.isOver) return;
    this.mineCount--;
    this.mineCd = 600;
    SFX.mine();

    const mx = this.px + (Math.random()-0.5)*10;
    const my = this.py + (Math.random()-0.5)*10;
    const sprite = this.add.image(mx, my, 'mine').setDepth(2).setScale(0.9);
    // Blink effect to indicate armed
    this.tweens.add({ targets: sprite, alpha: 0.3, duration: 400, yoyo: true, repeat: 2 });
    const warn = this.add.circle(mx, my, 26, 0xff6600, 0.15).setDepth(2);

    this.mines.push({ x: mx, y: my, sprite, warn, armed: false, armTimer: 800 });
    this.mineTxt.setText(`MAYYN: ${this.mineCount}`);
    this.mineBtnTxt.setText(`MAYYN\n[${this.mineCount}]`);
    this.updateHUD();
  }

  triggerMine(mine) {
    if (!mine.alive) return;
    mine.alive = false;
    mine.sprite.destroy();
    mine.warn.destroy();
    this.explodeMine(mine.x, mine.y);
  }

  explodeMine(x, y) {
    SFX.bigExplosion();
    this.cameras.main.shake(400, 0.025);
    // Big explosion visual
    const e1 = this.add.image(x, y, 'explosion').setDepth(10).setScale(0.3);
    this.tweens.add({ targets: e1, scale: 4.5, alpha: 0, duration: 600, ease:'Cubic.easeOut', onComplete:()=>e1.destroy() });
    // Secondary explosions
    for (let i = 0; i < 5; i++) {
      const ox = x + (Math.random()-0.5)*60, oy = y + (Math.random()-0.5)*60;
      this.time.delayedCall(i * 80, () => {
        const e2 = this.add.image(ox, oy, 'explosion').setDepth(10).setScale(0.4);
        this.tweens.add({ targets:e2, scale:2.5, alpha:0, duration:400, ease:'Cubic.easeOut', onComplete:()=>e2.destroy() });
      });
    }
    // Shrapnel particles
    for (let i = 0; i < 12; i++) {
      const p = this.add.circle(x, y, 4+Math.random()*5, [0xff8800,0xffdd00,0xff2200,0xffffff][i%4]).setDepth(11);
      const a = (i/12)*Math.PI*2;
      this.tweens.add({ targets:p, x:x+Math.cos(a)*90, y:y+Math.sin(a)*90, alpha:0, scale:0, duration:500, onComplete:()=>p.destroy() });
    }
    // AoE damage (radius 100)
    const RADIUS = 100;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const d = Phaser.Math.Distance.Between(x, y, e.x, e.y);
      if (d < RADIUS) {
        const falloff = 1 - d / RADIUS;
        this.damageEnemy(e, Math.floor(200 * falloff));
      }
    }
    // Player nearby?
    if (Phaser.Math.Distance.Between(x, y, this.px, this.py) < RADIUS) {
      const falloff = 1 - Phaser.Math.Distance.Between(x, y, this.px, this.py) / RADIUS;
      this.damagePlayer(Math.floor(30 * falloff));
    }
  }

  // ── Wave System ────────────────────────────────────────────────────────────
  startWave(wave) {
    this.waveActive = false;
    this.waveKills  = 0;
    const waveIdx   = Math.min(wave - 1, WAVES.length - 1);
    const waveDef   = WAVES[waveIdx];
    const scale = wave > WAVES.length ? 1 + (wave - WAVES.length) * 0.3 : 1;

    let total = 0;
    waveDef.forEach(entry => { total += Math.ceil(entry.n * scale); });
    this.waveTotal = total;

    // Bonus mine every 3 waves
    if (wave % 3 === 0) {
      this.mineCount = Math.min(this.mineCount + 2, 9);
      this.mineTxt.setText(`MAYYN: ${this.mineCount}`);
      this.mineBtnTxt.setText(`MAYYN\n[${this.mineCount}]`);
      const popup = this.add.text(W/2, H/2, '+2 MAYYN', {
        fontSize: '28px', fontFamily: 'Arial Black', color: '#ffaa00', stroke: '#000', strokeThickness: 3,
      }).setOrigin(0.5).setDepth(22);
      this.tweens.add({ targets: popup, y: popup.y - 60, alpha: 0, duration: 1400, onComplete: () => popup.destroy() });
    }

    this.waveTxt.setText(`DALGA ${wave}`);
    this.waveAnn.setText(`DALGA ${wave}`);
    this.tweens.add({
      targets: this.waveAnn, alpha: { from: 0, to: 1 }, duration: 250,
      yoyo: true, hold: 900, onComplete: () => this.waveAnn.setAlpha(0),
    });

    let spawnIdx = 0;
    waveDef.forEach(entry => {
      const count = Math.ceil(entry.n * scale);
      for (let i = 0; i < count; i++) {
        this.time.delayedCall(spawnIdx * 380 + 500, () => {
          if (!this.isOver) this.spawnEnemy(entry.type);
        });
        spawnIdx++;
      }
    });
    this.waveActive = true;
  }

  spawnEnemy(typeName) {
    const type   = ENEMY_TYPES[typeName];
    const spawn  = SPAWN_POINTS[Math.floor(Math.random() * SPAWN_POINTS.length)];
    const ex     = spawn.x + (Math.random() - 0.5) * 40;
    const ey     = spawn.y + (Math.random() - 0.5) * 40;
    const s      = type.size;

    const shadow  = this.add.ellipse(ex+3, ey+4, s*2.4, s*0.9, 0x000000, 0.22).setDepth(3);
    const sprite  = this.add.image(ex, ey, `enemy_${typeName}`).setDepth(5);
    const hpBg   = this.add.rectangle(ex, ey - s - 6, s*3, 5, 0x222222, 0.85).setDepth(8);
    const hpBar  = this.add.rectangle(ex - s*1.5, ey - s - 6, s*3, 3, 0xff2222).setOrigin(0, 0.5).setDepth(9);
    const body   = this.physics.add.image(ex, ey, `enemy_${typeName}`).setVisible(false).setCircle(s).setDepth(5);
    this.physics.add.collider(body, this.wallBodies);

    const e = { typeName, type, hp: type.hp, maxHp: type.hp, alive: true,
      x: ex, y: ey, angle: 0, fireCd: Math.random() * type.rate, ramCd: 0,
      sprite, shadow, hpBg, hpBar, body };
    this.enemies.push(e);
  }

  // ── Shooting ───────────────────────────────────────────────────────────────
  firePlayer(angle) {
    const w   = WEAPONS[this.curWeapon];
    const ws  = this.weaponState[this.curWeapon];
    if (ws.reloading || ws.mag <= 0) { if (!ws.reloading && ws.ammo > 0) this.startReload(); return; }

    for (let p = 0; p < w.pellets; p++) {
      const spread  = (Math.random() - 0.5) * w.spread;
      const a       = angle + spread;
      const bx      = this.px + Math.cos(a) * 20;
      const by      = this.py + Math.sin(a) * 20;

      let bulKey = 'bullet_p';
      if (this.curWeapon === 'sniper')  bulKey = 'bullet_sniper';
      else if (this.curWeapon === 'rocket')  bulKey = 'bullet_rocket';
      else if (this.curWeapon === 'smg')     bulKey = 'bullet_smg';
      else if (this.curWeapon === 'lmg')     bulKey = 'bullet_lmg';
      else if (this.curWeapon === 'grenade') bulKey = 'bullet_grenade';

      const img  = this.add.image(bx, by, bulKey).setDepth(7).setRotation(a + Math.PI/2);
      const body = this.physics.add.image(bx, by, bulKey).setVisible(false).setDepth(7);
      body.setVelocity(Math.cos(a)*w.speed, Math.sin(a)*w.speed);

      const isGrenade = !!w.isGrenade;
      const isRocket  = this.curWeapon === 'rocket';

      this.physics.add.collider(body, this.wallBodies, () => {
        if (isGrenade && img.active) {
          this.grenadeExplode(body.x, body.y);
        }
        if (img.active)  img.destroy();
        if (body.active) body.destroy();
      });
      this.pBullets.push({ img, body, dmg: w.dmg, life: w.range / w.speed * 1000 + 200, isRocket, isGrenade });
    }

    ws.mag--;
    this.fireCd = w.rate;
    SFX.shoot(this.curWeapon);
    this.updateAmmoHUD();

    const flash = this.add.image(this.px + Math.cos(angle)*24, this.py + Math.sin(angle)*24, 'flash').setDepth(8).setScale(1.5);
    this.tweens.add({ targets: flash, scale: 0, alpha: 0, duration: 80, onComplete: () => flash.destroy() });

    if (ws.mag <= 0 && ws.ammo > 0) this.startReload();
  }

  grenadeExplode(x, y) {
    SFX.bigExplosion();
    this.cameras.main.shake(350, 0.022);
    const e1 = this.add.image(x, y, 'explosion').setDepth(10).setScale(0.4);
    this.tweens.add({ targets:e1, scale:3.5, alpha:0, duration:500, ease:'Cubic.easeOut', onComplete:()=>e1.destroy() });
    for (let i=0; i<10; i++) {
      const p = this.add.circle(x, y, 3+Math.random()*4, [0xff8800,0xffdd00,0xff2200][i%3]).setDepth(11);
      const a = (i/10)*Math.PI*2;
      this.tweens.add({ targets:p, x:x+Math.cos(a)*70, y:y+Math.sin(a)*70, alpha:0, scale:0, duration:400, onComplete:()=>p.destroy() });
    }
    const RADIUS = 75;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const d = Phaser.Math.Distance.Between(x, y, e.x, e.y);
      if (d < RADIUS) {
        const falloff = 1 - d / RADIUS;
        this.damageEnemy(e, Math.floor(130 * falloff));
      }
    }
    if (Phaser.Math.Distance.Between(x, y, this.px, this.py) < RADIUS * 0.5) {
      this.damagePlayer(20);
    }
  }

  fireEnemy(e) {
    const angle = Phaser.Math.Angle.Between(e.x, e.y, this.px, this.py);
    const spread = (Math.random() - 0.5) * 0.12;
    const a = angle + spread;
    const img  = this.add.image(e.x, e.y, 'bullet_e').setDepth(7).setRotation(a + Math.PI/2);
    const body = this.physics.add.image(e.x, e.y, 'bullet_e').setVisible(false);
    body.setVelocity(Math.cos(a)*280, Math.sin(a)*280);
    this.physics.add.collider(body, this.wallBodies, () => {
      if (img.active) img.destroy();
      if (body.active) body.destroy();
    });
    this.eBullets.push({ img, body, dmg: e.type.dmg, life: 1800 });
  }

  startReload() {
    const ws = this.weaponState[this.curWeapon];
    if (ws.reloading || ws.ammo <= 0) return;
    ws.reloading = true;
    SFX.reload();
    const w = WEAPONS[this.curWeapon];
    this.reloadBg.setVisible(true);
    this.reloadFill.setVisible(true).setSize(0, 10);
    this.reloadLbl.setVisible(true);
    this.updateAmmoHUD();
    this.tweens.add({
      targets: this.reloadFill, displayWidth: 138, duration: w.reload,
      onComplete: () => {
        const add = Math.min(w.mag - ws.mag, ws.ammo);
        ws.ammo -= add; ws.mag += add;
        ws.reloading = false;
        this.reloadBg.setVisible(false);
        this.reloadFill.setVisible(false);
        this.reloadLbl.setVisible(false);
        this.updateAmmoHUD();
      },
    });
  }

  // ── Pickups ────────────────────────────────────────────────────────────────
  spawnPickup(x, y) {
    if (Math.random() > 0.50) return;
    const types = ['health', 'ammo', 'armor', 'mine'];
    const weights = [0.35, 0.35, 0.20, 0.10];
    const r = Math.random();
    let cum = 0, t = 'health';
    for (let i = 0; i < types.length; i++) { cum += weights[i]; if (r < cum) { t = types[i]; break; } }

    const img = this.add.image(x, y, `pickup_${t}`).setDepth(4);
    this.tweens.add({ targets: img, y: y - 5, duration: 800, yoyo: true, repeat: -1 });
    this.pickups.push({ img, type: t, x, y, alive: true });
  }

  checkPickups() {
    for (const p of this.pickups) {
      if (!p.alive) continue;
      if (Phaser.Math.Distance.Between(this.px, this.py, p.x, p.y) < 24) {
        p.alive = false;
        SFX.pickup();
        let label = '';
        if (p.type === 'health') { this.pHp = Math.min(100, this.pHp + 30); label = '+30 CAN'; }
        else if (p.type === 'armor') { this.pArmor = Math.min(100, this.pArmor + 40); label = '+40 ZIRH'; }
        else if (p.type === 'mine') {
          this.mineCount = Math.min(this.mineCount + 1, 9);
          this.mineBtnTxt.setText(`MAYYN\n[${this.mineCount}]`);
          label = '+1 MAYYN';
        } else {
          const ws = this.weaponState[this.curWeapon];
          ws.ammo = Math.min(ws.ammo + WEAPONS[this.curWeapon].mag, WEAPONS[this.curWeapon].ammo);
          label = '+MERMI';
        }
        const color = p.type==='health'?'#44ff44':p.type==='armor'?'#4466ff':p.type==='mine'?'#ffaa00':'#ffdd44';
        const popup = this.add.text(p.x, p.y - 10, label, {
          fontSize: '16px', fontFamily: 'Arial Black', color, stroke: '#000', strokeThickness: 2,
        }).setOrigin(0.5).setDepth(16);
        this.tweens.add({ targets: popup, y: popup.y-40, alpha:0, duration:700, onComplete:()=>popup.destroy() });
        p.img.destroy();
        this.updateHUD();
      }
    }
  }

  // ── Damage ─────────────────────────────────────────────────────────────────
  damagePlayer(amount) {
    if (this.pInvinc) return;
    let remaining = amount;
    if (this.pArmor > 0) {
      const absorbed = Math.min(this.pArmor, remaining * 0.6);
      this.pArmor -= absorbed; remaining -= absorbed;
    }
    this.pHp -= remaining;
    this.updateHUD();
    SFX.hit();
    this.cameras.main.shake(120, 0.012);
    this.cameras.main.flash(60, 180, 0, 0, false);
    this.pInvinc = true;
    let ct = 0;
    this.time.addEvent({ delay: 70, repeat: 6, callback: () => {
      ct++; this.pSprite.setAlpha(ct%2===0 ? 1 : 0.2);
    }});
    this.time.delayedCall(520, () => { this.pInvinc=false; this.pSprite.setAlpha(1); });
    if (this.pHp <= 0) this.endGame();
  }

  damageEnemy(e, amount) {
    e.hp -= amount;
    const r = Math.max(0, e.hp / e.maxHp);
    e.hpBar.setScale(r, 1);
    this.tweens.add({ targets: e.sprite, alpha: 0.3, duration: 60, yoyo: true });
    if (e.hp <= 0) this.killEnemy(e);
  }

  killEnemy(e) {
    if (!e.alive) return;
    e.alive = false;
    this.score += e.type.reward;
    this.waveKills++;
    this.scoreTxt.setText(this.score.toString());
    this.tweens.add({ targets: this.scoreTxt, scale: 1.3, duration: 80, yoyo: true });
    this.explode(e.x, e.y);
    this.addKillFeed(`${e.type.name} öldürüldü! +${e.type.reward}`);
    this.spawnPickup(e.x, e.y);
    e.sprite.destroy(); e.shadow.destroy(); e.hpBg.destroy(); e.hpBar.destroy();
    if (e.body.active) e.body.destroy();
    const idx = this.enemies.indexOf(e);
    if (idx !== -1) this.enemies.splice(idx, 1);
    if (this.waveKills >= this.waveTotal) {
      this.wave++;
      this.time.delayedCall(2000, () => { if (!this.isOver) this.startWave(this.wave); });
    }
  }

  explode(x, y) {
    const exp = this.add.image(x, y, 'explosion').setDepth(10).setScale(0.5);
    this.tweens.add({ targets: exp, scale: 2.5, alpha: 0, duration: 400, ease:'Cubic.easeOut', onComplete:()=>exp.destroy() });
    for (let i=0; i<8; i++) {
      const p = this.add.circle(x, y, 3+Math.random()*4, [0xff8800,0xffdd00,0xff2200][i%3]).setDepth(11);
      const a = (i/8)*Math.PI*2;
      this.tweens.add({ targets:p, x:x+Math.cos(a)*30, y:y+Math.sin(a)*30, alpha:0, scale:0, duration:350, onComplete:()=>p.destroy() });
    }
    SFX.explosion();
  }

  // ── Update ─────────────────────────────────────────────────────────────────
  update(_, delta) {
    if (this.isOver) return;
    const dt = delta / 1000;

    // Mine cooldown
    this.mineCd = Math.max(0, this.mineCd - delta);

    // Keyboard
    let kx = 0, ky = 0;
    if (this.keys.a.isDown || this.keys.left.isDown)  kx = -1;
    if (this.keys.d.isDown || this.keys.right.isDown) kx =  1;
    if (this.keys.w.isDown || this.keys.up.isDown)    ky = -1;
    if (this.keys.s.isDown || this.keys.down.isDown)  ky =  1;
    if (kx !== 0 || ky !== 0) {
      const len = Math.hypot(kx, ky) || 1;
      this.lJoy.dx = kx/len; this.lJoy.dy = ky/len; this.lJoy.active = true;
    } else if (!this.lJoy.active) { this.lJoy.dx = 0; this.lJoy.dy = 0; }

    if (Phaser.Input.Keyboard.JustDown(this.keys.r)) this.startReload();
    if (Phaser.Input.Keyboard.JustDown(this.keys.g)) this.dropMine();

    const wKeys = ['one','two','three','four','five','six','seven','eight'];
    wKeys.forEach((k, i) => {
      if (this.keys[k] && Phaser.Input.Keyboard.JustDown(this.keys[k])) {
        const wk = Object.keys(WEAPONS)[i];
        if (wk) this.switchWeapon(wk);
      }
    });

    // Player movement
    const speed = 148;
    if (this.lJoy.active || kx !== 0 || ky !== 0) {
      this.pBody.setVelocity(this.lJoy.dx * speed, this.lJoy.dy * speed);
      const movAngle = Math.atan2(this.lJoy.dy, this.lJoy.dx);
      const diff = Phaser.Math.Angle.Wrap(movAngle - this.pAngle);
      this.pAngle += diff * 0.22;
    } else {
      this.pBody.setVelocity(0, 0);
    }

    this.px = this.pBody.x; this.py = this.pBody.y;
    this.pSprite.setPosition(this.px, this.py).setRotation(this.pAngle + Math.PI/2);
    this.pShadow.setPosition(this.px+3, this.py+4);

    // Aim & fire
    const nearestForAim = this.nearestEnemy();
    let aimAngle = this.pAngle;
    if (this.rJoy.active && (this.rJoy.dx !== 0 || this.rJoy.dy !== 0)) {
      aimAngle = Math.atan2(this.rJoy.dy, this.rJoy.dx);
    } else if (nearestForAim) {
      aimAngle = Phaser.Math.Angle.Between(this.px, this.py, nearestForAim.x, nearestForAim.y);
    }

    // Barrel graphic
    this.barrelGfx.clear();
    const wep = WEAPONS[this.curWeapon];
    this.barrelGfx.lineStyle(3, wep.color, 0.9);
    this.barrelGfx.moveTo(this.px + Math.cos(aimAngle)*14, this.py + Math.sin(aimAngle)*14);
    this.barrelGfx.lineTo(this.px + Math.cos(aimAngle)*28, this.py + Math.sin(aimAngle)*28);
    this.barrelGfx.strokePath();

    this.fireCd -= delta;
    const autoFire = nearestForAim !== null;
    const spaceDown = this.keys.space && this.keys.space.isDown;
    if ((this.rightFiring || autoFire || spaceDown) && this.fireCd <= 0) this.firePlayer(aimAngle);

    // Enemies
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const dx   = this.px - e.x, dy = this.py - e.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 0.1) continue;
      const ang  = Math.atan2(dy, dx);
      const CHASE = e.typeName === 'runner' ? 50 : e.typeName === 'sniper' ? 200 : 80;
      if (dist > CHASE + 20) {
        e.body.setVelocity(Math.cos(ang)*e.type.speed, Math.sin(ang)*e.type.speed);
      } else if (dist < CHASE - 20) {
        e.body.setVelocity(-Math.cos(ang)*e.type.speed*0.4, -Math.sin(ang)*e.type.speed*0.4);
      } else {
        e.body.setVelocity(0, 0);
      }
      e.x = e.body.x; e.y = e.body.y;
      const eDiff = Phaser.Math.Angle.Wrap(ang - e.angle);
      e.angle += eDiff * 0.18;
      e.sprite.setPosition(e.x, e.y).setRotation(e.angle + Math.PI/2);
      e.shadow.setPosition(e.x+3, e.y+4);
      e.hpBg.setPosition(e.x, e.y - e.type.size - 6);
      e.hpBar.setPosition(e.x - e.type.size*1.5, e.y - e.type.size - 6);
      e.fireCd -= delta;
      if (e.fireCd <= 0 && dist < e.type.size * 25 + 200) {
        e.fireCd = e.type.rate + Math.random() * 400;
        this.fireEnemy(e);
      }
      e.ramCd = Math.max(0, e.ramCd - delta);
      if (dist < e.type.size + 16 && e.ramCd === 0 && !this.pInvinc) {
        e.ramCd = 800;
        this.damagePlayer(e.type.dmg * 0.7);
      }
    }

    // Mine arming + proximity check
    for (const mine of this.mines) {
      if (!mine.alive && mine.alive !== false) continue;
      if (mine.alive === undefined) continue;
      if (!mine.alive) continue;
      mine.armTimer -= delta;
      if (!mine.armed && mine.armTimer <= 0) mine.armed = true;
      if (!mine.armed) continue;
      for (const e of this.enemies) {
        if (!e.alive) continue;
        if (Phaser.Math.Distance.Between(mine.x, mine.y, e.x, e.y) < 28) {
          this.triggerMine(mine);
          break;
        }
      }
    }

    // Player bullets
    for (let i = this.pBullets.length - 1; i >= 0; i--) {
      const b = this.pBullets[i];
      b.life -= delta;
      if (!b.body.active || b.life <= 0) {
        if (b.isGrenade && b.body.active) this.grenadeExplode(b.body.x, b.body.y);
        if (b.img.active)  b.img.destroy();
        if (b.body.active) b.body.destroy();
        this.pBullets.splice(i, 1);
        continue;
      }
      b.img.setPosition(b.body.x, b.body.y);
      // Grenade — rotate sprite as it flies
      if (b.isGrenade) b.img.setRotation(b.img.rotation + delta * 0.004);
      for (const e of this.enemies) {
        if (!e.alive) continue;
        if (Phaser.Math.Distance.Between(b.body.x, b.body.y, e.x, e.y) < e.type.size + 6) {
          if (b.isRocket)  { this.explode(b.body.x, b.body.y); this.cameras.main.shake(300, 0.02); this.damageEnemy(e, b.dmg); }
          else if (b.isGrenade) { this.grenadeExplode(b.body.x, b.body.y); }
          else { this.damageEnemy(e, b.dmg); }
          if (b.img.active)  b.img.destroy();
          if (b.body.active) b.body.destroy();
          this.pBullets.splice(i, 1);
          break;
        }
      }
    }

    // Enemy bullets
    for (let i = this.eBullets.length - 1; i >= 0; i--) {
      const b = this.eBullets[i];
      b.life -= delta;
      if (!b.body.active || b.life <= 0) {
        if (b.img.active)  b.img.destroy();
        if (b.body.active) b.body.destroy();
        this.eBullets.splice(i, 1);
        continue;
      }
      b.img.setPosition(b.body.x, b.body.y);
      if (!this.pInvinc && Phaser.Math.Distance.Between(b.body.x, b.body.y, this.px, this.py) < 18) {
        if (b.img.active)  b.img.destroy();
        if (b.body.active) b.body.destroy();
        this.eBullets.splice(i, 1);
        this.damagePlayer(b.dmg);
      }
    }

    this.checkPickups();
  }

  nearestEnemy() {
    let best = null, bestD = Infinity;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const d = Phaser.Math.Distance.Between(this.px, this.py, e.x, e.y);
      if (d < bestD) { bestD = d; best = e; }
    }
    return best;
  }

  endGame() {
    if (this.isOver) return;
    this.isOver = true;
    const best = parseInt(localStorage.getItem('blackOpsBest') || 0);
    if (this.score > best) localStorage.setItem('blackOpsBest', this.score);
    SFX.death();
    this.explode(this.px, this.py);
    this.explode(this.px - 12, this.py + 8);
    this.tweens.add({ targets: [this.pSprite, this.pShadow], alpha: 0, duration: 500 });
    this.cameras.main.shake(600, 0.030);
    this.time.delayedCall(1000, () => {
      this.cameras.main.fadeOut(300);
      this.time.delayedCall(300, () => this.scene.start('GameOver', { score: this.score, wave: this.wave }));
    });
  }
}

// =============================================================================
// GAME OVER SCENE
// =============================================================================
class GameOverScene extends Phaser.Scene {
  constructor() { super('GameOver'); }
  init(d) { this.finalScore = d.score||0; this.finalWave = d.wave||1; }

  create() {
    this.add.rectangle(W/2, H/2, W, H, 0x050a05);
    const g = this.add.graphics();
    g.lineStyle(1, 0x0a1a0a, 0.5);
    for (let y = 0; y < H; y += 4) { g.moveTo(0,y); g.lineTo(W,y); }
    g.strokePath();
    this.add.rectangle(W/2, H/2, W, H, 0x0a0005, 0.60);

    const card = this.add.rectangle(W/2, 268, 320, 160, 0x0a1a0a, 0.94);
    card.setStrokeStyle(2, 0x884422).setScale(0);
    this.tweens.add({ targets: card, scale:1, duration:420, ease:'Back.easeOut' });

    this.add.text(W/2, 238, 'DEVRE DIŞI', { fontSize:'52px', fontFamily:'Arial Black', color:'#ff2222', fontStyle:'bold', stroke:'#440000', strokeThickness:4 }).setOrigin(0.5).setAlpha(0);
    this.add.text(W/2, 298, 'KALDİN', { fontSize:'38px', fontFamily:'Arial Black', color:'#888888', stroke:'#222', strokeThickness:3 }).setOrigin(0.5).setAlpha(0);
    this.tweens.add({ targets: this.children.getChildren().slice(-2), alpha:1, duration:300, delay:200 });

    const sBg = this.add.rectangle(W/2, 432, 260, 120, 0x0a1a0a, 0.90);
    sBg.setStrokeStyle(2, 0x224422).setAlpha(0);
    this.tweens.add({ targets: sBg, alpha:1, duration:280, delay:350 });

    this.add.text(W/2, 386, `DALGA ${this.finalWave}`, { fontSize:'18px', fontFamily:'Arial Black', color:'#44ff44' }).setOrigin(0.5).setAlpha(0);
    this.add.text(W/2, 414, 'SKOR', { fontSize:'16px', fontFamily:'Arial Black', color:'#88cc88' }).setOrigin(0.5).setAlpha(0);
    this.add.text(W/2, 464, this.finalScore.toString(), { fontSize:'62px', fontFamily:'Arial Black', color:'#ffffff', fontStyle:'bold' }).setOrigin(0.5).setAlpha(0);
    [this.children.getChildren().slice(-3)].flat().forEach(t => this.tweens.add({ targets:t, alpha:1, duration:280, delay:400 }));

    const best = parseInt(localStorage.getItem('blackOpsBest') || 0);
    if (this.finalScore >= best && this.finalScore > 0) {
      const rec = this.add.text(W/2, 540, '🏆  YENİ REKOR!', { fontSize:'26px', fontFamily:'Arial Black', color:'#ffd700', stroke:'#664400', strokeThickness:3 }).setOrigin(0.5).setAlpha(0);
      this.tweens.add({ targets:rec, alpha:1, duration:300, delay:600 });
      this.tweens.add({ targets:rec, y:rec.y-6, duration:700, yoyo:true, repeat:-1, delay:1000 });
    } else {
      this.add.text(W/2, 540, `EN İYİ: ${best}`, { fontSize:'20px', fontFamily:'Arial', color:'#446644' }).setOrigin(0.5).setAlpha(0);
    }

    const btn  = this.add.rectangle(W/2, 638, 240, 60, 0x226622).setInteractive({ useHandCursor:true }).setStrokeStyle(2, 0x44ff44, 0.7).setAlpha(0);
    const bTxt = this.add.text(W/2, 638, 'YENİDEN BAŞLA', { fontSize:'24px', fontFamily:'Arial Black', color:'#ffffff', fontStyle:'bold' }).setOrigin(0.5).setAlpha(0);
    this.tweens.add({ targets:[btn,bTxt], alpha:1, duration:280, delay:500 });
    btn.on('pointerover', ()=>btn.setFillColor(0x115511));
    btn.on('pointerout',  ()=>btn.setFillColor(0x226622));
    btn.on('pointerdown', ()=>{ this.cameras.main.fadeOut(200); this.time.delayedCall(200,()=>this.scene.start('Game')); });

    const mBtn = this.add.rectangle(W/2, 726, 160, 44, 0x0a1a0a).setInteractive({ useHandCursor:true }).setAlpha(0);
    const mTxt = this.add.text(W/2, 726, 'ANA MENÜ', { fontSize:'18px', fontFamily:'Arial Black', color:'#44ff44' }).setOrigin(0.5).setAlpha(0);
    this.tweens.add({ targets:[mBtn,mTxt], alpha:1, duration:280, delay:550 });
    mBtn.on('pointerdown', ()=>{ this.cameras.main.fadeOut(200); this.time.delayedCall(200,()=>this.scene.start('Menu')); });

    this.cameras.main.fadeIn(300);
  }
}

// =============================================================================
// PHASER CONFIG
// =============================================================================
new Phaser.Game({
  type: Phaser.WEBGL,
  width: W, height: H,
  backgroundColor: '#050a05',
  antialias: true,
  resolution: Math.min(window.devicePixelRatio || 1, 3),
  parent: 'game-container',
  physics: { default: 'arcade', arcade: { gravity: { y: 0 }, debug: false } },
  scene: [BootScene, MenuScene, GameScene, GameOverScene],
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
});
