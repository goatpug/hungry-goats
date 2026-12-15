import type { Screen } from './app';
import { element, find, icon } from './html';

export function creditsScreen(back: () => void): Screen {
  const link = (href: string, text: string): string =>
    `<a href="${href}" target="_blank" rel="noopener noreferrer">${text}</a>`;
  const root = element(`
    <main class="credits">
      <header class="hud">
        <button class="round" data-back aria-label="Back"><span class="chevron"></span></button>
        <div class="title"><h1>Credits</h1></div>
        <button class="round" data-mute></button>
      </header>
      <article>
        <div class="cartoon">${icon('goat')}${icon('heart')}${icon('goat')}</div>
        <p>Made with ${icon('heart')} for Sharon. The goats have been notified.</p>
        <h2>Emoji</h2>
        <p>Emoji graphics are from ${link('https://github.com/jdecked/twemoji', 'Twemoji')} v17.0.3,
          © Twitter, Inc and other contributors, licensed
          ${link('https://creativecommons.org/licenses/by/4.0/', 'CC-BY 4.0')}.</p>
        <p>Level pictures traced from emoji are <b>modified Twemoji graphics</b>: shrunk to a grid and recolored
          with the game's food tints. The goats then modified them further.</p>
        <p>The food emoji are also modified: they have outlines, so you can see them on their own tiles.</p>
        <h2>Type</h2>
        <p>${link('https://fontsource.org/fonts/chango', 'Chango')} by Fontstage, under the
          ${link('https://openfontlicense.org/', 'SIL Open Font License 1.1')}.</p>
        <h2>Sound</h2>
        <p>Effects are synthesized with ${link('https://github.com/KilledByAPixel/ZzFX', 'ZzFX')} by Frank Force (MIT).
          The music is original.</p>
        <h2>Goats</h2>
        <p>No goats were harmed. Several were overfed.</p>
      </article>
    </main>`);
  find(root, '[data-back]').addEventListener('click', back);
  return { root };
}
