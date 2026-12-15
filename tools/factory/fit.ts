import type { FactoryConfig } from './common';
import { difficultyOf } from './score';
import type { Rating } from './types';

/**
 * Non-negative weights that sum to 1, chosen so the score correlates best with felt
 * difficulty. Three weights on a 5% grid is small enough to just try them all.
 */
export function fitWeights(ratings: readonly Rating[]): FactoryConfig['weights'] {
  const felt = ratings.map((r) => r.felt);
  let best = { lossRate: 0.6, peakPenRatio: 0.25, wastedRatio: 0.15 };
  let bestCorrelation = -Infinity;
  for (let loss = 0; loss <= 20; loss++) {
    for (let peak = 0; peak <= 20 - loss; peak++) {
      const weights = { lossRate: loss / 20, peakPenRatio: peak / 20, wastedRatio: (20 - loss - peak) / 20 };
      const c = correlation(ratings.map((r) => difficultyOf(r, weights)), felt);
      if (c > bestCorrelation) {
        bestCorrelation = c;
        best = weights;
      }
    }
  }
  return best;
}

function correlation(xs: readonly number[], ys: readonly number[]): number {
  const mean = (values: readonly number[]): number => values.reduce((a, b) => a + b, 0) / values.length;
  const mx = mean(xs);
  const my = mean(ys);
  let xy = 0;
  let xx = 0;
  let yy = 0;
  xs.forEach((x, i) => {
    xy += (x - mx) * (ys[i]! - my);
    xx += (x - mx) ** 2;
    yy += (ys[i]! - my) ** 2;
  });
  return xx && yy ? xy / Math.sqrt(xx * yy) : -Infinity;
}
