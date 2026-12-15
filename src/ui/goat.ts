import { CAN, FOODS, codeToDiet } from '../sim/foods';
import type { GameState } from '../sim/types';
import { esc, icon } from './html';

/** Says what a player may know about a goat: nothing about what's in the box. */
export function describeGoat(s: GameState, id: number): string {
  const goat = s.def.goats[id]!;
  if (!s.revealed[id]) return 'Mystery goat';
  if (s.appetite[id] === 0) return `${goat.name}, asleep`;
  const food = goat.food === CAN ? 'Tin Can' : FOODS[goat.food - 1]!.name;
  return `${goat.name}, wants ${food}, appetite ${s.appetite[id]}`;
}

export function goatHtml(s: GameState, id: number, size: 'big' | 'small'): string {
  const goat = s.def.goats[id]!;
  const knots = s.stubborn[id]!;
  const post = knots
    ? `<span class="knots">${icon('lock')}${knots}</span>`
    : '';
  if (!s.revealed[id]) {
    return `<span class="goat ${size} boxed" data-goat="${id}">${icon('box', 'body')}<b class="question">?</b>${post}</span>`;
  }
  const classes = ['goat', size];
  if (goat.unit.length > 1) classes.push('yoked', `of-${goat.unit.length}`);
  let label: string;
  if (s.appetite[id] === 0) {
    classes.push('asleep');
    label = icon('zzz', 'sleep');
  } else {
    const glyph = goat.food < CAN ? `<em class="glyph">${esc(FOODS[goat.food - 1]!.glyph)}</em>` : '';
    label = `<span class="want">${icon(codeToDiet(goat.food))}${glyph}<b>${s.appetite[id]}</b></span>`;
  }
  const hat = goat.kind === 'junkyard' ? icon('trash', 'hat') : '';
  return `<span class="${classes.join(' ')}" data-goat="${id}">${icon('goat', 'body')}${hat}${label}${post}</span>`;
}
