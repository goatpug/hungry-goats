import { existsSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';
import { path, readJson, writeJson } from './common';
import type { Job } from './jobs';

/** Runs jobs across cores, skipping any whose content hash is already cached. */
export async function runCached<T>(jobs: { key: string; job: Job }[], label: string): Promise<T[]> {
  const results = new Array<T>(jobs.length);
  const todo: number[] = [];
  jobs.forEach(({ key }, i) => {
    const file = path('factory/cache', `${key}.json`);
    if (existsSync(file)) results[i] = readJson<T>(file);
    else todo.push(i);
  });
  console.log(`${label}: ${jobs.length - todo.length} cached, ${todo.length} to do`);
  if (!todo.length) return results;

  let next = 0;
  let done = 0;
  const run = (): Promise<void> =>
    new Promise((resolve, reject) => {
      const worker = new Worker(new URL('./worker.mjs', import.meta.url));
      let current = -1;
      const take = (): void => {
        if (next >= todo.length) {
          void worker.terminate().then(() => resolve());
          return;
        }
        current = todo[next++]!;
        worker.postMessage(jobs[current]!.job);
      };
      worker.on('error', reject);
      worker.on('message', ({ value, error }: { value?: T; error?: string }) => {
        if (error) {
          void worker.terminate();
          reject(new Error(error));
          return;
        }
        results[current] = value as T;
        writeJson(path('factory/cache', `${jobs[current]!.key}.json`), value);
        if (++done % 100 === 0) console.log(`  ${done}/${todo.length}`);
        take();
      });
      take();
    });
  await Promise.all(Array.from({ length: Math.min(availableParallelism(), todo.length) }, run));
  return results;
}
