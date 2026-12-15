import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { path, readJson } from './common';
import type { PictureSource } from './types';

interface EmojiData {
  label: string;
  hexcode: string;
  group?: number;
}

const SVG_DIR = 'node_modules/@twemoji/api/assets/svg';
const GROUPS: Record<number, string> = {
  0: 'smileys', 1: 'people', 3: 'animals', 4: 'food', 5: 'travel', 6: 'activities', 7: 'objects',
};
/** Gendered single codepoints that have a neutral twin, or where one of a pair is kept. */
const GENDERED = new Set([
  '1f466', '1f467', '1f468', '1f469', '1f474', '1f475', '1f478', '1f934', '1f930', '1fac3',
  '1f46b', '1f46c', '1f46d', '1f57a', '1f936',
]);

interface Denylist {
  religious: string[];
  flags: string[];
  sharonsCall: string[];
}

export const loadDenylist = (): Denylist => readJson(path('factory/denylist.json'));

/** Twemoji drops the FE0F selector from file names unless the emoji is a ZWJ sequence. */
function svgName(hexcode: string): string | null {
  const full = hexcode.toLowerCase();
  for (const name of [full, full.replaceAll('-fe0f', '')]) {
    if (existsSync(path(SVG_DIR, `${name}.svg`))) return name;
  }
  return null;
}

export function listEmoji(): PictureSource[] {
  const data = readJson<EmojiData[]>(path('node_modules/emojibase-data/en/data.json'));
  const lists = loadDenylist();
  const denied = new Set([...lists.religious, ...lists.flags]);
  const out: PictureSource[] = [];
  for (const { label, hexcode, group } of data) {
    const category = GROUPS[group ?? -1];
    if (!category) continue; // components, symbols, flags, regional letters
    const parts = hexcode.toLowerCase().split('-');
    if (parts.some((part) => part === '2640' || part === '2642' || part === '27a1')) continue;
    if (parts.length > 1 && parts.some((part) => part === '1f468' || part === '1f469')) continue;
    const key = svgName(hexcode);
    if (!key || GENDERED.has(key) || denied.has(key) || denied.has(parts[0]!)) continue;
    out.push({ key, kind: 'emoji', label, category });
  }
  return out;
}

export function listPngs(): PictureSource[] {
  if (!existsSync(path('factory/png'))) return [];
  return readdirSync(path('factory/png'))
    .filter((name) => /^[a-z0-9][a-z0-9-]*\.png$/.test(name))
    .sort()
    .map((name) => {
      const key = name.slice(0, -4);
      return { key, kind: 'png', label: key.replaceAll('-', ' '), category: 'png' };
    });
}

export function sourceSvg({ key, kind }: PictureSource): string {
  if (!/^[a-z0-9-]+$/.test(key)) throw new Error(`Bad source key ${key}`);
  if (kind === 'emoji') return readFileSync(path(SVG_DIR, `${key}.svg`), 'utf8');
  const data = readFileSync(path('factory/png', `${key}.png`)).toString('base64');
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">' +
    `<image width="100" height="100" image-rendering="optimizeSpeed" href="data:image/png;base64,${data}"/></svg>`
  );
}
