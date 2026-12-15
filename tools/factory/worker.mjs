// tsx doesn't carry into worker threads by itself, so each one registers it.
import { parentPort } from 'node:worker_threads';
import { register } from 'tsx/esm/api';

register();
const { runJob } = await import('./jobs.ts');
parentPort.on('message', (job) => {
  try {
    parentPort.postMessage({ value: runJob(job) });
  } catch (error) {
    parentPort.postMessage({ error: String(error?.stack ?? error) });
  }
});
