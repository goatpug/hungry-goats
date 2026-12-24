import type { Level } from '../sim/types';
import type { App } from '../ui/app';
import { GameScreen } from '../ui/game';

/** "▶ Play" on the review page: the real game, with nothing saved. */
export async function startPreview(app: App, id: string): Promise<void> {
  const response = await fetch(`/__factory/level?id=${encodeURIComponent(id)}`);
  if (!response.ok) {
    app.root.textContent = `Couldn't load ${id}.`;
    return;
  }
  const level = (await response.json()) as Level;
  const tell = (type: string): void => window.parent.postMessage({ type, id }, location.origin);
  const play = (): void => {
    app.show(
      new GameScreen(app, {
        level,
        position: -1,
        preview: true,
        next: null,
        skip: null,
        replay: play,
        quit: () => tell('close'),
        finished: () => tell('finished'),
      }),
    );
  };
  play();
}
