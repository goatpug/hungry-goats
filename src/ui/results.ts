import type { Booster } from '../persist';
import type { GameState, Level } from '../sim/types';
import type { App } from './app';
import { BOOSTER_INFO, aBooster } from './boosters';
import { openDialog } from './dialog';
import { icon, rich } from './html';

export interface WinInfo {
  stars: number;
  prize: Booster | null;
  milestone: boolean;
  next: (() => void) | null;
  replay(): void;
  quit(): void;
}

/** One win in this many, it is not a burp. */
const NOT_A_BURP_ODDS = 50;

export function showWin(app: App, level: Level, s: GameState, info: WinInfo): void {
  const stars = [1, 2, 3]
    .map((n) => `<span class="star ${n <= info.stars ? 'won' : ''}" style="--n:${n}">${icon('star')}</span>`)
    .join('');
  const why =
    info.stars === 1
      ? 'Hay bales were involved.'
      : info.stars === 2
        ? `For three stars, keep the pen at ${s.def.penSlots - 2} or fewer.`
        : 'Immaculate grazing.';
  const prize = info.prize
    ? `<p class="prize">${icon(BOOSTER_INFO[info.prize].icon)} You earned ${aBooster(info.prize)}</p>`
    : '';
  const notABurp = Math.random() < 1 / NOT_A_BURP_ODDS;
  openDialog(app, {
    title: rich(level.name),
    className: info.milestone ? 'result win milestone' : 'result win',
    body: `
      ${info.milestone ? `<div class="milestone-banner">${icon('trophy')} Milestone devoured ${icon('trophy')}</div>` : ''}
      <div class="stars" role="img" aria-label="${info.stars} of 3 stars">${stars}</div>
      <div class="last-burp ${notABurp ? 'not-a-burp' : ''}">${icon('goat')}<span>${notABurp ? '*not a burp*' : '*burp*'}</span></div>
      <p class="caption">${rich(level.flavor)}</p>
      <p class="stat">Peak pen chaos: <b>${s.penPeak}/${s.def.penSlots}</b></p>
      <p class="hint">${why}</p>
      ${prize}`,
    buttons: [
      ...(info.next ? [{ label: 'Next', kind: 'primary' as const, run: info.next }] : []),
      { label: 'Replay', run: info.replay },
      { label: 'Pasture', run: info.quit },
    ],
    dismiss: info.quit,
    keys: { r: info.replay },
  });
}

export function showLose(app: App, s: GameState, actions: { retry(): void; skip: (() => void) | null; quit(): void }): void {
  const overflowed = s.lossReason === 'penOverflow';
  const spill = [0, 1, 2, 3, 4].map((n) => `<span class="spilled" style="--n:${n}">${icon('goat')}</span>`).join('');
  openDialog(app, {
    title: overflowed ? 'Pen Overflow!' : 'Well. Hm.',
    className: 'result lose',
    body: `
      <div class="spill" aria-hidden="true">
        <div class="broken-fence"></div>${spill}
        <span class="butter">${icon('goat')}</span><span class="victim">${icon('post')}</span>
      </div>
      <p class="caption">${
        overflowed
          ? 'The pen is overflowing. Gary is headbutting the fence. Gary has always been like this.'
          : "The goats are confused and have started eating each other's hair."
      }</p>`,
    buttons: [
      { label: 'Retry', kind: 'primary', run: actions.retry },
      ...(actions.skip ? [{ label: 'Skip picture', run: actions.skip }] : []),
      { label: 'Pasture', run: actions.quit },
    ],
    dismiss: actions.quit,
    keys: { r: actions.retry },
  });
}
