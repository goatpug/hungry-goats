import type { FactoryConfig } from './common';
import { makeVariants } from './recipes';
import { traceBest } from './tracing';
import type { Picture, PictureSource } from './types';

export type Job =
  | { type: 'trace'; source: PictureSource; config: FactoryConfig }
  | { type: 'variants'; picture: Picture; config: FactoryConfig; reroll: number };

export function runJob(job: Job): unknown {
  return job.type === 'trace'
    ? traceBest(job.source, job.config.trace)
    : makeVariants(job.picture, job.config, job.reroll);
}
