export const STORAGE_KEY = 'hungry-goats:v1';

export const BOOSTERS = ['slot', 'whistle', 'bomb'] as const;
export type Booster = (typeof BOOSTERS)[number];
export const SPEEDS = [0.75, 1, 1.5] as const;

export interface Settings {
  sound: boolean;
  music: boolean;
  speed: (typeof SPEEDS)[number];
  colorblind: boolean;
  /** Null follows the system setting. */
  reducedMotion: boolean | null;
}

/** §10: bites per topped-up hay bale. */
export const BALE_EVERY = 120;

export interface SaveData {
  /** A level is completed if it has an entry. Keyed by id, never by position. */
  stars: Record<string, number>;
  /** Unbeaten levels the player has moved past. They stay open on the map. */
  skipped: string[];
  boosters: Record<Booster, number>;
  /** Bites towards the next topped-up hay bale. */
  baleBites: number;
  settings: Settings;
  /** Tutorial cards already shown. */
  seen: string[];
}

export const freshSave = (): SaveData => ({
  stars: {},
  skipped: [],
  boosters: { slot: 2, whistle: 2, bomb: 2 },
  baleBites: 0,
  settings: { sound: true, music: false, speed: 1, colorblind: false, reducedMotion: null },
  seen: [],
});

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Takes whatever was in storage and keeps the parts that make sense. */
export function parseSave(text: string | null): SaveData {
  const save = freshSave();
  if (!text) return save;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return save;
  }
  if (!isRecord(raw)) return save;

  if (isRecord(raw.stars)) {
    for (const [id, n] of Object.entries(raw.stars)) {
      if (typeof n === 'number' && n >= 1 && n <= 3) save.stars[id] = Math.floor(n);
    }
  }
  if (isRecord(raw.boosters)) {
    for (const key of BOOSTERS) {
      const n = raw.boosters[key];
      if (typeof n === 'number' && Number.isInteger(n) && n >= 0) save.boosters[key] = n;
    }
  }
  const { baleBites } = raw;
  if (typeof baleBites === 'number' && Number.isInteger(baleBites) && baleBites >= 0) {
    save.baleBites = Math.min(baleBites, BALE_EVERY - 1);
  }
  if (isRecord(raw.settings)) {
    const { sound, music, speed, colorblind, reducedMotion } = raw.settings;
    const s = save.settings;
    if (typeof sound === 'boolean') s.sound = sound;
    if (typeof music === 'boolean') s.music = music;
    if (typeof colorblind === 'boolean') s.colorblind = colorblind;
    if (typeof reducedMotion === 'boolean') s.reducedMotion = reducedMotion;
    s.speed = SPEEDS.find((option) => option === speed) ?? 1;
  }
  const strings = (value: unknown): string[] =>
    Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];
  save.seen = strings(raw.seen);
  save.skipped = strings(raw.skipped).filter((id) => !save.stars[id]);
  return save;
}

export function loadSave(): SaveData {
  try {
    return parseSave(localStorage.getItem(STORAGE_KEY));
  } catch {
    return freshSave(); // private mode, blocked storage: play on without memory
  }
}

export function writeSave(save: SaveData): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(save));
  } catch {
    // The game runs fine without it.
  }
}

/** Records a win. Returns the booster earned for a first three-star, if there was one. */
export function recordWin(save: SaveData, id: string, stars: number, random = Math.random): Booster | null {
  const before = save.stars[id] ?? 0;
  save.stars[id] = Math.max(before, stars);
  save.skipped = save.skipped.filter((other) => other !== id);
  if (stars < 3 || before >= 3) return null;
  const prize = BOOSTERS[Math.floor(random() * BOOSTERS.length)]!;
  save.boosters[prize]++;
  return prize;
}

/** The kinds a player has fewer of than they started with. */
const lowBales = (save: SaveData): Booster[] => {
  const full = freshSave().boosters;
  return BOOSTERS.filter((key) => save.boosters[key] < full[key]);
};

/** Bites until the next top-up, or null while the player is fully stocked. */
export const bitesToBale = (save: SaveData): number | null =>
  lowBales(save).length ? BALE_EVERY - save.baleBites : null;

/**
 * §10: bites earn back spent hay bales, win or lose, but never more than the starting
 * stock. It's there for whoever has run out, and there's nothing to farm.
 */
export function countBite(save: SaveData, random = Math.random): Booster | null {
  const low = lowBales(save);
  if (!low.length || ++save.baleBites < BALE_EVERY) return null;
  save.baleBites = 0;
  const fewest = Math.min(...low.map((key) => save.boosters[key]));
  const choices = low.filter((key) => save.boosters[key] === fewest);
  const prize = choices[Math.floor(random() * choices.length)]!;
  save.boosters[prize]++;
  return prize;
}

export function skipLevel(save: SaveData, id: string): void {
  if (!save.stars[id] && !save.skipped.includes(id)) save.skipped.push(id);
}

/** The unlocked level is the first one neither beaten nor skipped, worked out fresh every time. */
export function unlockedIndex(save: SaveData, order: readonly { id: string }[]): number {
  const next = order.findIndex(({ id }) => !save.stars[id] && !save.skipped.includes(id));
  return next < 0 ? order.length : next;
}
