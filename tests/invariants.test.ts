import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cloneState } from '../src/sim/clone';
import { baseCode, cellUnits, isEdible } from '../src/sim/foods';
import { mulberry32 } from '../src/sim/rng';
import { firstSolid } from '../src/sim/rules';
import { applyAction, createState, reviveCost, runReplay, stateHash, step } from '../src/sim/sim';
import type { Action, GameState, Level, ReplayEntry } from '../src/sim/types';
import { Where } from '../src/sim/types';
import { path } from '../tools/factory/common';

const levels = JSON.parse(readFileSync(path('src/levels/packs/pack-01.json'), 'utf8')) as Level[];

/** Returns what's wrong with a state, checked the slow and obvious way. */
function broken(s: GameState): string[] {
  const problems: string[] = [];
  const left = new Int32Array(s.left.length);
  for (const cell of s.cells) if (isEdible(cell)) left[baseCode(cell)]! += cellUnits(cell);
  if (left.join() !== s.left.join()) problems.push('food counts drifted');
  if (left.reduce((a, b) => a + b, 0) !== s.unitsLeft) problems.push('unit total drifted');
  s.def.track.stations.forEach((station, i) => {
    if (s.exposed[i] !== firstSolid(s.cells, station.line)) problems.push(`exposed cache wrong at ${i}`);
  });
  if (s.track.length + s.pending.length > s.def.trackCap) problems.push('over track capacity');
  // Nobody's lap ends in the rush, so the front goat comes round behind the back one.
  if (s.rush && (s.lanes.flat().length || s.pen.some((id) => id >= 0))) problems.push('somebody missed the rush');
  for (let i = 1; i < s.track.length && !s.rush; i++) {
    if (s.progress[s.track[i - 1]!]! <= s.progress[s.track[i]!]!) problems.push('track out of order');
  }

  const lists: [number[], Where][] = [
    [s.lanes.flat(), Where.Lane], [s.pending, Where.Pending], [s.track, Where.Track],
    [s.pen.filter((id) => id >= 0), Where.Pen],
  ];
  let placed = 0;
  for (const [ids, where] of lists) {
    placed += ids.length;
    for (const id of ids) if (s.where[id] !== where) problems.push(`goat ${id} is in the wrong list`);
  }
  if (placed !== s.where.filter((where) => where !== Where.Gone).length) problems.push('goat lost or duplicated');

  // Budget invariant, live (§8.3).
  const appetite = new Int32Array(s.left.length);
  for (const goat of s.def.goats) if (s.where[goat.id] !== Where.Gone) appetite[goat.food]! += s.appetite[goat.id]!;
  s.left.forEach((units, food) => {
    if (appetite[food]! < units) problems.push(`food ${food} can't be finished`);
  });
  return problems;
}

describe('random play keeps the state honest', () => {
  it.each(levels.map((level) => [level.id, level] as const))('%s', (_id, level) => {
    for (let seed = 0; seed < 8; seed++) {
      const rng = mulberry32(seed);
      const s = createState(level);
      const entries: ReplayEntry[] = [];
      while (s.tick < 2500 && s.status !== 'won') {
        let action: Action | null = null;
        const roll = rng();
        if (s.status === 'lost') {
          expect(s.rush).toBe(false);
          if (reviveCost(s) <= 0 || roll < 0.3) break;
          action = { type: 'revive' };
        } else if (roll < 0.25) {
          action = { type: 'send', goat: Math.floor(rng() * s.def.goats.length) };
        } else if (roll < 0.256) {
          action = { type: 'bomb', cell: Math.floor(rng() * s.cells.length) };
        } else if (roll < 0.26) {
          action = { type: 'whistle', goat: Math.floor(rng() * s.def.goats.length) };
        }
        if (action) {
          const before = cloneState(s);
          if (applyAction(s, action).ok) entries.push({ tick: s.tick, action });
          else expect(stateHash(s)).toBe(stateHash(before));
        }
        step(s);
        // An overflow stops mid-tick on purpose, so only check settled states.
        if (s.status === 'playing') expect(broken(s)).toEqual([]);
      }
      // §8.4: a rush can't be lost, and it always finishes.
      for (let i = 0; s.rush && s.status === 'playing' && i < 5000; i++) {
        step(s);
        if (s.status === 'playing') expect(broken(s)).toEqual([]);
      }
      if (s.rush) expect(s.status).toBe('won');
      const replayed = runReplay(level, { levelId: level.id, ticks: s.tick, entries });
      expect(stateHash(replayed)).toBe(stateHash(s));
    }
  }, 30000);
});
