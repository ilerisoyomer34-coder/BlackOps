// Bootstrap + main loop. Fixed 64 Hz simulation, interpolated rendering.
import * as THREE from 'three';
import { loadSettings, saveSettings, Input, bus, saveStats, loadStats, clamp, isMobileDevice } from './core/core';
import { initPWA, cacheLoadedAssets } from './core/pwa';
import { TouchControls, enterImmersive } from './ui/touch';
import { audio } from './core/audio';
import { Assets } from './render/assets';
import { Effects } from './render/effects';
import { spriteTextures, textTexture } from './world/textures';
import { ViewModel } from './render/viewmodel';
import { World } from './world/world';
import { MAPS, mapById, MapDef } from './data/maps';
import { Game, MatchConfig } from './game/game';
import { UI, prettyKey } from './ui/ui';
import { WEAPONS } from './data/weapons';
import { emptyCmd } from './game/agent';
import { RULES } from './data/rules';

const TICK = 1 / 64;
const DEG = Math.PI / 180;
const canvas = document.getElementById('view') as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const settings = loadSettings();
const input = new Input(settings, canvas);
const assets = new Assets();
const ui = new UI(settings, assets);
// phones / tablets: touch controls instead of pointer lock
const TOUCH = isMobileDevice();
let touch: TouchControls | null = null;
if (TOUCH) {
  input.touch = true; document.body.classList.add('touch');
  touch = new TouchControls(input, settings);
  touch.onPause = () => { if (game && ui.screen === 'hud' && !ui.buyOpen) input.unlock(); };
  touch.onSlot = (slot: string) => {
    if (!game || !game.player.alive) return;
    const n = { primary: 1, secondary: 2, knife: 3, nade: 4, c4: 5 }[slot as 'primary']; if (!n) return;
    if (game.player.slot === slot && slot !== 'nade') input.virtHit.add('inspect'); else input.virtHit.add('slot' + n);
  };
}
initPWA();
const camera = new THREE.PerspectiveCamera(74, 16 / 9, 0.05, 900);
camera.rotation.order = 'YXZ';
let fx: Effects; let vm: ViewModel; let sprites: ReturnType<typeof spriteTextures>;
let game: Game | null = null; let menuWorld: World | null = null; let menuScene: THREE.Scene | null = null;
let paused = false; let acc = 0; let last = performance.now(); let fpsAvg = 60;
const look = { yaw: 0, pitch: 0 }; let shake = 0; let spectate: any = null; let lightLevel = 1; let landKick = 0;
let lastCfg: MatchConfig | null = null;
const labels = new Map<number, THREE.Sprite>();

function resize() {
  const w = innerWidth, h = innerHeight; const pr = Math.min(devicePixelRatio, 2) * settings.renderScale;
  touch?.applyLayout();
  renderer.setPixelRatio(pr); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  fx?.setScale(h * pr);
}
addEventListener('resize', resize);

function hfovToV(h: number) { return 2 * Math.atan(Math.tan(h * DEG / 2) * 0.75) / DEG; }

// ------------------------------------------------------------------ boot
async function boot() {
  resize();
  ui.loading(0.02, 'Modeller indiriliyor…');
  assets.texTier = settings.texQuality || '2k';
  // GPU ran out of memory (4K set on a small card): drop one texture tier and reload once
  // Already on the lowest tier (phones): never leave a black screen. Wait a moment for the browser to give the context
  // back (three.js re-uploads everything then); otherwise say what happened and restart the page.
  let lostTimer = 0; let lostNote: HTMLDivElement | null = null;
  renderer.domElement.addEventListener('webglcontextlost', e => {
    e.preventDefault();
    const next = settings.texQuality === '4k' ? '2k' : '1k';
    if (settings.texQuality !== next) { settings.texQuality = next; saveSettings(settings); setTimeout(() => location.reload(), 300); return; }
    if (!lostNote) {
      lostNote = document.createElement('div');
      lostNote.style.cssText = 'position:fixed;inset:0;z-index:9999;display:grid;place-items:center;background:rgba(8,10,14,.92);color:#e9edf3;font:600 18px Barlow,system-ui,sans-serif;text-align:center;padding:24px';
      lostNote.textContent = 'Cihazın grafik belleği doldu. Oyun birkaç saniye içinde yeniden başlatılıyor…';
      document.body.appendChild(lostNote);
    }
    clearTimeout(lostTimer); lostTimer = window.setTimeout(() => location.reload(), 4000);
  });
  renderer.domElement.addEventListener('webglcontextrestored', () => { clearTimeout(lostTimer); lostNote?.remove(); lostNote = null; });
  await assets.load(renderer, (f, t) => ui.loading(0.05 + f * 0.7, `Modeller indiriliyor… ${t}`));
  ui.loading(0.78, 'Önizlemeler hazırlanıyor…'); await frameWait();
  if (/[?&]makethumbs\b/.test(location.search)) { assets.makeThumbs(); (window as any).__thumbs = assets.thumbs; } else assets.useStaticThumbs();
  sprites = spriteTextures(); fx = new Effects(sprites); vm = new ViewModel(assets, sprites.flash); resize();
  ui.loading(0.85, 'Harita kartları çiziliyor…'); await frameWait();
  for (const m of MAPS) ui.mapThumbs[m.id] = mapThumb(m);
  ui.loading(0.9, 'Menü sahnesi kuruluyor…'); await frameWait();
  buildMenuScene();
  ui.loading(1, 'Hazır'); await frameWait();
  ui.show('menu'); ui.panel('play');
  ui.onStart = startMatch; ui.onResume = resume; ui.onQuit = quitToMenu;
  ui.onSettings = () => { audio.setVolumes({ master: settings.master, sfx: settings.sfx, ui: settings.ui, amb: settings.ambience }); resize(); if (fx) fx.blood = settings.blood; touch?.applyLayout(); };
  audio.setVolumes({ master: settings.master, sfx: settings.sfx, ui: settings.ui, amb: settings.ambience });
  requestAnimationFrame(frame);
  (window as any).__TS = testHooks();
  setTimeout(cacheLoadedAssets, 1500);
}
const frameWait = () => new Promise(r => setTimeout(r, 16));

function buildMenuScene() {
  const m = MAPS[0]; menuWorld = new World(m); menuWorld.build('medium'); menuScene = new THREE.Scene(); menuScene.add(menuWorld.group);
  menuScene.fog = new THREE.Fog(m.theme.fog, m.theme.fogNear, m.theme.fogFar); menuScene.environment = assets.env; menuScene.environmentIntensity = 0.25;
  // a few idle soldiers + the bomb as set dressing
}

function mapThumb(m: MapDef) {
  const W = 320, H = 200; const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d')!;
  const rows = m.grid.length, cols = m.grid[0].length; const s = Math.min(W / cols, H / rows) * 0.92; const ox = (W - cols * s) / 2, oy = (H - rows * s) / 2;
  const t = m.theme; const sky = `rgb(${t.horizon.map(v => Math.round(v * 255 * 0.55)).join(',')})`;
  const grd = g.createLinearGradient(0, 0, 0, H); grd.addColorStop(0, sky); grd.addColorStop(1, '#0d0f13'); g.fillStyle = grd; g.fillRect(0, 0, W, H);
  const pal: Record<string, string> = { sand: '#c9ab7c', concrete: '#9b9890', tile: '#b99872', stone: '#a08d70', wood: '#7a5a3a', metal: '#7d8488', grass: '#5d7340', asphalt: '#4a4a4c', carpet: '#5a6070', water: '#3d6662', dirt: '#806548', cobble: '#8a8070', snow: '#e8edf3' };
  for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) {
    const ch = m.grid[r][k]; if (ch === '#') continue;
    let col = pal[t.floorA] || '#aaa'; if (ch === ',' || ch === '=' || ch === 'C') col = pal[t.floorB] || col; if (ch === ':') col = pal[t.floorC] || col; if (ch === 'A' || ch === 'B') col = '#c0584a'; if (ch >= '1' && ch <= '9') col = '#d6c3a0'; if (ch === '~') col = pal.water; if (ch === 'R') col = '#4a90d0'; if (ch === 'H') col = '#ffffff'; if ('xXoph'.includes(ch)) col = '#5e4630';
    if (ch === '=') col = shade(col, 0.7);
    g.fillStyle = col; g.fillRect(ox + k * s, oy + r * s, s + 0.4, s + 0.4);
  }
  return c.toDataURL('image/jpeg', 0.85);
}
function shade(hex: string, k: number) { const n = parseInt(hex.slice(1), 16); const r = Math.round(((n >> 16) & 255) * k), g = Math.round(((n >> 8) & 255) * k), b = Math.round((n & 255) * k); return `rgb(${r},${g},${b})`; }

// ------------------------------------------------------------------ match lifecycle
function startMatch(cfg: MatchConfig) {
  if (TOUCH) enterImmersive();   // inside the "start" tap: fullscreen + landscape where the browser allows it
  lastCfg = cfg; disposeGame();
  ui.show('loading'); ui.loading(0.3, 'Harita oluşturuluyor…');
  setTimeout(() => {
    const map = mapById(cfg.mapId);
    fx.clearRound(); fx.blood = settings.blood;
    game = new Game(map, cfg, assets, fx, settings.quality);
    game.scene.environment = assets.env; game.scene.environmentIntensity = 0.25;
    renderer.shadowMap.enabled = settings.quality !== 'low';
    renderer.toneMappingExposure = map.theme.exposure;
    ui.loading(0.7, 'Navigasyon ve botlar hazırlanıyor…');
    game.init();
    ui.setRadar(game.world.radarCanvas(2.2), 2.2); ui.clearFeed();
    vm.setLook(game.player.look);
    look.yaw = game.player.yaw; look.pitch = 0; spectate = null; paused = false; acc = 0;
    vm.equip(game.player.current()!.def);
    buildLabels();
    ui.show('hud'); input.enabled = true; input.lock(); audio.init(); audio.ambience(true);
    if (RULES[cfg.mode].roundBased) ui.banner(`${map.name}`, `${game.rules.title} • ${game.player.team === 'CT' ? 'Vanguard (CT)' : 'Renegade (T)'} tarafındasın`, game.player.team === 'CT' ? '#8fb4ee' : '#f0bd78', 4, game.time);
    else ui.banner(map.name, game.rules.title, '#fff', 3, game.time);
  }, 30);
}
function disposeGame() {
  if (!game) return;
  for (const s of labels.values()) s.material.map?.dispose(); labels.clear();
  game.scene.clear(); game = null;
}
function quitToMenu() { input.enabled = false; input.unlock(); touch?.show(false); audio.ambience(false); disposeGame(); ui.show('menu'); ui.panel('play'); }
function resume() { paused = false; ui.show('hud'); input.lock(); }

bus.on('pointerlock', (locked: boolean) => {
  if (!game || ui.screen === 'menu' || ui.screen === 'results') return;
  if (!locked && !ui.buyOpen && game.state !== 'matchEnd') { paused = game.rules.mode !== 'competitive' && game.rules.mode !== 'casual' && game.rules.mode !== 'wingman' ? true : true; ui.show('pause'); ($('pauseInfo')).textContent = `${game.map.name} • ${game.rules.title}`; }
});
const $ = (id: string) => document.getElementById(id)!;

function buildLabels() {
  if (!game) return;
  for (const a of game.agents) {
    if (a === game.player || a.dummy) continue;
    const t = textTexture(a.name, { w: 256, h: 64, color: a.team === 'CT' ? '#9cc0f5' : '#f5c78a', font: '600 38px Barlow, sans-serif', stroke: 'rgba(0,0,0,0.8)' });
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: true, transparent: true })); s.scale.set(1.1, 0.28, 1); s.renderOrder = 20;
    game.scene.add(s); labels.set(a.id, s);
  }
}

// game events → UI / camera
bus.on('roundStart', () => { if (!game) return; spectate = null; look.yaw = game.player.yaw; look.pitch = 0; vm.equip(game.player.current()!.def, true); ui.closeBuy(); });
bus.on('live', () => { if (game && game.rules.roundBased) ui.message('Raund başladı', game.time, 2); });
bus.on('roundEnd', (e: any) => { if (!game) return; ui.banner(e.winner === 'CT' ? 'Vanguard kazandı' : 'Renegade kazandı', `${e.text}${e.mvp ? ` • MVP: ${e.mvp}` : ''}`, e.winner === 'CT' ? '#8fb4ee' : '#f0bd78', 5, game.time); });
bus.on('halftime', () => { if (game) ui.banner('Devre arası', 'Taraflar değişiyor', '#fff', 6, game.time); });
bus.on('bombPlanted', (e: any) => { if (game) ui.banner('Bomba kuruldu', `${e.site} bölgesi`, '#ff6b6b', 3, game.time); });
bus.on('bombDefused', () => { if (game) ui.banner('Bomba çözüldü', '', '#8fb4ee', 3, game.time); });
bus.on('msg', (t: string) => { if (game) ui.message(t, game.time, 3); });
bus.on('equip', (e: any) => { if (e.def) vm.equip(e.def); audio.play('draw', null, { vol: 0.5 }); });
bus.on('reload', (e: any) => vm.reload(e.dur));
bus.on('fired', () => vm.fire());
bus.on('inspect', () => vm.inspect());
bus.on('plantStart', () => { if (game) vm.plant(game.rules.plantTime); });
bus.on('plantCancel', () => vm.stopPlant());
bus.on('keypad', (e: any) => vm.keypad(e?.n || 0));
bus.on('land', (v: number) => { vm.landed(v); landKick = Math.min(1, v / 10); });
bus.on('hitmark', (e: any) => { if (game) ui.hitmark(e.kill, game.time); });
bus.on('hurt', (e: any) => {
  if (!game) return; shake = Math.max(shake, 0.15 * e.flinch);
  if (e.from) { const p = game.player.pos; const ang = Math.atan2(-(e.from.x - p.x), -(e.from.z - p.z)); ui.damageDir(-(ang - look.yaw)); }
  if (game.player.alive) look.pitch += 0.6 * DEG * e.flinch;
});
bus.on('flashed', (e: any) => { if (game) ui.flashed(e.dur, e.strength, game.time); });
bus.on('shake', (e: any) => { if (!game || !settings.shake) return; const d = e.p.distanceTo(game.player.pos); shake = Math.max(shake, e.k * clamp(1 - d / 30, 0, 1) * 0.6); });
bus.on('kill', (e: any) => { if (game && e.victim === game.player && game.rules.roundBased) setTimeout(() => { if (game && !game.player.alive) spectate = nextSpectate(null); }, 1500); });
bus.on('matchEnd', () => {
  if (!game) return; const g = game; input.unlock(); input.enabled = false; touch?.show(false);
  const st = loadStats(); st.matches++; if (g.matchWinner === 0) st.wins++; st.kills += g.player.stats.kills; st.deaths += g.player.stats.deaths; st.hs += g.player.stats.hs; saveStats(st);
  setTimeout(() => { if (game !== g) return; ui.show('results'); ui.results(g, quitToMenu, () => lastCfg && startMatch(lastCfg)); }, 2500);
});

function nextSpectate(cur: any) {
  if (!game) return null; const list = game.agents.filter(a => a.alive && a !== game!.player && (game!.rules.ffa || a.team === game!.player.team));
  if (!list.length) return null; const i = cur ? list.indexOf(cur) : -1; return list[(i + 1) % list.length];
}

// ------------------------------------------------------------------ input → command
function playerCmd() {
  const g = game!; const p = g.player; const c = emptyCmd(); const K = (a: string) => input.key(a);
  const uiBlock = ui.buyOpen;
  c.fwd = (K('forward') ? 1 : 0) - (K('back') ? 1 : 0) + input.axis.y; c.side = (K('right') ? 1 : 0) - (K('left') ? 1 : 0) + input.axis.x;
  if (uiBlock) { c.fwd = c.side = 0; }
  c.jump = input.hit('jump') || (K('jump') && false); c.crouch = K('crouch'); c.walk = K('walk');
  c.attack = input.mouse.left && !uiBlock; c.attack2 = input.mouse.right && !uiBlock; c.attackPressed = input.mouse.leftPressed && !uiBlock; c.attack2Pressed = input.mouse.rightPressed && !uiBlock;
  c.reload = input.hit('reload'); c.use = K('use'); c.usePressed = input.hit('use'); c.drop = input.hit('drop'); c.inspect = input.hit('inspect');
  if (input.hit('slot1')) c.slot = 'primary'; if (input.hit('slot2')) c.slot = 'secondary'; if (input.hit('slot3')) c.slot = 'knife'; if (input.hit('slot4')) c.slot = 'nade'; if (input.hit('slot5')) c.slot = 'c4'; if (input.hit('lastWeapon')) c.slot = 'last';
  if (input.mouse.wheel) { const order = ['primary', 'secondary', 'knife', 'nade', 'c4'].filter(s => p.has(s as any)); const i = order.indexOf(p.slot); c.slot = order[(i + (input.mouse.wheel > 0 ? 1 : order.length - 1)) % order.length]; }
  if (input.hit('buy')) toggleBuy();
  c.yaw = look.yaw; c.pitch = look.pitch;
  // spectator controls
  if (!p.alive && g.rules.roundBased && input.mouse.leftPressed) spectate = nextSpectate(spectate);
  if (!p.alive && !g.rules.roundBased) { c.fwd = c.side = 0; }
  return c;
}

function toggleBuy() {
  if (!game) return;
  if (ui.buyOpen) { ui.closeBuy(); input.lock(); return; }
  if (!game.player.alive) return;
  const r = game.rules; const inZone = !r.roundBased || game.world.inRect(game.player.pos.x, game.player.pos.z, game.world.buyZones[game.player.team]);
  const inTime = !r.roundBased || game.state === 'freeze' || (game.state === 'live' && game.time - game.roundStartT < r.buyTime);
  if (r.mode === 'armsrace') { ui.message('Silah Yarışı modunda satın alma yok', game.time); return; }
  if (!inZone || !inTime) { ui.message(!inZone ? 'Satın alma bölgesinde değilsin' : 'Satın alma süresi doldu', game.time); return; }
  ui.openBuy(game, id => game!.buy(game!.player, id)); input.unlock();
}
addEventListener('keydown', e => {
  if (!game || ui.screen !== 'hud') return;
  if (e.code === settings.keys.buy && ui.buyOpen && !input.locked) { e.preventDefault(); toggleBuy(); }
  if (e.code === 'Escape' && ui.buyOpen) { ui.closeBuy(); input.lock(); }
  if (ui.buyOpen && /^Digit[1-9]$/.test(e.code)) { const n = +e.code.slice(5); const btn = document.querySelectorAll('#buyCols .it')[n - 1] as HTMLElement | undefined; btn?.click(); }
});
canvas.addEventListener('click', () => { if (game && ui.screen === 'hud' && !input.locked && !ui.buyOpen) input.lock(); });
document.getElementById('buyClose')?.addEventListener('click', () => { if (ui.buyOpen) toggleBuy(); });

// ------------------------------------------------------------------ frame
const _eye = new THREE.Vector3(), _f = new THREE.Vector3();
function frame(t: number) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (t - last) / 1000); last = t; fpsAvg = fpsAvg * 0.95 + (1 / Math.max(dt, 1e-4)) * 0.05;
  if (!game || ui.screen === 'menu' || ui.screen === 'loading') { renderMenu(t / 1000); return; }
  const g = game; const p = g.player;
  // mouse look (per frame for smoothness)
  const w = p.current(); const scoped = !!(w?.def.scope && p.scope > 0 && p.alive);
  const scopeFov = scoped ? w!.def.scope![p.scope - 1] : settings.fov;
  const sensMul = scoped ? (scopeFov / settings.fov) * settings.zoomSens : 1;
  const k = 0.022 * settings.sens * DEG * sensMul;
  if (input.locked && !paused) {
    look.yaw -= input.mouse.dx * k; look.pitch -= input.mouse.dy * k * (settings.invertY ? -1 : 1); look.pitch = clamp(look.pitch, -89 * DEG, 89 * DEG);
  }
  const mdx = input.mouse.dx, mdy = input.mouse.dy; input.mouse.dx = 0; input.mouse.dy = 0;
  ui.toggleScores(input.key('scores') || g.state === 'matchEnd'); ui.toggleBigmap(input.key('map'));
  if (touch) { const on = ui.screen === 'hud' && !ui.buyOpen && !paused && g.state !== 'matchEnd'; if (on !== touch.active) touch.show(on); if (on) touch.update(g); }
  // fixed-step simulation
  if (!paused && g.state !== 'matchEnd' || (g.state === 'matchEnd' && !paused)) {
    acc += dt; let n = 0;
    while (acc >= TICK && n < 8) {
      p.cmd = p.alive ? playerCmd() : (() => { const c = playerCmd(); c.fwd = c.side = 0; c.attack = c.attackPressed = false; return c; })();
      if ((p as any).rescope && g.time >= (p as any).rescope) { (p as any).rescope = 0; if (input.mouse.right || true) { /* stay unscoped like CS when not holding */ } }
      g.tick(TICK); input.endTick(); acc -= TICK; n++;
    }
    if (n === 8) acc = 0;
  }
  // radar spotting (teammates' vision)
  if (Math.floor(g.time * 5) !== Math.floor((g.time - dt) * 5)) spotEnemies(g);
  const alpha = acc / TICK;
  // camera
  let camPos = new THREE.Vector3(); let yaw = look.yaw, pitch = look.pitch;
  if (p.alive || !g.rules.roundBased) {
    camPos.lerpVectors(p.prev, p.pos, alpha); camPos.y += p.eyeHeight;
    if (!p.alive) { camPos.y += 1.2; pitch = -0.6; }
    yaw += p.viewPunch.x * -DEG * 0; pitch += p.viewPunch.y * DEG;
    yaw -= p.viewPunch.x * DEG;
  } else {
    if (spectate && !spectate.alive) spectate = nextSpectate(null);
    if (spectate) {
      const s = spectate; const e = new THREE.Vector3().lerpVectors(s.prev, s.pos, alpha); e.y += s.eyeHeight;
      yaw = s.yaw; pitch = s.pitch * 0.5; const back = s.forward(_f, s.yaw, pitch).multiplyScalar(-2.4);
      const h = g.world.raycast(e.x, e.y + 0.3, e.z, back.x / 2.4, back.y / 2.4, back.z / 2.4, 2.4);
      camPos.copy(e).add(new THREE.Vector3(0, 0.3, 0)).addScaledVector(back, h ? Math.max(0.2, h.t - 0.2) / 2.4 : 1);
    } else { const c = g.world.sites[0]?.center || new THREE.Vector3(); camPos.set(c.x + 18, 22, c.z + 18); yaw = Math.PI * 0.25; pitch = -0.7; }
  }
  if (shake > 0) { yaw += (Math.random() - 0.5) * shake * 0.05; pitch += (Math.random() - 0.5) * shake * 0.05; shake = Math.max(0, shake - dt * 1.5); }
  landKick = Math.max(0, landKick - dt * 4); camPos.y -= Math.sin(landKick * Math.PI) * 0.06;
  camera.position.copy(camPos); camera.rotation.set(pitch, yaw, 0);
  camera.fov = hfovToV(scoped ? scopeFov : settings.fov); camera.updateProjectionMatrix();
  audio.listener(camera);
  // labels
  for (const a of g.agents) {
    const s = labels.get(a.id); if (!s) continue;
    const show = a.alive && !g.rules.ffa && a.team === p.team && a.pos.distanceTo(camPos) < 45;
    s.visible = show; if (show) { s.position.lerpVectors(a.prev, a.pos, alpha); s.position.y += a.height + 0.35; }
  }
  for (const a of g.agents) if (a.model && a.alive) a.model.root.position.lerpVectors(a.prev, a.pos, alpha);
  if (p.model) p.model.root.visible = !p.alive && false;
  // view model
  const vmVisible = p.alive && !scoped && !spectate;
  vm.hidden = !vmVisible;
  if (p.alive) {
    p.eye(_eye); const sd = g.world.sunDir; lightLevel += ((g.world.los(_eye.x, _eye.y, _eye.z, _eye.x + sd.x * 60, _eye.y + sd.y * 60, _eye.z + sd.z * 60, g.time, false) ? 1 : 0.3) - lightLevel) * Math.min(1, dt * 4);
  }
  vm.camera.quaternion.copy(camera.quaternion);
  vm.update(dt, { speed: p.speed2D(), onGround: p.onGround, crouch: p.duck, mdx, mdy, walk: input.key('walk'), vmFov: settings.vmFov, aspect: camera.aspect, sunDir: g.world.sunDir, light: lightLevel, strafe: p.vel.x * Math.cos(p.yaw) - p.vel.z * Math.sin(p.yaw), vy: p.vel.y });
  fx.update(dt, g.time);
  // spread for dynamic crosshair
  const spread = w && w.def.inacc ? Math.min(30, (p.fireInacc + (p.onGround ? 0 : 20) + p.speed2D() * 1.5) * 0.4) : 0;
  ui.hud(g, { yaw, pos: camPos, spectating: !p.alive && g.rules.roundBased ? spectate : null, fps: fpsAvg, spread, scoped, now: g.time });
  // render
  renderer.autoClear = false; renderer.clear();
  renderer.render(g.scene, camera);
  if (vmVisible) { renderer.clearDepth(); renderer.render(vm.scene, vm.camera); }
}

function spotEnemies(g: Game) {
  const mates = g.agents.filter(a => a.alive && !g.rules.ffa && a.team === g.player.team);
  for (const e of g.agents) {
    if (!e.alive || (!g.rules.ffa && e.team === g.player.team)) continue;
    for (const m of mates) {
      const me = m.eye(new THREE.Vector3()); const f = m.forward(new THREE.Vector3()); const to = new THREE.Vector3(e.pos.x - me.x, e.pos.y + 1.4 - me.y, e.pos.z - me.z); const d = to.length(); to.normalize();
      if (f.dot(to) < 0.35 || d > 80) continue;
      if (g.world.los(me.x, me.y, me.z, e.pos.x, e.pos.y + 1.4, e.pos.z, g.time)) { (e as any).spottedAt = g.time; break; }
    }
  }
}

// menu background: slow orbit over the map
function renderMenu(t: number) {
  if (!menuScene || !menuWorld) return;
  const r = 52, a = t * 0.05; camera.position.set(Math.cos(a) * r, 26 + Math.sin(t * 0.13) * 3, Math.sin(a) * r);
  camera.fov = 50; camera.updateProjectionMatrix(); camera.lookAt(0, 2, 0);
  renderer.autoClear = true; renderer.toneMappingExposure = 1; renderer.render(menuScene, camera);
}

// ------------------------------------------------------------------ automated test hooks (used by headless QA)
function testHooks() {
  return {
    ready: true,
    maps: MAPS.map(m => m.id),
    /** Run a bot-only match at maximum speed and report outcomes. */
    simulate(mapId: string, mode: string, rounds: number, bots = 9) {
      const t0 = performance.now();
      const cfg: MatchConfig = { mapId, mode: mode as any, bots, difficulty: 2, team: 'CT', length: 'standard', passiveBots: false, playerName: 'TEST' };
      const g = new Game(mapById(mapId), cfg, assets, fx, 'low'); g.autoTest = true; g.init();
      g.player.isBot = true; g.player.brain = {};
      const res: any = { map: mapId, mode, navMs: Math.round(g.nav.bakeMs), walkable: g.nav.walkable, intelMs: Math.round(g.intel.ms), routes: Object.fromEntries(Object.entries(g.intel.routes).map(([k, v]) => [k, v.length])), rounds: [] as any[], errors: [] as string[] };
      let simT = 0; const limit = rounds * 160;
      try {
        while (g.round <= rounds && g.state !== 'matchEnd' && simT < limit) {
          const before = g.history.length; g.tick(TICK); simT += TICK;
          if (g.history.length > before) { const h = g.history[g.history.length - 1]; res.rounds.push({ r: g.round, winner: h.winner, reason: h.reason, t: Math.round(g.time - g.roundStartT) }); if (res.rounds.length >= rounds) break; }
          if (!g.rules.roundBased && simT > 120) break;
        }
      } catch (e: any) { res.errors.push(String(e && e.stack || e)); }
      res.simSeconds = Math.round(simT); res.wallMs = Math.round(performance.now() - t0); res.stuck = g.stuckLog.length; res.stuckSamples = g.stuckLog.slice(0, 5);
      res.kills = g.agents.reduce((s, a) => s + a.stats.kills, 0);
      if (!g.rules.roundBased) res.dm = g.agents.map(a => `${a.name}:${a.stats.kills}`).join(' ');
      g.scene.clear();
      return res;
    },
    start(cfg: Partial<MatchConfig>) { startMatch({ mapId: 'M01', mode: 'competitive', bots: 9, difficulty: 1, team: 'CT', length: 'standard', passiveBots: false, playerName: 'Oyuncu', ...cfg }); },
    game: () => game,
    /** Freeze the sim and place the camera for screenshots. */
    pose(x: number, y: number, z: number, yaw: number, pitch: number) { if (!game) return; const p = game.player; p.pos.set(x, y, z); p.prev.copy(p.pos); look.yaw = yaw; look.pitch = pitch; },
    setPaused(v: boolean) { paused = v; },
    equip(id: string) { if (!game) return; const p = game.player; const d = WEAPONS[id]; if (d.slot === 1) p.inv.primary = { def: d, mag: d.mag, reserve: d.reserve }; else if (d.slot === 2) p.inv.secondary = { def: d, mag: d.mag, reserve: d.reserve }; game.switchTo(p, d.slot === 1 ? 'primary' : d.slot === 2 ? 'secondary' : d.slot === 3 ? 'knife' : d.slot === 4 ? 'nade' : 'c4'); vm.equip(d, true); },
    vm: () => vm, renderer, camera, prettyKey, input, touch: () => touch,
  };
}

boot().catch(e => { console.error(e); const el = document.getElementById('loadText'); if (el) el.textContent = 'Başlatma hatası: ' + (e?.message || e); });
