/** npm run levels:check: validate, bot-play and grade every shipped level (§13.4). */
import { existsSync, readFileSync } from 'node:fs';
import { playTapper } from '../src/bot/tapper';
import { validateLevel } from '../src/gen/validate';
import { assemble } from './factory/assembly';
import { loadConfig, loadHand, path } from './factory/common';
import { scoreLevel } from './factory/score';

/** A "Hard Level!" banner has to be true. */
const HARD_MOST_TAPPER_WINS = 0.8;
const config = loadConfig();
const { files, levels, order } = assemble();
const targets = new Map(loadHand().map((source) => [source.id, source.target]));
let failures = 0;
const warnings: string[] = [];

for (const [file, text] of files) {
  if (existsSync(path(file)) && readFileSync(path(file), 'utf8') === text) continue;
  console.error(`STALE ${file}: run npm run levels:bake`);
  failures++;
}

const rows = levels.map((level, i) => {
  const problems = validateLevel(level);
  const score = problems.length ? null : scoreLevel(level, config);
  if (!score) {
    failures++;
    console.error(`FAIL ${level.id}: ${problems.join('; ') || 'the greedy bot cannot win'}`);
    return { '#': i + 1, level: level.id, result: 'FAIL' };
  }
  const target = targets.get(level.id);
  if (target !== undefined && target >= 30 && score.greedyPeak <= 1) {
    warnings.push(`${level.id} is meant to be hard, and the bot won with peak pen ${score.greedyPeak}. Too easy.`);
  }
  const tapper = playTapper(level, 200);
  if (order[i]!.hard && tapper.winRate > HARD_MOST_TAPPER_WINS) {
    failures++;
    console.error(`FAIL ${level.id} says "Hard Level!" and random tapping wins ${Math.round(tapper.winRate * 100)}% of the time.`);
  }
  return {
    '#': i + 1,
    level: level.id,
    size: `${level.grid[0]!.length}x${level.grid.length}`,
    result: 'win',
    peak: `${score.greedyPeak}/${level.penSlots}`,
    wasted: score.greedyWasted,
    ticks: score.ticks,
    'to pen': `${Math.round(tapper.toPen * 100)}%`,
    'tapper win': `${Math.round(tapper.winRate * 100)}%`,
    'noisy win': `${Math.round(score.winRate * 100)}%`,
    difficulty: score.difficulty,
    target: target ?? '',
    hard: order[i]!.hard ? 'HARD' : '',
  };
});

console.table(rows);
for (const warning of warnings) console.warn(`WARN ${warning}`);
console.log(failures ? `${failures} failure(s)` : `All ${levels.length} levels are valid and bot-winnable.`);
process.exitCode = failures ? 1 : 0;
