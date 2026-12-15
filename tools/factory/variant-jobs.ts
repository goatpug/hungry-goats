import { codeVersion, contentHash } from './common';
import type { FactoryConfig } from './common';
import { runCached } from './pool';
import type { Picture, Variant } from './types';

/** Scores pictures off the main thread and caches by content hash (§13.6.3). */
export function variantsFor(
  pictures: readonly Picture[],
  config: FactoryConfig,
  label: string,
  reroll = 0,
): Promise<Variant[][]> {
  const version = codeVersion(
    'src/sim', 'src/gen', 'src/bot',
    'tools/factory/recipes.ts', 'tools/factory/score.ts', 'tools/factory/quality.ts',
  );
  return runCached<Variant[]>(
    pictures.map((picture) => ({
      key: `variants-${contentHash(version, picture, config, reroll)}`,
      job: { type: 'variants', picture, config, reroll },
    })),
    label,
  );
}
