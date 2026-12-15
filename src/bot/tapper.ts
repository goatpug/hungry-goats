import { mulberry32 } from '../sim/rng';
import { advance, createState, sendUnit } from '../sim/sim';
import type { Level } from '../sim/types';
import { Where } from '../sim/types';
import { sendable } from './candidates';
import { TICK_LIMIT } from './greedy';

/** About three taps a second. */
const TAP_EVERY = 5;

export interface TapperStats {
  winRate: number;
  /** Trips that ended in the pen, per goat sent. */
  toPen: number;
}

/**
 * Taps anything tappable without looking at the picture. The other two bots both look
 * ahead, so neither can tell "easy" from "impossible to lose". This one can: if it always
 * wins, the player's choices don't matter.
 */
export function playTapper(level: Level, runs: number, seed = 1): TapperStats {
  let wins = 0;
  let sent = 0;
  let penned = 0;
  for (let run = 0; run < runs; run++) {
    const rng = mulberry32(seed + run * 7919);
    const s = createState(level);
    const wasPenned = new Uint8Array(s.where.length);
    while (s.status === 'playing' && s.tick < TICK_LIMIT) {
      if (s.tick % TAP_EVERY === 0) {
        const options = sendable(s);
        if (options.length) {
          const goat = options[Math.floor(rng() * options.length)]!;
          const { unit } = s.def.goats[goat]!;
          for (const id of unit) wasPenned[id] = 0;
          sent += unit.length;
          sendUnit(s, goat, null);
        }
      }
      advance(s, null);
      for (let id = 0; id < wasPenned.length; id++) {
        if (wasPenned[id] || s.where[id] !== Where.Pen) continue;
        wasPenned[id] = 1;
        penned++;
      }
    }
    if (s.status === 'won') wins++;
  }
  return { winRate: wins / runs, toPen: sent ? penned / sent : 0 };
}
