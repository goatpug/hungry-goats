import { artUrl } from '../render/assets';
import type { App, Screen } from './app';
import { element, find, icon } from './html';

export function titleScreen(app: App, go: { play(): void; settings(): void; credits(): void }): Screen {
  // The donut in GOATS loses a bite at a time, then grows back for the next loop.
  const bites = [
    [92, 78], [96, 50], [70, 92], [88, 24], [66, 62], [42, 88], [60, 22], [34, 58], [14, 78], [22, 30],
  ].map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="27" style="--i:${i}"/>`);

  const root = element(`
    <main class="title-screen">
      <div class="title-tools"><button class="round" data-mute></button></div>
      <button class="title-tap" aria-label="Hungry Goats. Tap to munch.">
        <span class="logo" aria-hidden="true">
          <span class="word">Hungry</span>
          <span class="word goats">G<span class="o">
            <svg viewBox="0 0 100 100">
              <mask id="bitten" maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100">
                <rect width="100" height="100" fill="#fff"/><g class="bites" fill="#000">${bites.join('')}</g>
              </mask>
              <image width="100" height="100" href="${artUrl('donut').replaceAll('"', '&quot;')}" mask="url(#bitten)"/>
            </svg>
            ${icon('goat', 'muncher')}
          </span>ATS</span>
        </span>
        <span class="tap">Tap to munch.</span>
      </button>
      <nav class="title-links">
        <button class="btn" data-settings>Settings</button>
        <button class="btn" data-credits>Credits</button>
      </nav>
    </main>`);

  find(root, '.title-tap').addEventListener('click', () => {
    app.audio.play('bleat');
    go.play();
  });
  find(root, '[data-settings]').addEventListener('click', go.settings);
  find(root, '[data-credits]').addEventListener('click', go.credits);
  return { root };
}
