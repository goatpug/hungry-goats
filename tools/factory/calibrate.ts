/** npm run factory:calibrate [-- --write]: refits the difficulty weights to Sharon's ratings (§13.6.3). */
import { readFileSync } from 'node:fs';
import { loadConfig, path, readJson, writeText } from './common';
import { fitWeights } from './fit';
import type { Decisions } from './types';

const MIN_RATINGS = 20;
const { ratings } = readJson<Decisions>(path('factory/decisions.json'));
if (ratings.length < MIN_RATINGS) {
  console.log(`${ratings.length} ratings so far. Refit at ${MIN_RATINGS}.`);
} else {
  const weights = fitWeights(ratings);
  console.log('now:', loadConfig().weights, '\nfit:', weights);
  if (process.argv.includes('--write')) {
    const file = path('factory/config.json');
    const text = readFileSync(file, 'utf8').replace(
      /"weights": \{[^}]*\}/,
      `"weights": { "lossRate": ${weights.lossRate}, "peakPenRatio": ${weights.peakPenRatio}, "wastedRatio": ${weights.wastedRatio} }`,
    );
    writeText(file, text);
    console.log('Written. Rerun factory:variants so the scores use it.');
  }
}
