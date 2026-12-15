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

export interface SaveData {
  /** A level is completed if it has an entry. Keyed by id, never by position. */
  stars: Record<string, number>;
  boosters: Record<Booster, number>;
  settings: Settings;
  /** Tutorial cards already shown. */
  seen: string[];
}

export const freshSave = (): SaveData => ({
  stars: {},
  boosters: { slot: 2, whistle: 2, bomb: 2 },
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
  if (isRecord(raw.settings)) {
    const { sound, music, speed, colorblind, reducedMotion } = raw.settings;
    const s = save.settings;
    if (typeof sound === 'boolean') s.sound = sound;
    if (typeof music === 'boolean') s.music = music;
    if (typeof colorblind === 'boolean') s.colorblind = colorblind;
    if (typeof reducedMotion === 'boolean') s.reducedMotion = reducedMotion;
    s.speed = SPEEDS.find((option) => option === speed) ?? 1;
  }
  if (Array.isArray(raw.seen)) save.seen = raw.seen.filter((v): v is string => typeof v === 'string');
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
  if (stars < 3 || before >= 3) return null;
  const prize = BOOSTERS[Math.floor(random() * BOOSTERS.length)]!;
  save.boosters[prize]++;
  return prize;
}

/** The unlocked level is the first incomplete one, worked out fresh every time. */
export function unlockedIndex(save: SaveData, order: readonly { id: string }[]): number {
  const next = order.findIndex(({ id }) => !save.stars[id]);
  return next < 0 ? order.length : next;
}
