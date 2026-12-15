import { levelMechanics } from '../gen/mechanics';
import type { Mechanic } from '../gen/mechanics';
import type { IconName } from '../render/art';
import type { Level } from '../sim/types';
import type { App } from './app';
import { openDialog } from './dialog';
import { icon } from './html';

interface Card {
  title: string;
  cartoon: IconName[];
  /** Two sentences, max (§9). */
  text: string;
}

const CARDS: Record<Mechanic | 'basics' | 'pen', Card> = {
  basics: {
    title: 'Tap to munch',
    cartoon: ['lime', 'goat', 'heart'],
    text: 'Tap the front goat in a line and it walks one lap, eating the outside pieces of the food it craves. The number is how hungry it is.',
  },
  pen: {
    title: 'The pen is small',
    cartoon: ['goat', 'post', 'goat'],
    text: 'A goat that finishes its lap still hungry waits in the pen, and you can tap it to go again. If the pen overflows, you lose.',
  },
  buddy: {
    title: 'Buddy goats',
    cartoon: ['goat', 'knot', 'goat'],
    text: 'These goats are tied together and go everywhere as a unit. They only leave when all of them are full, and each one needs a pen slot.',
  },
  mystery: {
    title: 'Mystery goats',
    cartoon: ['box', 'eyes'],
    text: "There's a goat in the box. You'll find out what it wants when it gets to the front of its line.",
  },
  wrapped: {
    title: 'Wrapped snacks',
    cartoon: ['gift', 'goat', 'tan'],
    text: 'Shiny tiles take two bites. The first eats the wrapper, because of course it does.',
  },
  cans: {
    title: 'Junkyard Goats',
    cartoon: ['can', 'goat', 'trash'],
    text: "Tin cans block regular goats. Goats in trash-can hats eat only cans, so they're the only goats doing what goats are famous for.",
  },
  rocks: {
    title: 'Rocks',
    cartoon: ['rock', 'goat', 'rock'],
    text: "Nobody eats rocks, and nobody can reach past one. You don't need to clear them to win.",
  },
  stubborn: {
    title: 'Stubborn goats',
    cartoon: ['post', 'lock', 'goat'],
    text: "This goat is tied to a post and won't budge. The number drops every time you send another goat.",
  },
  locked: {
    title: 'Locked pen slots',
    cartoon: ['padlock', 'goat'],
    text: 'Padlocked slots open once enough of the picture is eaten. An Extra Pen Slot hay bale opens one right away.',
  },
  ccw: {
    title: 'The other way. For drama.',
    cartoon: ['goat', 'ccw'],
    text: 'This loop runs counter-clockwise, so the gate is bottom-left. The bottom edge still gets eaten first.',
  },
};

/** One card per new thing, the first time it turns up. */
export function showNewCards(app: App, level: Level, position: number, done: () => void): void {
  const wanted: (keyof typeof CARDS)[] = levelMechanics(level);
  if (position === 0) wanted.unshift('basics');
  if (position === 1) wanted.unshift('pen');
  const queue = wanted.filter((key) => !app.save.seen.includes(key));

  const next = (): void => {
    const key = queue.shift();
    if (!key) {
      done();
      return;
    }
    const card = CARDS[key];
    const seen = (): void => {
      app.save.seen.push(key);
      app.persist();
      next();
    };
    openDialog(app, {
      title: card.title,
      className: 'card',
      body: `<div class="cartoon">${card.cartoon.map((name) => icon(name)).join('')}</div><p>${card.text}</p>`,
      buttons: [{ label: 'Got it', kind: 'primary', run: seen }],
      dismiss: seen,
    });
  };
  next();
}
