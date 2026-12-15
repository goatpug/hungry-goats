import type { Plugin } from 'vite';

/** Adds the review endpoints to the dev server only (§13.6.4). */
export function reviewServer(): Plugin {
  return {
    name: 'hungry-goats:factory-review',
    apply: 'serve',
    configureServer(server) {
      if (process.env.VITEST) return;
      // Loaded through Vite on first use, so builds never touch resvg or the factory.
      server.middlewares.use('/__factory', (req, res) => {
        server
          .ssrLoadModule('/tools/factory/review-server.ts')
          .then((module) => (module as typeof import('./review-server')).handle(req, res))
          .catch((error: unknown) => {
            console.error(error);
            res.statusCode = 500;
            res.setHeader('content-type', 'application/json');
            res.end(JSON.stringify({ error: String(error) }));
          });
      });
    },
    // decisions.json is written by the page itself; that mustn't reload the page.
    config: () => ({ server: { watch: { ignored: ['**/factory/decisions.json', '**/factory/cache/**', '**/factory/pictures/**'] } } }),
  };
}
