import { playGreedy } from '../../src/bot/greedy';
import { canThreeStar } from '../../src/bot/stars';
import { playTapper } from '../../src/bot/tapper';
import { bakeLevel, toLevel } from '../../src/gen/bake';
import { DEFAULT_CAPACITIES, generateLanes } from '../../src/gen/generator';
import { wantsTwoLanes } from '../../src/gen/lanes';
import { levelMechanics } from '../../src/gen/mechanics';
import type { Mechanic } from '../../src/gen/mechanics';
import { validateLevel } from '../../src/gen/validate';
import { hashString, mulberry32 } from '../../src/sim/rng';
import type { GeneratorConfig, Level, LevelSource } from '../../src/sim/types';
import type { Challenge, FactoryConfig } from './common';
import { attentiveWinRate } from './quality';
import { scoreLevel } from './score';
import type { Picture, Recipe, Variant } from './types';

interface Slot {
  challenge: Challenge;
  mechanics: Mechanic[];
  specials?: Pick<GeneratorConfig, 'groups' | 'mystery' | 'stubborn'>;
}

/**
 * The sweep of §13.6.3. A slot fixes how hard a variant should feel and which mechanics it
 * has, then the search sweeps seed × inversion × bellies × penSlots × trackCap for a roster
 * that gets there. Plain slots matter: they're all that can go before the mechanic intros.
 */
export const SWEEP: Slot[] = [
  { challenge: 'easy', mechanics: [] },
  { challenge: 'medium', mechanics: [] },
  { challenge: 'hard', mechanics: [] },
  { challenge: 'easy', mechanics: ['mystery'], specials: { mystery: 2 } },
  { challenge: 'medium', mechanics: ['buddy'], specials: { groups: { count: 1, size: 2 } } },
  { challenge: 'hard', mechanics: ['buddy'], specials: { groups: { count: 2, size: 2 } } },
  { challenge: 'easy', mechanics: [] },
  { challenge: 'medium', mechanics: [] },
  { challenge: 'hard', mechanics: ['mystery', 'stubborn'], specials: { mystery: 2, stubborn: [{ sends: 3 }] } },
  { challenge: 'easy', mechanics: ['buddy'], specials: { groups: { count: 1, size: 2 } } },
  { challenge: 'hard', mechanics: [] },
  { challenge: 'medium', mechanics: ['locked', 'ccw'] },
];

/** Variant numbers advance by this much per reroll: the sweep, plus one for a breather. */
export const VARIANT_SPAN = SWEEP.length + 1;
/** Breathers get big bellies, so the pen still gets visitors. */
const BREATHER_CAPACITIES = [[15, 20, 25, 30], [10, 12, 15, 20], [8, 10, 12, 15], DEFAULT_CAPACITIES, [4, 5, 6]];
const BREATHER_TRIES = 40;

const CAPACITIES = [
  DEFAULT_CAPACITIES, [3, 4, 5, 6, 8], [4, 5, 6], [6, 8, 10], [8, 10, 12, 15],
  [10, 12, 15, 20], [3, 4, 5, 15, 20], [5, 6, 8, 20, 25],
];
const INVERSIONS = [0.2, 0.4, 0.6, 0.7, 0.8, 0.9, 1];
const NOISES = [0, 0.08, 0.15, 0.3];
const LOOP_LIMITS = [4, 5, 5];
const ROUGH_RUNS = 20;
const RUNS = 100;
/** How far outside its range a short look may land and still earn a long one. */
const ROUGH_MARGIN = 0.08;
/** Four lines only for rosters long enough to keep them all deep. */
const FOUR_LANES_FROM = 30;

export function variantSource(picture: Picture, recipe: Recipe, name = '', flavor = ''): LevelSource {
  const { v, ...settings } = recipe;
  return { id: `${picture.id}-v${v}`, name, flavor, grid: picture.grid, legend: picture.legend, ...settings };
}

/** Rosters are a pure function of the recipe, so decisions only need to store recipes. */
export function variantLevel(picture: Picture, recipe: Recipe, name = '', flavor = ''): Level {
  const source = variantSource(picture, recipe, name, flavor);
  return toLevel(source, generateLanes(source, recipe.generator));
}

export function verifiedLevel(picture: Picture, recipe: Recipe, name: string, flavor: string): Level {
  return bakeLevel(variantSource(picture, recipe, name, flavor), 1).level;
}

/**
 * Finds a roster for one slot that can be lost, can be won by someone paying attention,
 * uses the pen, can get three stars and has lanes to suit its depth. Null if none turns up:
 * no variant is better than a dishonest one.
 */
export function makeVariant(picture: Picture, index: number, reroll: number, config: FactoryConfig): Variant | null {
  const slot = SWEEP[index]!;
  const { challenge, specials } = slot;
  const [least, most] = config.challenges[challenge].tapperWins;
  const v = index + 1 + reroll * VARIANT_SPAN;
  const rng = mulberry32(hashString(`${picture.id}:${v}`));
  const pick = <T>(items: readonly T[]): T => items[Math.floor(rng() * items.length)]!;
  const locked = slot.mechanics.includes('locked');
  const required = [...slot.mechanics].sort().join();

  for (let attempt = 0; attempt < config.searchTries; attempt++) {
    // Five slots get first go. Four is for levels that are too easy with five.
    const penSlots = locked ? 6 : attempt < config.searchTries / 2 ? 5 : 4;
    const recipe: Recipe = {
      v,
      penSlots,
      lockedPenSlots: locked ? 2 : 0,
      trackCap: pick(LOOP_LIMITS),
      direction: slot.mechanics.includes('ccw') ? 'ccw' : 'cw',
      generator: {
        seed: Math.floor(rng() * 2 ** 31),
        lanes: 3,
        inversion: pick(INVERSIONS),
        noise: pick(NOISES),
        capacities: pick(CAPACITIES),
        ...specials,
      },
    };
    let level = variantLevel(picture, recipe);
    if (level.lanes.flat().length < penSlots + 2) continue; // couldn't overflow if it tried
    level = dealToSuit(picture, recipe, level);
    if (levelMechanics(level).sort().join() !== required) continue;
    if (validateLevel(level).length) continue;

    const rough = playTapper(level, ROUGH_RUNS).winRate;
    if (rough < least - ROUGH_MARGIN || rough > most + ROUGH_MARGIN) continue;
    const tapper = playTapper(level, RUNS);
    if (tapper.winRate < least || tapper.winRate > most || tapper.toPen < config.minToPen) continue;
    if (!playGreedy(level).won) continue;
    const attentive = attentiveWinRate(level, config);
    if (attentive < config.challenges[challenge].attentiveWins || !canThreeStar(level)) continue;
    const score = scoreLevel(level, config);
    if (!score) continue;
    return {
      recipe,
      challenge,
      score,
      pressure: { tapperWins: tapper.winRate, toPen: tapper.toPen, attentiveWins: attentive },
    };
  }
  return null;
}

/** The roster doesn't depend on the lane count, so count it and then deal it to suit. */
function dealToSuit(picture: Picture, recipe: Recipe, level: Level): Level {
  const goats = level.lanes.flat().length;
  const lanes = wantsTwoLanes(goats) ? 2 : goats >= FOUR_LANES_FROM ? 4 : 3;
  if (lanes === recipe.generator.lanes) return level;
  recipe.generator.lanes = lanes;
  return variantLevel(picture, recipe);
}

/**
 * For a picture with nothing losable in it. With one or two foods, some goat can always
 * eat whatever is outermost, so no roster blocks anybody. Those make honest breathers.
 */
function makeBreather(picture: Picture, reroll: number, config: FactoryConfig): Variant | null {
  const v = VARIANT_SPAN * (reroll + 1);
  const rng = mulberry32(hashString(`${picture.id}:${v}`));
  const pick = <T>(items: readonly T[]): T => items[Math.floor(rng() * items.length)]!;
  let best: Variant | null = null;
  for (let attempt = 0; attempt < BREATHER_TRIES; attempt++) {
    const recipe: Recipe = {
      v,
      penSlots: 4,
      lockedPenSlots: 0,
      trackCap: 4,
      direction: 'cw',
      generator: {
        seed: Math.floor(rng() * 2 ** 31),
        lanes: 3,
        inversion: pick(INVERSIONS),
        noise: pick(NOISES),
        capacities: pick(BREATHER_CAPACITIES),
      },
    };
    const level = dealToSuit(picture, recipe, variantLevel(picture, recipe));
    if (validateLevel(level).length) continue;
    const tapper = playTapper(level, ROUGH_RUNS);
    if (best && tapper.toPen <= best.pressure.toPen) continue;
    if (!playGreedy(level).won) continue;
    const attentive = attentiveWinRate(level, config);
    if (attentive < config.challenges.easy.attentiveWins || !canThreeStar(level)) continue;
    const score = scoreLevel(level, config);
    if (!score) continue;
    best = {
      recipe,
      challenge: 'breather',
      score,
      pressure: { tapperWins: playTapper(level, RUNS).winRate, toPen: tapper.toPen, attentiveWins: attentive },
    };
    if (tapper.toPen >= config.minToPen) break;
  }
  return best;
}

export function makeVariants(picture: Picture, config: FactoryConfig, reroll = 0): Variant[] {
  const found = SWEEP.slice(0, config.variantsPerPicture)
    .map((_, index) => makeVariant(picture, index, reroll, config))
    .filter((v): v is Variant => !!v);
  if (found.length) return found;
  const breather = makeBreather(picture, reroll, config);
  return breather ? [breather] : [];
}
