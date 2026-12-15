import type { FoodId } from '../src/sim/foods';
import { applyAction, createState, step } from '../src/sim/sim';
import { Where } from '../src/sim/types';
import type { GameState, LaneGoat, Level, SimEvent, Side } from '../src/sim/types';

export const LEGEND: Record<string, FoodId> = { R: 'red', Y: 'yellow', G: 'green', B: 'blue' };

export function level(grid: string[], lanes: LaneGoat[][], extra: Partial<Level> = {}): Level {
  return { id: 'test', name: 'Test', flavor: '', grid, legend: LEGEND, penSlots: 5, trackCap: 5, lanes, ...extra };
}

export const red = (appetite: number, extra: Partial<LaneGoat> = {}): LaneGoat => ({ food: 'red', appetite, ...extra });
export const yellow = (appetite: number, extra: Partial<LaneGoat> = {}): LaneGoat => ({ food: 'yellow', appetite, ...extra });
export const blue = (appetite: number, extra: Partial<LaneGoat> = {}): LaneGoat => ({ food: 'blue', appetite, ...extra });
export const junk = (appetite: number): LaneGoat => ({ food: 'can', appetite, kind: 'junkyard' });

export function start(grid: string[], lanes: LaneGoat[][], extra: Partial<Level> = {}): GameState {
  return createState(level(grid, lanes, extra));
}

export function send(s: GameState, goat: number): SimEvent[] {
  const result = applyAction(s, { type: 'send', goat });
  if (!result.ok) throw new Error(`send(${goat}) rejected: ${result.reason}`);
  return result.events;
}

export function ticks(s: GameState, n: number): SimEvent[] {
  const out: SimEvent[] = [];
  for (let i = 0; i < n; i++) out.push(...step(s));
  return out;
}

export function stationIndex(s: GameState, side: Side, index: number): number {
  return s.def.track.stations.findIndex((st) => st.side === side && st.index === index);
}

/** Steps until the goat has arrived at the station. */
export function walkTo(s: GameState, goat: number, side: Side, index: number): SimEvent[] {
  const target = stationIndex(s, side, index);
  const out: SimEvent[] = [];
  while (s.progress[goat]! < target) {
    const events = step(s);
    out.push(...events);
    if (s.status !== 'playing' || out.length > 5000 || s.where[goat]! > Where.Track) break;
  }
  return out;
}

export const bites = (events: SimEvent[], goat?: number) =>
  events.flatMap((e) => (e.type === 'Bite' && (goat === undefined || e.goatId === goat) ? [e] : []));
