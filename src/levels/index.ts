import type { Level } from '../sim/types';
import order from './order.json';
import type { LevelEntry } from './types';

export const ORDER = order as LevelEntry[];

// A function per pack, each its own chunk, so the first load stays small.
const packs = import.meta.glob<{ default: unknown }>('./packs/pack-*.json');

export async function loadLevel(entry: LevelEntry): Promise<Level> {
  const load = packs[`./packs/pack-${String(entry.pack).padStart(2, '0')}.json`];
  if (!load) throw new Error(`No pack ${entry.pack}`);
  const level = ((await load()).default as Level[]).find(({ id }) => id === entry.id);
  if (!level) throw new Error(`${entry.id} isn't in pack ${entry.pack}`);
  return level;
}
