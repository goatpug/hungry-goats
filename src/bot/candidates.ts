import { cloneState } from '../sim/clone';
import { sendBlocker } from '../sim/rules';
import { advance, sendUnit } from '../sim/sim';
import type { GameState } from '../sim/types';
import { Where } from '../sim/types';

/** The front member of every unit that could be sent right now. */
export function sendable(s: GameState): number[] {
  const out: number[] = [];
  if (s.track.length + s.pending.length >= s.def.trackCap) return out;
  for (const lane of s.lanes) if (lane.length && !sendBlocker(s, lane[0]!)) out.push(lane[0]!);
  for (const id of s.pen) {
    if (id < 0) continue;
    const front = s.def.goats[id]!.unit[0]!;
    if (front === id && !sendBlocker(s, id)) out.push(id);
  }
  return out;
}

export const LOSS_PENALTY = 10;
const WIN_BONUS = 100;

/** §13.4: send it on a copy, watch until it's finished, count the bites. */
export function scoreSend(s: GameState, goat: number): number {
  const copy = cloneState(s);
  sendUnit(copy, goat, null);
  while (copy.status === 'playing') {
    const where = copy.where[goat];
    if (where === Where.Pen || where === Where.Gone) break;
    advance(copy, null);
  }
  const bites = copy.sendBites[goat]!;
  if (copy.status === 'won') return bites + WIN_BONUS;
  return copy.status === 'lost' ? bites - LOSS_PENALTY : bites;
}
