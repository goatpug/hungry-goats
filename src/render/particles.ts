import type { Point } from './geometry';

interface Crumb extends Point {
  vx: number;
  vy: number;
  born: number;
  life: number;
  size: number;
  color: string;
}

const GRAVITY = 420;

export class Crumbs {
  private list: Crumb[] = [];

  add(at: Point, color: string, size: number, born: number, count: number, force = 1): void {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = (30 + Math.random() * 70) * force;
      this.list.push({
        x: at.x,
        y: at.y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 50 * force,
        born,
        life: 260 + Math.random() * 220,
        size: size * (0.7 + Math.random() * 0.7),
        color,
      });
    }
  }

  clear(): void {
    this.list = [];
  }

  draw(g: CanvasRenderingContext2D, now: number): void {
    if (!this.list.length) return;
    this.list = this.list.filter((c) => now < c.born + c.life);
    for (const c of this.list) {
      if (now < c.born) continue;
      const t = (now - c.born) / 1000;
      g.globalAlpha = 1 - (now - c.born) / c.life;
      g.fillStyle = c.color;
      g.fillRect(c.x + c.vx * t, c.y + c.vy * t + (GRAVITY * t * t) / 2, c.size, c.size);
    }
    g.globalAlpha = 1;
  }
}
