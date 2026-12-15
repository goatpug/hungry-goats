/**
 * Searches roster settings for each hand-drawn level until it puts the pen under the
 * pressure its `pressure` block asks for, then writes them back. It never touches the
 * rules of a level (loop limit, pen size, lanes), but a roster has to suit its lane count
 * (src/gen/lanes.ts). Usage: npm run levels:tune [-- id ...]
 */
import { readFileSync } from 'node:fs';
import { playGreedy } from '../src/bot/greedy';
import { canThreeStar } from '../src/bot/stars';
import { playNoisy } from '../src/bot/noisy';
import { playTapper } from '../src/bot/tapper';
import { toLevel } from '../src/gen/bake';
import { generateLanes } from '../src/gen/generator';
import { wantsTwoLanes } from '../src/gen/lanes';
import { levelMechanics } from '../src/gen/mechanics';
import { validateLevel } from '../src/gen/validate';
import { hashString, mulberry32 } from '../src/sim/rng';
import { loadConfig, loadHand, writeText } from './factory/common';

// Big bellies are what send a goat to the pen. Small ones mean enough goats to overflow it.
const CAPACITIES = [
  [3, 4, 5, 6, 8, 10, 12, 15], [3, 4, 5, 6, 8], [4, 5, 6], [6, 8, 10], [8, 10, 12, 15],
  [10, 12, 15, 20], [15, 20, 25, 30], [3, 4, 5, 15, 20], [5, 6, 8, 20, 25], [3, 4, 20, 25, 30],
];
const INVERSIONS = [0.2, 0.4, 0.6, 0.7, 0.8, 0.9, 1];
const NOISES = [0, 0.08, 0.15, 0.3];
const TRIES = 2500;
const ROUGH_RUNS = 30;
const RUNS = 150;

const config = loadConfig();
const wanted = process.argv.slice(2);

for (const source of loadHand()) {
  const { generator, pressure } = source;
  if (!generator || !pressure || (wanted.length && !wanted.includes(source.id))) continue;
  const rng = mulberry32(hashString(source.id));
  const pick = <T>(items: readonly T[]): T => items[Math.floor(rng() * items.length)]!;
  const required = JSON.stringify(levelMechanics(toLevel(source, generateLanes(source, generator))));
  const attentiveFloor = pressure.tapperWins < 0.5 ? 0.75 : 0.95;
  const errorOf = (stats: { winRate: number; toPen: number }): number =>
    // Being losable at all matters more than how busy the pen looks.
    200 * Math.abs(stats.winRate - pressure.tapperWins) + 100 * Math.abs(stats.toPen - pressure.toPen);

  let best: { error: number; seed: number; inversion: number; noise: number; capacities: number[]; report: string } | null = null;
  for (let i = 0; i < TRIES; i++) {
    const seed = 1 + Math.floor(rng() * 99999);
    const inversion = pick(INVERSIONS);
    const noise = pick(NOISES);
    const capacities = pick(CAPACITIES);
    const level = toLevel(source, generateLanes(source, { ...generator, seed, inversion, noise, capacities }));
    if (validateLevel(level).length || JSON.stringify(levelMechanics(level)) !== required) continue;
    // With no more goats than pen slots, overflowing is arithmetically impossible.
    const goats = level.lanes.flat().length;
    if (goats < level.penSlots + 2) continue;
    if (wantsTwoLanes(goats) !== (level.lanes.length === 2)) continue; // queue depth decides the lanes
    if (!playGreedy(level).won) continue;
    if (best && errorOf(playTapper(level, ROUGH_RUNS)) > best.error + 16) continue;
    const tapper = playTapper(level, RUNS);
    const error = errorOf(tapper);
    if (best && error >= best.error) continue;
    const careful = playNoisy(level, config.attentiveBot, seed).winRate;
    if (careful < attentiveFloor || !canThreeStar(level)) continue;
    best = {
      error,
      seed,
      inversion,
      noise,
      capacities,
      report:
        `to pen ${Math.round(tapper.toPen * 100)}% (want ${Math.round(pressure.toPen * 100)}), ` +
        `tapper wins ${Math.round(tapper.winRate * 100)}% (want ${Math.round(pressure.tapperWins * 100)}), ` +
        `attentive wins ${Math.round(careful * 100)}%`,
    };
    if (error < 2) break;
  }
  if (!best) {
    console.error(`${source.id}: nothing fair and winnable`);
    process.exitCode = 1;
    continue;
  }
  // Edit the text in place so the hand-drawn grid keeps its layout.
  const text = readFileSync(source.file, 'utf8')
    .replace(/"seed": \d+/, `"seed": ${best.seed}`)
    .replace(/"inversion": [\d.]+/, `"inversion": ${best.inversion}`)
    .replace(/"noise": [\d.]+/, `"noise": ${best.noise}`)
    .replace(/"capacities": \[[^\]]*\]/, `"capacities": [${best.capacities.join(', ')}]`);
  writeText(source.file, text);
  console.log(`${source.id.padEnd(28)} ${best.report}`);
}
