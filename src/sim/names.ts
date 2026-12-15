import { hashString, mulberry32, shuffle } from './rng';

export const GOAT_NAMES = [
  'Baaarbara', 'Sir Chews-a-Lot', 'Gary', 'Gertrude', 'Kevin', 'Goatrick Swayze', 'Chewbacca', 'Linda',
  'Vincent van Goat', 'Billy Eyelash', 'Selena Goatmez', 'Goatye West', 'Hoofie Goldberg', 'Meryl Bleat',
  'Nanny McPhee-eed', 'Baart Simpson', 'Goatzilla', 'Doug', 'Susan', 'Hornelius', 'Angora Lansbury',
  'Oat Milk Margaret', 'Bleatrix Potter', 'Goat Malone', 'Kid Cudi', 'Feta Franklin', 'Chèvre Chase',
  'Hairy Styles', 'Lord Nibblesworth', 'Deborah', 'Steve from Accounting', 'Goatan Ramsay', 'Pam',
  'Baaad Bunny', 'Leonardo DiCapr-io', 'Edgar Allan Goat', 'Tin Can Tina', 'Moe the Lawn', 'Brenda',
  'Margaret Hatcher', 'Cud Vonnegut', 'Scapegoat Scott', 'Dame Judi Trench', 'Phil', 'Gouda Meir',
  'Alpine Ginsberg', 'Butthead', 'Goatorade', 'Janet', 'Pygmy Stardust', 'The Artist Formerly Known as Hay',
  'Ruminating Ruth', 'Greg (Just Greg)', 'Frida Kahlorie', 'Elvis Grazely', 'Countess Chompula', 'Dolly Parsnip',
  'Professor Munch', 'Todd', 'Goatholomew',
] as const;

export function pickNames(levelId: string, count: number): string[] {
  const rng = mulberry32(hashString(`names:${levelId}`));
  const names: string[] = [];
  while (names.length < count) names.push(...shuffle(GOAT_NAMES, rng));
  return names.slice(0, count);
}
