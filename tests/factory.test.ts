import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { playGreedy } from '../src/bot/greedy';
import { FOODS } from '../src/sim/foods';
import { levelMechanics } from '../src/gen/mechanics';
import { canThreeStar } from '../src/bot/stars';
import { playTapper } from '../src/bot/tapper';
import { wantsTwoLanes } from '../src/gen/lanes';
import { variantLevel } from '../tools/factory/recipes';
import { assemble } from '../tools/factory/assembly';
import { path } from '../tools/factory/common';
import { dominantFood } from '../tools/factory/curve';
import type { Curve } from '../tools/factory/curve';
import { listEmoji } from '../tools/factory/emoji';
import { fitWeights } from '../tools/factory/fit';
import { allowed } from '../tools/factory/review-server';
import { linearToOklab, quantize } from '../tools/factory/tracing';
import type { Candidate, Decisions } from '../tools/factory/types';

const json = <T>(file: string): T => JSON.parse(readFileSync(path(file), 'utf8')) as T;
const candidates = json<Candidate[]>('factory/candidates/batch-01.json');

describe('assembly, rehearsed with every candidate approved (in memory only)', () => {
  const pictures: Decisions['pictures'] = {};
  for (const approved of candidates) pictures[approved.picture.source.key] = { status: 'approved', approved };
  const { plan, levels, placeholders } = assemble({ pictures, ratings: [] });
  const curve = json<Curve>('factory/curve.json');

  it('uses nearly all of the batch, and says what it left out', () => {
    expect(levels.length).toBeGreaterThanOrEqual(24 + 85);
    expect(levels.length - 24 + plan.unplaced.length).toBe(candidates.length);
  });

  it('only puts breathers in breather slots', () => {
    for (const { slot, item } of plan.placed) {
      if (item.challenge === 'breather') expect(curve.cycle[(slot - 1) % curve.cycle.length], item.id).toBe('breather');
    }
  });

  it('has a real caption for every one', () => expect(placeholders).toEqual([]));

  it('never runs breathers close together', () => {
    const breathers = plan.placed.flatMap(({ item }, i) => (item.challenge === 'breather' ? [i] : []));
    for (let i = 1; i < breathers.length; i++) expect(breathers[i]! - breathers[i - 1]!).toBeGreaterThan(4);
  });

  it('keeps milestones hand-drawn', () => {
    for (const { slot, item } of plan.placed) if (slot % curve.milestoneEvery === 0) expect(item.category).toBe('hand');
  });

  it('uses each picture once', () => {
    const used = plan.placed.map(({ item }) => item.picture);
    expect(new Set(used).size).toBe(used.length);
  });

  it('never runs three traced levels of one category together', () => {
    const categories = plan.placed.map(({ item }) => item.category);
    categories.forEach((category, i) => {
      if (category !== 'hand') expect(category === categories[i - 1] && category === categories[i - 2]).toBe(false);
    });
  });

  it('never puts the same dominant food back to back beside a traced level', () => {
    for (let i = 1; i < levels.length; i++) {
      if (levels[i]!.id.startsWith('h-') && levels[i - 1]!.id.startsWith('h-')) continue;
      expect(dominantFood(levels[i]!), levels[i]!.id).not.toBe(dominantFood(levels[i - 1]!));
    }
  });

  it('shows no mechanic before its intro', () => {
    levels.forEach((level, i) => {
      for (const mechanic of levelMechanics(level)) {
        expect(levels.slice(0, i + 1).map((l) => l.id), level.id).toContain(curve.intros[mechanic]);
      }
    });
  });

  it('is winnable from end to end', () => {
    for (const level of levels) expect(playGreedy(level).won, level.id).toBe(true);
  }, 60000);
});

describe('the review batch', () => {
  it('is 100 pictures', () => expect(candidates).toHaveLength(100));

  const variants = candidates.flatMap(({ picture, variants: found }) =>
    found.map((variant) => ({ variant, level: variantLevel(picture, variant.recipe) })),
  );

  it('can lose every variant that is not labeled a breather', () => {
    for (const { variant, level } of variants) {
      if (variant.challenge === 'breather') continue;
      expect(variant.pressure.tapperWins, level.id).toBeLessThan(1);
      // Replayed, so the stored number can't drift from the level.
      expect(playTapper(level, 100).winRate, level.id).toBe(variant.pressure.tapperWins);
    }
  }, 300000);

  it('deals every variant into lanes to suit its depth, with 4 or more pen slots', () => {
    for (const { level } of variants) {
      expect(level.lanes.length === 2, level.id).toBe(wantsTwoLanes(level.lanes.flat().length));
      expect(level.penSlots, level.id).toBeGreaterThanOrEqual(4);
    }
  });

  it('can three-star every variant', () => {
    for (const { level } of variants) expect(canThreeStar(level), level.id).toBe(true);
  }, 300000);
});

describe('emoji selection', () => {
  it('leaves out flags and religion, and leaves Sharon her two', () => {
    const keys = new Set(listEmoji().map((source) => source.key));
    for (const gone of ['1f1fa-1f1f8', '1f54c', '26ea', '1f3f4', '1f468']) expect(keys.has(gone), gone).toBe(false);
    for (const kept of ['1f354', '1f346', '1f595']) expect(keys.has(kept), kept).toBe(true);
  });
});

describe('tracing', () => {
  const linear = (hex: number): [number, number, number] => {
    const channel = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    return [channel((hex >> 16) / 255), channel(((hex >> 8) & 255) / 255), channel((hex & 255) / 255)];
  };
  const sample = (hex: number) => ({ coverage: 1, color: linearToOklab(linear(hex)) });
  const index = (id: string) => FOODS.findIndex((food) => food.id === id);

  it('maps each tint to itself', () => {
    const samples = FOODS.flatMap(({ tint }) => Array.from({ length: 3 }, () => sample(parseInt(tint.slice(1), 16))));
    expect([...quantize(samples, 6, 12, 0.05).cells]).toEqual(FOODS.flatMap((_, i) => [i, i, i]));
  });

  it('keeps a high-contrast eye and smooths a near-miss speck', () => {
    const face = Array.from({ length: 25 }, () => sample(0xffd60a));
    face[12] = sample(0x101010);
    expect(quantize(face, 5, 12, 0.05).cells[12]).toBe(index('black'));
    const red = linearToOklab(linear(0xe5484d));
    const orange = linearToOklab(linear(0xf76b15));
    const nearMiss = [0, 1, 2].map((k) => red[k]! * 0.45 + orange[k]! * 0.55) as [number, number, number];
    const patch = Array.from({ length: 25 }, () => sample(0xe5484d));
    patch[12] = { coverage: 1, color: nearMiss };
    expect(quantize(patch, 5, 12, 0.05).cells[12]).toBe(index('red'));
  });
});

describe('calibration', () => {
  it('finds the stat that predicts felt difficulty', () => {
    const ratings = Array.from({ length: 20 }, (_, i) => ({
      levelId: `${i}`, felt: 1 + (i % 5), winRate: 1 - (i % 5) / 5, peakPenRatio: 0.5, wastedRatio: ((i * 7) % 3) / 3,
    }));
    expect(fitWeights(ratings).wastedRatio).toBe(0);
  });
});

describe('review endpoints', () => {
  const host = 'localhost:5173';
  const type = { 'content-type': 'application/json' };
  it('take same-origin JSON from this machine', () => {
    expect(allowed('POST', { host, origin: `http://${host}`, ...type })).toBe(true);
  });
  it('refuse other origins, other hosts and form posts', () => {
    expect(allowed('POST', { host, origin: 'https://evil.example', ...type })).toBe(false);
    expect(allowed('POST', { host: 'evil.example', ...type })).toBe(false);
    expect(allowed('POST', { host, 'content-type': 'text/plain' })).toBe(false);
  });
});
