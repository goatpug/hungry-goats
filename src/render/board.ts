import { CAN, EMPTY, FOODS, WRAPPED, codeToDiet } from '../sim/foods';
import type { GameState, SimEvent } from '../sim/types';
import { Atlas } from './atlas';
import { computeLayout, goatTurn, poseAt } from './geometry';
import type { Layout, Point, Pose } from './geometry';
import { Crumbs } from './particles';
import { paintScenery, readTheme } from './scenery';

export interface RenderOptions {
  colorblind: boolean;
  reducedMotion: boolean;
}

/** A bitten tile on its way out. */
interface Remnant {
  cell: number;
  code: number;
  start: number;
  duration: number;
  bomb: boolean;
}

interface Bubble extends Point {
  born: number;
}

interface DrawnGoat extends Pose {
  id: number;
  position: number;
  bob: number;
}

const BITE_MS = 120;
const CHOMP_MS = 140;
const BUBBLE_MS = 600;

/** Draws the board, track and goats. It reads the state and never writes it (§15.3). */
export class BoardRenderer {
  private readonly g: CanvasRenderingContext2D;
  private readonly scenery = document.createElement('canvas');
  private readonly tiles = document.createElement('canvas');
  private readonly tileContext: CanvasRenderingContext2D;
  private readonly crumbs = new Crumbs();
  private readonly chomps = new Map<number, number>();
  private readonly sway = new Map<number, number>();
  private readonly weave = new Map<number, number>();
  private readonly lastSeen = new Map<number, Point>();
  private remnants: Remnant[] = [];
  private bubbles: Bubble[] = [];
  private layout!: Layout;
  private atlas!: Atlas;
  private boxW = 0;
  private boxH = 0;
  private dpr = 1;
  private nextWeave = 1;
  /** The cell under the pointer while a Hay Bomb is being aimed. */
  aim = -1;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private state: GameState,
    private options: RenderOptions,
  ) {
    this.g = canvas.getContext('2d')!;
    this.tileContext = this.tiles.getContext('2d')!;
    this.resize();
  }

  setOptions(options: RenderOptions): void {
    this.options = options;
    if (options.reducedMotion) this.crumbs.clear();
    this.resize();
  }

  resize(): void {
    const box = this.canvas.getBoundingClientRect();
    this.boxW = Math.max(1, box.width);
    this.boxH = Math.max(1, box.height);
    this.dpr = Math.min(3, window.devicePixelRatio || 1);
    const { def } = this.state;
    this.layout = computeLayout(this.boxW, this.boxH, def.width, def.height, def.track.stations);
    this.atlas = new Atlas(this.layout.cell, this.dpr, this.options.colorblind);
    for (const canvas of [this.canvas, this.scenery, this.tiles]) {
      canvas.width = Math.round(this.boxW * this.dpr);
      canvas.height = Math.round(this.boxH * this.dpr);
      canvas.getContext('2d')!.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    }
    paintScenery(this.scenery.getContext('2d')!, this.layout, readTheme(), this.atlas);
    for (let cell = 0; cell < this.state.cells.length; cell++) this.paintCell(cell);
  }

  private cellOrigin(cell: number): Point {
    const { width } = this.state.def;
    const { left, top, cell: size } = this.layout;
    return { x: left + (cell % width) * size, y: top + Math.floor(cell / width) * size };
  }

  private paintCell(cell: number): void {
    const { x, y } = this.cellOrigin(cell);
    const size = this.layout.cell;
    this.tileContext.clearRect(x, y, size, size);
    const code = this.state.cells[cell]!;
    if (code !== EMPTY) this.tileContext.drawImage(this.atlas.tile(code), x, y, size, size);
  }

  /** Animations start when the goat visibly arrives, which is one tick after the event. */
  handle(events: readonly SimEvent[], now: number, tickMs: number): void {
    const animate = !this.options.reducedMotion;
    const arrive = now + tickMs * 0.8;
    const size = this.layout.cell;
    for (const event of events) {
      switch (event.type) {
        case 'GoatSent':
          this.weave.set(event.goatId, (this.nextWeave = -this.nextWeave));
          this.sway.delete(event.goatId);
          this.lastSeen.set(event.goatId, this.layout.stations[this.layout.stations.length - 1]!);
          break;
        case 'Bite':
        case 'CellBombed': {
          this.paintCell(event.cell);
          const bomb = event.type === 'CellBombed';
          const start = bomb ? now : arrive;
          if (!animate) break;
          const unwrapped = event.type === 'Bite' && event.unwrapped;
          const code = unwrapped ? event.food | WRAPPED : event.food;
          this.remnants.push({ cell: event.cell, code, start, duration: bomb ? 240 : BITE_MS, bomb });
          if (event.type === 'Bite') this.chomps.set(event.goatId, start);
          const at = this.cellOrigin(event.cell);
          const color = unwrapped ? '#A9E4EF' : this.atlas.tint(event.food);
          const middle = { x: at.x + size / 2, y: at.y + size / 2 };
          this.crumbs.add(middle, color, Math.max(2, size * 0.17), start, bomb ? 4 : 2 + (event.cell % 2), bomb ? 2 : 1);
          break;
        }
        case 'GoatFull': {
          const at = this.lastSeen.get(event.goatId);
          if (at) this.bubbles.push({ ...at, born: now });
          break;
        }
      }
    }
  }

  /** Win: whatever crumbs are left vanish in one puff. */
  celebrate(now: number): void {
    if (this.options.reducedMotion) return;
    const { left, top, width, height } = this.layout;
    for (let i = 0; i < 70; i++) {
      const at = { x: left + Math.random() * width, y: top + Math.random() * height };
      const tint = FOODS[i % FOODS.length]!.tint;
      this.crumbs.add(at, tint, 3, now + i * 6, 1, 1.6);
    }
  }

  clientPointOf(goat: number): Point | null {
    const at = this.lastSeen.get(goat);
    if (!at) return null;
    const box = this.canvas.getBoundingClientRect();
    return { x: box.left + at.x, y: box.top + at.y };
  }

  gatePoint(): Point {
    const box = this.canvas.getBoundingClientRect();
    const gate = this.layout.stations[this.layout.stations.length - 1]!;
    return { x: box.left + gate.x, y: box.top + gate.y };
  }

  cellAt(clientX: number, clientY: number): number {
    const box = this.canvas.getBoundingClientRect();
    const { left, top, cell } = this.layout;
    const col = Math.floor((clientX - box.left - left) / cell);
    const row = Math.floor((clientY - box.top - top) / cell);
    const { width, height } = this.state.def;
    return col < 0 || row < 0 || col >= width || row >= height ? -1 : row * width + col;
  }

  goatAt(clientX: number, clientY: number): number {
    const box = this.canvas.getBoundingClientRect();
    let best = -1;
    let bestDistance = this.layout.goat * 0.7;
    for (const id of [...this.state.track, ...this.state.pending]) {
      const at = this.lastSeen.get(id);
      if (!at) continue;
      const distance = Math.hypot(clientX - box.left - at.x, clientY - box.top - at.y);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = id;
      }
    }
    return best;
  }

  /** tickProgress is accumulator / tickMs. Goats are drawn between their last two stations. */
  draw(now: number, tickProgress: number): void {
    const { g } = this;
    g.clearRect(0, 0, this.boxW, this.boxH);
    g.drawImage(this.scenery, 0, 0, this.boxW, this.boxH);
    g.drawImage(this.tiles, 0, 0, this.boxW, this.boxH);
    this.drawRemnants(now);
    this.drawGoats(now, tickProgress);
    this.crumbs.draw(g, now);
    this.drawBubbles(now);
    if (this.aim >= 0) this.drawAim();
  }

  private drawRemnants(now: number): void {
    const { g } = this;
    const size = this.layout.cell;
    this.remnants = this.remnants.filter((r) => now < r.start + r.duration);
    for (const { cell, code, start, duration, bomb } of this.remnants) {
      const { x, y } = this.cellOrigin(cell);
      const t = Math.max(0, (now - start) / duration);
      if (t === 0) {
        g.drawImage(this.atlas.tile(code), x, y, size, size);
        continue;
      }
      const scale = bomb ? 1 + t * 0.6 : 1 - t * 0.75;
      g.save();
      g.translate(x + size / 2, y + size / 2);
      g.scale(scale, scale);
      g.globalAlpha = bomb ? 1 - t : 1;
      if (!bomb) {
        // The bite mark: the tile minus three tooth-shaped scoops from one corner.
        const r = size * (0.24 + t * 0.2);
        g.beginPath();
        g.rect(-size, -size, size * 2, size * 2);
        for (const [cx, cy] of [[0.5, -0.5], [0.12, -0.5], [0.5, -0.12]] as const) {
          g.moveTo(cx * size + r, cy * size);
          g.arc(cx * size, cy * size, r, 0, Math.PI * 2);
        }
        g.clip('evenodd');
      }
      g.drawImage(this.atlas.tile(code), -size / 2, -size / 2, size, size);
      g.restore();
    }
  }

  private positions(tickProgress: number): DrawnGoat[] {
    const { track, pending, progress, tick } = this.state;
    const out: DrawnGoat[] = [];
    const bobbing = !this.options.reducedMotion;
    const add = (id: number, position: number, bob: number): void => {
      out.push({ id, position, bob, ...poseAt(this.layout, position) });
    };
    // Back of the queue first, so whoever is leading ends up on top.
    for (let i = pending.length - 1; i >= 0; i--) add(pending[i]!, -1, 0);
    for (let i = track.length - 1; i >= 0; i--) {
      const id = track[i]!;
      const position = progress[id]! - 1 + tickProgress;
      const hop = bobbing && position < this.layout.stations.length - 1;
      const bob = hop ? Math.abs(Math.sin((tick + tickProgress) * Math.PI * 0.5)) * this.layout.goat * 0.08 : 0;
      add(id, position, bob);
    }
    return out;
  }

  private drawGoats(now: number, tickProgress: number): void {
    const goats = this.positions(tickProgress);
    const { goat: size, ring } = this.layout;

    // Neighbours closer than a goat's width weave to either side of the path.
    goats.forEach((goat, i) => {
      const crowded = [goats[i - 1], goats[i + 1]].some(
        (other) => other && Math.hypot(other.x - goat.x, other.y - goat.y) < size * 0.85,
      );
      const target = crowded ? (this.weave.get(goat.id) ?? 1) : 0;
      const eased = (this.sway.get(goat.id) ?? target) * 0.8 + target * 0.2;
      this.sway.set(goat.id, eased);
      goat.x += goat.out.x * eased * ring * 0.18;
      goat.y += goat.out.y * eased * ring * 0.18 - goat.bob;
      this.lastSeen.set(goat.id, { x: goat.x, y: goat.y });
    });

    this.drawRopes(goats);
    for (const goat of goats) this.drawBody(goat, now);
    // Labels go over every body, so a crowd can still be read.
    for (const goat of goats) this.drawLabel(goat);
  }

  private drawRopes(goats: readonly DrawnGoat[]): void {
    const { g } = this;
    g.strokeStyle = '#8A5A2B';
    g.lineWidth = 2.5;
    for (let i = 0; i < goats.length - 1; i++) {
      const a = goats[i]!;
      const b = goats[i + 1]!;
      if (!this.state.def.goats[a.id]!.unit.includes(b.id)) continue;
      const sag = this.options.reducedMotion ? 0 : this.layout.goat * 0.28;
      g.beginPath();
      g.moveTo(a.x, a.y);
      g.quadraticCurveTo((a.x + b.x) / 2 + a.out.x * sag, (a.y + b.y) / 2 + a.out.y * sag + sag * 0.3, b.x, b.y);
      g.stroke();
    }
  }

  private drawBody(goat: DrawnGoat, now: number): void {
    const { g } = this;
    const size = this.layout.goat;
    const info = this.state.def.goats[goat.id]!;
    const asleep = this.state.appetite[goat.id] === 0;
    const { flip, angle } = goatTurn(goat);
    let scale = 1;
    const since = now - (this.chomps.get(goat.id) ?? -Infinity);
    if (since >= 0 && since < CHOMP_MS) scale = 1 + 0.22 * Math.sin((since / CHOMP_MS) * Math.PI);

    g.save();
    g.translate(goat.x, goat.y);
    g.rotate(angle + (asleep ? 0.35 : 0));
    g.scale(flip ? -scale : scale, scale);
    if (asleep) g.globalAlpha = 0.65;
    g.drawImage(this.atlas.sprite('goat', size), -size / 2, -size / 2, size, size);
    if (info.kind === 'junkyard') {
      const hat = size * 0.42;
      g.drawImage(this.atlas.sprite('trash', hat), -size * 0.46, -size * 0.64, hat, hat);
    }
    g.restore();
  }

  private drawLabel(goat: DrawnGoat): void {
    const { g } = this;
    const size = this.layout.goat;
    const { x: ox, y: oy } = goat.out;
    const inward = (this.sway.get(goat.id) ?? 0) < -0.5;
    const reach = size * (inward ? -0.46 : 0.34);
    const height = Math.max(16, size * 0.52);
    let x = goat.x + ox * reach;
    const y = Math.max(height / 2 + 1, Math.min(this.boxH - height / 2 - 1, goat.y + oy * reach));

    if (this.state.appetite[goat.id] === 0) {
      g.drawImage(this.atlas.sprite('zzz', height), x - height / 2, y - height / 2, height, height);
      return;
    }
    const text = String(this.state.appetite[goat.id]);
    g.font = `800 ${height * 0.8}px system-ui, sans-serif`;
    const width = height + g.measureText(text).width + height * 0.3;
    x = Math.max(width / 2 + 1, Math.min(this.boxW - width / 2 - 1, x));
    g.fillStyle = '#FFFDF5';
    g.strokeStyle = '#3B2A1E';
    g.lineWidth = 1.2;
    g.beginPath();
    g.roundRect(x - width / 2, y - height / 2, width, height, height / 2);
    g.fill();
    g.stroke();

    const code = this.state.def.goats[goat.id]!.food;
    const food = codeToDiet(code);
    const pic = height * 0.92;
    const left = x - width / 2 + height * 0.14;
    g.drawImage(this.atlas.sprite(food, pic), left, y - pic / 2, pic, pic);
    g.fillStyle = '#3B2A1E';
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillText(text, left + pic + height * 0.1, y + height * 0.04);

    if (this.options.colorblind && code < CAN) {
      g.font = `800 ${height * 0.55}px sans-serif`;
      g.fillText(FOODS[code - 1]!.glyph, left - height * 0.1, y - height * 0.32);
    }
  }

  private drawBubbles(now: number): void {
    const { g } = this;
    this.bubbles = this.bubbles.filter((b) => now - b.born < BUBBLE_MS);
    for (const { x, y, born } of this.bubbles) {
      const t = (now - born) / BUBBLE_MS;
      const rise = this.options.reducedMotion ? 22 : 22 + t * 18;
      // Kept inside the canvas: goats on the right-hand side burp too.
      const cx = Math.max(26, Math.min(this.boxW - 26, x));
      const cy = Math.max(12, y - rise);
      g.globalAlpha = Math.min(1, (1 - t) * 3);
      g.fillStyle = '#FFFDF5';
      g.beginPath();
      g.roundRect(cx - 24, cy - 10, 48, 20, 10);
      g.fill();
      g.fillStyle = '#3B2A1E';
      g.font = 'italic 800 12px system-ui, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('*burp*', cx, cy + 1);
    }
    g.globalAlpha = 1;
  }

  private drawAim(): void {
    const { g } = this;
    const { width, height } = this.state.def;
    const { left, top, cell } = this.layout;
    const col = this.aim % width;
    const row = Math.floor(this.aim / width);
    const x0 = Math.max(0, col - 1);
    const y0 = Math.max(0, row - 1);
    const w = Math.min(width, col + 2) - x0;
    const h = Math.min(height, row + 2) - y0;
    g.fillStyle = 'rgba(255,80,20,.3)';
    g.strokeStyle = '#E8380D';
    g.lineWidth = 3;
    g.fillRect(left + x0 * cell, top + y0 * cell, w * cell, h * cell);
    g.strokeRect(left + x0 * cell, top + y0 * cell, w * cell, h * cell);
  }
}
