import { BOOSTERS } from '../persist';
import type { Booster, SaveData } from '../persist';
import type { IconName } from '../render/art';
import { element, find, icon, setHtml } from './html';

export const BOOSTER_INFO: Record<Booster, { name: string; short: string; icon: IconName }> = {
  slot: { name: 'Extra Pen Slot', short: 'Slot', icon: 'slot' },
  whistle: { name: "Shepherd's Whistle", short: 'Whistle', icon: 'whistle' },
  bomb: { name: 'Hay Bomb', short: 'Bomb', icon: 'bomb' },
};

/** "an Extra Pen Slot", "a Hay Bomb". */
export const aBooster = (key: Booster): string => `${key === 'slot' ? 'an' : 'a'} ${BOOSTER_INFO[key].name}`;

export class BoostersView {
  private readonly buttons = new Map<Booster, HTMLButtonElement>();

  constructor(root: HTMLElement, pick: (booster: Booster) => void) {
    for (const key of BOOSTERS) {
      const info = BOOSTER_INFO[key];
      const button = element<HTMLButtonElement>(
        `<button class="booster" data-booster="${key}">${icon(info.icon)}<span>${info.short}</span><b></b></button>`,
      );
      button.addEventListener('click', () => pick(key));
      this.buttons.set(key, button);
      root.append(button);
    }
  }

  update(stock: SaveData['boosters'], armed: Booster | null, locked: boolean): void {
    for (const [key, button] of this.buttons) {
      setHtml(find(button, 'b'), `×${stock[key]}`);
      button.disabled = locked || stock[key] <= 0;
      button.classList.toggle('armed', armed === key);
      button.setAttribute('aria-label', `${BOOSTER_INFO[key].name}, ${stock[key]} left`);
    }
  }
}
