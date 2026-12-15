import { playGreedy } from '../../src/bot/greedy';
import { playNoisy } from '../../src/bot/noisy';
import type { NoisyStats } from '../../src/bot/noisy';
import { hashString } from '../../src/sim/rng';
import type { Level } from '../../src/sim/types';
import type { FactoryConfig } from './common';

export interface Score extends NoisyStats {
  difficulty: number;
  greedyPeak: number;
  greedyWasted: number;
  ticks: number;
}

export function difficultyOf(stats: NoisyStats, weights: FactoryConfig['weights']): number {
  return (
    100 *
    (weights.lossRate * (1 - stats.winRate) +
      weights.peakPenRatio * stats.peakPenRatio +
      weights.wastedRatio * stats.wastedRatio)
  );
}

/** Null means the greedy bot can't win it, so it doesn't exist as far as the game is concerned. */
export function scoreLevel(level: Level, config: FactoryConfig, runs = config.bot.runs): Score | null {
  const greedy = playGreedy(level);
  if (!greedy.won) return null;
  const stats = playNoisy(level, { ...config.bot, runs }, hashString(JSON.stringify([level.grid, level.lanes])));
  return {
    ...stats,
    difficulty: Math.round(difficultyOf(stats, config.weights) * 10) / 10,
    greedyPeak: greedy.peakPen,
    greedyWasted: greedy.wastedSends,
    ticks: greedy.ticks,
  };
}
