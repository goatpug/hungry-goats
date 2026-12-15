/** npm run factory:assemble [-- --release]: writes order.json and the packs (§13.6.6). */
import { existsSync, readdirSync, rmSync } from 'node:fs';
import { path, writeText } from './common';
import { assemble } from './assembly';
import type { Band } from './curve';

const { files, levels, plan, placeholders } = assemble();

for (const warning of placeholders) console.warn(`PLACEHOLDER caption: ${warning}`);
if (placeholders.length && process.argv.includes('--release')) {
  console.error(`${placeholders.length} placeholder captions. A release build needs real ones.`);
  process.exit(1);
}

const packs = path('src/levels/packs');
if (existsSync(packs)) {
  for (const name of readdirSync(packs)) if (!files.has(`src/levels/packs/${name}`)) rmSync(`${packs}/${name}`);
}
for (const [file, text] of files) writeText(path(file), text);
console.log(`Assembled ${levels.length} levels into ${files.size - 1} pack(s).`);

if (plan.unplaced.length) {
  console.warn(`Approved, but the curve had no slot for them yet: ${plan.unplaced.join(', ')}`);
}
const milestones = plan.gaps.filter((gap) => gap.milestone);
if (milestones.length) {
  console.log(`Gaps: milestones ${milestones.map((gap) => gap.slot).join(', ')} need hand-drawn levels.`);
}
const needed = new Map<number, Map<Band, number>>();
for (const { slot, band, milestone } of plan.gaps) {
  if (milestone) continue;
  const cycle = Math.ceil(slot / 10);
  const bands = needed.get(cycle) ?? new Map<Band, number>();
  bands.set(band, (bands.get(band) ?? 0) + 1);
  needed.set(cycle, bands);
}
for (const [cycle, bands] of needed) {
  console.log(`Gap: cycle ${cycle} needs ${[...bands].map(([band, n]) => `${n} ${band}`).join(', ')}`);
}
