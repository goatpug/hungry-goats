import '@fontsource/chango/latin-400.css';
import './styles/base.css';
import './styles/game.css';
import './styles/screens.css';
import { ORDER, loadLevel } from './levels';
import { skipLevel } from './persist';
import { loadArt } from './render/assets';
import type { Level } from './sim/types';
import { App } from './ui/app';
import { creditsScreen } from './ui/credits';
import { openDialog } from './ui/dialog';
import { GameScreen } from './ui/game';
import { find } from './ui/html';
import { selectScreen } from './ui/select';
import { openSettings } from './ui/settings';
import { titleScreen } from './ui/title';

const app = new App(find(document, '#app'));

function showTitle(): void {
  app.show(
    titleScreen(app, {
      play: showSelect,
      settings: () => openSettings(app, { onReset: showTitle }),
      credits: () => app.show(creditsScreen(showTitle)),
    }),
  );
}

function showSelect(): void {
  app.show(
    selectScreen(app, {
      play: (position) => void playLevel(position),
      title: showTitle,
      settings: () => openSettings(app, { onReset: showSelect }),
    }),
  );
}

async function playLevel(position: number): Promise<void> {
  const entry = ORDER[position];
  if (!entry) return showSelect();
  const navigation = ++app.navigation;
  let level: Level;
  try {
    level = await loadLevel(entry);
  } catch (error) {
    console.error(error);
    openDialog(app, {
      title: 'The goats ate the level',
      body: "<p>It couldn't be loaded. Check the connection and try again.</p>",
      buttons: [{ label: 'Try again', kind: 'primary', run: () => void playLevel(position) }, { label: 'Back', run: showSelect }],
      dismiss: showSelect,
    });
    return;
  }
  if (navigation !== app.navigation) return; // they went somewhere else meanwhile

  const next = position + 1 < ORDER.length ? (): void => void playLevel(position + 1) : null;
  const skip = (): void => {
    skipLevel(app.save, entry.id);
    app.persist();
    next?.();
  };
  const screen = new GameScreen(app, {
    level,
    position,
    hard: entry.hard,
    milestone: entry.milestone,
    next,
    skip: next && !app.save.stars[entry.id] ? skip : null,
    replay: () => void playLevel(position),
    quit: showSelect,
  });
  app.show(screen);
  if (import.meta.env.DEV) Object.assign(window, { hungryGoats: { app, screen } });
}

await loadArt();

const preview = import.meta.env.DEV ? new URLSearchParams(location.search).get('preview') : null;
if (import.meta.env.DEV && preview) {
  const { startPreview } = await import('./factory-review/preview');
  await startPreview(app, preview);
} else {
  showTitle();
}
