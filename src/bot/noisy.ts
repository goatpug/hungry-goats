import { mulberry32 } from '../sim/rng';
import { advance, createState, sendUnit } from '../sim/sim';
import type { Level } from '../sim/types';
import { Where } from '../sim/types';
import { scoreSend, sendable } from './candidates';
import { TICK_LIMIT, lowestRisk } from './greedy';

export interface NoisyConfig {
  runs: number;
  /** Softmax temperature. */
  temperature: number;
  /** How much less tempting a send with no bites is than waiting. */
  uselessPenalty: number;
  /** A person decides every few ticks, not fourteen times a second. */
  reactionTicks: number;
}

export interface NoisyStats {
  winRate: number;
  peakPenRatio: number;
  wastedRatio: number;
}

/** §13.6.3: plays like a distractible human, K times. */
export function playNoisy(level: Level, config: NoisyConfig, seed: number): NoisyStats {
  let wins = 0;
  let peak = 0;
  let wasted = 0;
  for (let run = 0; run < config.runs; run++) {
    const rng = mulberry32(seed + run * 7919);
    const s = createState(level);
    while (s.status === 'playing' && s.tick < TICK_LIMIT) {
      const idle = !s.track.length && !s.pending.length;
      if (idle || s.tick % config.reactionTicks === 0) {
        let options = sendable(s);
        const scores = options.map((id) => scoreSend(s, id));
        // Nobody resends a penned goat they can see has nothing to eat.
        const worth = options.map((id, i) => scores[i]! > 0 || s.where[id] !== Where.Pen);
        options = options.filter((_, i) => worth[i]);
        const weighed = scores
          .filter((_, i) => worth[i])
          .map((score) => (score > 0 ? score : score - config.uselessPenalty));
        if (!idle) {
          options.push(-1);
          weighed.push(0);
        }
        let goat = -1;
        if (options.length) {
          const top = Math.max(...weighed);
          const weights = weighed.map((value) => Math.exp((value - top) / config.temperature));
          let pick = rng() * weights.reduce((a, b) => a + b, 0);
          let i = 0;
          while (i < options.length - 1 && (pick -= weights[i]!) > 0) i++;
          goat = options[i]!;
        } else if (idle) {
          goat = lowestRisk(s, sendable(s));
        }
        if (goat >= 0) sendUnit(s, goat, null);
      }
      advance(s, null);
    }
    if (s.status === 'won') wins++;
    peak += Math.min(1, s.penPeak / s.def.penSlots);
    wasted += s.sends ? s.wastedSends / s.sends : 0;
  }
  return { winRate: wins / config.runs, peakPenRatio: peak / config.runs, wastedRatio: wasted / config.runs };
}
