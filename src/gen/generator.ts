import { baseCode, cellUnits, codeToDiet, isEdible } from '../sim/foods';
import { parseGrid } from '../sim/grid';
import { mulberry32, shuffle } from '../sim/rng';
import type { GeneratorConfig, LaneGoat, LevelSource } from '../sim/types';
import { exposure } from './depth';

export const DEFAULT_CAPACITIES = [3, 4, 5, 6, 8, 10, 12, 15];
const MAX_APPETITE = 30;

interface Draft {
  food: number;
  appetite: number;
  score: number;
  key: number;
}

/** §13.3: turns a picture into lanes of goats. Same inputs, same goats. */
export function generateLanes(source: LevelSource, config: GeneratorConfig): LaneGoat[][] {
  const rng = mulberry32(config.seed);
  const board = parseGrid(source.grid, source.legend);
  const { depth, arrival } = exposure(board, source.direction);
  const capacities = config.capacities ?? DEFAULT_CAPACITIES;
  const smallest = Math.min(...capacities);

  // 2. Chunk each food, outside in. A wrapped cell is two units of appetite.
  const byFood = new Map<number, { score: number }[]>();
  board.cells.forEach((value, cell) => {
    if (!isEdible(value)) return;
    const food = baseCode(value);
    const units = byFood.get(food) ?? [];
    // The half-step favours the first side walked, which is the bottom (§4.2).
    const score = depth[cell]! + 0.5 * arrival[cell]!;
    for (let n = 0; n < cellUnits(value); n++) units.push({ score });
    byFood.set(food, units);
  });

  const drafts: Draft[] = [];
  for (const [food, units] of [...byFood].sort((a, b) => a[0] - b[0])) {
    units.sort((a, b) => a.score - b.score);
    const sizes: number[] = [];
    let remaining = units.length;
    while (remaining > 0) {
      const size = capacities[Math.floor(rng() * capacities.length)]!;
      if (size <= remaining) sizes.push(size);
      else if (remaining < smallest && sizes.length && sizes.at(-1)! + remaining <= MAX_APPETITE) {
        sizes[sizes.length - 1]! += remaining;
      } else sizes.push(remaining);
      remaining -= size;
    }
    const mine: Draft[] = [];
    let at = 0;
    for (const size of sizes) {
      const chunk = units.slice(at, at + size);
      mine.push({ food, appetite: size, score: chunk.reduce((sum, u) => sum + u.score, 0) / size, key: 0 });
      at += size;
    }
    let slack = config.slack ?? 0;
    for (const draft of [...mine].reverse()) {
      const extra = Math.min(slack, MAX_APPETITE - draft.appetite);
      draft.appetite += extra;
      slack -= extra;
    }
    drafts.push(...mine);
  }

  // 3. Order. Scores are normalized so noise means the same thing on any size of board.
  const max = Math.max(1e-9, ...drafts.map((d) => d.score));
  const noise = config.noise ?? 0.15;
  for (const draft of drafts) {
    const score = draft.score / max;
    draft.key = score + (1 - 2 * score) * config.inversion + noise * rng();
  }
  drafts.sort((a, b) => a.key - b.key);

  // 4. Deal, with the lane order jittered every round.
  const lanes: LaneGoat[][] = Array.from({ length: config.lanes }, () => []);
  for (let i = 0; i < drafts.length; ) {
    for (const lane of shuffle(lanes, rng)) {
      const draft = drafts[i++];
      if (!draft) break;
      const food = codeToDiet(draft.food);
      lane.push({ food, appetite: draft.appetite, ...(food === 'can' ? { kind: 'junkyard' as const } : {}) });
    }
  }

  addSpecials(lanes, config, rng);
  return lanes;
}

/** 5. Specials. The first of each lands near the front so it is seen early. */
function addSpecials(lanes: LaneGoat[][], config: GeneratorConfig, rng: () => number): void {
  const spots = (): { lane: LaneGoat[]; at: number }[] =>
    shuffle(
      lanes.flatMap((lane) => lane.map((_, at) => ({ lane, at }))),
      rng,
    );
  const plain = (goat: LaneGoat | undefined): boolean => !!goat && !goat.group && !goat.mystery && !goat.stubborn;

  for (const [i, knot] of (config.stubborn ?? []).entries()) {
    // Counters run down on every send, so a goat further back than this would be untied on arrival.
    const deepest = Math.max(0, Math.ceil(knot.sends / lanes.length) - 1) + (i ? 1 : 0);
    const spot = spots().find(({ lane, at }) => at <= deepest && plain(lane[at]));
    if (spot) spot.lane[spot.at]!.stubborn = knot.sends;
  }

  const groups = config.groups;
  for (let i = 0; groups && i < groups.count; i++) {
    const { size } = groups;
    const fits = ({ lane, at }: { lane: LaneGoat[]; at: number }): boolean =>
      at + size <= lane.length && lane.slice(at, at + size).every(plain);
    const all = spots().filter(fits);
    const spot = (i === 0 ? all.find((s) => s.at <= 2) : undefined) ?? all[0];
    if (!spot) break;
    for (let k = 0; k < size; k++) spot.lane[spot.at + k]!.group = `g${i + 1}`;
  }

  for (let i = 0; i < (config.mystery ?? 0); i++) {
    // A box at the front would just pop open before anyone saw it.
    const all = spots().filter(({ lane, at }) => at > 0 && plain(lane[at]));
    const spot = (i === 0 ? all.find((s) => s.at <= 2) : undefined) ?? all[0];
    if (!spot) break;
    spot.lane[spot.at]!.mystery = true;
  }
}
