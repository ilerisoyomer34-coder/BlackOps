// DOM user interface: menus, HUD, buy menu, scoreboard, radar, results.
import * as THREE from 'three';
import { Settings, saveSettings, KEY_LABELS, DEFAULT_KEYS, defaultSettings, bus, loadStats } from '../core/core';
import { MAPS, MapDef } from '../data/maps';
import { RULES, ModeId, DIFFICULTY } from '../data/rules';
import { WEAPONS, GEAR, BUY_MENU } from '../data/weapons';
import type { Game, MatchConfig } from '../game/game';
import type { Assets } from '../render/assets';
import { audio } from '../core/audio';
import { pwa } from '../core/pwa';

const $ = (id: string) => document.getElementById(id)!;
const esc = (s: any) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as any)[c]);
const fmtTime = (s: number) => { s = Math.max(0, Math.ceil(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

const MODE_MAPS: Record<ModeId, string[]> = {
  competitive: ['bomb', 'hostage'], casual: ['bomb', 'hostage'], wingman: ['bomb'], deathmatch: ['bomb', 'hostage', 'arena', 'training'], armsrace: ['arena', 'bomb'], practice: ['bomb', 'hostage', 'arena', 'training'],
};

export class UI {
  screen = '';
  setup: MatchConfig;
  mapThumbs: Record<string, string> = {};
  onStart: (c: MatchConfig) => void = () => { };
  onSettings: () => void = () => { };
  onResume: () => void = () => { };
  onQuit: () => void = () => { };
  private feedItems: { el: HTMLElement; t: number }[] = [];
  private bannerUntil = 0; private msgUntil = 0; private hitUntil = 0;
  private radarImg: HTMLCanvasElement | null = null; private radarPPM = 2.2;
  private xhKey = ''; private flashA = 0; private flashUntil = 0; private flashDur = 1;
  private keyWait: string | null = null;
  scoresOpen = false; buyOpen = false; bigmapOpen = false;

  constructor(public settings: Settings, public assets: Assets) {
    this.setup = { mapId: 'M01', mode: 'competitive', bots: 9, difficulty: 1, team: 'auto', length: 'standard', passiveBots: false, playerName: settings.playerName };
    document.querySelectorAll('#menu nav button').forEach(b => b.addEventListener('click', () => {
      audio.init(); audio.play('ui_click', null, { group: 'ui' });
      document.querySelectorAll('#menu nav button').forEach(x => x.classList.remove('sel')); b.classList.add('sel');
      const go = (b as HTMLElement).dataset.go!, mode = (b as HTMLElement).dataset.mode as ModeId | undefined;
      if (mode) this.pickMode(mode);
      this.panel(go);
    }));
    document.addEventListener('mouseover', e => { const t = e.target as HTMLElement; if (t.tagName === 'BUTTON' && this.screen !== 'hud') audio.play('ui_hover', null, { group: 'ui', vol: 0.4 }); });
    $('resume').onclick = () => this.onResume();
    $('pQuit').onclick = () => this.onQuit();
    $('pSettings').onclick = () => { this.show('menu'); this.panel('settings', true); };
    $('pControls').onclick = () => { this.show('menu'); this.panel('settings', true, document.body.classList.contains('touch') ? 'touch' : 'keys'); };
    bus.on('kill', (e: any) => this.feed(e));
    pwa.onChange = () => this.refreshInstall(); this.refreshInstall();
    addEventListener('keydown', e => {
      if (this.keyWait) { e.preventDefault(); const action = this.keyWait; this.keyWait = null; if (e.code !== 'Escape') { this.settings.keys[action] = e.code; saveSettings(this.settings); } this.panel('settings', !!this.inGameSettings, 'keys'); }
    }, true);
  }
  inGameSettings = false;
  refreshInstall() { const b = document.getElementById('navInstall'); if (b) b.hidden = !pwa.showInstall; }

  show(name: string) {
    this.screen = name;
    for (const id of ['loading', 'menu', 'hud', 'pause', 'results']) $(id).classList.toggle('on', id === name || (name === 'pause' && id === 'hud'));
    if (name !== 'hud') { this.closeBuy(); this.toggleScores(false); this.toggleBigmap(false); }
  }
  loading(f: number, text: string) { ($('loadBar') as HTMLElement).style.width = `${Math.round(f * 100)}%`; $('loadText').textContent = text; }

  // ------------------------------------------------------------ menu panels
  private pickMode(m: ModeId) {
    this.setup.mode = m; const okTypes = MODE_MAPS[m]; const cur = MAPS.find(x => x.id === this.setup.mapId)!;
    if (!okTypes.includes(cur.mode)) this.setup.mapId = MAPS.find(x => okTypes.includes(x.mode))!.id;
    const r = RULES[m]; if (m === 'wingman') this.setup.bots = 3; else if (r.ffa) this.setup.bots = Math.max(this.setup.bots, 7); else if (m === 'practice') this.setup.bots = 0; else this.setup.bots = Math.max(1, this.setup.bots || 9);
  }

  panel(go: string, fromGame = false, tab = '') {
    this.inGameSettings = fromGame;
    const P = $('panel'); const back = fromGame ? `<button id="backGame" style="align-self:flex-start;margin-bottom:12px">← Oyuna dön</button>` : '';
    if (go === 'quit') { P.innerHTML = `<div class="card" style="max-width:520px"><h2 class="title">Çıkış</h2><p class="sub">Tarayıcı sürümünde oyunu kapatmak için bu sekmeyi kapatabilirsin. Ayarların ve istatistiklerin bu tarayıcıda saklanır.</p><button class="primary" id="qBack">Ana menüde kal</button></div>`; $('qBack').onclick = () => this.panel('play'); return; }
    if (go === 'install') {
      const steps = pwa.ios
        ? `<ol class="steps"><li>Safari'de alttaki <b>Paylaş</b> düğmesine dokun.</li><li><b>Ana Ekrana Ekle</b>'yi seç.</li><li>Ana ekrandaki <b>Tactical Strike</b> simgesinden aç: tam ekran ve yatay açılır.</li></ol>`
        : pwa.canPrompt ? `<button class="primary" id="doInstall">Uygulamayı yükle</button>` : `<p class="sub">Tarayıcı menüsünden <b>Uygulamayı yükle</b> ya da <b>Ana ekrana ekle</b>'yi seç.</p>`;
      P.innerHTML = `<div class="card" style="max-width:560px"><h2 class="title">Uygulama olarak yükle</h2><p class="sub">Tactical Strike telefona ve bilgisayara uygulama olarak kurulabilir. Kurulunca tam ekran açılır, ilk açılıştan sonra internetsiz de oynanır.</p>${steps}</div>`;
      const b = document.getElementById('doInstall'); if (b) b.onclick = async () => { await pwa.install(); this.refreshInstall(); this.panel('play'); };
      return;
    }
    if (go === 'play') return this.renderSetup();
    if (go === 'settings') { P.innerHTML = back + this.settingsHTML(tab); this.bindSettings(); if (fromGame) $('backGame').onclick = () => { this.show('pause'); }; return; }
    if (go === 'inventory') {
      const items = Object.values(WEAPONS).filter(w => this.assets.thumbs[w.id]);
      P.innerHTML = `<div class="card"><h2 class="title">Envanter</h2><p class="sub">Oyundaki silah ve ekipman modelleri. Kozmetikler oyunda avantaj sağlamaz.</p><div class="gallery">${items.map(w => `<div class="g"><img alt="" src="${this.assets.thumbs[w.id]}"><b>${esc(w.name)}</b><small>${w.category === 'grenade' ? 'El bombası' : w.price ? '$' + w.price : 'Varsayılan'} • ${w.team === 'both' ? 'İki takım' : w.team === 'T' ? 'Renegade' : 'Vanguard'}${w.model ? '' : ' • geçici model'}</small></div>`).join('')}</div></div>`;
      return;
    }
    if (go === 'stats') {
      const s = loadStats(); const kd = s.deaths ? (s.kills / s.deaths).toFixed(2) : s.kills.toFixed(2);
      P.innerHTML = `<div class="card" style="max-width:720px"><h2 class="title">Çevrimdışı istatistikler</h2><p class="sub">Bu tarayıcıda oynadığın maçlar.</p><div class="kv"><div><b>${s.matches}</b>Maç</div><div><b>${s.wins}</b>Galibiyet</div><div><b>${s.kills}</b>Leş</div><div><b>${s.deaths}</b>Ölüm</div><div><b>${kd}</b>L/Ö</div><div><b>${s.kills ? Math.round(s.hs / s.kills * 100) : 0}%</b>Kafa vuruşu</div></div></div>`;
      return;
    }
    if (go === 'credits') {
      const cr = this.assets.credits.slice().sort((a, b) => a.title.localeCompare(b.title));
      const line = (c: typeof cr[0]) => `<p><b>${esc(c.title)}</b> — ${esc(c.author.replace(/\s*\(.*\)/, ''))} • ${esc(c.license.replace(/\s*\(.*\)/, ''))}${c.source ? ` • <a href="${esc(c.source)}" target="_blank" rel="noopener">Sketchfab</a>` : ''}</p>`;
      P.innerHTML = `<div class="card credits" style="max-width:760px"><h2 class="title">Jenerik</h2><p class="sub">Tactical Strike — özgün bağımsız proje. Haritalar, arayüz, sesler ve dünya dokuları bu proje için prosedürel olarak üretildi.</p>
      <h3>Asker modelleri ve animasyonlar (CC BY 4.0)</h3>${cr.filter(c => c.kind === 'char').map(line).join('')}
      <p class="sub">Askerlerin içindeki tüfekler çıkarıldı, animasyonlar iki askere yeniden hedeflendi (retarget), birinci şahıs kollar aynı modellerden kesilip yumuşatıldı. Dokular 4K / 2K / 1K WebP olarak hazırlandı.</p>
      <h3>3D silah modelleri (CC BY 4.0)</h3>${cr.filter(c => c.kind === 'weapon').map(line).join('')}
      <p class="sub" style="margin-top:14px">Modeller optimize edildi (WebP doku, nicemleme) ve oyun içi ölçek/eksen için normalize edildi. Şarjör değiştirme ve bomba kurma animasyonları Blender'da hazırlandı.</p>
      <h3>Kütüphaneler</h3><p>three.js (MIT)</p></div>`;
      return;
    }
  }

  private renderSetup() {
    const s = this.setup; const r = RULES[s.mode]; const okTypes = MODE_MAPS[s.mode];
    const modeBtns = (['competitive', 'casual', 'wingman', 'deathmatch', 'armsrace', 'practice'] as ModeId[]).map(m => `<button data-m="${m}" class="${m === s.mode ? 'sel' : ''}">${RULES[m].title}<small>${m === 'competitive' ? '5v5 • MR15' : m === 'casual' ? '5v5+ • kısa' : m === 'wingman' ? '2v2 • tek alan' : m === 'deathmatch' ? 'Herkes herkese' : m === 'armsrace' ? 'Silah ilerlemesi' : 'Serbest çalışma'}</small></button>`).join('');
    const maps = MAPS.map(m => `<div class="map ${m.id === s.mapId ? 'sel' : ''} ${okTypes.includes(m.mode) ? '' : 'dis'}" data-id="${m.id}" style="background-image:url(${this.mapThumbs[m.id] || ''})"><em>${m.id} • ${m.mode === 'bomb' ? 'Bomba' : m.mode === 'hostage' ? 'Rehine' : m.mode === 'arena' ? 'Arena' : 'Antrenman'}</em><span>${esc(m.name)}<small>${esc(m.ref)}</small></span></div>`).join('');
    const maxBots = s.mode === 'wingman' ? 3 : r.ffa ? 15 : s.mode === 'practice' ? 9 : 15;
    s.bots = Math.min(s.bots, maxBots);
    const seg = (key: string, opts: [any, string][], val: any) => `<div class="seg" data-k="${key}">${opts.map(([v, l]) => `<button data-v="${v}" class="${v === val ? 'sel' : ''}">${l}</button>`).join('')}</div>`;
    const m = MAPS.find(x => x.id === s.mapId)!;
    $('panel').innerHTML = `<div class="card" style="max-width:1080px">
      <h2 class="title">Oyun kur</h2><p class="sub">${esc(r.desc)}</p>
      <div class="modes">${modeBtns}</div>
      <div class="maps">${maps}</div>
      <p class="sub" style="margin:-6px 0 12px"><b style="color:var(--ink)">${esc(m.name)}</b> — ${esc(m.subtitle)}</p>
      <div class="row"><label>Bot sayısı</label><input type="range" id="sBots" min="${s.mode === 'practice' ? 0 : 1}" max="${maxBots}" value="${s.bots}"><b id="sBotsV">${s.bots}</b><span class="sub" style="margin:0">${r.ffa ? '' : `(${Math.ceil((s.bots + 1) / 2)} v ${Math.floor((s.bots + 1) / 2)})`}</span></div>
      <div class="row"><label>Zorluk</label>${seg('difficulty', DIFFICULTY.map(d => [d.id, d.name]), s.difficulty)}</div>
      ${r.ffa || m.mode === 'arena' || m.mode === 'training' ? '' : `<div class="row"><label>Takım</label>${seg('team', [['CT', 'Vanguard (CT)'], ['T', 'Renegade (T)'], ['auto', 'Otomatik']], s.team)}</div>`}
      ${s.mode === 'competitive' ? `<div class="row"><label>Maç uzunluğu</label>${seg('length', [['standard', 'Standart (ilk 16)'], ['short', 'Kısa (ilk 9)']], s.length)}</div>` : ''}
      ${s.mode === 'practice' ? `<div class="row"><label>Botlar</label>${seg('passiveBots', [[true, 'Ateş etmesin'], [false, 'Normal']], s.passiveBots)}</div>` : ''}
      <div class="row"><label>Oyuncu adı</label><input type="text" id="sName" maxlength="16" value="${esc(s.playerName)}"></div>
      <div class="start"><button class="primary" id="sStart">Başlat</button><span class="sub" style="margin:0">${document.body.classList.contains('touch') ? 'Dokunmatik kontroller • ⏸ ile menü' : 'Klavye + fare gerekir • Esc: menü'}</span></div></div>`;
    document.querySelectorAll('.modes button').forEach(b => b.addEventListener('click', () => { this.pickMode((b as HTMLElement).dataset.m as ModeId); this.renderSetup(); }));
    document.querySelectorAll('.map').forEach(b => b.addEventListener('click', () => { s.mapId = (b as HTMLElement).dataset.id!; this.renderSetup(); }));
    document.querySelectorAll('.seg').forEach(g => g.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
      const k = (g as HTMLElement).dataset.k!; let v: any = (b as HTMLElement).dataset.v; if (k === 'difficulty') v = +v; if (k === 'passiveBots') v = v === 'true'; (s as any)[k] = v; this.renderSetup();
    })));
    ($('sBots') as HTMLInputElement).oninput = e => { s.bots = +(e.target as HTMLInputElement).value; $('sBotsV').textContent = String(s.bots); };
    ($('sName') as HTMLInputElement).oninput = e => { s.playerName = (e.target as HTMLInputElement).value.trim() || 'Oyuncu'; this.settings.playerName = s.playerName; saveSettings(this.settings); };
    $('sStart').onclick = () => { audio.init(); this.onStart({ ...s }); };
  }

  private settingsHTML(tab: string) {
    const S = this.settings; const x = S.crosshair;
    const range = (id: string, label: string, min: number, max: number, step: number, val: number, fmt = (v: number) => String(v)) => `<div class="row"><label>${label}</label><input type="range" data-set="${id}" min="${min}" max="${max}" step="${step}" value="${val}"><b data-show="${id}">${fmt(val)}</b></div>`;
    const tog = (id: string, label: string, val: boolean) => `<div class="row"><label>${label}</label><div class="seg" data-tog="${id}"><button data-v="1" class="${val ? 'sel' : ''}">Açık</button><button data-v="0" class="${!val ? 'sel' : ''}">Kapalı</button></div></div>`;
    const sel = (id: string, label: string, opts: [string, string][], val: string) => `<div class="row"><label>${label}</label><select data-sel="${id}">${opts.map(([v, l]) => `<option value="${v}" ${v === val ? 'selected' : ''}>${l}</option>`).join('')}</select></div>`;
    const tabs = `<div class="tabs">${[['', 'Oyun'], ['video', 'Görüntü'], ['audio', 'Ses'], ['xh', 'Nişangâh'], ['keys', 'Tuşlar'], ['touch', 'Dokunmatik'], ['access', 'Erişilebilirlik']].map(([k, l]) => `<button data-tab="${k}" class="${k === tab ? 'primary' : ''}">${l}</button>`).join('')}</div>`;
    let body = '';
    if (tab === '') body = range('sens', 'Hassasiyet', 0.2, 6, 0.05, S.sens) + range('zoomSens', 'Dürbün hassasiyeti', 0.3, 2, 0.05, S.zoomSens) + tog('invertY', 'Ters Y ekseni', S.invertY) + tog('rawInput', 'Ham fare girdisi', S.rawInput) + range('fov', 'Görüş alanı (FOV)', 75, 110, 1, S.fov) + range('vmFov', 'Silah FOV', 54, 74, 1, S.vmFov);
    if (tab === 'video') body = sel('quality', 'Grafik kalitesi', [['low', 'Düşük (gölgesiz)'], ['medium', 'Orta'], ['high', 'Yüksek']], S.quality) + sel('texQuality', 'Asker doku kalitesi', [['4k', 'Ultra — 4K (güçlü ekran kartı)'], ['2k', 'Yüksek — 2K'], ['1k', 'Orta — 1K']], S.texQuality) + range('renderScale', 'Çözünürlük ölçeği', 0.5, 1.5, 0.05, S.renderScale, v => Math.round(v * 100) + '%') + tog('showFps', 'FPS göster', S.showFps) + `<p class="sub">Kalite değişikliği bir sonraki maçta tam uygulanır. Doku kalitesi sayfa yeniden yüklenince değişir.</p>`;
    if (tab === 'audio') body = range('master', 'Ana ses', 0, 1, 0.01, S.master, v => Math.round(v * 100) + '%') + range('sfx', 'Efektler', 0, 1, 0.01, S.sfx, v => Math.round(v * 100) + '%') + range('ui', 'Arayüz', 0, 1, 0.01, S.ui, v => Math.round(v * 100) + '%') + range('ambience', 'Ortam', 0, 1, 0.01, S.ambience, v => Math.round(v * 100) + '%');
    if (tab === 'xh') body = sel('xh.style', 'Stil', [['classic', 'Klasik'], ['cross', 'Artı + nokta'], ['dot', 'Yalnız nokta']], x.style) + `<div class="row"><label>Renk</label><input type="color" data-color="1" value="${x.color}"></div>` + range('xh.size', 'Uzunluk', 1, 12, 0.5, x.size) + range('xh.gap', 'Boşluk', -2, 10, 0.5, x.gap) + range('xh.thick', 'Kalınlık', 1, 4, 0.5, x.thick) + tog('xh.dot', 'Merkez nokta', x.dot) + tog('xh.outline', 'Dış çizgi', x.outline) + tog('xh.dynamic', 'Dinamik (isabete göre açılır)', x.dynamic) + `<canvas id="xhPrev" width="120" height="120" style="background:#555;border-radius:8px;margin-top:8px"></canvas>`;
    if (tab === 'keys') body = `<div class="keys">${Object.keys(DEFAULT_KEYS).map(k => `<span>${KEY_LABELS[k]}</span><button data-key="${k}">${this.keyWait === k ? 'Bir tuşa bas…' : esc(prettyKey(S.keys[k]))}</button>`).join('')}</div><div class="row" style="margin-top:12px"><button id="kReset">Varsayılana dön</button></div><p class="sub">Sol fare: ateş • Sağ fare: dürbün / ağır bıçak • Tekerlek: silah değiştir • Esc: duraklat</p>`;
    if (tab === 'touch') body = range('touchSens', 'Bakış hassasiyeti', 0.3, 3, 0.05, S.touchSens) + range('touchScale', 'Buton boyutu', 0.7, 1.5, 0.05, S.touchScale, v => Math.round(v * 100) + '%') + range('touchOpacity', 'Buton saydamlığı', 0.2, 1, 0.05, S.touchOpacity, v => Math.round(v * 100) + '%') + tog('touchLeftFire', 'Sol ateş butonu', S.touchLeftFire) + `<p class="sub" style="margin-top:12px">Sol başparmak: hareket (hafif itiş = yavaş ve isabetli yürüyüş). Sağ taraf: sürükleyerek nişan al; ateş butonuna basılıyken de sürükleyebilirsin. Silah çubuğunda aynı silaha tekrar dokunmak silahı inceler.</p>`;
    if (tab === 'access') body = tog('shake', 'Ekran sarsıntısı', S.shake) + tog('flashReduce', 'Flaş parlaklığını azalt', S.flashReduce) + tog('blood', 'Kan efekti (kapalıyken gri toz)', S.blood) + range('hudScale', 'HUD ölçeği', 0.75, 1.4, 0.05, S.hudScale, v => Math.round(v * 100) + '%') + sel('colorblind', 'Renk körlüğü profili', [['none', 'Yok'], ['deut', 'Döteranopi'], ['prot', 'Protanopi'], ['trit', 'Tritanopi']], S.colorblind);
    return `<div class="card" style="max-width:760px"><h2 class="title">Ayarlar</h2><p class="sub">Değişiklikler otomatik kaydedilir.</p>${tabs}${body}<div class="row" style="margin-top:12px"><button id="sReset">Tüm ayarları sıfırla</button></div></div>`;
  }
  private bindSettings() {
    const S = this.settings as any; const save = () => { saveSettings(this.settings); this.onSettings(); this.xhKey = ''; this.drawXhPreview(); };
    const setPath = (p: string, v: any) => { if (p.startsWith('xh.')) (S.crosshair as any)[p.slice(3)] = v; else S[p] = v; };
    document.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => this.panel('settings', this.inGameSettings, (b as HTMLElement).dataset.tab!)));
    document.querySelectorAll('input[data-set]').forEach(i => i.addEventListener('input', () => { const el = i as HTMLInputElement; const v = +el.value; setPath(el.dataset.set!, v); const sh = document.querySelector(`[data-show="${el.dataset.set}"]`); if (sh) sh.textContent = el.dataset.set!.match(/master|sfx|ui|ambience|renderScale|hudScale|touchScale|touchOpacity/) ? Math.round(v * 100) + '%' : String(v); save(); }));
    document.querySelectorAll('[data-tog]').forEach(g => g.querySelectorAll('button').forEach(b => b.addEventListener('click', () => { setPath((g as HTMLElement).dataset.tog!, (b as HTMLElement).dataset.v === '1'); g.querySelectorAll('button').forEach(x => x.classList.toggle('sel', x === b)); save(); })));
    document.querySelectorAll('select[data-sel]').forEach(s => s.addEventListener('change', () => { setPath((s as HTMLElement).dataset.sel!, (s as HTMLSelectElement).value); save(); }));
    document.querySelectorAll('input[data-color]').forEach(i => i.addEventListener('input', () => { S.crosshair.color = (i as HTMLInputElement).value; save(); }));
    document.querySelectorAll('[data-key]').forEach(b => b.addEventListener('click', () => { this.keyWait = (b as HTMLElement).dataset.key!; b.textContent = 'Bir tuşa bas…'; }));
    const kr = document.getElementById('kReset'); if (kr) kr.onclick = () => { this.settings.keys = { ...DEFAULT_KEYS }; save(); this.panel('settings', this.inGameSettings, 'keys'); };
    $('sReset').onclick = () => { const d = defaultSettings(); d.playerName = this.settings.playerName; Object.assign(this.settings, d); save(); this.panel('settings', this.inGameSettings); };
    this.drawXhPreview();
  }
  private drawXhPreview() { const c = document.getElementById('xhPrev') as HTMLCanvasElement | null; if (c) this.drawCrosshair(c, 0); }

  // ------------------------------------------------------------ HUD
  drawCrosshair(c: HTMLCanvasElement, spread: number) {
    const x = this.settings.crosshair; const g = c.getContext('2d')!; const W = c.width, H = c.height; g.clearRect(0, 0, W, H);
    const cx = W / 2, cy = H / 2; const gap = x.gap + (x.dynamic ? spread : 0); const len = x.size * 1.6, th = x.thick;
    const rect = (px: number, py: number, w: number, h: number) => { if (x.outline) { g.fillStyle = 'rgba(0,0,0,.85)'; g.fillRect(px - 1, py - 1, w + 2, h + 2); } g.fillStyle = x.color; g.fillRect(px, py, w, h); };
    if (x.style !== 'dot') { rect(cx - th / 2, cy - gap - len, th, len); rect(cx - th / 2, cy + gap, th, len); rect(cx - gap - len, cy - th / 2, len, th); rect(cx + gap, cy - th / 2, len, th); }
    if (x.dot || x.style === 'dot' || x.style === 'cross') rect(cx - th / 2, cy - th / 2, th, th);
  }

  clearFeed() { for (const f of this.feedItems) f.el.remove(); this.feedItems = []; $('feed').innerHTML = ''; }
  setRadar(img: HTMLCanvasElement, ppm: number) { this.radarImg = img; this.radarPPM = ppm; }

  hud(g: Game, view: { yaw: number; pos: THREE.Vector3; spectating: any; fps: number; spread: number; scoped: boolean; now: number }) {
    const p = g.player; const r = g.rules; const now = view.now;
    document.documentElement.style.setProperty('--hs', String(this.settings.hudScale * (document.body.classList.contains('touch') ? Math.min(1, Math.max(0.55, innerHeight / 760)) : 1)));
    const ctSq = g.squadOfSide('CT'), tSq = g.squadOfSide('T');
    $('scCT').textContent = String(r.roundBased ? g.score[ctSq] : (r.ffa ? (g.agents.filter(a => !a.dummy).sort((a, b) => b.stats.kills - a.stats.kills)[0]?.stats.kills || 0) : 0));
    $('scT').textContent = String(r.roundBased ? g.score[tSq] : p.stats.kills);
    const alive = (side: string) => g.agents.filter(a => a.team === side && !a.dummy).map(a => `<i class="${a.alive ? '' : 'd'}"></i>`).join('');
    $('aliveCT').innerHTML = r.ffa ? '' : alive('CT'); $('aliveT').innerHTML = r.ffa ? '' : alive('T');
    const clock = $('clock');
    let left = Math.max(0, g.stateEnd - g.time); let sub = r.roundBased ? `Raund ${g.round}/${r.maxRounds}` : r.title;
    if (g.state === 'freeze') sub = 'Hazırlık • satın al';
    if (g.state === 'planted') { clock.classList.add('bomb'); clock.firstChild!.textContent = '● ● ●'; } else { clock.classList.remove('bomb'); clock.firstChild!.textContent = g.mode === 'practice' ? '∞' : fmtTime(left); }
    if (g.state === 'roundEnd' || g.state === 'halftime') clock.firstChild!.textContent = fmtTime(left);
    $('clockSub').textContent = r.ffa ? `Sen: ${p.stats.kills} leş` : sub;
    // health
    $('hp').textContent = String(Math.max(0, p.hp)); $('hpBox').classList.toggle('low', p.hp <= 25); $('ar').textContent = String(p.armor) + (p.helmet ? '' : '');
    $('money').innerHTML = r.roundBased || r.mode === 'deathmatch' ? `$${p.money}${g.state === 'freeze' || (g.state === 'live' && g.time - g.roundStartT < r.buyTime) ? `<small>B: satın al</small>` : ''}` : (g.mode === 'armsrace' ? `Seviye ${p.armsLevel + 1}/8` : '');
    const w = p.current();
    if (w) {
      $('wname').textContent = w.def.name + (g.mode === 'armsrace' ? ` • Seviye ${p.armsLevel + 1}` : '');
      const mag = w.def.mag < 0 ? '' : String(w.mag); $('mag').textContent = w.def.category === 'grenade' ? String(p.inv.nades.filter(n => n === w.def.id).length) : mag;
      $('res').textContent = w.def.mag < 0 || w.def.category === 'grenade' ? '' : (g.rules.infiniteAmmo ? '/ ∞' : `/ ${w.reserve}`);
      ($('mag') as HTMLElement).style.color = w.def.mag > 0 && w.mag <= Math.ceil(w.def.mag * 0.2) ? 'var(--red)' : '';
    }
    const slotTxt: [string, string][] = [['primary', p.inv.primary?.def.short || ''], ['secondary', p.inv.secondary?.def.short || ''], ['knife', 'Bıçak'], ['nade', p.inv.nades.length ? p.inv.nades.map(n => WEAPONS[n].short).join(' ') : ''], ['c4', p.inv.c4 ? 'Bomba' : '']];
    $('slots').innerHTML = slotTxt.filter(s => s[1]).map(([k, t], i) => `<span class="${p.slot === k ? 'on' : ''}">${['1', '2', '3', '4', '5'][['primary', 'secondary', 'knife', 'nade', 'c4'].indexOf(k)]} ${esc(t)}</span>`).join('');
    $('bombIcon').style.display = p.inv.c4 ? 'block' : 'none';
    $('loc').textContent = g.world.callout(view.pos.x, view.pos.z);
    // crosshair
    const xk = JSON.stringify(this.settings.crosshair) + Math.round(view.spread);
    if (xk !== this.xhKey) { this.xhKey = xk; this.drawCrosshair($('xh') as HTMLCanvasElement, view.spread); }
    ($('xh') as HTMLElement).style.display = view.scoped || view.spectating || !p.alive ? 'none' : 'block';
    ($('scope') as HTMLElement).style.display = view.scoped ? 'block' : 'none';
    // objective progress
    const pr = $('prog') as HTMLElement; let pt = '', pv = 0, code = '';
    if (p.plantT > 0) { pt = 'Bomba kuruluyor…'; pv = p.plantT; code = '*'.repeat(Math.min(7, Math.floor(p.plantT * 8.2))).padEnd(7, '·'); }
    else if (p.defuseT > 0) { pt = p.kit ? 'Bomba çözülüyor (kit)…' : 'Bomba çözülüyor…'; pv = p.defuseT; }
    else if (p.hostageT > 0) { pt = 'Rehine alınıyor…'; pv = p.hostageT; }
    pr.style.display = pt ? 'block' : 'none'; if (pt) { $('progT').textContent = pt; $('progCode').textContent = code; ($('progB') as HTMLElement).style.width = `${Math.round(pv * 100)}%`; }
    // tips
    let tip = '';
    if (p.alive && p.inv.c4 && g.world.siteAt(p.pos.x, p.pos.z) && g.state === 'live' && p.plantT <= 0) tip = `Bombayı kurmak için ${prettyKey(this.settings.keys.use)} basılı tut`;
    if (p.alive && p.team === 'CT' && g.bomb.state === 'planted' && p.pos.distanceTo(g.bomb.pos) < 2.2 && p.defuseT <= 0) tip = `Çözmek için ${prettyKey(this.settings.keys.use)} basılı tut`;
    if (p.alive && p.team === 'CT' && g.hostages.some(h => !h.carrier && !h.rescued && h.pos.distanceTo(p.pos) < 2) && !p.carrying) tip = `Rehineyi almak için ${prettyKey(this.settings.keys.use)} basılı tut`;
    if (p.carrying) tip = 'Rehineyi mavi kurtarma bölgesine götür';
    $('tip').textContent = tip; ($('tip') as HTMLElement).style.display = tip ? 'block' : 'none';
    // spectator
    const sp = $('spec') as HTMLElement;
    if (view.spectating) { sp.style.display = 'block'; sp.innerHTML = `${esc(view.spectating.name)} izleniyor <small>Sol tık: sonraki oyuncu • Sonraki raundda doğacaksın</small>`; }
    else if (!p.alive && !r.roundBased) { sp.style.display = 'block'; sp.innerHTML = `Yeniden doğuluyor… <small>${Math.max(0, p.respawnAt - g.time).toFixed(1)} sn</small>`; }
    else sp.style.display = 'none';
    // flash overlay
    const fl = $('flash') as HTMLElement;
    if (now < this.flashUntil) { const t = (this.flashUntil - now) / this.flashDur; this.flashA = Math.min(1, t * 1.6) * (this.settings.flashReduce ? 0.6 : 1); } else this.flashA = 0;
    fl.style.opacity = String(this.flashA);
    if (now > this.bannerUntil) $('banner').classList.remove('on');
    if (now > this.msgUntil) $('msg').textContent = '';
    if (now > this.hitUntil) ($('hit') as HTMLElement).style.opacity = '0';
    for (const f of this.feedItems) if (now - f.t > 6) f.el.remove();
    this.feedItems = this.feedItems.filter(f => now - f.t <= 6);
    ($('fps') as HTMLElement).textContent = this.settings.showFps ? `${Math.round(view.fps)} FPS` : '';
    this.drawRadar(g, view.yaw, view.pos);
    if (this.scoresOpen) this.renderScores(g);
    if (this.buyOpen) $('buyMoney').textContent = `$${p.money}`;
    if (this.bigmapOpen) this.drawBigmap(g);
  }

  private drawRadar(g: Game, yaw: number, pos: THREE.Vector3) {
    const c = $('radar') as HTMLCanvasElement; const ctx = c.getContext('2d')!; const W = c.width, H = c.height; ctx.clearRect(0, 0, W, H);
    if (!this.radarImg) return; const ppm = this.radarPPM; const zoom = 1.25;
    ctx.save(); ctx.beginPath(); ctx.arc(W / 2, H / 2, W / 2 - 2, 0, Math.PI * 2); ctx.clip();
    ctx.translate(W / 2, H / 2); ctx.rotate(yaw); ctx.scale(zoom, zoom);
    ctx.translate(-(pos.x - g.world.minX) * ppm, -(pos.z - g.world.minZ) * ppm);
    ctx.globalAlpha = 0.9; ctx.drawImage(this.radarImg, 0, 0); ctx.globalAlpha = 1;
    const dot = (p: THREE.Vector3, col: string, r = 3.2) => { ctx.fillStyle = col; ctx.beginPath(); ctx.arc((p.x - g.world.minX) * ppm, (p.z - g.world.minZ) * ppm, r, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.lineWidth = 1; ctx.stroke(); };
    const me = g.player;
    for (const a of g.agents) {
      if (!a.alive || a === me || a.dummy) continue;
      const friend = !g.rules.ffa && a.team === me.team;
      const spotted = !friend && g.time - ((a as any).spottedAt || -9) < 0.6;
      if (friend) dot(a.pos, a.team === 'CT' ? '#7fa8ec' : '#f0b467');
      else if (spotted) dot(a.pos, '#ff4d4d');
    }
    const b = g.bomb; if ((b.state === 'dropped' || b.state === 'planted' || (b.state === 'carried' && me.team === 'T')) && (me.team === 'T' || b.state === 'planted')) { ctx.fillStyle = b.state === 'planted' ? '#ff3030' : '#ffcf40'; const x = (b.pos.x - g.world.minX) * ppm, z = (b.pos.z - g.world.minZ) * ppm; ctx.fillRect(x - 4, z - 3, 8, 6); }
    for (const h of g.hostages) if (!h.rescued && !h.carrier) dot(h.pos, '#ffffff', 2.5);
    ctx.restore();
    // self arrow
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(W / 2, H / 2 - 7); ctx.lineTo(W / 2 - 5, H / 2 + 5); ctx.lineTo(W / 2 + 5, H / 2 + 5); ctx.closePath(); ctx.fill();
  }

  private drawBigmap(g: Game) {
    const c = $('bigmapC') as HTMLCanvasElement; const ctx = c.getContext('2d')!; if (!this.radarImg) return;
    const s = Math.min(c.width / this.radarImg.width, c.height / this.radarImg.height); ctx.clearRect(0, 0, c.width, c.height);
    const ox = (c.width - this.radarImg.width * s) / 2, oy = (c.height - this.radarImg.height * s) / 2; ctx.drawImage(this.radarImg, ox, oy, this.radarImg.width * s, this.radarImg.height * s);
    const pt = (p: THREE.Vector3) => [ox + (p.x - g.world.minX) * this.radarPPM * s, oy + (p.z - g.world.minZ) * this.radarPPM * s];
    for (const a of g.agents) { if (!a.alive || a.dummy) continue; const friend = a === g.player || (!g.rules.ffa && a.team === g.player.team); if (!friend) continue; const [x, y] = pt(a.pos); ctx.fillStyle = a === g.player ? '#fff' : a.team === 'CT' ? '#7fa8ec' : '#f0b467'; ctx.beginPath(); ctx.arc(x, y, 5, 0, Math.PI * 2); ctx.fill(); ctx.font = '600 12px Barlow'; ctx.fillText(a.name, x + 7, y + 4); }
  }

  banner(title: string, sub = '', color = '#fff', dur = 3.5, now = performance.now() / 1000) { $('bannerT').textContent = title; ($('bannerT') as HTMLElement).style.color = color; $('bannerS').textContent = sub; $('banner').classList.add('on'); this.bannerUntil = now + dur; }
  message(t: string, now: number, dur = 3) { $('msg').textContent = t; this.msgUntil = now + dur; }
  hitmark(kill: boolean, now: number) { const h = $('hit') as HTMLElement; h.classList.toggle('k', kill); h.style.opacity = '1'; this.hitUntil = now + (kill ? 0.35 : 0.15); }
  flashed(dur: number, strength: number, now: number) { this.flashUntil = now + dur; this.flashDur = dur; void strength; }
  damageDir(angle: number) {
    const el = document.createElement('i'); el.style.transform = `rotate(${angle}rad)`; $('dmgdir').appendChild(el);
    requestAnimationFrame(() => { el.style.opacity = '1'; setTimeout(() => { el.style.opacity = '0'; setTimeout(() => el.remove(), 700); }, 450); });
    const h = $('hurt') as HTMLElement; h.style.opacity = '0.8'; setTimeout(() => h.style.opacity = '0', 120);
  }
  private feed(e: any) {
    const k = e.killer, v = e.victim; const el = document.createElement('div');
    const cls = (a: any) => a ? (a.team === 'CT' ? 'ct' : 't') : '';
    el.innerHTML = `${k && k !== v ? `<span class="${cls(k)}">${esc(k.name)}</span>` : ''}${e.assist ? ` <span class="${cls(e.assist)}" style="opacity:.75">+ ${esc(e.assist.name)}</span>` : ''}<span class="w">${esc(e.weapon)}</span>${e.hs ? '<span class="hs">⌖</span>' : ''}<span class="${cls(v)}">${esc(v.name)}</span>`;
    if (k && (k.isBot === false || v.isBot === false)) el.classList.add('me');
    $('feed').appendChild(el); this.feedItems.push({ el, t: performance.now() / 1000 });
    while (this.feedItems.length > 6) this.feedItems.shift()!.el.remove();
  }

  // ------------------------------------------------------------ scoreboard
  toggleScores(on: boolean) { this.scoresOpen = on; $('scores').classList.toggle('on', on); }
  toggleBigmap(on: boolean) { this.bigmapOpen = on; $('bigmap').classList.toggle('on', on); }
  renderScores(g: Game) {
    const me = g.player; const row = (a: any) => `<tr class="${a === me ? 'me' : ''} ${a.alive ? '' : 'dead'}"><td>${esc(a.name)}${a.isBot ? ' <small style="color:var(--dim)">BOT</small>' : ''}${a.inv?.c4 && a.team === me.team ? ' ●' : ''}</td><td class="n">${a.isBot ? 'BOT' : '0'}</td><td class="n">${a.stats.kills}</td><td class="n">${a.stats.assists}</td><td class="n">${a.stats.deaths}</td><td class="n">${a.stats.mvps ? '★' + a.stats.mvps : ''}</td><td class="n">${a.stats.score}</td><td class="n">${!g.rules.ffa && a.team === me.team && g.rules.roundBased ? '$' + a.money : ''}</td></tr>`;
    const head = `<tr><th>Oyuncu</th><th class="n">Ping</th><th class="n">L</th><th class="n">A</th><th class="n">Ö</th><th class="n">MVP</th><th class="n">Skor</th><th class="n">Para</th></tr>`;
    const list = g.agents.filter(a => !a.dummy);
    let html = `<h2 class="title" style="font-size:22px">${esc(g.map.name)} • ${esc(g.rules.title)}</h2>`;
    if (g.rules.ffa) html += `<table>${head}${list.sort((a, b) => b.stats.score - a.stats.score).map(row).join('')}</table>`;
    else for (const side of ['CT', 'T']) { const sq = g.squadOfSide(side as any); html += `<h3 style="color:var(--${side === 'CT' ? 'ct' : 't'})">${side === 'CT' ? 'Vanguard' : 'Renegade'} — ${g.score[sq]}</h3><table>${head}${list.filter(a => a.team === side).sort((a, b) => b.stats.score - a.stats.score).map(row).join('')}</table>`; }
    if (g.rules.roundBased) html += `<div class="hist">${g.history.map(h => `<i title="${h.reason}" style="background:var(--${h.winner === 'CT' ? 'ct' : 't'})"></i>`).join('')}</div>`;
    $('scoresBody').innerHTML = html;
  }

  // ------------------------------------------------------------ buy menu
  openBuy(g: Game, buy: (id: string) => string | null) {
    this.buyOpen = true; $('buy').classList.add('on'); $('buyErr').textContent = '';
    const p = g.player;
    const render = () => {
      $('buyMoney').textContent = `$${p.money}`; let n = 0;
      $('buyCols').innerHTML = BUY_MENU.map(cat => `<div><h4>${cat.title}</h4>${cat.items.map(id => {
        const w = WEAPONS[id], gr = GEAR[id]; const it = w || gr; const team = it.team; if (team !== 'both' && team !== p.team && !g.rules.ffa) return '';
        n++; const price = gr && id === 'helmet' && p.armor >= 100 ? 350 : it.price; const ok = p.money >= price || g.rules.infiniteMoney;
        const img = this.assets.thumbs[id] ? `<img alt="" src="${this.assets.thumbs[id]}">` : `<span style="font:700 22px 'Chakra Petch';text-align:center;color:var(--dim)">${id === 'kit' ? '⚒' : '⛨'}</span>`;
        const desc = w ? (w.category === 'grenade' ? 'El bombası' : `${w.damage} hasar • ${w.mag} mermi`) : gr.desc;
        return `<button class="it ${ok ? '' : 'no'}" data-id="${id}">${img}<span class="n"><span class="k">${n}</span>${esc(it.name)}<small>${esc(desc)}</small></span><span class="p">$${price}</span></button>`;
      }).join('')}</div>`).join('');
      document.querySelectorAll('#buyCols .it').forEach(b => b.addEventListener('click', () => { const err = buy((b as HTMLElement).dataset.id!); $('buyErr').textContent = err || ''; if (err) audio.play('dry', null, { group: 'ui' }); render(); }));
    };
    render();
  }
  closeBuy() { this.buyOpen = false; $('buy').classList.remove('on'); }

  // ------------------------------------------------------------ results
  results(g: Game, onMenu: () => void, onAgain: () => void) {
    const me = g.player; const list = g.agents.filter(a => !a.dummy).sort((a, b) => b.stats.score - a.stats.score);
    const won = g.matchWinner === 0; const draw = g.matchWinner === -1;
    const title = g.rules.ffa ? (g.ffaTop === me ? 'Birinci oldun!' : `${esc(g.ffaTop?.name || '')} kazandı`) : draw ? 'Berabere' : won ? 'Galibiyet' : 'Mağlubiyet';
    const mvp = list.slice().sort((a, b) => b.stats.mvps - a.stats.mvps || b.stats.kills - a.stats.kills)[0];
    $('resultsBody').innerHTML = `<h2 class="title" style="font-size:40px;color:${won || g.ffaTop === me ? 'var(--green)' : draw ? 'var(--ink)' : 'var(--red)'}">${title}</h2>
      <p class="sub">${esc(g.map.name)} • ${esc(g.rules.title)}${g.rules.roundBased ? ` • ${g.score[0]} – ${g.score[1]}` : ''} • Maçın oyuncusu: <b style="color:var(--acc)">${esc(mvp?.name || '-')}</b></p>
      <div class="kv" style="margin-bottom:16px"><div><b>${me.stats.kills}</b>Leş</div><div><b>${me.stats.deaths}</b>Ölüm</div><div><b>${me.stats.assists}</b>Asist</div><div><b>${me.stats.kills ? Math.round(me.stats.hs / me.stats.kills * 100) : 0}%</b>Kafa vuruşu</div><div><b>${Math.round(me.stats.damage / Math.max(1, g.round))}</b>Raund başı hasar</div><div><b>${me.stats.mvps}</b>MVP</div></div>
      <table style="width:100%;font:500 14px Barlow;border-collapse:collapse">${list.map(a => `<tr style="${a === me ? 'background:rgba(242,193,78,.12)' : ''}"><td style="padding:4px 8px;color:var(--${a.team === 'CT' ? 'ct' : 't'})">${esc(a.name)}</td><td style="text-align:right">${a.stats.kills} / ${a.stats.assists} / ${a.stats.deaths}</td><td style="text-align:right;padding-right:8px">${a.stats.score}</td></tr>`).join('')}</table>
      <div class="start"><button class="primary" id="rAgain">Tekrar oyna</button><button id="rMenu">Ana menü</button></div>`;
    $('rAgain').onclick = onAgain; $('rMenu').onclick = onMenu;
  }
}
export function prettyKey(code: string) {
  if (!code) return '-'; if (code.startsWith('Key')) return code.slice(3); if (code.startsWith('Digit')) return code.slice(5);
  const m: Record<string, string> = { Space: 'Boşluk', ControlLeft: 'Sol Ctrl', ShiftLeft: 'Sol Shift', Tab: 'Tab', AltLeft: 'Alt', ControlRight: 'Sağ Ctrl', ShiftRight: 'Sağ Shift', CapsLock: 'Caps' }; return m[code] || code;
}
export type { MapDef };
