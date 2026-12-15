/** npm run factory:trace: every emoji and PNG becomes zero, one or two pictures (§13.6.2). */
import { rmSync } from 'node:fs';
import { codeVersion, contentHash, loadConfig, path, writeJson } from './common';
import { listEmoji, listPngs, sourceSvg } from './emoji';
import { runCached } from './pool';
import type { Picture } from './types';

const config = loadConfig();
const sources = [...listEmoji(), ...listPngs()];
const version = codeVersion('tools/factory/tracing.ts', 'src/sim/foods.ts');
const traced = await runCached<Picture[]>(
  sources.map((source) => ({
    key: `trace-${contentHash(version, source, sourceSvg(source), config.trace)}`,
    job: { type: 'trace', source, config },
  })),
  'trace',
);
rmSync(path('factory/pictures'), { recursive: true, force: true });
const pictures = traced.flat();
for (const picture of pictures) writeJson(path('factory/pictures', `${picture.id}.json`), picture);
console.log(`${sources.length} sources, ${traced.filter((t) => t.length).length} readable, ${pictures.length} pictures`);
