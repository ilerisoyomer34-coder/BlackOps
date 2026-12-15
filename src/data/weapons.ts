// Single source of truth for every weapon / equipment item.
// Values are game-balance numbers tuned for feel, not real-world data.
// Distances in meters, angles in degrees unless noted. 1 CS unit ~ 0.0254 m.

export type Side = 'T' | 'CT';
export type Category = 'pistol' | 'smg' | 'rifle' | 'sniper' | 'knife' | 'grenade' | 'c4' | 'gear';

export interface ViewPose {
  pos: [number, number, number];   // weapon root offset in camera space
  rot?: [number, number, number];  // extra euler (rad)
  leftHand: number;                // 0..1 along length from muzzle where left hand grabs (-1 = one-handed)
  hands?: HandAnchors;
}
/**
 * Hand anchors measured on each model, in the weapon rig's root frame (metres; -Z = muzzle, +Y = up).
 *  R.p  centre of the pistol grip / handle on its axis; R.g grip axis from the index finger to the little finger.
 *  L    support hand: 'under' = palm under the handguard (p = middle of the handguard's lower face),
 *       'vgrip' = wraps a vertical fore-grip like a pistol grip, 'cup' = cups the shooting hand (pistols).
 */
export interface HandAnchors {
  R: { p: [number, number, number]; g: [number, number, number]; palm?: [number, number, number] };
  L?: { type: 'under' | 'vgrip' | 'cup'; p?: [number, number, number]; g?: [number, number, number] };
}
export const HAND_ANCHORS: Record<string, HandAnchors> = {
  ak47:  { R: { p: [0, 0.019, 0.078], g: [0, -0.93, 0.36] }, L: { type: 'under', p: [0, 0.083, -0.225] } },
  m4a4:  { R: { p: [0, -0.040, 0.080], g: [0, -0.91, 0.41] }, L: { type: 'under', p: [0, 0.066, -0.215] } },
  awp:   { R: { p: [0, -0.041, 0.075], g: [0, -0.93, 0.36] }, L: { type: 'under', p: [0, -0.030, -0.27] } },
  ssg08: { R: { p: [0, -0.049, 0.072], g: [0, -0.84, 0.54] }, L: { type: 'under', p: [0, 0.024, -0.30] } },
  mp9:   { R: { p: [0, 0.049, -0.020], g: [0, -0.997, 0.08] }, L: { type: 'vgrip', p: [0, 0.044, -0.151], g: [0, -0.98, -0.18] } },
  usps:  { R: { p: [0, -0.003, 0.033], g: [0, -0.98, 0.18] }, L: { type: 'cup' } },
  glock: { R: { p: [0, -0.040, 0.012], g: [0, -0.96, 0.28] }, L: { type: 'cup' } },
  // karambit: index finger through the ring (+Z end), blade leaves the fist under the little finger
  knife: { R: { p: [0, 0.006, -0.02], g: [0, 0, -1], palm: [1, 0, 0] } },
};

export interface WeaponDef {
  id: string;
  name: string;
  short: string;
  category: Category;
  slot: 1 | 2 | 3 | 4 | 5;
  price: number;
  team: 'both' | Side;
  model: string | null;            // GLB id, null = procedural placeholder
  modelNote?: string;
  killReward: number;
  damage: number;
  armorPen: number;                // fraction of damage that passes armor
  rangeMod: number;                // damage multiplier per 12.7 m (500u)
  range: number;
  cycle: number;                   // seconds between shots
  auto: boolean;
  mag: number;
  reserve: number;
  reload: number;
  deploy: number;
  speed: number;                   // max move speed, units/s (CS scale)
  scopedSpeed?: number;
  scope?: number[];                // zoom FOVs
  inacc: { stand: number; crouch: number; move: number; air: number; fire: number; recover: number; scoped?: number };
  recoil?: { pattern: [number, number][]; recover: number; view: number };
  // model normalisation
  length: number;                  // real-ish length in meters of the world model
  grip: [number, number];          // [alongFromMuzzle 0..1, heightFromBottom 0..1] for right hand
  view: ViewPose;
  sound: string;
  suppressed?: boolean;
  tracer?: number;
}

// Build cumulative spray pattern from per-shot increments [up, right] (degrees)
function spray(inc: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  let y = 0, x = 0;
  for (const [dy, dx] of inc) { y += dy; x += dx; out.push([y, x]); }
  return out;
}

const AK_PATTERN = spray([
  [0, 0], [0.42, 0.02], [0.62, -0.05], [0.78, 0.06], [0.86, 0.02], [0.82, -0.08], [0.72, 0.12], [0.55, 0.18], [0.40, 0.22],
  [0.18, 0.48], [0.10, 0.55], [0.06, 0.50], [0.04, 0.32], [0.02, -0.25], [0.0, -0.58], [0.04, -0.62], [0.02, -0.60],
  [0.03, -0.55], [-0.02, -0.40], [0.02, 0.10], [0.04, 0.42], [0.03, 0.50], [0.02, 0.36], [0.0, 0.20], [0.03, -0.30],
  [0.02, -0.42], [0.01, -0.30], [0.02, 0.18], [0.0, 0.30], [0.01, 0.20],
]);
const M4_PATTERN = spray([
  [0, 0], [0.36, 0.0], [0.52, -0.04], [0.66, 0.05], [0.72, -0.02], [0.68, 0.10], [0.55, -0.14], [0.42, 0.20], [0.30, 0.30],
  [0.14, 0.40], [0.08, 0.36], [0.04, 0.20], [0.02, -0.30], [0.02, -0.46], [0.02, -0.44], [0.01, -0.36], [0.02, -0.20],
  [0.02, 0.22], [0.01, 0.36], [0.02, 0.34], [0.0, 0.18], [0.01, -0.22], [0.01, -0.30], [0.0, -0.16], [0.01, 0.12],
  [0.0, 0.2], [0.0, 0.1], [0.0, -0.1], [0.0, -0.15], [0.0, 0.05],
]);
const MP9_PATTERN = spray([
  [0, 0], [0.30, 0.06], [0.42, -0.08], [0.48, 0.10], [0.50, -0.12], [0.44, 0.18], [0.36, -0.20], [0.26, 0.26],
  [0.16, 0.30], [0.10, 0.22], [0.06, -0.30], [0.04, -0.36], [0.03, -0.30], [0.02, 0.20], [0.02, 0.34], [0.02, 0.30],
  [0.01, -0.12], [0.01, -0.30], [0.01, -0.24], [0.0, 0.14], [0.0, 0.28], [0.0, 0.2], [0.0, -0.2], [0.0, -0.25],
  [0.0, 0.15], [0.0, 0.2], [0.0, -0.1], [0.0, -0.1], [0.0, 0.1], [0.0, 0.05],
]);
const PISTOL_PATTERN = spray([[0, 0], [0.9, 0.05], [1.0, -0.1], [1.0, 0.15], [0.9, -0.2], [0.8, 0.2], [0.8, -0.2], [0.7, 0.2], [0.7, -0.1], [0.6, 0.1], [0.6, 0], [0.5, 0], [0.5, 0], [0.5, 0], [0.5, 0], [0.5, 0], [0.5, 0], [0.5, 0], [0.5, 0], [0.5, 0]]);
const SNIPER_PATTERN = spray([[0, 0], [2.4, 0.1], [2.0, -0.1], [2.0, 0.1], [2.0, 0], [2.0, 0], [2, 0], [2, 0], [2, 0], [2, 0], [2, 0]]);

export const WEAPONS: Record<string, WeaponDef> = {
  knife: {
    id: 'knife', name: 'Karambit', short: 'Bıçak', category: 'knife', slot: 3, price: 0, team: 'both',
    model: 'karambit', killReward: 1500, damage: 40, armorPen: 0.85, rangeMod: 1, range: 1.9, cycle: 0.5,
    auto: true, mag: -1, reserve: -1, reload: 0, deploy: 0.6, speed: 250,
    inacc: { stand: 0, crouch: 0, move: 0, air: 0, fire: 0, recover: 1 },
    length: 0.20, grip: [0.78, 0.5], view: { pos: [0.13, -0.14, -0.26], rot: [0.103, 0.249, 2.816], leftHand: -1 }, sound: 'knife',
  },
  glock: {
    id: 'glock', name: 'Glock-18', short: 'Glock', category: 'pistol', slot: 2, price: 200, team: 'T',
    model: null, modelNote: 'Geçici prosedürel model (GLB sağlanmadı)', killReward: 300,
    damage: 30, armorPen: 0.47, rangeMod: 0.85, range: 60, cycle: 0.15, auto: false, mag: 20, reserve: 120,
    reload: 2.2, deploy: 0.6, speed: 240,
    inacc: { stand: 6.0, crouch: 4.5, move: 22, air: 160, fire: 36, recover: 0.36 },
    recoil: { pattern: PISTOL_PATTERN, recover: 0.36, view: 0.6 },
    length: 0.19, grip: [0.72, 0.3], view: { pos: [0.13, -0.13, -0.28], leftHand: -1 }, sound: 'pistol',
  },
  usps: {
    id: 'usps', name: 'USP-S', short: 'USP-S', category: 'pistol', slot: 2, price: 200, team: 'CT',
    model: 'usps', killReward: 300, damage: 35, armorPen: 0.505, rangeMod: 0.99, range: 70, cycle: 0.17,
    auto: false, mag: 12, reserve: 24, reload: 2.2, deploy: 0.6, speed: 240, suppressed: true,
    inacc: { stand: 4.5, crouch: 3.2, move: 20, air: 150, fire: 52, recover: 0.36 },
    recoil: { pattern: PISTOL_PATTERN, recover: 0.38, view: 0.6 },
    length: 0.31, grip: [0.80, 0.35], view: { pos: [0.13, -0.13, -0.27], leftHand: -1 }, sound: 'usps',
  },
  mp9: {
    id: 'mp9', name: 'MP9', short: 'MP9', category: 'smg', slot: 1, price: 1250, team: 'both',
    model: 'mp9', killReward: 600, damage: 26, armorPen: 0.60, rangeMod: 0.87, range: 45, cycle: 0.07,
    auto: true, mag: 30, reserve: 120, reload: 2.1, deploy: 1.0, speed: 240,
    inacc: { stand: 9, crouch: 7, move: 22, air: 120, fire: 9.5, recover: 0.30 },
    recoil: { pattern: MP9_PATTERN, recover: 0.30, view: 0.5 },
    length: 0.52, grip: [0.40, 0.32], view: { pos: [0.15, -0.17, -0.25], leftHand: 0.22 }, sound: 'smg',
  },
  ak47: {
    id: 'ak47', name: 'AK-47', short: 'AK-47', category: 'rifle', slot: 1, price: 2700, team: 'T',
    model: 'ak47', killReward: 300, damage: 36, armorPen: 0.775, rangeMod: 0.98, range: 120, cycle: 0.1,
    auto: true, mag: 30, reserve: 90, reload: 2.5, deploy: 1.0, speed: 215,
    inacc: { stand: 4.8, crouch: 3.7, move: 140, air: 180, fire: 7.8, recover: 0.38 },
    recoil: { pattern: AK_PATTERN, recover: 0.36, view: 0.5 },
    length: 0.88, grip: [0.60, 0.40], view: { pos: [0.165, -0.185, -0.29], leftHand: 0.33 }, sound: 'ak',
  },
  m4a4: {
    id: 'm4a4', name: 'M4A4', short: 'M4A4', category: 'rifle', slot: 1, price: 3100, team: 'CT',
    model: 'm4a4', killReward: 300, damage: 33, armorPen: 0.70, rangeMod: 0.97, range: 120, cycle: 0.09,
    auto: true, mag: 30, reserve: 90, reload: 3.1, deploy: 1.0, speed: 225,
    inacc: { stand: 3.9, crouch: 2.9, move: 120, air: 170, fire: 6.5, recover: 0.34 },
    recoil: { pattern: M4_PATTERN, recover: 0.33, view: 0.5 },
    length: 0.84, grip: [0.55, 0.40], view: { pos: [0.165, -0.185, -0.29], leftHand: 0.30 }, sound: 'm4',
  },
  ssg08: {
    id: 'ssg08', name: 'SSG 08', short: 'SSG 08', category: 'sniper', slot: 1, price: 1700, team: 'both',
    model: 'ssg08', killReward: 300, damage: 88, armorPen: 0.85, rangeMod: 0.98, range: 200, cycle: 1.25,
    auto: false, mag: 10, reserve: 90, reload: 3.7, deploy: 1.0, speed: 230, scopedSpeed: 230, scope: [40, 15],
    inacc: { stand: 28, crouch: 22, move: 60, air: 18, fire: 30, recover: 0.25, scoped: 0.6 },
    recoil: { pattern: SNIPER_PATTERN, recover: 0.5, view: 0.6 },
    length: 1.10, grip: [0.68, 0.40], view: { pos: [0.16, -0.18, -0.27], leftHand: 0.38 }, sound: 'ssg',
  },
  awp: {
    id: 'awp', name: 'AWP', short: 'AWP', category: 'sniper', slot: 1, price: 4750, team: 'both',
    model: 'awp', killReward: 100, damage: 115, armorPen: 0.975, rangeMod: 0.99, range: 250, cycle: 1.46,
    auto: false, mag: 5, reserve: 30, reload: 3.7, deploy: 1.25, speed: 200, scopedSpeed: 100, scope: [40, 10],
    inacc: { stand: 110, crouch: 90, move: 180, air: 300, fire: 110, recover: 0.4, scoped: 0.9 },
    recoil: { pattern: SNIPER_PATTERN, recover: 0.6, view: 0.8 },
    length: 1.24, grip: [0.70, 0.40], view: { pos: [0.16, -0.18, -0.26], leftHand: 0.42 }, sound: 'awp',
  },
  he: {
    id: 'he', name: 'HE El Bombası', short: 'HE', category: 'grenade', slot: 4, price: 300, team: 'both',
    model: null, killReward: 300, damage: 98, armorPen: 0.57, rangeMod: 1, range: 0, cycle: 0.9, auto: false,
    mag: 1, reserve: 0, reload: 0, deploy: 0.5, speed: 245,
    inacc: { stand: 0, crouch: 0, move: 0, air: 0, fire: 0, recover: 1 },
    length: 0.11, grip: [0.5, 0.5], view: { pos: [0.15, -0.16, -0.30], leftHand: -1 }, sound: 'nade',
  },
  flash: {
    id: 'flash', name: 'Flaş Bombası', short: 'Flaş', category: 'grenade', slot: 4, price: 200, team: 'both',
    model: null, killReward: 300, damage: 1, armorPen: 1, rangeMod: 1, range: 0, cycle: 0.9, auto: false,
    mag: 1, reserve: 0, reload: 0, deploy: 0.5, speed: 245,
    inacc: { stand: 0, crouch: 0, move: 0, air: 0, fire: 0, recover: 1 },
    length: 0.12, grip: [0.5, 0.5], view: { pos: [0.15, -0.16, -0.30], leftHand: -1 }, sound: 'nade',
  },
  smoke: {
    id: 'smoke', name: 'Sis Bombası', short: 'Sis', category: 'grenade', slot: 4, price: 300, team: 'both',
    model: null, killReward: 300, damage: 0, armorPen: 1, rangeMod: 1, range: 0, cycle: 0.9, auto: false,
    mag: 1, reserve: 0, reload: 0, deploy: 0.5, speed: 245,
    inacc: { stand: 0, crouch: 0, move: 0, air: 0, fire: 0, recover: 1 },
    length: 0.13, grip: [0.5, 0.5], view: { pos: [0.15, -0.16, -0.30], leftHand: -1 }, sound: 'nade',
  },
  c4: {
    id: 'c4', name: 'Görev Cihazı (Bomba)', short: 'Bomba', category: 'c4', slot: 5, price: 0, team: 'T',
    model: 'bomb', killReward: 0, damage: 0, armorPen: 1, rangeMod: 1, range: 0, cycle: 1, auto: false,
    mag: -1, reserve: -1, reload: 0, deploy: 0.6, speed: 250,
    inacc: { stand: 0, crouch: 0, move: 0, air: 0, fire: 0, recover: 1 },
    length: 0.32, grip: [0.5, 0.5], view: { pos: [0.0, -0.21, -0.36], leftHand: 0.5 }, sound: 'none',
  },
};

export interface GearDef { id: string; name: string; price: number; team: 'both' | Side; desc: string }
export const GEAR: Record<string, GearDef> = {
  kevlar: { id: 'kevlar', name: 'Kevlar Yelek', price: 650, team: 'both', desc: '100 zırh. Gövde hasarını azaltır.' },
  helmet: { id: 'helmet', name: 'Kevlar + Kask', price: 1000, team: 'both', desc: '100 zırh ve kafa koruması.' },
  kit: { id: 'kit', name: 'Çözme Kiti', price: 400, team: 'CT', desc: 'Bomba çözme süresini 10 sn → 5 sn yapar.' },
};

export const GRENADE_LIMITS: Record<string, number> = { he: 1, flash: 2, smoke: 1 };
export const MAX_GRENADES = 4;

export const BUY_MENU: { title: string; items: string[] }[] = [
  { title: 'Tabancalar', items: ['usps', 'glock'] },
  { title: 'Hafif Makineli', items: ['mp9'] },
  { title: 'Tüfekler', items: ['ak47', 'm4a4'] },
  { title: 'Keskin Nişancı', items: ['ssg08', 'awp'] },
  { title: 'Ekipman', items: ['kevlar', 'helmet', 'kit'] },
  { title: 'El Bombaları', items: ['he', 'flash', 'smoke'] },
];

export const UNITS = 0.0254; // meters per CS unit
export const speedOf = (u: number) => u * UNITS;
