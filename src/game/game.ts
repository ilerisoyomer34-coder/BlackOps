// Game = authoritative simulation: rounds, economy, objectives, combat, grenades.
// Players and bots both submit a Cmd per tick (64 Hz); the game validates and applies it.
import * as THREE from 'three';
import { World } from '../world/world';
import { NavGrid } from '../world/nav';
import { MapDef } from '../data/maps';
import { RULES, MatchRules, ModeId, Difficulty, ARMS_RACE } from '../data/rules';
import { WEAPONS, WeaponDef, Side, GEAR, GRENADE_LIMITS, MAX_GRENADES, UNITS } from '../data/weapons';
import { Agent, Cmd, moveAgent, newWeapon, SlotKey, WeaponInst, PHYS, emptyCmd } from './agent';
import { CharacterModel, LOOKS, HOSTAGE_LOOK, Look, CharModelLike } from '../render/characters';
import { charLib, charIdFor, SkinnedCharacter } from '../render/skinned';
import { Assets } from '../render/assets';
import { Effects } from '../render/effects';
import { audio } from '../core/audio';
import { bus, clamp, rand } from '../core/core';
import { TeamBrain, botThink, botBuy, MapIntel } from './bot';

export type GState = 'warmup' | 'freeze' | 'live' | 'planted' | 'roundEnd' | 'halftime' | 'matchEnd';
export interface MatchConfig { mapId: string; mode: ModeId; bots: number; difficulty: Difficulty; team: 'CT' | 'T' | 'auto'; length: 'short' | 'standard'; passiveBots: boolean; playerName: string }
export interface Pickup { inst: WeaponInst | null; c4: boolean; pos: THREE.Vector3; vel: THREE.Vector3; obj: THREE.Object3D; t: number; yaw: number }
export interface Nade { def: WeaponDef; owner: Agent; pos: THREE.Vector3; vel: THREE.Vector3; t: number; obj: THREE.Object3D; bounces: number; done: boolean; still: number }
export interface Hostage { home: THREE.Vector3; pos: THREE.Vector3; yaw: number; model: CharacterModel; carrier: Agent | null; rescued: boolean }

const BOT_NAMES = ['Kartal', 'Demir', 'Atlas', 'Bora', 'Tuna', 'Kaya', 'Sarp', 'Doğan', 'Alp', 'Toprak', 'Yiğit', 'Arda', 'Mert', 'Ege', 'Ozan', 'Kuzey', 'Deniz', 'Rüzgar', 'Çınar', 'Aslan', 'Volkan', 'Poyraz', 'Batu', 'Emre', 'Kerem', 'Umut', 'Selim', 'Tolga', 'Oğuz', 'Barış'];
const DEG = Math.PI / 180;
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _hb: any[] = [];

export class Game {
  scene = new THREE.Scene();
  world: World; nav: NavGrid; rules: MatchRules; cfg: MatchConfig; intel!: MapIntel;
  agents: Agent[] = []; player!: Agent;
  time = 0; state: GState = 'freeze'; stateEnd = 0; roundStartT = 0;
  round = 0; score: [number, number] = [0, 0]; squadSide: [Side, Side] = ['CT', 'T'];
  lossStreak: Record<Side, number> = { CT: 0, T: 0 };
  history: { winner: Side; reason: string }[] = [];
  bomb = { state: 'none' as 'none' | 'carried' | 'dropped' | 'planted' | 'defused' | 'exploded', carrier: null as Agent | null, pos: new THREE.Vector3(), plantedAt: 0, explodeAt: 0, defuser: null as Agent | null, defuseEnd: 0, defuseStart: 0, site: '' as string, obj: null as THREE.Object3D | null, nextBeep: 0, planter: null as Agent | null, blinkers: [] as THREE.Mesh[], blinkT: 0 };
  hostages: Hostage[] = [];
  pickups: Pickup[] = []; nades: Nade[] = [];
  brains: Record<Side, TeamBrain>;
  roundEnded = false; lastRoundWinner: Side | null = null; lastRoundReason = '';
  matchWinner: 0 | 1 | -1 | null = null;
  ffaTop: Agent | null = null;
  messages: { text: string; t: number }[] = [];
  autoTest = false; stuckLog: { name: string; t: number; pos: string }[] = [];
  private labels = new Map<number, THREE.Sprite>();

  constructor(public map: MapDef, cfg: MatchConfig, public assets: Assets, public fx: Effects, quality: string) {
    this.cfg = cfg; this.rules = { ...RULES[cfg.mode] };
    if (cfg.length === 'short' && this.rules.roundBased && cfg.mode === 'competitive') { this.rules.maxRounds = 16; this.rules.winRounds = 9; }
    if (map.mode === 'hostage') this.rules.sites = [];
    this.world = new World(map); this.world.build(quality);
    this.nav = new NavGrid(this.world); this.nav.bake();
    this.scene.add(this.world.group); this.scene.add(fx.group);
    this.scene.fog = new THREE.Fog(map.theme.fog, map.theme.fogNear, map.theme.fogFar);
    this.brains = { CT: new TeamBrain('CT'), T: new TeamBrain('T') };
  }

  get mode() { return this.cfg.mode; }
  get isBombMode() { return this.rules.roundBased && this.map.mode === 'bomb'; }
  get isHostageMode() { return this.rules.roundBased && this.map.mode === 'hostage'; }
  sideOf(squad: 0 | 1) { return this.squadSide[squad]; }
  squadOfSide(s: Side): 0 | 1 { return this.squadSide[0] === s ? 0 : 1; }
  enemies(a: Agent, b: Agent) { return a !== b && (this.rules.ffa || a.team !== b.team); }
  msg(text: string) { this.messages.push({ text, t: this.time }); bus.emit('msg', text); }

  // ------------------------------------------------------------------ setup
  init() {
    this.intel = new MapIntel(this);
    const cfg = this.cfg; let pSide: Side = cfg.team === 'auto' ? (Math.random() < 0.5 ? 'CT' : 'T') : cfg.team;
    if (this.map.mode === 'arena' || this.map.mode === 'training') pSide = 'CT';
    this.squadSide = [pSide, pSide === 'CT' ? 'T' : 'CT'];
    const per = this.rules.ffa ? cfg.bots + 1 : 0;
    const names = BOT_NAMES.slice().sort(() => Math.random() - 0.5);
    this.player = this.addAgent(cfg.playerName || 'Oyuncu', pSide, 0, false);
    if (this.rules.ffa) {
      for (let i = 0; i < cfg.bots; i++) this.addAgent(names[i % names.length], i % 2 ? 'CT' : 'T', i % 2 ? 0 : 1, true);
    } else {
      const total = cfg.bots + 1; const mine = Math.ceil(total / 2); const theirs = total - mine;
      for (let i = 0; i < mine - 1; i++) this.addAgent(names.pop()!, pSide, 0, true);
      for (let i = 0; i < theirs; i++) this.addAgent(names.pop()!, this.squadSide[1], 1, true);
    }
    void per;
    if (cfg.mode === 'practice' && this.map.mode === 'training') this.spawnDummies();
    for (const a of this.agents) if (a.isBot) a.passive = cfg.passiveBots;
    // hostages
    if (this.isHostageMode) for (const h of this.world.hostages.slice(0, 2)) {
      const m = new CharacterModel(HOSTAGE_LOOK); this.scene.add(m.root);
      this.hostages.push({ home: h.clone(), pos: h.clone(), yaw: Math.random() * 6, model: m, carrier: null, rescued: false });
    }
    if (this.rules.roundBased) this.startRound(true);
    else { this.state = 'live'; this.stateEnd = this.time + (this.rules.timeLimit || 1e9); for (const a of this.agents) this.respawn(a); }
  }

  addAgent(name: string, team: Side, squad: 0 | 1, bot: boolean) {
    const a = new Agent(name, team, squad, bot, LOOKS[team][Math.floor(Math.random() * 6)]);
    a.money = this.rules.startMoney; this.agents.push(a);
    a.model = makeModel(a.look); this.scene.add(a.model.root); a.model.root.visible = false;
    if (bot) a.brain = {};
    return a;
  }

  private spawnDummies() {
    const spots = this.intel.dummySpots;
    for (const p of spots) {
      const d = this.addAgent('Hedef', 'T', 1, true); d.dummy = true; d.passive = true; d.brain = null;
      d.pos.copy(p); d.prev.copy(p); d.alive = true; d.hp = 100; d.model!.root.visible = true; d.yaw = Math.atan2(p.x - this.world.spawns.CT[0].x, p.z - this.world.spawns.CT[0].z);
      d.inv.secondary = newWeapon('glock'); d.slot = 'secondary'; this.equipModel(d);
      (d as any).home = p.clone();
    }
  }

  // ------------------------------------------------------------------ rounds
  startRound(first = false) {
    this.round++; this.roundEnded = false; this.lastRoundWinner = null;
    const halfStart = first || this.round === this.rules.maxRounds / 2 + 1;
    this.clearWorldItems(); this.fx.clearRound(); this.world.smokes.length = 0;
    const spawnsUsed = { T: 0, CT: 0 } as Record<Side, number>;
    const sp = { T: this.shuffle(this.world.spawns.T.slice()), CT: this.shuffle(this.world.spawns.CT.slice()) };
    for (const a of this.agents) {
      if (a.dummy) continue;
      const keep = a.alive && !halfStart;
      if (!keep) this.resetLoadout(a, halfStart);
      a.alive = true; a.hp = 100; a.dmgFrom.clear(); a.flashUntil = 0; a.plantT = a.defuseT = a.hostageT = 0; a.carrying = null; a.stats.roundKills = 0;
      if (this.rules.freeArmor) { a.armor = 100; a.helmet = true; }
      if (this.rules.freeKit && a.team === 'CT') a.kit = true;
      const list = sp[a.team]; const p = list[spawnsUsed[a.team]++ % list.length].clone();
      if (spawnsUsed[a.team] > list.length) p.x += rand(-0.6, 0.6);
      a.pos.copy(p); a.prev.copy(p); a.vel.set(0, 0, 0); a.duck = 0; a.crouching = false; a.onGround = true;
      a.yaw = this.faceYaw(p); a.pitch = 0; a.recoil.set(0, 0); a.viewPunch.set(0, 0); a.scope = 0;
      a.slot = a.bestSlot(); a.drawUntil = 0; a.reloadUntil = 0; this.equipModel(a);
      a.model!.revive(); a.model!.root.visible = a !== this.player;
    }
    // bomb
    this.bomb.state = 'none'; this.bomb.carrier = null; this.bomb.planter = null; this.bomb.defuser = null;
    if (this.bomb.obj) { this.scene.remove(this.bomb.obj); this.bomb.obj = null; }
    if (this.isBombMode) {
      const ts = this.agents.filter(a => a.team === 'T' && !a.dummy); const c = ts[Math.floor(Math.random() * ts.length)];
      if (c) { c.inv.c4 = true; this.bomb.state = 'carried'; this.bomb.carrier = c; }
    }
    for (const h of this.hostages) { h.pos.copy(h.home); h.carrier = null; h.rescued = false; h.model.root.visible = true; }
    this.state = this.rules.freezeTime > 0 ? 'freeze' : 'live';
    this.stateEnd = this.time + this.rules.freezeTime; this.roundStartT = this.time + this.rules.freezeTime;
    this.brains.CT.newRound(this); this.brains.T.newRound(this);
    for (const a of this.agents) if (a.isBot && !a.dummy) botBuy(this, a, halfStart);
    bus.emit('roundStart', { round: this.round });
    audio.play('round', null, { group: 'ui', vol: 0.6 });
  }

  private resetLoadout(a: Agent, halfStart: boolean) {
    a.inv.primary = null; a.inv.nades = []; a.inv.c4 = false; a.kit = false; a.armor = 0; a.helmet = false;
    a.inv.secondary = newWeapon(a.team === 'T' ? 'glock' : 'usps');
    if (halfStart) a.money = this.rules.startMoney;
  }

  private faceYaw(p: THREE.Vector3) {
    const target = this.world.sites[0]?.center || new THREE.Vector3(0, 0, 0);
    return Math.atan2(-(target.x - p.x), -(target.z - p.z));
  }
  private shuffle<T>(a: T[]) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

  endRound(winner: Side, reason: string) {
    if (this.roundEnded) return; this.roundEnded = true;
    const e = this.rules.econ; const loser: Side = winner === 'CT' ? 'T' : 'CT';
    const wsq = this.squadOfSide(winner); this.score[wsq]++;
    this.history.push({ winner, reason }); this.lastRoundWinner = winner; this.lastRoundReason = reason;
    const winMoney = reason === 'bomb' ? e.winBomb : reason === 'defuse' ? e.winDefuse : reason === 'time' ? e.winTime : e.winElim;
    this.lossStreak[winner] = 0; this.lossStreak[loser] = Math.min(this.lossStreak[loser] + 1, 5);
    const lossMoney = Math.min(e.lossMax, e.lossBase + e.lossStep * (this.lossStreak[loser] - 1));
    for (const a of this.agents) {
      if (a.dummy) continue;
      if (a.team === winner) this.addMoney(a, winMoney);
      else { let m = lossMoney; if (a.team === 'T' && this.bomb.planter && reason !== 'bomb') m += e.plantBonusTeam; if (a.team === 'T' && reason === 'time' && a.alive && this.isBombMode) m = 0; this.addMoney(a, m); }
    }
    // MVP: most kills on winning side (or objective player)
    const mvp = (reason === 'defuse' && this.bomb.defuser) || (reason === 'bomb' && this.bomb.planter) || this.agents.filter(a => a.team === winner && !a.dummy).sort((x, y) => y.stats.roundKills - x.stats.roundKills)[0];
    if (mvp) mvp.stats.mvps++;
    this.state = 'roundEnd'; this.stateEnd = this.time + this.rules.roundEndDelay;
    const txt: Record<string, string> = { elim: 'düşmanı etkisiz hale getirdi', bomb: 'hedefi yok etti', defuse: 'bombayı çözdü', time: 'süreyi korudu', rescue: 'rehineyi kurtardı' };
    bus.emit('roundEnd', { winner, reason, text: `${winner === 'CT' ? 'Vanguard' : 'Renegade'} ${txt[reason] || 'kazandı'}`, mvp: mvp?.name });
    audio.play(winner === this.player.team ? 'win' : 'lose', null, { group: 'ui', vol: 0.7 });
  }

  addMoney(a: Agent, m: number) { a.money = clamp(a.money + m, 0, this.rules.infiniteMoney ? 16000 : this.rules.maxMoney); if (this.rules.infiniteMoney) a.money = 16000; }

  private afterRoundEnd() {
    const r = this.rules;
    if (this.score[0] >= r.winRounds || this.score[1] >= r.winRounds || this.round >= r.maxRounds) {
      this.matchWinner = this.score[0] > this.score[1] ? 0 : this.score[1] > this.score[0] ? 1 : -1;
      this.state = 'matchEnd'; this.stateEnd = Infinity; bus.emit('matchEnd', { winner: this.matchWinner }); return;
    }
    if (this.round === r.maxRounds / 2) {
      this.state = 'halftime'; this.stateEnd = this.time + r.halftimeDelay;
      this.squadSide = [this.squadSide[1], this.squadSide[0]];
      for (const a of this.agents) { a.team = a.team === 'CT' ? 'T' : 'CT'; a.look = LOOKS[a.team][Math.floor(Math.random() * 6)]; this.scene.remove(a.model!.root); a.model = makeModel(a.look); a.lastWeaponId = ''; this.scene.add(a.model.root); a.alive = false; }
      this.lossStreak = { CT: 0, T: 0 };
      bus.emit('halftime', {}); this.msg('Devre arası: taraflar değişiyor'); return;
    }
    this.startRound();
  }

  // ------------------------------------------------------------------ respawn (DM / arms race / practice)
  respawn(a: Agent) {
    if (a.dummy) { a.pos.copy((a as any).home); a.alive = true; a.hp = 100; a.model!.revive(); a.model!.root.visible = true; return; }
    const pts = this.rules.ffa ? this.intel.dmSpawns : this.world.spawns[a.team];
    let best = pts[0], bd = -1;
    for (let i = 0; i < 12; i++) {
      const p = pts[Math.floor(Math.random() * pts.length)]; let md = 1e9;
      for (const o of this.agents) if (o !== a && o.alive && this.enemies(a, o)) md = Math.min(md, o.pos.distanceTo(p));
      if (md > bd) { bd = md; best = p; }
    }
    a.pos.copy(best); a.prev.copy(best); a.vel.set(0, 0, 0); a.alive = true; a.hp = 100; a.armor = this.rules.freeArmor ? 100 : 0; a.helmet = this.rules.freeArmor;
    a.yaw = Math.random() * Math.PI * 2; a.pitch = 0; a.duck = 0; a.crouching = false; a.flashUntil = 0; a.spawnProtect = this.time + 1.5;
    a.inv.nades = []; a.inv.c4 = false;
    if (this.mode === 'armsrace') this.giveArmsWeapon(a);
    else if (!a.inv.primary && !a.isBot) { a.inv.secondary = a.inv.secondary || newWeapon(a.team === 'T' ? 'glock' : 'usps'); }
    else if (a.isBot) { botBuy(this, a, false); a.inv.secondary = a.inv.secondary || newWeapon(a.team === 'T' ? 'glock' : 'usps'); }
    for (const w of [a.inv.primary, a.inv.secondary]) if (w) { w.mag = w.def.mag; w.reserve = w.def.reserve; }
    a.slot = a.bestSlot(); this.equipModel(a); a.model!.revive(); a.model!.root.visible = a !== this.player;
  }
  giveArmsWeapon(a: Agent) {
    const id = ARMS_RACE[Math.min(a.armsLevel, ARMS_RACE.length - 1)]; const d = WEAPONS[id];
    a.inv.primary = null; a.inv.secondary = null;
    if (d.slot === 1) a.inv.primary = newWeapon(id); else if (d.slot === 2) a.inv.secondary = newWeapon(id);
    a.slot = a.bestSlot(); a.drawUntil = this.time + d.deploy; this.equipModel(a);
  }

  // ------------------------------------------------------------------ tick
  tick(dt: number) {
    this.time += dt;
    // state machine
    if (this.state === 'freeze' && this.time >= this.stateEnd) { this.state = 'live'; this.stateEnd = this.time + this.rules.roundTime; bus.emit('live', {}); }
    else if (this.state === 'live' && this.rules.roundBased && this.time >= this.stateEnd) this.endRound(this.isHostageMode ? 'T' : 'CT', 'time');
    else if (this.state === 'live' && !this.rules.roundBased && this.rules.timeLimit && this.time >= this.stateEnd) this.finishFFA();
    else if (this.state === 'roundEnd' && this.time >= this.stateEnd) this.afterRoundEnd();
    else if (this.state === 'halftime' && this.time >= this.stateEnd) this.startRound();
    if (this.state === 'matchEnd') { this.updateModels(dt); return; }

    for (const b of [this.brains.CT, this.brains.T]) b.update(this, dt);
    for (const a of this.agents) {
      if (!a.alive) { if (!this.rules.roundBased && a.respawnAt && this.time >= a.respawnAt) { a.respawnAt = 0; this.respawn(a); } continue; }
      a.prev.copy(a.pos);
      if (a.dummy) { a.cmd = emptyCmd(); a.cmd.yaw = a.yaw; continue; }
      if (a.isBot) a.cmd = botThink(this, a, dt);
      this.process(a, a.cmd, dt);
    }
    this.separate();
    this.updateNades(dt); this.updatePickups(dt); this.updateBomb(dt); this.updateHostages(dt);
    this.checkRoundEnd();
    this.updateModels(dt);
  }

  private finishFFA() {
    const top = this.agents.filter(a => !a.dummy).sort((a, b) => b.stats.score - a.stats.score)[0];
    this.ffaTop = top; this.state = 'matchEnd'; this.stateEnd = Infinity; this.matchWinner = top === this.player ? 0 : 1; bus.emit('matchEnd', { winner: this.matchWinner, top: top?.name });
  }

  checkRoundEnd() {
    if (!this.rules.roundBased || this.roundEnded || (this.state !== 'live' && this.state !== 'planted')) return;
    const aliveCT = this.agents.some(a => a.alive && a.team === 'CT' && !a.dummy), aliveT = this.agents.some(a => a.alive && a.team === 'T' && !a.dummy);
    // one authoritative decision per tick, in priority order
    if (this.bomb.state === 'exploded') return this.endRound('T', 'bomb');
    if (this.bomb.state === 'defused') return this.endRound('CT', 'defuse');
    if (this.hostages.some(h => h.rescued)) return this.endRound('CT', 'rescue');
    if (!aliveCT) return this.endRound('T', 'elim');
    if (!aliveT && this.bomb.state !== 'planted') return this.endRound('CT', 'elim');
  }

  // ------------------------------------------------------------------ per-agent command processing
  process(a: Agent, c: Cmd, dt: number) {
    const frozen = this.state === 'freeze' || this.state === 'halftime';
    a.yaw = c.yaw; a.pitch = clamp(c.pitch, -89 * DEG, 89 * DEG);
    // objective holds lock movement
    const busy = a.plantT > 0 || a.defuseT > 0 || a.hostageT > 0;
    a.crouching = c.crouch || a.plantT > 0 || a.defuseT > 0;
    let ws = a.maxSpeed(); if (c.walk) ws *= PHYS.walkMul; if (a.duck > 0.5) ws *= PHYS.duckMul;
    const fwd = frozen || busy ? 0 : c.fwd, side = frozen || busy ? 0 : c.side;
    const r = moveAgent(this.world, a, fwd, side, ws, c.jump && !frozen && !busy, dt);
    if (r.jumped) { this.sound(a.pos, 'jump', 10, a); }
    if (r.landed > 4) { this.sound(a.pos, 'land', 16, a, Math.min(1, r.landed / 9)); if (a === this.player) bus.emit('land', r.landed); }
    if (r.landed > 10.5) this.damage(a, null, (r.landed - 10.5) * 22, 'stomach', null, null, true);
    // footsteps
    const sp = a.speed2D();
    if (a.onGround && sp > 0.55 * 250 * UNITS && !c.walk && a.duck < 0.5) {
      a.stepDist += sp * dt; if (a.stepDist > 1.65) { a.stepDist = 0; this.footstep(a); }
    }
    if (a.onGround && this.world.cell(...this.world.cellAt(a.pos.x, a.pos.z))?.floor === 'water' && sp > 1) { a.stepDist += 0; }
    this.weaponLogic(a, c, dt, frozen);
    this.objectiveLogic(a, c, dt);
    // fire inaccuracy & recoil recovery
    const w = a.current(); const rec = w?.def.inacc.recover || 0.4;
    a.fireInacc *= Math.exp(-dt / (rec * 0.45));
    if (this.time - a.lastShot > (w ? w.def.cycle * 1.25 : 0.2)) { const k = Math.exp(-dt / ((w?.def.recoil?.recover || 0.35) * 0.4)); a.recoil.multiplyScalar(k); if (a.recoil.length() < 0.15) a.shots = 0; }
    const vf = w?.def.recoil?.view ?? 0.5; a.viewPunch.set(a.recoil.x * vf, a.recoil.y * vf);
    if (a.spawnProtect && this.time > a.spawnProtect) a.spawnProtect = 0;
  }

  private footstep(a: Agent) {
    const s = this.world.surfaceUnder(a.pos.x, a.pos.y, a.pos.z);
    const kind = s === 'metal' ? 'metal' : s === 'wood' ? 'wood' : s === 'water' ? 'water' : (s === 'sand' || s === 'dirt' || s === 'grass' || s === 'carpet' || s === 'snow') ? 'soft' : 'hard';
    this.sound(a.pos, 'step_' + kind, 22, a, a === this.player ? 0.35 : 0.8);
  }
  sound(pos: THREE.Vector3, name: string, radius: number, src: Agent | null, vol = 1, delay = 0) {
    audio.play(name, src === this.player ? null : pos, { vol, range: radius, delay });
    bus.emit('sound', { pos: pos.clone(), radius, src, name });
    if (src) for (const b of this.agents) if (b.isBot && b.alive && b !== src && b.brain && this.enemies(b, src) && b.pos.distanceTo(pos) < radius) b.brain.heard = { pos: pos.clone(), t: this.time };
  }

  switchTo(a: Agent, slot: SlotKey) {
    if (!a.has(slot)) return;
    if (slot === a.slot && slot === 'nade') { a.nadeIdx = (a.nadeIdx + 1) % a.inv.nades.length; }
    else if (slot === a.slot) return;
    else { a.lastSlot = a.slot; a.slot = slot; }
    const w = a.current(); a.drawUntil = this.time + (w?.def.deploy || 0.5); a.reloadUntil = 0; a.scope = 0; a.shots = 0;
    this.equipModel(a);
    if (a === this.player) bus.emit('equip', { def: w?.def });
    if (a.plantT > 0) a.plantT = 0;
  }

  equipModel(a: Agent) {
    const w = a.current(); if (!a.model) return;
    if (!w || w.def.id === a.lastWeaponId && a.model.weapon) return;
    a.lastWeaponId = w.def.id;
    const obj = this.assets.instance(w.def); const info = this.assets.modelFor(w.def);
    a.model.setWeapon(obj, info?.length || w.def.length, w.def.grip[0], w.def.view.leftHand, w.def.id);
    a.model.muzzleLocal.copy(info?.muzzle || new THREE.Vector3(0, 0, -w.def.length));
  }

  private weaponLogic(a: Agent, c: Cmd, dt: number, frozen: boolean) {
    // slot changes
    if (c.slot) { if (c.slot === 'last') this.switchTo(a, a.lastSlot); else this.switchTo(a, c.slot as SlotKey); }
    if (c.drop) this.dropCurrent(a);
    const w = a.current(); if (!w) { this.switchTo(a, a.bestSlot()); return; }
    const d = w.def; const now = this.time;
    if (a.isBot === false && c.inspect && a === this.player) bus.emit('inspect', {});
    // reload completion
    if (a.reloadUntil && now >= a.reloadUntil) {
      a.reloadUntil = 0; const need = d.mag - w.mag; const take = this.rules.infiniteAmmo ? need : Math.min(need, w.reserve); w.mag += take; if (!this.rules.infiniteAmmo) w.reserve -= take;
    }
    const canAct = !frozen && now >= a.drawUntil && !a.reloadUntil && a.defuseT <= 0 && a.hostageT <= 0 && this.state !== 'halftime';
    if (c.reload && d.mag > 0 && w.mag < d.mag && (w.reserve > 0 || this.rules.infiniteAmmo) && !a.reloadUntil && now >= a.drawUntil) this.startReload(a, w);
    if (frozen) return;
    // secondary attack
    if (c.attack2Pressed && canAct) {
      if (d.scope) { a.scope = (a.scope + 1) % (d.scope.length + 1); if (a === this.player) audio.play('zoom', null, { vol: 0.6 }); }
    }
    if (d.category === 'grenade') { if ((c.attackPressed || c.attack2Pressed) && canAct && now >= a.nextFire) this.throwNade(a, d, c.attack2Pressed ? 0.45 : 1); return; }
    if (d.category === 'c4') { if (c.attack) this.tryPlant(a, dt); else if (a.plantT > 0 && !c.use) this.cancelPlant(a); return; }
    if (d.category === 'knife') {
      if (canAct && now >= a.nextFire && (c.attack || c.attack2)) this.knife(a, c.attack2);
      return;
    }
    const trigger = d.auto ? c.attack : c.attackPressed;
    if (trigger && canAct && now >= a.nextFire) {
      if (w.mag <= 0) { if (c.attackPressed) { this.sound(a.pos, 'dry', 4, a, 0.6); a.nextFire = now + 0.2; } if (w.reserve > 0 || this.rules.infiniteAmmo) this.startReload(a, w); return; }
      this.shoot(a, w);
    }
  }

  startReload(a: Agent, w: WeaponInst) {
    a.reloadUntil = this.time + w.def.reload; a.reloadStart = this.time; a.scope = 0;
    if (a === this.player) bus.emit('reload', { def: w.def, dur: w.def.reload });
    const p = a.pos.clone(); const isPistol = w.def.category === 'pistol'; const at = a === this.player ? null : p;
    if (w.def.category === 'shotgun') {
      for (let i = 0; i < 4; i++) audio.play('shell', at, { vol: 0.8, delay: w.def.reload * (0.24 + i * 0.2) });
      if (w.def.id === 'nova') audio.play('pump', at, { vol: 0.8, delay: w.def.reload * 0.93 });
    } else {
      audio.play('magout', at, { vol: 0.7, delay: w.def.reload * 0.18 });
      audio.play('magin', at, { vol: 0.8, delay: w.def.reload * 0.62 });
      audio.play(isPistol ? 'slide' : 'bolt', at, { vol: 0.8, delay: w.def.reload * 0.85 });
    }
    if (a.isBot) bus.emit('sound', { pos: p, radius: 10, src: a, name: 'reload' });
  }

  private spreadDir(a: Agent, w: WeaponInst, out: THREE.Vector3) {
    const d = w.def; const I = d.inacc; const sp = a.speed2D(); const maxS = a.maxSpeed();
    let inacc = a.duck > 0.5 ? I.crouch : I.stand;
    if (d.scope && a.scope > 0 && I.scoped !== undefined) inacc = I.scoped;
    const acc = 0.34 * maxS; inacc += I.move * clamp((sp - acc) / Math.max(0.01, maxS - acc), 0, 1);
    if (!a.onGround) inacc += I.air;
    inacc += Math.min(a.fireInacc, 70);
    if (a.isBot && a.brain?.spreadMul) inacc *= a.brain.spreadMul;
    const rad = inacc / 1000 * Math.sqrt(Math.random()); const ang = Math.random() * Math.PI * 2;
    const yaw = a.yaw - a.recoil.x * DEG * (a.isBot ? (a.brain?.recoilMul ?? 1) : 1) + Math.cos(ang) * rad;
    const pitch = a.pitch + a.recoil.y * DEG * (a.isBot ? (a.brain?.recoilMul ?? 1) : 1) + Math.sin(ang) * rad;
    return a.forward(out, yaw, pitch);
  }

  shoot(a: Agent, w: WeaponInst) {
    const d = w.def; const now = this.time;
    if (!this.rules.infiniteAmmo || true) w.mag--;
    a.nextFire = now + d.cycle; a.lastShot = now;
    // recoil
    if (d.recoil) { const pat = d.recoil.pattern; const p = pat[Math.min(a.shots, pat.length - 1)]; a.recoil.set(p[1], p[0]); }
    a.shots++; a.fireInacc += d.inacc.fire;
    if (d.scope && a.scope > 0 && d.category === 'sniper') { /* scoped shot: unscope after bolt */ if (d.cycle > 1) setTimeout(() => { }, 0); }
    const origin = a.eye(_v1.clone()); const aim = this.spreadDir(a, w, _v2.clone());
    const muz = a === this.player ? this.playerMuzzle(origin, aim) : (a.model ? a.model.muzzleWorld(new THREE.Vector3(), a.model.muzzleLocal) : origin.clone());
    if (a !== this.player && !d.suppressed) this.fx.muzzle(muz, d.category === 'sniper' || d.category === 'shotgun' ? 0.6 : 0.4);
    if (a === this.player) { bus.emit('fired', { def: d }); if (d.scope && a.scope > 0) { a.scope = 0; (a as any).rescope = now + d.cycle; } }
    this.sound(a.pos.clone().setY(a.pos.y + 1.4), d.sound, d.suppressed ? 14 : 70, a, a === this.player ? 0.55 : 1);
    if (d.id === 'nova') this.sound(a.pos.clone().setY(a.pos.y + 1.4), 'pump', 8, a, a === this.player ? 0.6 : 0.8, d.cycle * 0.35);
    // shotguns fire a cone of pellets around the (inaccuracy-perturbed) aim; damage is summed per victim and body part
    const n = d.pellets || 1; const dealt = new Map<Agent, Map<string, number>>();
    const right = new THREE.Vector3(), up = new THREE.Vector3();
    if (n > 1) { right.crossVectors(aim, _v3.set(0, 1, 0)).normalize(); up.crossVectors(right, aim).normalize(); }
    for (let i = 0; i < n; i++) {
      const dir = aim.clone();
      if (n > 1) { const r = (d.pelletSpread || 40) / 1000 * Math.sqrt(Math.random()), t = Math.random() * Math.PI * 2; dir.addScaledVector(right, Math.cos(t) * r).addScaledVector(up, Math.sin(t) * r).normalize(); }
      const hit = this.trace(origin, dir, d.range, a);
      const end = origin.clone().addScaledVector(dir, hit ? hit.t : d.range);
      if (!d.suppressed && (n > 1 ? i < 3 : (a !== this.player || a.shots % 2 === 1))) this.fx.tracer(muz, end);
      if (!hit) continue;
      if (hit.agent) {
        const dist = hit.t / UNITS; const dmg = d.damage * Math.pow(d.rangeMod, dist / 500);
        let m = dealt.get(hit.agent); if (!m) { m = new Map(); dealt.set(hit.agent, m); }
        m.set(hit.group!, (m.get(hit.group!) || 0) + dmg);
        if (i < 4 || n === 1) this.fx.hitPuff(end, dir, hit.group === 'head');
      } else if (n === 1 || i % 2 === 0) this.fx.impact(end, new THREE.Vector3(hit.nx, hit.ny, hit.nz), hit.surf as any);
    }
    for (const [victim, groups] of dealt) for (const [group, dmg] of groups) if (victim.alive) this.damage(victim, a, dmg, group, d, aim);
  }
  private playerMuzzle(origin: THREE.Vector3, dir: THREE.Vector3) {
    const right = _v3.set(Math.cos(this.player.yaw), 0, -Math.sin(this.player.yaw));
    return origin.clone().addScaledVector(dir, 0.6).addScaledVector(right, 0.12).add(new THREE.Vector3(0, -0.1, 0));
  }

  /** Ray against world and agents. */
  trace(o: THREE.Vector3, dir: THREE.Vector3, range: number, ignore: Agent | null) {
    const wh = this.world.raycast(o.x, o.y, o.z, dir.x, dir.y, dir.z, range);
    let best: { t: number; agent?: Agent; group?: string; nx: number; ny: number; nz: number; surf: string } | null = wh ? { t: wh.t, nx: wh.nx, ny: wh.ny, nz: wh.nz, surf: wh.surf } : null;
    const maxT = best ? best.t : range;
    for (const b of this.agents) {
      if (!b.alive || b === ignore) continue;
      if (ignore && !this.rules.friendlyFire && !this.enemies(ignore, b) && !b.dummy) continue;
      const dx = b.pos.x - o.x, dz = b.pos.z - o.z; const along = dx * dir.x + dz * dir.z; if (along < -1 || along > maxT + 1) continue;
      for (const h of b.hitboxes(_hb)) {
        const t = rayBox(o, dir, h); if (t !== null && t < (best ? best.t : range)) best = { t, agent: b, group: h.g, nx: 0, ny: 0, nz: 0, surf: 'flesh' };
      }
    }
    return best;
  }

  damage(v: Agent, att: Agent | null, raw: number, group: string, def: WeaponDef | null, dir: THREE.Vector3 | null, fall = false) {
    if (!v.alive || (v.spawnProtect && !fall)) return;
    if (att && att !== v && !this.enemies(att, v) && !this.rules.friendlyFire) return;
    if (this.state === 'roundEnd' && !this.rules.roundBased) return;
    let dmg = raw;
    const mult: Record<string, number> = { head: 4, chest: 1, stomach: 1.25, legs: 0.75 };
    if (!fall && def && def.category !== 'grenade' && def.category !== 'knife') dmg *= mult[group] || 1;
    const armored = !fall && v.armor > 0 && (group !== 'legs') && (group !== 'head' || v.helmet);
    if (armored && def) {
      const nd = dmg * def.armorPen; let take = (dmg - nd) * 0.5;
      if (take > v.armor) { take = v.armor; dmg = dmg - take * 2; } else dmg = nd;
      v.armor = Math.max(0, Math.round(v.armor - take));
    }
    dmg = Math.round(dmg); if (dmg <= 0) return;
    if (att && att !== v) { v.dmgFrom.set(att.id, (v.dmgFrom.get(att.id) || 0) + Math.min(dmg, v.hp)); att.stats.damage += Math.min(dmg, v.hp); v.lastDamagedBy = att.id; }
    v.hp -= dmg; v.lastHurt = this.time;
    if (!fall && v.onGround && def && def.category !== 'grenade') v.velMod = Math.min(v.velMod, def.category === 'sniper' ? 0.35 : PHYS.tagMin);   // tagging
    if (v.isBot && v.brain && att && att !== v) v.brain.hurtBy = { agent: att, t: this.time };
    const headHelmet = group === 'head' && v.helmet && armored;
    if (v === this.player) bus.emit('hurt', { dmg, from: att ? att.pos.clone() : null, flinch: Math.min(1, dmg / 40) });
    if (att === this.player && v !== this.player) bus.emit('hitmark', { head: group === 'head', kill: v.hp <= 0, dmg });
    if (!fall && def && def.category !== 'grenade') audio.play(group === 'head' ? (headHelmet ? 'helmet' : 'headshot') : 'hit', v === this.player ? null : v.pos.clone().setY(v.pos.y + 1.2), { vol: 0.9 });
    // tagging slows (simplified)
    if (!fall && dir) { v.vel.x *= 0.6; v.vel.z *= 0.6; }
    if (v.hp <= 0) this.kill(v, att, def, group === 'head', dir);
  }

  kill(v: Agent, att: Agent | null, def: WeaponDef | null, hs: boolean, dir: THREE.Vector3 | null) {
    v.hp = 0; v.alive = false; v.stats.deaths++; v.plantT = v.defuseT = v.hostageT = 0; v.reloadUntil = 0; v.scope = 0;
    if (v.model) { const right = dir ? (dir.x * Math.cos(v.yaw) - dir.z * Math.sin(v.yaw)) > 0 : Math.random() < 0.5; v.model.die(right); }
    // drop gear
    const drop = v.inv.primary || (this.rules.roundBased ? v.inv.secondary : null);
    if (drop && !v.dummy && this.mode !== 'armsrace') this.spawnPickup(drop, false, v.pos.clone().setY(v.pos.y + 1.0), new THREE.Vector3(rand(-1, 1), 1.5, rand(-1, 1)));
    if (v.inv.c4) { v.inv.c4 = false; this.dropBomb(v); }
    if (v.carrying) { const h = v.carrying as Hostage; h.carrier = null; h.pos.copy(v.pos); h.model.root.visible = true; v.carrying = null; this.msg('Rehine bırakıldı'); }
    v.inv.primary = null; v.inv.nades = []; v.armor = 0; v.helmet = false; v.kit = false;
    if (!this.rules.roundBased) v.inv.secondary = null;
    let assist: Agent | null = null;
    for (const [id, dmg] of v.dmgFrom) { if (att && id === att.id) continue; if (dmg >= 41) { const o = this.agents.find(x => x.id === id); if (o && this.enemies(o, v)) { assist = o; o.stats.assists++; o.stats.score += 1; } } }
    if (att && att !== v) {
      if (this.enemies(att, v)) {
        att.stats.kills++; att.stats.roundKills++; att.stats.score += 2; if (hs) att.stats.hs++;
        if (def && !this.rules.infiniteMoney) this.addMoney(att, this.rules.ffa ? 0 : def.killReward);
        if (this.mode === 'armsrace' && def) {
          if (def.id === 'knife' && att.armsLevel >= ARMS_RACE.length - 1) { att.armsLevel++; this.ffaTop = att; this.state = 'matchEnd'; this.stateEnd = Infinity; this.matchWinner = att === this.player ? 0 : 1; bus.emit('matchEnd', { winner: this.matchWinner, top: att.name }); }
          else if (def.id === ARMS_RACE[Math.min(att.armsLevel, ARMS_RACE.length - 1)]) { att.armsLevel++; this.giveArmsWeapon(att); if (att === this.player) bus.emit('equip', { def: att.current()?.def }); }
          if (def.id === 'knife' && v.armsLevel > 0 && att.armsLevel < ARMS_RACE.length) v.armsLevel--;
        }
      } else { att.stats.score -= 1; if (!this.rules.infiniteMoney) this.addMoney(att, -300); this.msg(`${att.name} takım arkadaşını vurdu`); }
    } else if (!att) v.stats.score -= 1;
    if (!this.rules.roundBased) v.respawnAt = this.time + (v.dummy ? 2 : this.rules.respawn);
    if (v.dummy) { v.stats.deaths = 0; }
    bus.emit('kill', { killer: att, victim: v, weapon: def ? def.short : 'Düşme', hs, assist });
    if (att === this.player && v !== this.player) audio.play('kill', null, { group: 'ui', vol: 0.5 });
  }

  private knife(a: Agent, stab: boolean) {
    const now = this.time; a.nextFire = now + (stab ? 1.0 : 0.5); a.lastShot = now;
    const o = a.eye(_v1.clone()); const dir = a.forward(_v2.clone());
    let hit = this.trace(o, dir, stab ? 1.6 : 1.9, a);
    if (!hit || !hit.agent) for (const off of [-0.15, 0.15]) { const d2 = a.forward(_v3.clone(), a.yaw + off, a.pitch); const h2 = this.trace(o, d2, 1.8, a); if (h2 && h2.agent) { hit = h2; break; } }
    this.sound(a.pos, 'knife', 8, a, 0.8);
    if (a === this.player) bus.emit('fired', { def: WEAPONS.knife, stab });
    if (hit && hit.agent) {
      const v = hit.agent; const vf = v.forward(new THREE.Vector3(), v.yaw, 0); const back = vf.dot(new THREE.Vector3(dir.x, 0, dir.z).normalize()) > 0.5;
      const dmg = stab ? (back ? 180 : 65) : (back ? 90 : (now - a.lastShot < 0.6 && a.shots > 0 ? 25 : 40));
      audio.play('knifehit', v.pos, { vol: 0.9 });
      this.damage(v, a, dmg, 'chest', WEAPONS.knife, dir);
    } else if (hit) { this.fx.impact(o.clone().addScaledVector(dir, hit.t), new THREE.Vector3(hit.nx, hit.ny, hit.nz), hit.surf as any, false); }
    a.shots++;
  }

  // ------------------------------------------------------------------ grenades
  private throwNade(a: Agent, d: WeaponDef, power: number) {
    const i = a.inv.nades.indexOf(d.id); if (i < 0) return; a.inv.nades.splice(i, 1);
    const o = a.eye(new THREE.Vector3()); const f = a.forward(new THREE.Vector3(), a.yaw, a.pitch + 0.08);
    const pos = o.clone().addScaledVector(f, 0.4); const vel = f.multiplyScalar(19 * power).add(a.vel.clone().multiplyScalar(0.8)); vel.y += 1.5 * power;
    const obj = this.assets.instance(d); obj.scale.setScalar(1.3); this.scene.add(obj);
    this.nades.push({ def: d, owner: a, pos, vel, t: 0, obj, bounces: 0, done: false, still: 0 });
    a.nextFire = this.time + 0.9; this.sound(a.pos, 'throw', 8, a, 0.8);
    if (a === this.player) bus.emit('fired', { def: d });
    setTimeout(() => { if (a.alive && a.slot === 'nade' && !a.inv.nades.length) this.switchTo(a, a.bestSlot()); else if (a.alive && a.slot === 'nade') this.equipModel(a); }, 450);
    if (a.isBot) bus.emit('nadeThrown', { a, d });
  }

  private updateNades(dt: number) {
    const r = 0.06;
    for (const n of this.nades) {
      if (n.done) continue; n.t += dt;
      const steps = 3; const h = dt / steps;
      for (let s = 0; s < steps; s++) {
        n.vel.y -= PHYS.gravity * 0.9 * h;
        for (const ax of ['x', 'y', 'z'] as const) {
          const old = n.pos[ax]; n.pos[ax] += n.vel[ax] * h;
          if (this.world.query(n.pos.x - r, n.pos.y - r, n.pos.z - r, n.pos.x + r, n.pos.y + r, n.pos.z + r).length) {
            n.pos[ax] = old; const sp = Math.abs(n.vel[ax]);
            n.vel[ax] *= ax === 'y' ? -0.38 : -0.45; if (ax === 'y') { n.vel.x *= 0.72; n.vel.z *= 0.72; }
            if (sp > 2) { this.sound(n.pos, 'bounce', 12, n.owner, Math.min(1, sp / 10)); n.bounces++; }
          }
        }
      }
      n.obj.position.copy(n.pos); n.obj.rotation.x += n.vel.length() * dt * 2; n.obj.rotation.z += n.vel.length() * dt;
      const speed = n.vel.length(); if (speed < 0.3) n.still += dt; else n.still = 0;
      const id = n.def.id;
      if ((id === 'he' || id === 'flash') && n.t > 1.6) this.detonate(n);
      if (id === 'smoke' && (n.still > 0.4 || n.t > 3.5)) this.detonate(n);
    }
    this.nades = this.nades.filter(n => { if (n.done) this.scene.remove(n.obj); return !n.done; });
  }

  private detonate(n: Nade) {
    n.done = true; const p = n.pos;
    if (n.def.id === 'he') {
      this.fx.explosion(p); this.sound(p, 'heboom', 60, n.owner, 1); bus.emit('shake', { p: p.clone(), k: 1 });
      for (const a of this.agents) {
        if (!a.alive) continue; const c = a.pos.clone().setY(a.pos.y + 1.0); const dist = c.distanceTo(p); if (dist > 8.9) continue;
        if (!this.world.los(p.x, p.y + 0.1, p.z, c.x, c.y, c.z, this.time, false)) continue;
        this.damage(a, n.owner, 98 * (1 - dist / 8.9), 'chest', n.def, null);
      }
    } else if (n.def.id === 'flash') {
      this.fx.flashbang(p); this.sound(p, 'flashbang', 50, n.owner, 1);
      for (const a of this.agents) {
        if (!a.alive) continue; const e = a.eye(new THREE.Vector3()); const dist = e.distanceTo(p); if (dist > 45) continue;
        if (!this.world.los(p.x, p.y + 0.05, p.z, e.x, e.y, e.z, this.time, true)) continue;
        const f = a.forward(new THREE.Vector3()); const to = p.clone().sub(e).normalize(); const dot = f.dot(to);
        const ang = dot > 0.6 ? 1 : dot > -0.2 ? 0.55 : 0.15; const df = clamp(1 - (dist - 4) / 40, 0.15, 1);
        const dur = 4.8 * ang * df; if (dur < 0.25) continue;
        a.flashUntil = this.time + dur; a.flashDur = dur;
        if (a === this.player) { bus.emit('flashed', { dur, strength: ang }); audio.ring(Math.min(1, dur / 3.5)); }
      }
    } else if (n.def.id === 'smoke') {
      this.fx.smoke(p, 18, this.time); this.sound(p, 'smoke', 25, n.owner, 0.6);
      this.world.smokes.push({ x: p.x, y: p.y + 1.2, z: p.z, r: 3.2, until: this.time + 18 });
    }
  }

  // ------------------------------------------------------------------ pickups
  spawnPickup(inst: WeaponInst | null, c4: boolean, pos: THREE.Vector3, vel: THREE.Vector3) {
    const def = c4 ? WEAPONS.c4 : inst!.def; const obj = this.assets.instance(def);
    if (c4) obj.scale.setScalar(1.15);
    this.scene.add(obj);
    const p: Pickup = { inst, c4, pos, vel, obj, t: this.time, yaw: Math.random() * 6 }; this.pickups.push(p); return p;
  }
  private updatePickups(dt: number) {
    for (const p of this.pickups) {
      p.vel.y -= PHYS.gravity * dt; p.pos.addScaledVector(p.vel, dt);
      const fh = this.groundBelow(p.pos) + 0.04;
      if (p.pos.y <= fh) { p.pos.y = fh; p.vel.set(0, 0, 0); }
      p.obj.position.copy(p.pos); p.obj.rotation.set(p.c4 ? 0 : Math.PI / 2 * 0.98, p.yaw, p.c4 ? 0 : Math.PI / 2);
      if (this.time - p.t < 0.8) continue;
      for (const a of this.agents) {
        if (!a.alive || a.dummy || a.pos.distanceTo(p.pos) > 1.1) continue;
        if (p.c4) { if (a.team === 'T' && this.isBombMode) { a.inv.c4 = true; this.bomb.state = 'carried'; this.bomb.carrier = a; this.removePickup(p); if (a === this.player) { audio.play('pickup', null); this.msg('Bombayı aldın'); } } continue; }
        const slot = p.inst!.def.slot === 1 ? 'primary' : 'secondary';
        if (!a.inv[slot] && this.mode !== 'armsrace') { a.inv[slot] = p.inst; this.removePickup(p); if (a === this.player) audio.play('pickup', null); if (a.isBot) this.switchTo(a, a.bestSlot()); break; }
      }
    }
    this.pickups = this.pickups.filter(p => !(p as any).gone);
  }
  removePickup(p: Pickup) { (p as any).gone = true; this.scene.remove(p.obj); }
  groundBelow(p: THREE.Vector3) {
    const h = this.world.raycast(p.x, p.y + 0.3, p.z, 0, -1, 0, 30); return h ? p.y + 0.3 - h.t : 0;
  }
  dropCurrent(a: Agent) {
    if (a.slot === 'c4' && a.inv.c4) { a.inv.c4 = false; this.dropBomb(a, true); this.switchTo(a, a.bestSlot()); return; }
    if (a.slot !== 'primary' && a.slot !== 'secondary') return;
    const w = a.inv[a.slot]; if (!w || this.mode === 'armsrace') return; a.inv[a.slot] = null;
    const f = a.forward(new THREE.Vector3()); this.spawnPickup(w, false, a.eye(new THREE.Vector3()).addScaledVector(f, 0.4), f.multiplyScalar(4).setY(2));
    this.switchTo(a, a.bestSlot());
  }
  private dropBomb(a: Agent, thrown = false) {
    const f = a.forward(new THREE.Vector3()); const p = this.spawnPickup(null, true, a.pos.clone().setY(a.pos.y + (thrown ? 1.3 : 0.6)), thrown ? f.multiplyScalar(3.5).setY(1.5) : new THREE.Vector3());
    this.bomb.state = 'dropped'; this.bomb.carrier = null; this.bomb.pos.copy(p.pos);
    (this.bomb as any).pickup = p;
    if (a.team === 'T') bus.emit('bombDropped', {});
  }
  buy(a: Agent, id: string): string | null {
    const r = this.rules;
    if (r.mode === 'armsrace') return 'Bu modda satın alma yok';
    const inZone = !r.roundBased || r.buyTime > 9999 || this.world.inRect(a.pos.x, a.pos.z, this.world.buyZones[a.team]);
    if (!inZone) return 'Satın alma bölgesinde değilsin';
    if (r.roundBased && !(this.state === 'freeze' || (this.state === 'live' && this.time - this.roundStartT < r.buyTime))) return 'Satın alma süresi doldu';
    if (!a.alive) return 'Ölüyken satın alınamaz';
    const def = WEAPONS[id]; const gear = GEAR[id]; const item = def || gear; if (!item) return 'Bilinmeyen eşya';
    if (item.team !== 'both' && item.team !== a.team && !r.ffa) return 'Bu takım için uygun değil';
    let price = item.price;
    if (gear) {
      if (id === 'kevlar') { if (a.armor >= 100) return 'Zaten zırhın var'; }
      if (id === 'helmet') { if (a.armor >= 100 && a.helmet) return 'Zaten zırh ve kaskın var'; if (a.armor >= 100) price = 350; }
      if (id === 'kit') { if (a.team !== 'CT' || a.kit) return 'Kit alınamaz'; }
    } else if (def.category === 'grenade') {
      if (a.inv.nades.length >= MAX_GRENADES) return 'El bombası sınırı dolu';
      if (a.inv.nades.filter(n => n === id).length >= (GRENADE_LIMITS[id] || 1)) return 'Bu bombadan daha fazla taşıyamazsın';
    } else {
      const slot = def.slot === 1 ? 'primary' : 'secondary'; const cur = a.inv[slot];
      if (cur && cur.def.id === id) return 'Bu silah zaten elinde';
    }
    if (a.money < price) return 'Yetersiz bakiye';
    // atomic: validate first, then mutate
    a.money -= r.infiniteMoney ? 0 : price;
    if (gear) { if (id === 'kevlar') a.armor = 100; if (id === 'helmet') { a.armor = 100; a.helmet = true; } if (id === 'kit') a.kit = true; }
    else if (def.category === 'grenade') { a.inv.nades.push(id); if (a.slot === 'nade') this.equipModel(a); }
    else {
      const slot = def.slot === 1 ? 'primary' : 'secondary'; const cur = a.inv[slot];
      if (cur && !r.ffa && r.roundBased) { const f = a.forward(new THREE.Vector3()); this.spawnPickup(cur, false, a.eye(new THREE.Vector3()).addScaledVector(f, 0.3), f.multiplyScalar(2).setY(1)); }
      a.inv[slot] = newWeapon(id); this.switchTo(a, slot); if (a.slot === slot) { a.lastWeaponId = ''; this.equipModel(a); if (a === this.player) bus.emit('equip', { def }); }
    }
    if (a === this.player) audio.play('buy', null, { group: 'ui', vol: 0.6 });
    return null;
  }

  // ------------------------------------------------------------------ objectives
  private objectiveLogic(a: Agent, c: Cmd, dt: number) {
    // defuse
    const b = this.bomb;
    if (b.state === 'planted' && a.team === 'CT' && c.use && a.onGround) {
      const e = a.eye(new THREE.Vector3()); const to = b.pos.clone().sub(e); const dist = to.length();
      const looking = a.forward(new THREE.Vector3()).dot(to.normalize()) > 0.55 || a.isBot;
      if (dist < 2.0 && looking && (!b.defuser || b.defuser === a)) {
        if (!b.defuser) { b.defuser = a; b.defuseStart = this.time; b.defuseEnd = this.time + (a.kit ? this.rules.defuseKitTime : this.rules.defuseTime); this.sound(b.pos, 'defuse', 18, a, 0.8); if (a.isBot) bus.emit('defuseStart', {}); }
        a.defuseT = (this.time - b.defuseStart) / (b.defuseEnd - b.defuseStart);
        if (this.time >= b.defuseEnd && b.explodeAt > this.time) { b.state = 'defused'; audio.play('defused', b.pos, { vol: 1 }); this.addMoney(a, this.rules.econ.defuser); a.stats.score += 2; bus.emit('bombDefused', { by: a }); this.msg(`${a.name} bombayı çözdü`); }
        return;
      }
    }
    if (b.defuser === a && (!c.use || !a.alive)) { b.defuser = null; a.defuseT = 0; }
    if (a.defuseT > 0 && b.defuser !== a) a.defuseT = 0;
    // plant via use
    if (a.inv.c4 && c.use && this.world.siteAt(a.pos.x, a.pos.z) && this.rules.sites.includes(this.world.siteAt(a.pos.x, a.pos.z)!.id)) { if (a.slot !== 'c4') this.switchTo(a, 'c4'); this.tryPlant(a, dt, true); return; }
    if (a.plantT > 0 && !c.use && !c.attack) this.cancelPlant(a);
    // hostages
    if (this.isHostageMode && a.team === 'CT' && !a.carrying) {
      const h = this.hostages.find(h => !h.carrier && !h.rescued && h.pos.distanceTo(a.pos) < 2.0);
      if (h && c.use) { a.hostageT += dt / 1.5; if (a.hostageT >= 1) { a.hostageT = 0; h.carrier = a; a.carrying = h; h.model.root.visible = false; this.msg(`${a.name} bir rehineyi aldı`); this.addMoney(a, 300); bus.emit('hostageTaken', { by: a }); } }
      else a.hostageT = 0;
    }
    if (a.carrying && this.world.inRescue(a.pos.x, a.pos.z)) { const h = a.carrying as Hostage; h.rescued = true; h.carrier = null; a.carrying = null; this.addMoney(a, 1000); a.stats.score += 3; this.msg(`${a.name} rehineyi kurtardı`); }
    // pick up looked-at weapon with E
    if (c.usePressed && !a.isBot) {
      const e = a.eye(new THREE.Vector3()); const f = a.forward(new THREE.Vector3()); let best: Pickup | null = null; let bd = 2.4;
      for (const p of this.pickups) { if (p.c4) continue; const to = p.pos.clone().sub(e); const d = to.length(); if (d < bd && f.dot(to.normalize()) > 0.8) { bd = d; best = p; } }
      if (best && best.inst) { const slot = best.inst.def.slot === 1 ? 'primary' : 'secondary'; const cur = a.inv[slot]; a.inv[slot] = best.inst; this.removePickup(best); if (cur) this.spawnPickup(cur, false, e.clone().addScaledVector(f, 0.3), f.clone().multiplyScalar(2)); this.switchTo(a, slot); a.lastWeaponId = ''; this.equipModel(a); bus.emit('equip', { def: best.inst.def }); audio.play('pickup', null); }
    }
  }

  tryPlant(a: Agent, dt: number, viaUse = false) {
    if (!a.inv.c4 || this.state !== 'live') return;
    const site = this.world.siteAt(a.pos.x, a.pos.z);
    if (!site || !this.rules.sites.includes(site.id) || !a.onGround) { if (a === this.player && a.plantT === 0 && !(a as any).plantWarned) { this.msg('Bomba yalnızca bomba bölgesinde kurulabilir'); (a as any).plantWarned = true; setTimeout(() => (a as any).plantWarned = false, 1500); } return; }
    const prev = a.plantT; a.plantT += dt / this.rules.plantTime;
    if (prev === 0) { if (a === this.player) bus.emit('plantStart', {}); this.sound(a.pos, 'jump', 8, a, 0.5); }
    // keypad beeps: 7 digits
    const digit = Math.floor(a.plantT * 8.2); if (digit !== Math.floor(prev * 8.2) && digit >= 1 && digit <= 7) { audio.play('key', a === this.player ? null : a.pos, { vol: 0.6 }); if (a === this.player) bus.emit('keypad', { n: digit }); }
    if (a.plantT >= 1) this.plantBomb(a, site.id);
    void viaUse;
  }
  cancelPlant(a: Agent) { if (a.plantT > 0) { a.plantT = 0; if (a === this.player) bus.emit('plantCancel', {}); } }

  private plantBomb(a: Agent, site: string) {
    a.plantT = 0; a.inv.c4 = false; const b = this.bomb;
    b.state = 'planted'; b.carrier = null; b.planter = a; b.site = site; b.plantedAt = this.time; b.explodeAt = this.time + this.rules.bombTime; b.nextBeep = this.time;
    const f = a.forward(new THREE.Vector3(), a.yaw, 0); b.pos.copy(a.pos).addScaledVector(f, 0.45); b.pos.y = this.groundBelow(b.pos.clone().setY(a.pos.y + 0.5)) + 0.02;
    const obj = this.assets.instance(WEAPONS.c4); obj.position.copy(b.pos); obj.position.y -= (this.assets.modelFor(WEAPONS.c4)?.bounds.min.y || 0); obj.rotation.y = a.yaw; this.scene.add(obj); b.obj = obj; this.assets.attachLCD(obj).set('*******');
    b.blinkers = []; obj.traverse((o: any) => { if (o.isMesh && o.userData.blinker) { o.material = o.material.clone(); b.blinkers.push(o); } });
    this.state = 'planted'; this.stateEnd = b.explodeAt; this.addMoney(a, this.rules.econ.planter); a.stats.score += 2;
    audio.play('armed', b.pos, { vol: 1 }); bus.emit('bombPlanted', { site, by: a }); this.msg(`Bomba ${site} bölgesine kuruldu`);
    this.switchTo(a, a.bestSlot());
  }

  private updateBomb(dt: number) {
    const b = this.bomb;
    if (b.state === 'carried' && b.carrier) b.pos.copy(b.carrier.pos);
    if (b.state === 'dropped') { const p = (b as any).pickup as Pickup; if (p) b.pos.copy(p.pos); }
    if (b.state !== 'planted') return;
    const left = b.explodeAt - this.time; const frac = 1 - left / this.rules.bombTime;
    if (this.time >= b.nextBeep && left > 0) {
      const interval = left < 1 ? 0.08 : left < 2 ? 0.14 : left < 5 ? 0.25 : left < 10 ? 0.5 : 1.0 - frac * 0.3;
      b.nextBeep = this.time + interval; audio.play('beep', b.pos, { vol: 0.75, range: 30 }); b.blinkT = 0.08;
      bus.emit('sound', { pos: b.pos.clone(), radius: 25, src: null, name: 'beep' });
    }
    b.blinkT -= dt; for (const m of b.blinkers) (m.material as THREE.MeshStandardMaterial).emissiveIntensity = b.blinkT > 0 ? 6 : 0.2;
    if (b.blinkT > 0) this.fx.sparksBomb(b.pos);
    if (left <= 0) {
      b.state = 'exploded'; this.fx.explosion(b.pos.clone().setY(b.pos.y + 0.3), true); audio.play('c4boom', b.pos, { vol: 1, range: 200 }); bus.emit('shake', { p: b.pos.clone(), k: 3 });
      if (b.obj) { this.scene.remove(b.obj); b.obj = null; }
      for (const a of this.agents) { if (!a.alive) continue; const d = a.pos.distanceTo(b.pos); const dmg = 500 * Math.exp(-(d * d) / (2 * 14.8 * 14.8)); if (dmg > 1) this.damage(a, b.planter, dmg * (a.armor > 0 ? 0.6 : 1), 'chest', null, null, true); }
      bus.emit('bombExploded', {});
    }
  }

  private updateHostages(dt: number) {
    for (const h of this.hostages) {
      if (h.carrier) h.pos.copy(h.carrier.pos);
      if (h.rescued) h.model.root.visible = false;
      h.model.root.position.copy(h.pos); h.model.root.rotation.y = h.yaw;
      h.model.update({ speed: 0, moveX: 0, moveZ: -1, crouch: 0.85, pitch: 0, onGround: true, dt, firing: 0, reload: 0, planting: 0 });
    }
  }

  private separate() {
    const L = this.agents;
    for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
      const a = L[i], b = L[j]; if (!a.alive || !b.alive) continue;
      const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z; const d2 = dx * dx + dz * dz; const min = PHYS.half * 2 - 0.02;
      if (d2 > min * min || d2 < 1e-8 || Math.abs(a.pos.y - b.pos.y) > 1.6) continue;
      const d = Math.sqrt(d2); const push = (min - d) / 2; const nx = dx / d, nz = dz / d;
      const pa = a.dummy ? 0 : b.dummy ? 2 : 1, pb = b.dummy ? 0 : a.dummy ? 2 : 1;
      this.nudge(a, -nx * push * pa, -nz * push * pa); this.nudge(b, nx * push * pb, nz * push * pb);
    }
  }
  private nudge(a: Agent, dx: number, dz: number) {
    const h = PHYS.half; const nx = a.pos.x + dx, nz = a.pos.z + dz;
    if (!this.world.query(nx - h, a.pos.y + 0.05, nz - h, nx + h, a.pos.y + a.height, nz + h).length) { a.pos.x = nx; a.pos.z = nz; }
  }

  updateModels(dt: number) {
    for (const a of this.agents) {
      const m = a.model; if (!m) continue;
      if (!a.alive && !m.dead) { m.root.visible = false; continue; }
      m.root.position.copy(a.pos); m.root.rotation.y = a.yaw;
      const sy = Math.sin(a.yaw), cy = Math.cos(a.yaw);
      const lx = a.vel.x * cy - a.vel.z * sy, lz = a.vel.x * sy + a.vel.z * cy;
      const w = a.current();
      m.update({ speed: a.speed2D(), moveX: lx, moveZ: lz, crouch: a.duck, pitch: a.pitch, onGround: a.onGround, dt, firing: Math.max(0, 1 - (this.time - a.lastShot) / 0.08), reload: a.reloadUntil ? Math.sin(clamp((this.time - a.reloadStart) / (w?.def.reload || 1), 0, 1) * Math.PI) : 0, reloadP: a.reloadUntil ? clamp((this.time - a.reloadStart) / (w?.def.reload || 1), 0, 1) : -1, planting: a.plantT > 0 || a.defuseT > 0 ? 1 : 0 } as any);
    }
    for (const p of this.pickups) { /* idle */ void p; }
  }

  clearWorldItems() {
    for (const p of this.pickups) this.scene.remove(p.obj); this.pickups = [];
    for (const n of this.nades) this.scene.remove(n.obj); this.nades = [];
  }

  dispose() {
    this.scene.traverse((o: any) => { if (o.geometry && !o.geometry.userData?.shared) o.geometry.dispose?.(); });
  }
}

/** Skinned Sketchfab soldier when the character library loaded, procedural fallback otherwise. */
function makeModel(look: Look): CharModelLike {
  if (charLib.loaded) { try { return new SkinnedCharacter(charIdFor(look)); } catch (e) { console.warn('skinned character failed', e); } }
  return new CharacterModel(look);
}

function rayBox(o: THREE.Vector3, d: THREE.Vector3, b: { x0: number; y0: number; z0: number; x1: number; y1: number; z1: number }) {
  let tmin = -Infinity, tmax = Infinity;
  for (const [oo, dd, lo, hi] of [[o.x, d.x, b.x0, b.x1], [o.y, d.y, b.y0, b.y1], [o.z, d.z, b.z0, b.z1]]) {
    if (Math.abs(dd) < 1e-9) { if (oo < lo || oo > hi) return null; continue; }
    let t1 = (lo - oo) / dd, t2 = (hi - oo) / dd; if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2); if (tmax < tmin) return null;
  }
  return tmin >= 0 ? tmin : (tmax >= 0 ? 0 : null);
}
