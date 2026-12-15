import { freeSlots, hasRoom } from '../sim/rules';
import type { GameState } from '../sim/types';
import { describeGoat, goatHtml } from './goat';
import { element, find, icon, pulse, setHtml } from './html';

const VISIBLE_BEHIND = 2;

export class PenView {
  private slots: HTMLButtonElement[] = [];

  constructor(private readonly root: HTMLElement) {}

  update(s: GameState): void {
    while (this.slots.length < s.pen.length) {
      const button = element<HTMLButtonElement>('<button class="slot"></button>');
      this.slots.push(button);
      this.root.append(button);
    }
    this.root.style.setProperty('--slots', String(Math.min(7, s.pen.length)));
    const free = freeSlots(s);
    this.root.classList.toggle('amber', free === 1);
    this.root.classList.toggle('red', free === 0);

    s.pen.forEach((id, i) => {
      const button = this.slots[i]!;
      const locked = !!s.locked[i];
      let html = '';
      let label = `Empty pen slot ${i + 1}`;
      if (id >= 0) {
        html = goatHtml(s, id, 'small');
        const { unit } = s.def.goats[id]!;
        label = `Send from pen: ${unit.map((member) => describeGoat(s, member)).join('; ')}`;
        button.dataset.send = String(id);
        const next = s.pen[i + 1] ?? -1;
        button.classList.toggle('rope', next >= 0 && unit.includes(next) && (i + 1) % 7 !== 0);
        button.classList.toggle('tied', unit.length > 1);
      } else {
        if (locked) {
          html = `${icon('padlock', 'lockicon')}<small>${Math.round(s.def.unlockAt * 100)}%</small>`;
          label = `Locked pen slot, opens at ${Math.round(s.def.unlockAt * 100)}% eaten`;
        }
        delete button.dataset.send;
        button.classList.remove('rope', 'tied');
      }
      button.disabled = id < 0;
      button.classList.toggle('locked', locked);
      button.setAttribute('aria-label', label);
      setHtml(button, html);
    });
  }

  slot(index: number): HTMLElement | undefined {
    return this.slots[index];
  }

  slotOf(s: GameState, goat: number): HTMLElement | undefined {
    const index = s.pen.indexOf(goat);
    return index < 0 ? undefined : this.slots[index];
  }
}

interface LaneView {
  button: HTMLButtonElement;
  behind: HTMLElement;
  more: HTMLElement;
  front: number;
}

export class LanesView {
  private readonly lanes: LaneView[];

  constructor(root: HTMLElement, count: number) {
    root.style.setProperty('--lanes', String(count));
    this.lanes = Array.from({ length: count }, () => {
      const lane = element(
        '<div class="lane"><button class="front"></button><div class="behind"></div><div class="more"></div></div>',
      );
      root.append(lane);
      return {
        button: find<HTMLButtonElement>(lane, '.front'),
        behind: find(lane, '.behind'),
        more: find(lane, '.more'),
        front: -1,
      };
    });
  }

  update(s: GameState): void {
    this.lanes.forEach((view, i) => {
      const lane = s.lanes[i]!;
      const { button } = view;
      const first = lane[0] ?? -1;
      let front = `<span class="grass">${icon('tuft')}</span>`;
      let label = `Lane ${i + 1} is empty`;
      let size = 0;
      if (first >= 0) {
        const { unit } = s.def.goats[first]!;
        size = unit.length;
        front = `<span class="unit size-${size}">${unit.map((id) => goatHtml(s, id, 'big')).join('')}</span>`;
        const knots = Math.max(...unit.map((id) => s.stubborn[id]!));
        label = `Lane ${i + 1}: ${unit.map((id) => describeGoat(s, id)).join('; ')}`;
        if (knots) label += `. Tied up for ${knots} more sends`;
        button.dataset.send = String(first);
        button.classList.toggle('tied-up', knots > 0);
        button.classList.toggle('waiting', !hasRoom(s, size));
      } else {
        delete button.dataset.send;
        button.classList.remove('tied-up', 'waiting');
      }
      button.disabled = first < 0;
      button.setAttribute('aria-label', label);
      setHtml(button, front);

      const next = lane.slice(size, size + VISIBLE_BEHIND);
      setHtml(view.behind, next.map((id) => goatHtml(s, id, 'small')).join(''));
      const rest = lane.length - size - next.length;
      setHtml(view.more, rest > 0 ? `+${rest}` : '');

      if (view.front !== first && view.front !== -1 && first >= 0) pulse(button, 'shift');
      view.front = first;
    });
  }

  button(index: number): HTMLButtonElement | undefined {
    return this.lanes[index]?.button;
  }

  boxFor(s: GameState, goat: number): HTMLButtonElement | undefined {
    const index = s.lanes.findIndex((lane) => lane.includes(goat));
    return this.button(index);
  }
}
