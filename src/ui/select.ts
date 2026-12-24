import { ORDER } from '../levels';
import { unlockedIndex } from '../persist';
import type { App, Screen } from './app';
import { element, esc, find, icon, rich } from './html';

const STEP = 100;
const SWING = 72;

/** A winding pasture path of level nodes (§14.2). */
export function selectScreen(
  app: App,
  go: { play(position: number): void; title(): void; settings(): void },
): Screen {
  const { save } = app;
  const unlocked = unlockedIndex(save, ORDER);
  const xAt = (i: number): number => Math.round(Math.sin(i * 0.95) * SWING);
  const yAt = (i: number): number => 64 + i * STEP;

  let path = `M ${xAt(0)} ${yAt(0)}`;
  for (let i = 1; i < ORDER.length; i++) {
    const mid = (yAt(i - 1) + yAt(i)) / 2;
    path += ` C ${xAt(i - 1)} ${mid} ${xAt(i)} ${mid} ${xAt(i)} ${yAt(i)}`;
  }

  const nodes = ORDER.map((entry, i) => {
    const stars = save.stars[entry.id] ?? 0;
    // A finished level stays open even if one has since been inserted ahead of it.
    const skipped = save.skipped.includes(entry.id);
    const open = !!stars || skipped || i === unlocked;
    const x = xAt(i);
    const classes = ['node', open ? 'open' : 'locked'];
    if (i === unlocked) classes.push('current');
    if (skipped) classes.push('skipped');
    if (entry.hard) classes.push('hard');
    if (entry.milestone) classes.push('milestone');
    classes.push(x > 0 ? 'label-left' : 'label-right');
    const face = open ? `<b>${i + 1}</b>` : `${icon('goat', 'sleeper')}${icon('zzz', 'sleep')}`;
    const won = stars ? `<span class="node-stars">${icon('star').repeat(stars)}</span>` : '';
    const label = `Level ${i + 1}, ${entry.name}${open ? (stars ? `, ${stars} stars` : skipped ? ', skipped' : '') : ', locked'}`;
    const name = open ? rich(entry.name) : 'zzz';
    return `<button class="${classes.join(' ')}" data-level="${i}" style="--x:${x}px;--y:${yAt(i)}px" aria-label="${esc(label)}" ${open ? '' : 'disabled'}>
      ${face}${won}<span class="node-name">${name}${open && entry.hard ? '<em>Hard Level!</em>' : ''}${skipped ? '<small>Skipped</small>' : ''}</span>
    </button>`;
  });

  const finale = ORDER.every(({ id }) => save.stars[id])
    ? 'Every snack has been eaten. The goats are looking at you now.'
    : 'You skipped a few pictures. The goats have not forgotten.';
  const height = yAt(ORDER.length - 1) + 90;
  const total = Object.values(save.stars).reduce((sum, n) => sum + n, 0);
  const root = element(`
    <main class="select">
      <header class="hud">
        <button class="round" data-back aria-label="Title screen"><span class="chevron"></span></button>
        <div class="title"><h1>The Pasture</h1><p class="total">${icon('star')} ${total} of ${ORDER.length * 3}</p></div>
        <button class="round" data-mute></button>
        <button class="round" data-settings aria-label="Settings">${icon('gear')}</button>
      </header>
      <div class="trail">
        <div class="trail-inner" style="height:${height}px">
          <svg viewBox="-180 0 360 ${height}" width="360" height="${height}" aria-hidden="true"><path d="${path}"/></svg>
          ${nodes.join('')}
          ${unlocked === ORDER.length ? `<p class="all-done">${finale}</p>` : ''}
        </div>
      </div>
    </main>`);

  find(root, '[data-back]').addEventListener('click', go.title);
  find(root, '[data-settings]').addEventListener('click', go.settings);
  find(root, '.trail').addEventListener('click', (event) => {
    const node = (event.target as Element).closest<HTMLButtonElement>('[data-level]');
    if (node && !node.disabled) go.play(Number(node.dataset.level));
  });
  return {
    root,
    mounted() {
      const current = root.querySelector<HTMLElement>('.node.current') ?? root.querySelector<HTMLElement>('.node:last-of-type');
      current?.scrollIntoView({ block: 'center' });
    },
  };
}
