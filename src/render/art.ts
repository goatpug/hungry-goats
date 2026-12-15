// The bundled Twemoji art (CC-BY 4.0), so every player sees the same goats.
import goat from '@twemoji/api/assets/svg/1f410.svg?raw';
import red from '@twemoji/api/assets/svg/1f353.svg?raw';
import orange from '@twemoji/api/assets/svg/1f955.svg?raw';
import yellow from '@twemoji/api/assets/svg/1f34b.svg?raw';
import lime from '@twemoji/api/assets/svg/1f34f.svg?raw';
import green from '@twemoji/api/assets/svg/1f966.svg?raw';
import blue from '@twemoji/api/assets/svg/1fad0.svg?raw';
import purple from '@twemoji/api/assets/svg/1f347.svg?raw';
import pink from '@twemoji/api/assets/svg/1f351.svg?raw';
import brown from '@twemoji/api/assets/svg/1f36b.svg?raw';
import tan from '@twemoji/api/assets/svg/1f35e.svg?raw';
import white from '@twemoji/api/assets/svg/1f359.svg?raw';
import black from '@twemoji/api/assets/svg/1fad2.svg?raw';
import can from '@twemoji/api/assets/svg/1f96b.svg?raw';
import rock from '@twemoji/api/assets/svg/1faa8.svg?raw';
import gift from '@twemoji/api/assets/svg/1f381.svg?raw';
import box from '@twemoji/api/assets/svg/1f4e6.svg?raw';
import lock from '@twemoji/api/assets/svg/1f512.svg?raw';
import padlock from '@twemoji/api/assets/svg/1f510.svg?raw';
import zzz from '@twemoji/api/assets/svg/1f4a4.svg?raw';
import donut from '@twemoji/api/assets/svg/1f369.svg?raw';
import slot from '@twemoji/api/assets/svg/1f9fa.svg?raw';
import whistle from '@twemoji/api/assets/svg/1f4ef.svg?raw';
import bomb from '@twemoji/api/assets/svg/1f4a5.svg?raw';
import trash from '@twemoji/api/assets/svg/1f5d1.svg?raw';
import star from '@twemoji/api/assets/svg/2b50.svg?raw';
import heart from '@twemoji/api/assets/svg/1f49a.svg?raw';
import eyes from '@twemoji/api/assets/svg/1f440.svg?raw';
import moai from '@twemoji/api/assets/svg/1f5ff.svg?raw';
import sound from '@twemoji/api/assets/svg/1f50a.svg?raw';
import muted from '@twemoji/api/assets/svg/1f507.svg?raw';
import gear from '@twemoji/api/assets/svg/2699.svg?raw';
import knot from '@twemoji/api/assets/svg/1faa2.svg?raw';
import cw from '@twemoji/api/assets/svg/1f503.svg?raw';
import ccw from '@twemoji/api/assets/svg/1f504.svg?raw';
import trophy from '@twemoji/api/assets/svg/1f3c6.svg?raw';
import seedling from '@twemoji/api/assets/svg/1f331.svg?raw';
import tuft from '@twemoji/api/assets/svg/1f33f.svg?raw';
import post from '@twemoji/api/assets/svg/1fab5.svg?raw';
import play from '@twemoji/api/assets/svg/25b6.svg?raw';
import pause from '@twemoji/api/assets/svg/23f8.svg?raw';
import flag from '@twemoji/api/assets/svg/1f6a9.svg?raw';

export const ART = {
  goat,
  red,
  orange,
  yellow,
  lime,
  green,
  blue,
  purple,
  pink,
  brown,
  tan,
  white,
  black,
  can,
  rock,
  gift,
  box,
  lock,
  padlock,
  zzz,
  donut,
  slot,
  whistle,
  bomb,
  trash,
  star,
  heart,
  eyes,
  moai,
  sound,
  muted,
  gear,
  knot,
  cw,
  ccw,
  trophy,
  seedling,
  tuft,
  post,
  play,
  pause,
  flag,
};

export type IconName = keyof typeof ART;

/** Emoji that turn up in names and captions, swapped for the bundled art. */
export const TEXT_EMOJI: Record<string, IconName> = {
  '💚': 'heart',
  '👀': 'eyes',
  '🗿': 'moai',
  '🐐': 'goat',
  '🍩': 'donut',
};
