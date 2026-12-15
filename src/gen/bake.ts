import { playGreedy } from '../bot/greedy';
import type { LaneGoat, Level, LevelSource } from '../sim/types';
import { generateLanes } from './generator';
import { validateLevel } from './validate';

export interface Baked {
  level: Level;
  /** The seed that worked, which may be a few past the authored one. */
  seed: number | null;
}

/** Copies only what ships, leaving authoring notes behind. */
export function toLevel(source: LevelSource, lanes: LaneGoat[][]): Level {
  const { id, name, flavor, grid, legend, penSlots, trackCap } = source;
  return {
    id,
    name,
    flavor,
    grid,
    legend,
    penSlots,
    lockedPenSlots: source.lockedPenSlots ?? 0,
    ...(source.unlockAt === undefined ? {} : { unlockAt: source.unlockAt }),
    trackCap,
    direction: source.direction ?? 'cw',
    tickMs: source.tickMs ?? 70,
    lanes,
  };
}

/** §13.3 step 6: generate, validate and bot-check. Throws rather than ship a bad level. */
export function bakeLevel(source: LevelSource, attempts = 200): Baked {
  const { generator } = source;
  if (source.lanes) {
    const level: Level = toLevel(source, source.lanes);
    const problems = validateLevel(level);
    if (problems.length) throw new Error(`${source.id}: ${problems.join('; ')}`);
    if (!playGreedy(level).won) throw new Error(`${source.id}: the bot can't win the hand-authored lanes`);
    return { level, seed: null };
  }
  if (!generator) throw new Error(`${source.id}: needs lanes or a generator`);
  let problems: string[] = [];
  for (let i = 0; i < attempts; i++) {
    const seed = generator.seed + i;
    const level: Level = toLevel(source, generateLanes(source, { ...generator, seed }));
    problems = validateLevel(level);
    if (!problems.length && playGreedy(level).won) return { level, seed };
  }
  throw new Error(`${source.id}: no winnable roster in ${attempts} seeds ${problems.join('; ')}`);
}
