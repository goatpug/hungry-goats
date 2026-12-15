import { levelMechanics } from '../../src/gen/mechanics';
import type { Mechanic } from '../../src/gen/mechanics';
import type { FoodId } from '../../src/sim/foods';
import type { Level } from '../../src/sim/types';
import type { VariantKind } from './common';

export type Band = 'breather' | 'easy' | 'medium' | 'hard';

export interface Curve {
  total: number;
  cycle: Band[];
  bands: Record<Band, [number, number]>;
  risePerCycle: number;
  milestoneEvery: number;
  introWindow: number;
  /** Hand-drawn level id → its position. */
  pins: Record<string, number>;
  intros: Record<Mechanic, string>;
}

/** Something that could fill a slot: a hand-drawn level, or one variant of an approved picture. */
export interface PoolItem {
  id: string;
  picture: string;
  category: string;
  size: number;
  difficulty: number;
  dominant: FoodId;
  mechanics: Mechanic[];
  /** Absent on hand-drawn levels, which are pinned. */
  challenge?: VariantKind;
}

export interface Placed {
  slot: number;
  item: PoolItem;
}

export interface Plan {
  placed: Placed[];
  /** Approved pictures the curve had no slot for. */
  unplaced: string[];
  gaps: { slot: number; band: Band; milestone: boolean }[];
}

export function dominantFood(level: Pick<Level, 'grid' | 'legend'>): FoodId {
  const cells = level.grid.join('').toUpperCase();
  const count = ([char]: [string, FoodId]): number => cells.split(char).length - 1;
  return Object.entries(level.legend).reduce((a, b) => (count(b) > count(a) ? b : a))[1];
}

export const describeLevel = (level: Level): Pick<PoolItem, 'dominant' | 'mechanics'> => ({
  dominant: dominantFood(level),
  mechanics: levelMechanics(level),
});

export function slotBand(curve: Curve, slot: number): { band: Band; min: number; max: number } {
  const band = curve.cycle[(slot - 1) % curve.cycle.length]!;
  const rise = Math.floor((slot - 1) / curve.cycle.length) * curve.risePerCycle;
  const [min, max] = curve.bands[band];
  return { band, min: band === 'breather' ? min : min + rise, max: max + rise };
}

/**
 * What's losable decides the band, and the score orders levels within it. The score alone
 * can't do both: levels nobody can lose score anywhere from 1 to 15, right across "easy".
 */
function suitsBand(challenge: VariantKind | undefined, band: Band): boolean {
  return band === 'breather' ? challenge === 'breather' || challenge === 'easy' : challenge === band;
}

const SEARCH_LIMIT = 20000;
/**
 * Levels that have to sit between two breathers. Gaps close up in the game, so without
 * this a thin pool ends in a run of levels nobody can lose.
 */
const BREATHER_SPACING = 4;
const REPEAT_GAP = 100;
const REPEAT_SIZE_DELTA = 4;

/** §13.6.6: greedy fill with backtracking. Pinned levels never move. */
export function planCurve(curve: Curve, pinned: ReadonlyMap<number, PoolItem>, pool: readonly PoolItem[]): Plan {
  const introAt = (mechanic: Mechanic): number => curve.pins[curve.intros[mechanic]] ?? Infinity;
  const pictures = new Set(pool.map((item) => item.picture)).size;

  function choices(slot: number, placed: readonly Placed[]): PoolItem[] {
    if (slot % curve.milestoneEvery === 0) return []; // milestones are always hand-drawn
    const { band, min, max } = slotBand(curve, slot);
    const last = placed.at(-1)?.item;
    const twoBack = placed.at(-2)?.item;
    const fits = pool.filter((item) => {
      if (!suitsBand(item.challenge, band)) return false;
      for (const mechanic of item.mechanics) {
        const intro = introAt(mechanic);
        if (slot <= intro) return false;
        if (slot <= intro + curve.introWindow && item.challenge !== 'easy') return false;
      }
      if (last?.dominant === item.dominant) return false;
      if (item.challenge === 'breather' && placed.slice(-BREATHER_SPACING).some((p) => p.item.challenge === 'breather')) {
        return false;
      }
      if (last?.category === item.category && twoBack?.category === item.category) return false;
      return placed.every(
        (p) =>
          p.item.picture !== item.picture ||
          (slot - p.slot >= REPEAT_GAP && Math.abs(p.item.size - item.size) >= REPEAT_SIZE_DELTA),
      );
    });
    const preferredSize = 12 + slot / 15;
    const cost = (item: PoolItem): number =>
      band === 'hard'
        ? -item.difficulty
        : Math.abs(item.difficulty - (min + max) / 2) +
          Math.max(0, item.size - preferredSize) +
          // True breathers fit nowhere else, so they get first claim on those slots.
          (band === 'breather' && item.challenge !== 'breather' ? 1000 : 0);
    fits.sort((a, b) => cost(a) - cost(b) || a.id.localeCompare(b.id));
    // One variant per picture is plenty of branching.
    const seen = new Set<string>();
    return fits.filter((item) => !seen.has(item.picture) && !!seen.add(item.picture));
  }

  let nodes = 0;
  let best: Placed[] | null = null;
  const placed: Placed[] = [];

  function fill(slot: number, traced: number): boolean {
    if (++nodes > SEARCH_LIMIT) return true;
    if (slot > curve.total) {
      if (!best || placed.length > best.length) best = placed.slice();
      return traced >= pictures; // can't do better than using every picture
    }
    const pin = pinned.get(slot);
    if (pin) {
      const last = placed.at(-1);
      // Two pins in a row are somebody's decision. A traced level before a pin has to behave.
      if (last && !pinned.has(last.slot) && last.item.dominant === pin.dominant) return false;
      placed.push({ slot, item: pin });
      const done = fill(slot + 1, traced);
      placed.pop();
      return done;
    }
    for (const item of choices(slot, placed)) {
      placed.push({ slot, item });
      const done = fill(slot + 1, traced + 1);
      placed.pop();
      if (done) return true;
    }
    return fill(slot + 1, traced); // leave a gap
  }
  fill(1, 0);

  const result: Placed[] = best ?? [...pinned].sort(([a], [b]) => a - b).map(([slot, item]) => ({ slot, item }));
  const filled = new Set(result.map((p) => p.slot));
  const gaps: Plan['gaps'] = [];
  for (let slot = 1; slot <= curve.total; slot++) {
    if (filled.has(slot)) continue;
    gaps.push({ slot, band: slotBand(curve, slot).band, milestone: slot % curve.milestoneEvery === 0 });
  }
  const used = new Set(result.map(({ item }) => item.picture));
  const unplaced = [...new Set(pool.map((item) => item.picture))].filter((picture) => !used.has(picture));
  return { placed: result, gaps, unplaced };
}
