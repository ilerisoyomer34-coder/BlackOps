// Match rule presets. Every timing / economy value lives here, never in code.

export type ModeId = 'competitive' | 'casual' | 'deathmatch' | 'wingman' | 'armsrace' | 'practice';

export interface MatchRules {
  mode: ModeId;
  title: string;
  desc: string;
  ffa: boolean;
  roundBased: boolean;
  teamSize: number;          // default per side (bots fill)
  maxRounds: number;         // total rounds (half = maxRounds/2)
  winRounds: number;         // first to N
  freezeTime: number;
  roundTime: number;
  bombTime: number;
  plantTime: number;
  defuseTime: number;
  defuseKitTime: number;
  buyTime: number;           // seconds after freeze end
  warmup: number;
  roundEndDelay: number;
  halftimeDelay: number;
  startMoney: number;
  maxMoney: number;
  friendlyFire: boolean;
  freeArmor: boolean;
  freeKit: boolean;
  infiniteMoney: boolean;
  infiniteAmmo: boolean;
  respawn: number;           // seconds, 0 = no respawn
  timeLimit: number;         // deathmatch total time
  sites: ('A' | 'B')[];
  econ: {
    winElim: number; winBomb: number; winDefuse: number; winTime: number;
    lossBase: number; lossStep: number; lossMax: number; plantBonusTeam: number;
    planter: number; defuser: number;
  };
}

const ECON = { winElim: 3250, winBomb: 3500, winDefuse: 3500, winTime: 3250, lossBase: 1400, lossStep: 500, lossMax: 3400, plantBonusTeam: 800, planter: 300, defuser: 300 };

const base: MatchRules = {
  mode: 'competitive', title: 'Rekabetçi', desc: '5v5 bomba senaryosu. İlk 16 raundu alan kazanır, 15. raundda taraf değişir.',
  ffa: false, roundBased: true, teamSize: 5, maxRounds: 30, winRounds: 16, freezeTime: 15, roundTime: 115, bombTime: 40,
  plantTime: 3.2, defuseTime: 10, defuseKitTime: 5, buyTime: 20, warmup: 0, roundEndDelay: 6, halftimeDelay: 8,
  startMoney: 800, maxMoney: 16000, friendlyFire: true, freeArmor: false, freeKit: false, infiniteMoney: false,
  infiniteAmmo: false, respawn: 0, timeLimit: 0, sites: ['A', 'B'], econ: ECON,
};

export const RULES: Record<ModeId, MatchRules> = {
  competitive: base,
  casual: {
    ...base, mode: 'casual', title: 'Sıradan', desc: 'Daha kısa ve rahat maç: ilk 8 raund, ücretsiz zırh, takım hasarı kapalı.',
    maxRounds: 15, winRounds: 8, freezeTime: 7, roundTime: 135, startMoney: 1000, friendlyFire: false, freeArmor: true, freeKit: true,
    roundEndDelay: 5,
  },
  wingman: {
    ...base, mode: 'wingman', title: 'Kanatçı', desc: '2v2, tek bomba alanı (B), kısa raundlar. İlk 9 raundu alan kazanır.',
    teamSize: 2, maxRounds: 16, winRounds: 9, freezeTime: 10, roundTime: 90, bombTime: 40, sites: ['B'], roundEndDelay: 5,
  },
  deathmatch: {
    ...base, mode: 'deathmatch', title: 'Ölüm Maçı', desc: 'Herkes herkese karşı. 10 dakika, anında yeniden doğma, istediğin silahı seç.',
    ffa: true, roundBased: false, teamSize: 6, maxRounds: 1, winRounds: 1, freezeTime: 0, roundTime: 600, buyTime: 99999,
    startMoney: 16000, infiniteMoney: true, respawn: 2, timeLimit: 600, freeArmor: true, friendlyFire: true, sites: [],
  },
  armsrace: {
    ...base, mode: 'armsrace', title: 'Silah Yarışı', desc: 'Her leşte sıradaki silaha geçersin. Son aşama bıçak: bıçakla leş alan kazanır.',
    ffa: true, roundBased: false, teamSize: 6, maxRounds: 1, winRounds: 1, freezeTime: 0, roundTime: 900, buyTime: 0,
    startMoney: 0, infiniteMoney: false, infiniteAmmo: true, respawn: 1.5, timeLimit: 900, freeArmor: true, friendlyFire: true, sites: [],
  },
  practice: {
    ...base, mode: 'practice', title: 'Antrenman', desc: 'Süresiz serbest çalışma: sınırsız para ve mermi, istenirse botlar.',
    ffa: false, roundBased: false, teamSize: 0, maxRounds: 1, winRounds: 1, freezeTime: 0, roundTime: 99999, buyTime: 99999,
    startMoney: 16000, infiniteMoney: true, infiniteAmmo: true, respawn: 3, timeLimit: 0, freeArmor: true, sites: ['A', 'B'],
  },
};

export const ARMS_RACE = ['m4a1s', 'ak47', 'aug', 'famas', 'galil', 'p90', 'ump45', 'mp7', 'mac10', 'xm1014', 'nova', 'awp', 'ssg08', 'deagle', 'fiveseven', 'tec9', 'p250', 'glock', 'knife'];

export type Difficulty = 0 | 1 | 2 | 3;
export const DIFFICULTY = [
  { id: 0, name: 'Kolay', reaction: 0.75, turn: 200, aimErr: 0.42, headChance: 0.08, sprayCtrl: 0.35, strafe: false, fov: 100 },
  { id: 1, name: 'Normal', reaction: 0.42, turn: 340, aimErr: 0.26, headChance: 0.25, sprayCtrl: 0.6, strafe: false, fov: 110 },
  { id: 2, name: 'Zor', reaction: 0.26, turn: 520, aimErr: 0.15, headChance: 0.45, sprayCtrl: 0.8, strafe: true, fov: 120 },
  { id: 3, name: 'Uzman', reaction: 0.17, turn: 720, aimErr: 0.09, headChance: 0.65, sprayCtrl: 0.92, strafe: true, fov: 130 },
] as const;
