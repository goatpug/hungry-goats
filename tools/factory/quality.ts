import { playNoisy } from '../../src/bot/noisy';
import { hashString } from '../../src/sim/rng';
import type { Level } from '../../src/sim/types';
import type { FactoryConfig } from './common';

/** The fairness half of "can be lost, and shouldn't be, if you're looking". */
export function attentiveWinRate(level: Level, config: FactoryConfig): number {
  return playNoisy(level, config.attentiveBot, hashString(JSON.stringify(level.lanes))).winRate;
}
