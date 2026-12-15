import { exposedFoods, freeSlots } from '../sim/rules';
import { advance, createState, sendUnit } from '../sim/sim';
import type { GameState, Level, ReplayEntry, Replay } from '../sim/types';
import { Where } from '../sim/types';
import { scoreSend, sendable } from './candidates';

export const TICK_LIMIT = 30000;

export interface PlayResult {
  won: boolean;
  reason: 'penOverflow' | 'stall' | 'tickLimit' | null;
  ticks: number;
  sends: number;
  wastedSends: number;
  peakPen: number;
  replay: Replay;
  state: GameState;
}

/** With nothing useful to send, advance the line at the least cost in pen space. */
export function lowestRisk(s: GameState, options: readonly number[]): number {
  const free = freeSlots(s);
  const mask = exposedFoods(s);
  let best = -1;
  let bestRank = Infinity;
  const tied = s.lanes.some((lane) => lane.length && s.def.goats[lane[0]!]!.unit.some((id) => s.stubborn[id]! > 0));
  for (const id of options) {
    const size = s.def.goats[id]!.unit.length;
    let rank: number;
    if (s.where[id] === Where.Pen) {
      // A resend with no bites only achieves anything if it unties a stubborn goat.
      rank = tied ? 1000 : 3000;
    } else if (size > free) {
      rank = 2000;
    } else {
      rank = size * 10;
      const lane = s.lanes.find((l) => l[0] === id)!;
      // Prefer a lane with something edible among the goats a player can see.
      let distance = 5;
      for (let at = size; at < Math.min(lane.length, size + 2); at++) {
        const next = lane[at]!;
        if (s.revealed[next] && mask & (1 << s.def.goats[next]!.food)) {
          distance = at - size;
          break;
        }
      }
      rank += distance;
    }
    if (rank < bestRank) {
      bestRank = rank;
      best = id;
    }
  }
  return best;
}

/** Greedy bot v1 (§13.4). Returns the goat to send, or -1 to wait. */
export function greedyChoice(s: GameState): number {
  const options = sendable(s);
  if (!options.length) return -1;
  let best = -1;
  let bestScore = 0;
  for (const id of options) {
    const score = scoreSend(s, id);
    if (score > bestScore) {
      bestScore = score;
      best = id;
    }
  }
  if (best >= 0 || s.track.length || s.pending.length) return best;
  return lowestRisk(s, options);
}

export function playGreedy(level: Level): PlayResult {
  const s = createState(level);
  const entries: ReplayEntry[] = [];
  while (s.status === 'playing' && s.tick < TICK_LIMIT) {
    const goat = greedyChoice(s);
    if (goat >= 0) {
      entries.push({ tick: s.tick, action: { type: 'send', goat } });
      sendUnit(s, goat, null);
    }
    advance(s, null);
  }
  return {
    won: s.status === 'won',
    reason: s.status === 'playing' ? 'tickLimit' : s.lossReason,
    ticks: s.tick,
    sends: s.sends,
    wastedSends: s.wastedSends,
    peakPen: s.penPeak,
    replay: { levelId: level.id, ticks: s.tick, entries },
    state: s,
  };
}
