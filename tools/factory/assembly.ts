import { bakeLevel } from '../../src/gen/bake';
import { levelMechanics } from '../../src/gen/mechanics';
import type { Level } from '../../src/sim/types';
import type { LevelEntry } from '../../src/levels/types';
import { loadHand, path, readJson } from './common';
import { describeLevel, planCurve, slotBand } from './curve';
import type { Curve, Plan, PoolItem } from './curve';
import { variantLevel, verifiedLevel } from './recipes';
import type { Decisions, Picture, Recipe } from './types';

const PACK_SIZE = 50;
/** A hand-drawn spike outside a HARD slot (a milestone, say) still gets the banner. */
const HARD_TARGET = 40;

export interface Assembled {
  /** Path from the repo root → contents. */
  files: Map<string, string>;
  levels: Level[];
  order: LevelEntry[];
  plan: Plan;
  placeholders: string[];
}

export function assemble(
  decisions: Decisions = readJson(path('factory/decisions.json'), { pictures: {}, ratings: [] }),
): Assembled {
  const curve = readJson<Curve>(path('factory/curve.json'));
  const captions = readJson<Record<string, { name: string; caption: string }>>(path('factory/captions.json'), {});

  const pinned = new Map<number, PoolItem>();
  const hand = new Map<string, Level>();
  for (const source of loadHand()) {
    const slot = curve.pins[source.id];
    if (!slot) throw new Error(`${source.id} has no pin in factory/curve.json`);
    if (pinned.has(slot)) throw new Error(`Two levels are pinned to ${slot}`);
    const { level } = bakeLevel(source);
    for (const mechanic of levelMechanics(level)) {
      if (slot < (curve.pins[curve.intros[mechanic]] ?? Infinity)) {
        throw new Error(`${source.id} at ${slot} uses ${mechanic} before its intro`);
      }
    }
    hand.set(level.id, level);
    pinned.set(slot, {
      id: level.id,
      picture: level.id,
      category: 'hand',
      size: Math.max(level.grid.length, level.grid[0]!.length),
      difficulty: source.target,
      ...describeLevel(level),
    });
  }

  const pool: PoolItem[] = [];
  const traced = new Map<string, { picture: Picture; recipe: Recipe; name: string; caption: string; placeholder: boolean }>();
  for (const [key, decision] of Object.entries(decisions.pictures).sort(([a], [b]) => a.localeCompare(b))) {
    if (decision.status !== 'approved' || !decision.approved) continue;
    const { picture, variants } = decision.approved;
    const name = decision.name || captions[key]?.name;
    const caption = decision.caption || captions[key]?.caption;
    for (const { recipe, score, challenge } of variants) {
      const level = variantLevel(picture, recipe);
      pool.push({
        id: level.id,
        picture: key,
        category: picture.source.category,
        size: picture.size,
        difficulty: score.difficulty,
        challenge,
        ...describeLevel(level),
      });
      traced.set(level.id, {
        picture,
        recipe,
        name: name || picture.source.label,
        caption: caption || `The goats ate the ${picture.source.label}.`,
        placeholder: !name || !caption,
      });
    }
  }

  const plan = planCurve(curve, pinned, pool);
  const levels: Level[] = [];
  const order: LevelEntry[] = [];
  const placeholders: string[] = [];
  plan.placed.forEach(({ slot, item }, i) => {
    let level = hand.get(item.id);
    if (!level) {
      const { picture, recipe, name, caption, placeholder } = traced.get(item.id)!;
      level = verifiedLevel(picture, recipe, name, caption);
      if (placeholder) placeholders.push(`${item.id} (${picture.source.label})`);
    }
    levels.push(level);
    order.push({
      id: level.id,
      name: level.name,
      pack: Math.floor(i / PACK_SIZE) + 1,
      ...(slotBand(curve, slot).band === 'hard' || (hand.has(level.id) && item.difficulty >= HARD_TARGET)
        ? { hard: true as const } : {}),
      ...(slot % curve.milestoneEvery === 0 ? { milestone: true as const } : {}),
    });
  });

  const lines = (items: unknown[]): string => `[\n${items.map((item) => JSON.stringify(item)).join(',\n')}\n]\n`;
  const files = new Map([['src/levels/order.json', lines(order)]]);
  for (let at = 0; at < levels.length; at += PACK_SIZE) {
    const number = String(at / PACK_SIZE + 1).padStart(2, '0');
    files.set(`src/levels/packs/pack-${number}.json`, lines(levels.slice(at, at + PACK_SIZE)));
  }
  return { files, levels, order, plan, placeholders };
}
