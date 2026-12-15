import { CAN, FOODS, ROCK, WRAPPED, baseCode } from '../sim/foods';
import { art } from './assets';
import type { IconName } from './art';

/** Pre-renders every cell type and sprite at device pixel ratio (§14.1). */
export class Atlas {
  private readonly tiles = new Map<number, HTMLCanvasElement>();
  private readonly sprites = new Map<string, HTMLCanvasElement>();

  constructor(
    private readonly cell: number,
    private readonly dpr: number,
    private readonly colorblind: boolean,
  ) {
    for (let code = 1; code <= ROCK; code++) this.tiles.set(code, this.paintTile(code));
    for (let code = 1; code < CAN; code++) this.tiles.set(code | WRAPPED, this.paintTile(code | WRAPPED));
  }

  tile(code: number): HTMLCanvasElement {
    return this.tiles.get(code)!;
  }

  sprite(name: IconName, size: number): HTMLCanvasElement {
    const px = Math.max(1, Math.round(size * this.dpr));
    const key = `${name}:${px}`;
    let canvas = this.sprites.get(key);
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.width = canvas.height = px;
      canvas.getContext('2d')!.drawImage(art(name), 0, 0, px, px);
      this.sprites.set(key, canvas);
    }
    return canvas;
  }

  tint(code: number): string {
    if (code === CAN) return '#9DB0BA';
    if (code === ROCK) return '#6E7276';
    const food = FOODS[code - 1]!;
    return this.colorblind ? food.boosted : food.tint;
  }

  private paintTile(code: number): HTMLCanvasElement {
    const px = Math.max(1, Math.round(this.cell * this.dpr));
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = px;
    const g = canvas.getContext('2d')!;
    const base = baseCode(code);
    const inset = Math.max(0.5, px * 0.025);
    const radius = px * 0.16;

    g.fillStyle = this.tint(base);
    g.beginPath();
    g.roundRect(inset, inset, px - 2 * inset, px - 2 * inset, radius);
    g.fill();
    g.save();
    g.clip();
    g.fillStyle = 'rgba(0,0,0,.14)';
    g.fillRect(0, px * 0.9, px, px * 0.1);
    g.restore();

    const food = base < CAN ? FOODS[base - 1] : undefined;
    const name: IconName = food ? food.id : base === CAN ? 'can' : 'rock';
    const size = px * (food ? 0.76 : 0.8);
    const shift = food && this.colorblind ? -px * 0.07 : 0;
    g.drawImage(art(name), (px - size) / 2 + shift, (px - size) / 2 + shift, size, size);

    if (food && this.colorblind) {
      const box = Math.max(px * 0.46, 8 * this.dpr);
      const rgb = parseInt(food.boosted.slice(1), 16);
      const light = 0.3 * (rgb >> 16) + 0.59 * ((rgb >> 8) & 255) + 0.11 * (rgb & 255) > 140;
      g.fillStyle = light ? '#000' : '#fff';
      g.font = `bold ${box * 0.9}px sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(food.glyph, px - box / 2, px - box / 2 + box * 0.04);
    }

    if (code & WRAPPED) {
      // Crinkled foil with a ribbon, see-through enough to plan around.
      const foil = g.createLinearGradient(0, 0, px, px);
      foil.addColorStop(0, 'rgba(255,255,255,.85)');
      foil.addColorStop(0.3, 'rgba(190,220,235,.3)');
      foil.addColorStop(0.55, 'rgba(255,255,255,.6)');
      foil.addColorStop(1, 'rgba(120,160,185,.35)');
      g.fillStyle = foil;
      g.beginPath();
      g.roundRect(inset, inset, px - 2 * inset, px - 2 * inset, radius);
      g.fill();
      g.strokeStyle = '#12BFD6';
      g.lineWidth = Math.max(1.5, px * 0.1);
      g.stroke();
      const bow = px * 0.42;
      g.drawImage(art('gift'), px - bow, 0, bow, bow);
    }
    return canvas;
  }
}
