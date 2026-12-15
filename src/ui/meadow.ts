import type { Point } from '../render/geometry';
import { centre } from './effects';
import { element, find, icon, pulse } from './html';

const MAX_DRAWN = 14;

export class Meadow {
  private readonly pile: HTMLElement;
  private readonly count: HTMLElement;
  private napping = 0;

  constructor(
    private readonly root: HTMLElement,
    private readonly total: number,
  ) {
    this.pile = find(root, '.pile');
    this.count = find(root, '.napcount');
    this.count.textContent = `0/${total}`;
  }

  landing(): Point {
    const last = this.pile.lastElementChild;
    if (last) return centre(last);
    const box = this.pile.getBoundingClientRect();
    return { x: box.left + 14, y: box.top + box.height / 2 };
  }

  add(): void {
    if (this.napping >= this.total) return;
    this.napping++;
    this.count.textContent = `${this.napping}/${this.total}`;
    if (this.pile.children.length < MAX_DRAWN) {
      this.pile.append(element(`<span class="napper">${icon('goat')}${icon('zzz', 'sleep')}</span>`));
    } else {
      pulse(this.pile.lastElementChild, 'land');
    }
  }

  wake(): void {
    this.root.classList.add('awake');
  }
}
