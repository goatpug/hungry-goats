import { mulberry32 } from '../sim/rng';
import { advance, createState, sendUnit } from '../sim/sim';
import type { Level } from '../sim/types';
import { scoreSend, sendable } from './candidates';
import { TICK_LIMIT, playGreedy } from './greedy';

const ATTEMPTS = 600;
const TEMPERATURES = [1, 2, 4, 8];

/**
 * Looks for any winning game that keeps the pen at P-2, so three stars is known possible
 * (§11). Greedy is only one player, and it often takes a slot it didn't need to.
 */
export function canThreeStar(level: Level): boolean {
  const limit = level.penSlots - 2;
  const greedy = playGreedy(level);
  if (greedy.won && greedy.peakPen <= limit) return true;

  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const s = createState(level);
    const rng = mulberry32(attempt);
    const temperature = TEMPERATURES[attempt % TEMPERATURES.length]!;
    while (s.status === 'playing' && s.tick < TICK_LIMIT && s.penPeak <= limit) {
      const idle = !s.track.length && !s.pending.length;
      if (idle || s.tick % 3 === 0) {
        const options = sendable(s);
        const weights = options.map((goat) => {
          const score = scoreSend(s, goat);
          return Math.exp((score > 0 ? score : score - 3) / temperature);
        });
        if (!idle) {
          options.push(-1); // waiting
          weights.push(1);
        }
        if (options.length) {
          let pick = rng() * weights.reduce((a, b) => a + b, 0);
          let i = 0;
          while (i < options.length - 1 && (pick -= weights[i]!) > 0) i++;
          if (options[i]! >= 0) sendUnit(s, options[i]!, null);
        }
      }
      advance(s, null);
    }
    if (s.status === 'won' && s.penPeak <= limit) return true;
  }
  return false;
}
