import './review.css';
import { loadArt } from '../render/assets';
import { Atlas } from '../render/atlas';
import { parseGrid } from '../sim/grid';
import { FOODS } from '../sim/foods';
import { element, esc, find, icon, rich } from '../ui/html';
import { api } from './api';
import type { Card } from './api';

await loadArt();
const state = await api.state();

const root = find(document, '#review');
const filters = { status: 'all', category: 'all', band: 'all', size: 'all' };
/** Which variant each card is showing, by picture key. */
const picked = new Map<string, number>();
/** Level ids finished this visit. Rating needs a play first (§13.6.4). */
const played = new Set<string>();
const atlases = new Map<number, Atlas>();
const nodes = new Map<string, HTMLElement>();
let visible: Card[] = [];
let current = 0;
let busy = false;

const keyOf = (card: Card): string => card.picture.source.key;
const statusOf = (card: Card): string => state.decisions.pictures[keyOf(card)]?.status ?? 'pending';

function selected(card: Card): number {
  const chosen = picked.get(keyOf(card));
  if (chosen !== undefined && chosen < card.variants.length) return chosen;
  // Start on the middle of the difficulty range, not whichever came first.
  const byDifficulty = card.variants.map((v, i) => ({ i, d: v.score.difficulty })).sort((a, b) => a.d - b.d);
  return byDifficulty[Math.floor(byDifficulty.length / 2)]!.i;
}

const levelId = (card: Card): string => `${card.picture.id}-v${card.variants[selected(card)]!.recipe.v}`;

function matches(card: Card): boolean {
  if (filters.status !== 'all' && statusOf(card) !== filters.status) return false;
  if (filters.category !== 'all' && card.picture.source.category !== filters.category) return false;
  if (filters.size !== 'all' && String(card.picture.size) !== filters.size) return false;
  if (filters.band === 'all') return true;
  return card.variants.some(({ challenge }) => challenge === filters.band);
}

function drawPicture(canvas: HTMLCanvasElement, card: Card): void {
  const board = parseGrid(card.picture.grid, card.picture.legend);
  const cell = Math.floor(220 / Math.max(board.width, board.height));
  const dpr = window.devicePixelRatio || 1;
  let atlas = atlases.get(cell);
  if (!atlas) atlases.set(cell, (atlas = new Atlas(cell, dpr, false)));
  canvas.width = board.width * cell * dpr;
  canvas.height = board.height * cell * dpr;
  canvas.style.width = `${board.width * cell}px`;
  canvas.style.height = `${board.height * cell}px`;
  const g = canvas.getContext('2d')!;
  g.scale(dpr, dpr);
  board.cells.forEach((code, i) => {
    if (code) g.drawImage(atlas.tile(code), (i % board.width) * cell, Math.floor(i / board.width) * cell, cell, cell);
  });
}

function fill(node: HTMLElement, card: Card): void {
  const key = keyOf(card);
  const { picture, suggested } = card;
  const decision = state.decisions.pictures[key];
  const status = statusOf(card);
  const at = selected(card);
  const { recipe, score, challenge, pressure } = card.variants[at]!;
  const id = levelId(card);
  const rating = state.decisions.ratings.find((r) => r.levelId === id)?.felt;
  const sharon = state.sharonsCall.includes(key);
  const svg = `data:image/svg+xml,${encodeURIComponent(card.svg)}`;
  const foods = Object.values(picture.legend)
    .map((food) => `<span title="${FOODS.find((f) => f.id === food)!.name}">${icon(food)}</span>`)
    .join('');
  const chips = card.variants
    .map(
      (variant, i) =>
        `<button class="chip ${variant.challenge} ${i === at ? 'on' : ''}" data-variant="${i}" title="v${variant.recipe.v}" aria-label="v${variant.recipe.v}, ${variant.challenge}">${Math.round(variant.score.difficulty)}</button>`,
    )
    .join('');
  const g = recipe.generator;
  const extras = [
    g.groups && 'buddies',
    g.mystery && 'mystery',
    g.stubborn && 'stubborn',
    recipe.lockedPenSlots && 'locked',
    recipe.direction === 'ccw' && 'ccw',
  ].filter(Boolean);
  const editing = status === 'approved' ? 'disabled' : '';
  const canRate = played.has(id);

  node.dataset.status = status;
  node.innerHTML = `
    <header>
      <img class="original" src="${svg}" alt="${esc(picture.source.label)}">
      <div>
        <strong>${rich(decision?.name || suggested.name || picture.source.label)}</strong>
        <small>${esc(picture.source.label)} · ${picture.source.category}</small>
      </div>
      <span class="status">${status}</span>
    </header>
    ${challenge === 'breather' ? '<p class="breather-note">Breather: too few foods to ever block a goat, so it can\'t be lost. It only goes in breather slots.</p>' : ''}
    ${sharon ? '<p class="sharons-call">Sharon\'s call 😏</p>' : ''}
    <div class="traced"><canvas></canvas></div>
    <div class="foods">${foods}</div>
    <p class="metrics">
      ${picture.size} grid (${picture.grid[0]!.length}×${picture.grid.length}) · ${picture.metrics.foods} foods ·
      readability ${picture.metrics.readability} · fidelity ${picture.metrics.fidelity} ·
      speckle ${picture.metrics.speckle} · coverage ${picture.metrics.coverage}
    </p>
    <div class="chips" aria-label="Variants by difficulty">${chips}</div>
    <p class="metrics">
      <b>${challenge}</b> · random tapping wins ${Math.round(pressure.tapperWins * 100)}% ·
      paying attention wins ${Math.round(pressure.attentiveWins * 100)}% ·
      ${Math.round(pressure.toPen * 100)}% of trips end in the pen<br>
      <b>Difficulty ${score.difficulty}</b> · win ${Math.round(score.winRate * 100)}% ·
      pen ${Math.round(score.peakPenRatio * 100)}% · wasted ${Math.round(score.wastedRatio * 100)}%<br>
      v${recipe.v}: inv ${g.inversion}, pen ${recipe.penSlots}, lanes ${g.lanes}, track ${recipe.trackCap}${extras.length ? `, ${extras.join(', ')}` : ''}
    </p>
    <label>Name<input data-field="name" maxlength="80" value="${esc(decision?.name ?? suggested.name)}"></label>
    <label>Caption<textarea data-field="caption" maxlength="240" rows="2">${esc(decision?.caption ?? suggested.caption)}</textarea></label>
    <div class="actions">
      <button data-do="approve" class="yes" title="Approves the picture. The difficulty curve picks one of its variants."><kbd>A</kbd> Approve picture</button>
      <button data-do="reject" class="no"><kbd>X</kbd> Reject</button>
      <button data-do="undo" ${status === 'pending' ? 'disabled' : ''}><kbd>U</kbd> Undo</button>
      <button data-do="play"><kbd>P</kbd> ▶ Play</button>
      <button data-do="reroll" ${editing}><kbd>R</kbd> Reroll</button>
      <button data-do="smaller" ${editing} aria-label="Smaller"><kbd>-</kbd> Size</button>
      <button data-do="bigger" ${editing} aria-label="Bigger"><kbd>+</kbd> Size</button>
    </div>
    <div class="rate">
      <span>${canRate ? 'How hard did it feel?' : 'Play it to rate it'}</span>
      ${[1, 2, 3, 4, 5]
        .map((n) => `<button data-rate="${n}" class="${rating === n ? 'on' : ''}" ${canRate ? '' : 'disabled'}>${n}</button>`)
        .join('')}
    </div>`;
  drawPicture(find<HTMLCanvasElement>(node, 'canvas'), card);
}

function redraw(card: Card): void {
  const node = nodes.get(keyOf(card));
  if (node) fill(node, card);
  tally();
}

function tally(): void {
  const count = (status: string): number => state.candidates.filter((card) => statusOf(card) === status).length;
  find(root, '.tally').textContent =
    `${count('pending')} to review · ${count('approved')} approved · ${count('rejected')} rejected · ${state.decisions.ratings.length}/20 ratings`;
}

function focusCard(index: number, scroll = true): void {
  current = Math.max(0, Math.min(visible.length - 1, index));
  visible.forEach((card, i) => nodes.get(keyOf(card))?.classList.toggle('current', i === current));
  const card = visible[current];
  if (scroll && card) nodes.get(keyOf(card))?.scrollIntoView({ block: 'nearest' });
}

function rebuild(): void {
  visible = state.candidates.filter(matches);
  const sheet = find(root, '.sheet');
  sheet.replaceChildren();
  nodes.clear();
  for (const card of visible) {
    const node = element('<article class="card"></article>');
    node.dataset.key = keyOf(card);
    nodes.set(keyOf(card), node);
    sheet.append(node);
    fill(node, card);
  }
  if (!visible.length) sheet.append(element('<p>Nothing matches those filters.</p>'));
  tally();
  focusCard(0);
}

function notify(text: string): void {
  find(root, '.notice').textContent = text;
}

async function run(task: () => Promise<void>): Promise<void> {
  if (busy) return;
  busy = true;
  notify('');
  try {
    await task();
  } catch (error) {
    notify((error as Error).message);
  } finally {
    busy = false;
  }
}

function perform(action: string, card: Card): void {
  const key = keyOf(card);
  void run(async () => {
    if (action === 'approve' || action === 'reject' || action === 'undo') {
      const status = action === 'approve' ? 'approved' : action === 'reject' ? 'rejected' : 'pending';
      state.decisions = (await api.decide({ key, status })).decisions;
      redraw(card);
      if (action !== 'undo') focusCard(visible.indexOf(card) + 1);
    } else if (action === 'play') {
      openPlayer(levelId(card));
    } else {
      notify('Working…');
      const { candidate } =
        action === 'reroll' ? await api.reroll(key) : await api.resize(key, action === 'bigger' ? 1 : -1);
      Object.assign(card, candidate);
      picked.delete(key);
      redraw(card);
      notify('');
    }
  });
}

function rateCard(card: Card, felt: number): void {
  const id = levelId(card);
  if (!played.has(id)) {
    notify('Play it first (P), then rate it.');
    return;
  }
  void run(async () => {
    state.decisions = (await api.rate(id, felt)).decisions;
    redraw(card);
  });
}

function openPlayer(id: string): void {
  const player = find(root, '.player');
  const frame = element<HTMLIFrameElement>('<iframe title="Playtest"></iframe>');
  frame.src = `/?preview=${encodeURIComponent(id)}`;
  frame.addEventListener('load', () => frame.contentWindow?.focus());
  find(player, '.frame').replaceChildren(frame);
  player.hidden = false;
}

function closePlayer(): void {
  const player = find(root, '.player');
  player.hidden = true;
  find(player, '.frame').replaceChildren();
  window.focus();
  (document.activeElement as HTMLElement | null)?.blur();
  const card = visible[current];
  if (card) redraw(card);
}

const option = (value: string | number): string => `<option>${value}</option>`;
const select = (name: string, values: (string | number)[]): string =>
  `<label>${name}<select data-filter="${name}">${['all', ...values].map(option).join('')}</select></label>`;

root.innerHTML = `
  <header class="top">
    <h1>${icon('goat')} Level Factory</h1>
    <p class="tally"></p>
    <div class="filters">
      ${select('status', ['pending', 'approved', 'rejected'])}
      ${select('category', [...new Set(state.candidates.map((card) => card.picture.source.category))].sort())}
      ${select('band', ['breather', 'easy', 'medium', 'hard'])}
      ${select('size', state.sizes)}
    </div>
    <p class="keys">
      <kbd>A</kbd> approve · <kbd>X</kbd> reject · <kbd>Space</kbd> next · <kbd>⇧Space</kbd> back ·
      <kbd>P</kbd> play ·
      approving keeps all of a picture's variants and the curve picks one ·
      <span class="key easy">easy</span> <span class="key medium">medium</span> <span class="key hard">hard</span> <span class="key breather">breather</span> · <kbd>[</kbd><kbd>]</kbd> variant · <kbd>1</kbd>–<kbd>5</kbd> rate after playing
    </p>
    <p class="notice" role="status"></p>
  </header>
  <main class="sheet"></main>
  <div class="player" hidden><button data-close>Back to review</button><div class="frame"></div></div>`;

root.addEventListener('click', (event) => {
  const target = event.target as Element;
  if (target.closest('[data-close]')) return closePlayer();
  const key = target.closest<HTMLElement>('.card')?.dataset.key;
  const card = visible.find((c) => keyOf(c) === key);
  if (!card) return;
  focusCard(visible.indexOf(card), false);
  const button = target.closest<HTMLButtonElement>('button');
  if (!button) return;
  const { variant, rate, do: action } = button.dataset;
  if (variant) {
    picked.set(keyOf(card), Number(variant));
    redraw(card);
  } else if (rate) {
    rateCard(card, Number(rate));
  } else if (action) {
    perform(action, card);
  }
});

root.addEventListener('change', (event) => {
  const input = event.target as HTMLInputElement;
  const filter = input.dataset.filter as keyof typeof filters | undefined;
  if (filter) {
    filters[filter] = input.value;
    input.blur();
    rebuild();
    return;
  }
  const { field } = input.dataset;
  const key = input.closest<HTMLElement>('.card')?.dataset.key;
  if (!key || (field !== 'name' && field !== 'caption')) return;
  // Edits save by themselves and aren't a decision. They don't go through run(), so none are dropped.
  api
    .decide({ key, [field]: input.value })
    .then(({ decisions }) => {
      state.decisions = decisions;
      notify('Saved.');
    })
    .catch((error: Error) => notify(error.message));
});

document.addEventListener('keydown', (event) => {
  if (event.metaKey || event.ctrlKey || event.altKey) return;
  const typing = (event.target as Element).matches('input, textarea, select');
  if (typing) {
    if (event.key === 'Escape') (event.target as HTMLElement).blur();
    return;
  }
  if (!find(root, '.player').hidden) {
    if (event.key === 'Escape') closePlayer();
    return;
  }
  const card = visible[current];
  if (!card) return;
  const key = event.key.toLowerCase();
  const actions: Record<string, string> = {
    a: 'approve', x: 'reject', u: 'undo', p: 'play', r: 'reroll', '-': 'smaller', '+': 'bigger', '=': 'bigger',
  };
  if (key === ' ') {
    event.preventDefault();
    focusCard(current + (event.shiftKey ? -1 : 1));
  } else if (event.repeat) {
    return;
  } else if (key === '[' || key === ']') {
    const count = card.variants.length;
    picked.set(keyOf(card), (selected(card) + (key === ']' ? 1 : count - 1)) % count);
    redraw(card);
  } else if (key >= '1' && key <= '5') {
    rateCard(card, Number(key));
  } else if (Object.hasOwn(actions, key)) {
    perform(actions[key]!, card);
  }
});

window.addEventListener('message', (event: MessageEvent<{ type?: string; id?: string }>) => {
  if (event.origin !== location.origin) return;
  if (event.data?.type === 'finished' && event.data.id) played.add(event.data.id);
  if (event.data?.type === 'close') closePlayer();
});

rebuild();
