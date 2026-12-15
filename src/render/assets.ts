import { FOODS } from '../sim/foods';
import { ART } from './art';
import type { IconName } from './art';

const images = {} as Record<IconName, HTMLImageElement>;

/** In the emoji's 36-unit box. Half of it shows, the rest is under the art. */
const OUTLINE_WIDTH = 4.4;

/**
 * Most food emoji are the color of their own tile (that's the point of the tints), so they
 * melt into it. This lays a fattened copy of the silhouette behind the untouched art, which
 * gives an outside edge and no lines across the middle.
 */
function outlined(svg: string, color: string): string {
  const inner = svg.slice(svg.indexOf('>') + 1, svg.lastIndexOf('</svg>'));
  const silhouette = inner.replace(/ (fill|stroke|stroke-width)="[^"]*"/g, '');
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-2.5 -2.5 41 41">' +
    `<g fill="${color}" stroke="${color}" stroke-width="${OUTLINE_WIDTH}" stroke-linejoin="round">${silhouette}</g>` +
    `${inner}</svg>`
  );
}

const OUTLINES = new Map<string, string>(FOODS.map((food) => [food.id, food.outline]));

// Twemoji SVGs have only a viewBox, and Firefox won't drawImage those without a size.
const dataUri = (svg: string): string =>
  `data:image/svg+xml,${encodeURIComponent(svg.replace('<svg ', '<svg width="144" height="144" '))}`;

export async function loadArt(): Promise<void> {
  const rules: string[] = [];
  const loads = (Object.entries(ART) as [IconName, string][]).map(([name, svg]) => {
    const outline = OUTLINES.get(name);
    const src = dataUri(outline ? outlined(svg, outline) : svg);
    rules.push(`.ico-${name}{background-image:url("${src}")}`);
    const image = new Image();
    images[name] = image;
    return new Promise<void>((resolve) => {
      image.onload = () => resolve();
      image.onerror = () => resolve();
      image.src = src;
    });
  });
  const style = document.createElement('style');
  style.textContent = rules.join('\n');
  document.head.append(style);
  await Promise.all(loads);
}

export const artUrl = (name: IconName): string => images[name].src;
export const art = (name: IconName): HTMLImageElement => images[name];
