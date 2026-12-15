/**
 * npm run factory:variants           score the curated review batches
 * npm run factory:variants -- --all  score every traced picture and every hand-drawn one
 */
import { existsSync, readdirSync } from 'node:fs';
import { loadConfig, loadHand, path, readJson, writeText } from './common';
import { listEmoji, listPngs } from './emoji';
import { traceAt, traceBest } from './tracing';
import type { Candidate, Picture } from './types';
import { variantsFor } from './variant-jobs';

const config = loadConfig();

function batchPictures(): Map<string, Picture[]> {
  const sources = new Map([...listEmoji(), ...listPngs()].map((source) => [source.key, source]));
  const batches = new Map<string, Picture[]>();
  for (const file of readdirSync(path('factory')).filter((name) => /^batch-\d+\.json$/.test(name)).sort()) {
    const pictures: Picture[] = [];
    for (const { key, size } of readJson<{ key: string; size?: number }[]>(path('factory', file))) {
      const source = sources.get(key);
      if (!source) throw new Error(`${file}: "${key}" isn't a traceable source`);
      // A pinned size is a human's choice, so it skips the readability threshold.
      const picture = size ? traceAt(source, size, config.trace) : traceBest(source, config.trace)[0];
      if (picture) pictures.push(picture);
      else console.warn(`${file}: ${key} (${source.label}) didn't trace`);
    }
    batches.set(file, pictures);
  }
  return batches;
}

/** §13.6.3 includes hand-drawn pictures. These variants inform tuning and never ship by themselves. */
function everyPicture(): Picture[] {
  const dir = path('factory/pictures');
  if (!existsSync(dir)) throw new Error('Run factory:trace first');
  const traced = readdirSync(dir).map((name) => readJson<Picture>(path('factory/pictures', name)));
  const hand = loadHand().map(
    ({ id, name, grid, legend }): Picture => ({
      id,
      source: { key: id, kind: 'png', label: name, category: 'hand' },
      size: Math.max(grid.length, grid[0]!.length),
      grid,
      legend,
      metrics: { coverage: 1, fidelity: 0, speckle: 0, foods: Object.keys(legend).length, readability: 1 },
    }),
  );
  return [...hand, ...traced];
}

const batches = process.argv.includes('--all')
  ? new Map([['all.json', everyPicture()]])
  : batchPictures();
for (const [file, pictures] of batches) {
  const results = await variantsFor(pictures, config, file);
  const candidates: Candidate[] = [];
  pictures.forEach((picture, i) => {
    if (results[i]!.length) candidates.push({ picture, variants: results[i]! });
    else console.warn(`  ${picture.id}: no variant is fair and winnable, dropped`);
  });
  // A line per picture keeps the committed batch diffable. The full sweep stays in the ignored cache.
  const out = file === 'all.json' ? 'factory/cache/all-candidates.json' : `factory/candidates/${file}`;
  writeText(path(out), `[\n${candidates.map((c) => JSON.stringify(c)).join(',\n')}\n]\n`);
  console.log(`${out}: ${candidates.length} pictures, ${candidates.reduce((n, c) => n + c.variants.length, 0)} variants`);
}
