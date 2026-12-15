// Single source of truth for every weapon / equipment item.
// Values are game-balance numbers tuned for feel, not real-world data.
// Distances in meters, angles in degrees unless noted. 1 CS unit ~ 0.0254 m.

export type Side = 'T' | 'CT';
export type Category = 'pistol' | 'smg' | 'rifle' | 'sniper' | 'shotgun' | 'heavy' | 'knife' | 'grenade' | 'c4' | 'gear';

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
  // Sketchfab weapon pack (rig origin = palm point on the grip; measured in tools/blender/wcfg.py)
  glock:     { R: { p: [0, 0, 0], g: [0, -0.924, 0.382] }, L: { type: 'cup' } },
  p250:      { R: { p: [0, 0, 0], g: [0, -0.968, 0.25] }, L: { type: 'cup' } },
  fiveseven: { R: { p: [0, 0, 0], g: [0, -0.98, 0.2] }, L: { type: 'cup' } },
  tec9:      { R: { p: [0, 0, 0], g: [0, -0.96, 0.28] }, L: { type: 'cup' } },
  deagle:    { R: { p: [0, 0, 0], g: [0, -0.973, 0.231] }, L: { type: 'cup' } },
  mac10:     { R: { p: [0, 0, 0], g: [0, -0.993, 0.12] }, L: { type: 'under', p: [0, 0.053, -0.116] } },
  mp7:       { R: { p: [0, 0, 0], g: [0, -0.999, 0.05] }, L: { type: 'vgrip', p: [0, -0.005, -0.14], g: [0, -1, 0] } },
  ump45:     { R: { p: [0, 0, 0], g: [0, -0.921, 0.39] }, L: { type: 'under', p: [0, 0.048, -0.252] } },
  p90:       { R: { p: [0, 0, 0], g: [0, -0.954, -0.301] }, L: { type: 'vgrip', p: [0, 0.005, -0.126], g: [0, -0.995, -0.101] } },
  galil:     { R: { p: [0, 0, 0], g: [0, -0.892, 0.451] }, L: { type: 'under', p: [0, 0.043, -0.323] } },
  famas:     { R: { p: [0, 0, 0], g: [0, -0.948, 0.319] }, L: { type: 'under', p: [0, 0.055, -0.202] } },
  m4a1s:     { R: { p: [0, 0, 0], g: [0, -0.892, 0.451] }, L: { type: 'under', p: [0, 0.043, -0.246] } },
  aug:       { R: { p: [0, 0, 0], g: [0, -0.96, 0.28] }, L: { type: 'vgrip', p: [0, -0.02, -0.26], g: [0, -1, 0] } },
  nova:      { R: { p: [0, 0, 0], g: [0, -0.8, 0.6] }, L: { type: 'under', p: [0, 0.001, -0.435] } },
  xm1014:    { R: { p: [0, 0, 0], g: [0, -0.841, 0.541] }, L: { type: 'under', p: [0, 0.05, -0.333] } },
  m249:      { R: { p: [0, 0, 0], g: [0, -0.908, 0.419] }, L: { type: 'under', p: [0, 0.085, -0.31] } },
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
  pellets?: number;                // shotguns: projectiles per shot
  pelletSpread?: number;           // shotguns: spread of each pellet around the aim (mrad)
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
const scaleP = (p: [number, number][], k: number, kx = k): [number, number][] => p.map(([y, x]) => [y * k, x * kx]);
const SHOTGUN_PATTERN = spray([[0, 0], [2.6, 0.2], [2.2, -0.3], [2.0, 0.3], [2.0, -0.2], [2.0, 0.1], [2.0, 0], [2.0, 0]]);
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
    model: 'glock', killReward: 300,
    damage: 30, armorPen: 0.47, rangeMod: 0.85, range: 60, cycle: 0.15, auto: false, mag: 20, reserve: 120,
    reload: 2.2, deploy: 0.6, speed: 240,
    inacc: { stand: 6.0, crouch: 4.5, move: 22, air: 160, fire: 36, recover: 0.36 },
    recoil: { pattern: PISTOL_PATTERN, recover: 0.36, view: 0.6 },
    length: 0.187, grip: [0.72, 0.3], view: { pos: [0.14, -0.145, -0.27], rot: [0.04, 0.11, 0], leftHand: -1 }, sound: 'pistol',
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
  p250: {
    id: 'p250', name: 'P250', short: 'P250', category: 'pistol', slot: 2, price: 300, team: 'both',
    model: 'p250', killReward: 300, damage: 38, armorPen: 0.64, rangeMod: 0.85, range: 60, cycle: 0.15,
    auto: false, mag: 13, reserve: 26, reload: 2.2, deploy: 0.6, speed: 240,
    inacc: { stand: 5.5, crouch: 4.0, move: 21, air: 150, fire: 52, recover: 0.36 },
    recoil: { pattern: scaleP(PISTOL_PATTERN, 1.1), recover: 0.36, view: 0.6 },
    length: 0.198, grip: [0.75, 0.3], view: { pos: [0.14, -0.145, -0.27], rot: [0.04, 0.11, 0], leftHand: -1 }, sound: 'pistol',
  },
  fiveseven: {
    id: 'fiveseven', name: 'Five-SeveN', short: 'Five-SeveN', category: 'pistol', slot: 2, price: 500, team: 'CT',
    model: 'fiveseven', killReward: 300, damage: 32, armorPen: 0.9115, rangeMod: 0.81, range: 65, cycle: 0.15,
    auto: false, mag: 20, reserve: 100, reload: 2.2, deploy: 0.6, speed: 240,
    inacc: { stand: 5.0, crouch: 3.8, move: 20, air: 150, fire: 40, recover: 0.34 },
    recoil: { pattern: PISTOL_PATTERN, recover: 0.34, view: 0.6 },
    length: 0.208, grip: [0.75, 0.3], view: { pos: [0.14, -0.145, -0.27], rot: [0.04, 0.11, 0], leftHand: -1 }, sound: 'pistol',
  },
  tec9: {
    id: 'tec9', name: 'Tec-9', short: 'Tec-9', category: 'pistol', slot: 2, price: 500, team: 'T',
    model: 'tec9', killReward: 300, damage: 33, armorPen: 0.903, rangeMod: 0.831, range: 60, cycle: 0.12,
    auto: false, mag: 18, reserve: 90, reload: 2.5, deploy: 0.6, speed: 240,
    inacc: { stand: 6.5, crouch: 5.0, move: 26, air: 160, fire: 42, recover: 0.34 },
    recoil: { pattern: scaleP(PISTOL_PATTERN, 1.15), recover: 0.34, view: 0.6 },
    length: 0.317, grip: [0.7, 0.3], view: { pos: [0.145, -0.16, -0.265], rot: [0.04, 0.1, 0], leftHand: -1 }, sound: 'pistol',
  },
  deagle: {
    id: 'deagle', name: 'Desert Eagle', short: 'Deagle', category: 'pistol', slot: 2, price: 700, team: 'both',
    model: 'deagle', killReward: 300, damage: 53, armorPen: 0.932, rangeMod: 0.81, range: 80, cycle: 0.225,
    auto: false, mag: 7, reserve: 35, reload: 2.2, deploy: 0.7, speed: 230,
    inacc: { stand: 8.0, crouch: 5.5, move: 45, air: 220, fire: 95, recover: 0.5 },
    recoil: { pattern: scaleP(PISTOL_PATTERN, 2.4, 1.6), recover: 0.5, view: 0.75 },
    length: 0.27, grip: [0.75, 0.3], view: { pos: [0.14, -0.15, -0.285], rot: [0.04, 0.11, 0], leftHand: -1 }, sound: 'deagle',
  },
  mac10: {
    id: 'mac10', name: 'MAC-10', short: 'MAC-10', category: 'smg', slot: 1, price: 1050, team: 'T',
    model: 'mac10', killReward: 600, damage: 29, armorPen: 0.575, rangeMod: 0.8, range: 40, cycle: 0.075,
    auto: true, mag: 30, reserve: 100, reload: 2.6, deploy: 0.8, speed: 240,
    inacc: { stand: 11, crouch: 8.5, move: 26, air: 130, fire: 9.5, recover: 0.30 },
    recoil: { pattern: scaleP(MP9_PATTERN, 1.1), recover: 0.30, view: 0.5 },
    length: 0.265, grip: [0.6, 0.3], view: { pos: [0.15, -0.225, -0.25], rot: [0.02, 0.06, 0], leftHand: 0.3 }, sound: 'smg',
  },
  mp7: {
    id: 'mp7', name: 'MP7', short: 'MP7', category: 'smg', slot: 1, price: 1500, team: 'both',
    model: 'mp7', killReward: 600, damage: 29, armorPen: 0.625, rangeMod: 0.85, range: 45, cycle: 0.08,
    auto: true, mag: 30, reserve: 120, reload: 3.1, deploy: 1.0, speed: 220,
    inacc: { stand: 8.5, crouch: 6.5, move: 22, air: 120, fire: 8.5, recover: 0.30 },
    recoil: { pattern: MP9_PATTERN, recover: 0.30, view: 0.5 },
    length: 0.42, grip: [0.5, 0.3], view: { pos: [0.15, -0.2, -0.225], leftHand: 0.3 }, sound: 'smg',
  },
  ump45: {
    id: 'ump45', name: 'UMP-45', short: 'UMP-45', category: 'smg', slot: 1, price: 1200, team: 'both',
    model: 'ump45', killReward: 600, damage: 35, armorPen: 0.65, rangeMod: 0.75, range: 45, cycle: 0.09,
    auto: true, mag: 25, reserve: 100, reload: 3.5, deploy: 1.0, speed: 230,
    inacc: { stand: 9.5, crouch: 7.5, move: 24, air: 130, fire: 10.5, recover: 0.32 },
    recoil: { pattern: scaleP(MP9_PATTERN, 1.15), recover: 0.32, view: 0.5 },
    length: 0.69, grip: [0.55, 0.35], view: { pos: [0.155, -0.205, -0.215], leftHand: 0.3 }, sound: 'smg45',
  },
  p90: {
    id: 'p90', name: 'P90', short: 'P90', category: 'smg', slot: 1, price: 2350, team: 'both',
    model: 'p90', killReward: 300, damage: 26, armorPen: 0.69, rangeMod: 0.86, range: 50, cycle: 0.07,
    auto: true, mag: 50, reserve: 100, reload: 3.35, deploy: 1.0, speed: 230,
    inacc: { stand: 8.0, crouch: 6.0, move: 22, air: 120, fire: 7.5, recover: 0.30 },
    recoil: { pattern: scaleP(MP9_PATTERN, 0.85), recover: 0.30, view: 0.5 },
    length: 0.5, grip: [0.45, 0.35], view: { pos: [0.15, -0.18, -0.235], leftHand: 0.3 }, sound: 'smg',
  },
  galil: {
    id: 'galil', name: 'Galil AR', short: 'Galil', category: 'rifle', slot: 1, price: 1800, team: 'T',
    model: 'galil', killReward: 300, damage: 30, armorPen: 0.775, rangeMod: 0.98, range: 110, cycle: 0.09,
    auto: true, mag: 35, reserve: 90, reload: 3.0, deploy: 1.0, speed: 215,
    inacc: { stand: 5.5, crouch: 4.2, move: 140, air: 180, fire: 8.0, recover: 0.38 },
    recoil: { pattern: scaleP(AK_PATTERN, 0.92), recover: 0.36, view: 0.5 },
    length: 0.97, grip: [0.62, 0.40], view: { pos: [0.165, -0.205, -0.215], leftHand: 0.33 }, sound: 'ak',
  },
  famas: {
    id: 'famas', name: 'FAMAS', short: 'FAMAS', category: 'rifle', slot: 1, price: 2050, team: 'CT',
    model: 'famas', killReward: 300, damage: 30, armorPen: 0.7, rangeMod: 0.96, range: 110, cycle: 0.09,
    auto: true, mag: 25, reserve: 90, reload: 3.3, deploy: 1.0, speed: 220,
    inacc: { stand: 5.0, crouch: 3.8, move: 130, air: 175, fire: 7.0, recover: 0.36 },
    recoil: { pattern: scaleP(M4_PATTERN, 0.92), recover: 0.34, view: 0.5 },
    length: 0.757, grip: [0.45, 0.40], view: { pos: [0.165, -0.2, -0.22], leftHand: 0.3 }, sound: 'm4',
  },
  m4a1s: {
    id: 'm4a1s', name: 'M4A1-S', short: 'M4A1-S', category: 'rifle', slot: 1, price: 2900, team: 'CT',
    model: 'm4a1s', killReward: 300, damage: 38, armorPen: 0.7, rangeMod: 0.94, range: 120, cycle: 0.1,
    auto: true, mag: 20, reserve: 80, reload: 3.1, deploy: 1.0, speed: 225, suppressed: true,
    inacc: { stand: 3.6, crouch: 2.7, move: 120, air: 170, fire: 6.0, recover: 0.33 },
    recoil: { pattern: scaleP(M4_PATTERN, 0.85), recover: 0.33, view: 0.5 },
    length: 0.99, grip: [0.6, 0.40], view: { pos: [0.165, -0.205, -0.215], leftHand: 0.3 }, sound: 'm4s',
  },
  aug: {
    id: 'aug', name: 'AUG', short: 'AUG', category: 'rifle', slot: 1, price: 3300, team: 'CT',
    model: 'aug', killReward: 300, damage: 28, armorPen: 0.9, rangeMod: 0.98, range: 120, cycle: 0.09,
    auto: true, mag: 30, reserve: 90, reload: 3.8, deploy: 1.0, speed: 220,
    inacc: { stand: 3.8, crouch: 2.8, move: 125, air: 170, fire: 6.2, recover: 0.34 },
    recoil: { pattern: scaleP(M4_PATTERN, 0.8), recover: 0.33, view: 0.5 },
    length: 0.79, grip: [0.45, 0.40], view: { pos: [0.165, -0.2, -0.22], leftHand: 0.3 }, sound: 'm4',
  },
  nova: {
    id: 'nova', name: 'Nova', short: 'Nova', category: 'shotgun', slot: 1, price: 1050, team: 'both',
    model: 'nova', killReward: 900, damage: 26, armorPen: 0.5, rangeMod: 0.7, range: 35, cycle: 0.88,
    auto: false, mag: 8, reserve: 32, reload: 3.6, deploy: 1.0, speed: 220, pellets: 9, pelletSpread: 42,
    inacc: { stand: 6, crouch: 5, move: 30, air: 140, fire: 20, recover: 0.6 },
    recoil: { pattern: SHOTGUN_PATTERN, recover: 0.6, view: 0.9 },
    length: 0.98, grip: [0.65, 0.45], view: { pos: [0.165, -0.205, -0.21], leftHand: 0.3 }, sound: 'shotgun',
  },
  xm1014: {
    id: 'xm1014', name: 'XM1014', short: 'XM1014', category: 'shotgun', slot: 1, price: 2000, team: 'both',
    model: 'xm1014', killReward: 900, damage: 20, armorPen: 0.8, rangeMod: 0.7, range: 35, cycle: 0.35,
    auto: true, mag: 7, reserve: 32, reload: 3.2, deploy: 1.0, speed: 215, pellets: 6, pelletSpread: 38,
    inacc: { stand: 7, crouch: 6, move: 32, air: 140, fire: 25, recover: 0.5 },
    recoil: { pattern: scaleP(SHOTGUN_PATTERN, 0.6), recover: 0.5, view: 0.8 },
    length: 1.01, grip: [0.6, 0.45], view: { pos: [0.165, -0.205, -0.21], leftHand: 0.3 }, sound: 'shotgun',
  },
  m249: {
    id: 'm249', name: 'M249', short: 'M249', category: 'heavy', slot: 1, price: 5200, team: 'both',
    model: 'm249', killReward: 300, damage: 32, armorPen: 0.8, rangeMod: 0.97, range: 120, cycle: 0.08,
    auto: true, mag: 100, reserve: 200, reload: 5.7, deploy: 1.2, speed: 195,
    inacc: { stand: 6.0, crouch: 4.5, move: 165, air: 200, fire: 5.0, recover: 0.42 },
    recoil: { pattern: scaleP(M4_PATTERN, 1.1), recover: 0.4, view: 0.5 },
    length: 1.03, grip: [0.6, 0.40], view: { pos: [0.18, -0.225, -0.2], leftHand: 0.3 }, sound: 'lmg',
  },
  he: {
    id: 'he', name: 'HE El Bombası', short: 'HE', category: 'grenade', slot: 4, price: 300, team: 'both',
    model: 'he', killReward: 300, damage: 98, armorPen: 0.57, rangeMod: 1, range: 0, cycle: 0.9, auto: false,
    mag: 1, reserve: 0, reload: 0, deploy: 0.5, speed: 245,
    inacc: { stand: 0, crouch: 0, move: 0, air: 0, fire: 0, recover: 1 },
    length: 0.11, grip: [0.5, 0.5], view: { pos: [0.15, -0.145, -0.30], leftHand: -1 }, sound: 'nade',
  },
  flash: {
    id: 'flash', name: 'Flaş Bombası', short: 'Flaş', category: 'grenade', slot: 4, price: 200, team: 'both',
    model: 'flash', killReward: 300, damage: 1, armorPen: 1, rangeMod: 1, range: 0, cycle: 0.9, auto: false,
    mag: 1, reserve: 0, reload: 0, deploy: 0.5, speed: 245,
    inacc: { stand: 0, crouch: 0, move: 0, air: 0, fire: 0, recover: 1 },
    length: 0.12, grip: [0.5, 0.5], view: { pos: [0.15, -0.145, -0.30], leftHand: -1 }, sound: 'nade',
  },
  smoke: {
    id: 'smoke', name: 'Sis Bombası', short: 'Sis', category: 'grenade', slot: 4, price: 300, team: 'both',
    model: 'smoke', killReward: 300, damage: 0, armorPen: 1, rangeMod: 1, range: 0, cycle: 0.9, auto: false,
    mag: 1, reserve: 0, reload: 0, deploy: 0.5, speed: 245,
    inacc: { stand: 0, crouch: 0, move: 0, air: 0, fire: 0, recover: 1 },
    length: 0.13, grip: [0.5, 0.5], view: { pos: [0.15, -0.145, -0.30], leftHand: -1 }, sound: 'nade',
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
  { title: 'Tabancalar', items: ['glock', 'usps', 'p250', 'tec9', 'fiveseven', 'deagle'] },
  { title: 'Hafif Makineli', items: ['mac10', 'mp9', 'mp7', 'ump45', 'p90'] },
  { title: 'Tüfekler', items: ['galil', 'famas', 'ak47', 'm4a4', 'm4a1s', 'aug'] },
  { title: 'Keskin Nişancı', items: ['ssg08', 'awp'] },
  { title: 'Ağır', items: ['nova', 'xm1014', 'm249'] },
  { title: 'Ekipman', items: ['kevlar', 'helmet', 'kit'] },
  { title: 'El Bombaları', items: ['he', 'flash', 'smoke'] },
];

export const UNITS = 0.0254; // meters per CS unit
export const speedOf = (u: number) => u * UNITS;
