import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { playGreedy } from '../src/bot/greedy';
import { playTapper } from '../src/bot/tapper';
import { wantsTwoLanes } from '../src/gen/lanes';
import { levelMechanics } from '../src/gen/mechanics';
import { validateLevel } from '../src/gen/validate';
import { runReplay, stateHash } from '../src/sim/sim';
import type { Level } from '../src/sim/types';
import type { LevelEntry } from '../src/levels/types';
import { assemble } from '../tools/factory/assembly';
import { path } from '../tools/factory/common';

const order = JSON.parse(readFileSync(path('src/levels/order.json'), 'utf8')) as LevelEntry[];
const packs = new Map<number, Level[]>();
for (const { pack } of order) {
  if (packs.has(pack)) continue;
  const file = path(`src/levels/packs/pack-${String(pack).padStart(2, '0')}.json`);
  packs.set(pack, JSON.parse(readFileSync(file, 'utf8')) as Level[]);
}
const levels = order.map(({ id, pack }) => packs.get(pack)!.find((level) => level.id === id)!);

describe('§16.19 every shipped level', () => {
  it.each(levels.map((level) => [level.id, level] as const))('%s is valid and bot-winnable', (_id, level) => {
    expect(validateLevel(level)).toEqual([]);
    const result = playGreedy(level);
    expect(result.won).toBe(true);
    expect(stateHash(runReplay(level, result.replay))).toBe(stateHash(result.state));
  });

  it('matches what the factory would bake right now', () => {
    for (const [file, text] of assemble().files) expect(readFileSync(path(file), 'utf8'), file).toBe(text);
  }, 30000);

  const handDrawn = levels.slice(1).filter((level) => level.id.startsWith('h-'));
  it.each(handDrawn.map((level) => [level.id, level] as const))('%s puts the pen to use', (_id, level) => {
    expect(playTapper(level, 80).toPen).toBeGreaterThanOrEqual(0.2);
  });

  it.each(order.filter((entry) => entry.hard).map((entry) => [entry.id] as const))('%s earns its Hard Level banner', (id) => {
    expect(playTapper(levels.find((level) => level.id === id)!, 120).winRate).toBeLessThan(0.8);
  });

  it('can be lost by the pen-pressure intro (§13.5, level 4)', () => {
    expect(playTapper(levels[3]!, 120).winRate).toBeLessThan(0.9);
  });

  // The first level's lanes are hand-authored in §13.1, so it's exempt.
  it.each(levels.slice(1).map((level) => [level.id, level] as const))('%s has lanes to suit its depth', (_id, level) => {
    expect(level.lanes.length === 2).toBe(wantsTwoLanes(level.lanes.flat().length));
  });

  it('has unique ids', () => {
    expect(new Set(order.map((entry) => entry.id)).size).toBe(order.length);
  });

  it('opens with the six tutorial levels', () => {
    expect(order.slice(0, 6).map((entry) => entry.id)).toEqual([
      'h-heart', 'h-strawberry', 'h-traffic-light', 'h-sunny-side-up', 'h-watermelon', 'h-rainbow',
    ]);
  });

  it('introduces each mechanic on its own intro level', () => {
    const first = new Map<string, string>();
    for (const level of levels) for (const m of levelMechanics(level)) if (!first.has(m)) first.set(m, level.id);
    expect(Object.fromEntries(first)).toEqual({
      buddy: 'h-mushroom',
      mystery: 'h-sushi-roll',
      wrapped: 'h-ice-cream-cone',
      cans: 'h-picnic-blanket',
      rocks: 'h-bento-box',
      stubborn: 'h-lighthouse-of-cheese',
      locked: 'h-fruit-basket',
      ccw: 'h-spaghetti',
    });
  });
});
