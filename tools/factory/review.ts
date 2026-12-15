/** npm run factory:review: opens the review page, on the dev server that's already up if there is one. */
import { spawn } from 'node:child_process';
import { ROOT } from './common';

const PAGE = '/factory-review.html';

async function runningServer(): Promise<string | null> {
  for (let port = 5173; port < 5181; port++) {
    const base = `http://localhost:${port}`;
    try {
      const html = await (await fetch(`${base}${PAGE}`, { signal: AbortSignal.timeout(1000) })).text();
      if (html.includes('<title>Level Factory review</title>')) return base;
    } catch {
      // nothing on this port
    }
  }
  return null;
}

// Vite allows one dev server per project, so a second one would just refuse to start.
const base = await runningServer();
if (base) {
  const url = `${base}${PAGE}`;
  console.log(`The dev server is already up. The review page is ${url}`);
  const command = process.platform === 'darwin' ? 'open' : 'xdg-open';
  spawn(command, [url], { stdio: 'ignore' }).on('error', () => console.log('Open that link in your browser.'));
} else {
  spawn('npx', ['vite', '--open', PAGE], { stdio: 'inherit', cwd: ROOT }).on('exit', (code) => process.exit(code ?? 0));
}
