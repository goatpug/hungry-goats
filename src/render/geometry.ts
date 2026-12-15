import type { Station } from '../sim/types';

export interface Point {
  x: number;
  y: number;
}

/** A spot on the loop, plus which way the goat there is walking. */
export interface Pose extends Point {
  dx: number;
  dy: number;
  /** Unit vector away from the picture. */
  out: Point;
}

export interface Layout {
  cell: number;
  ring: number;
  left: number;
  top: number;
  width: number;
  height: number;
  goat: number;
  stations: Point[];
}

const MAX_CELL = 46;

/** Fits the picture and its ring into the box (§14.1). */
export function computeLayout(boxW: number, boxH: number, cols: number, rows: number, stations: readonly Station[]): Layout {
  const ring = Math.max(28, Math.min(48, Math.min(boxW, boxH) * 0.105));
  const edge = 4;
  const cell = Math.max(
    3,
    Math.min(MAX_CELL, (boxW - 2 * (ring + edge)) / cols, (boxH - 2 * (ring + edge)) / rows),
  );
  const width = cell * cols;
  const height = cell * rows;
  const left = (boxW - width) / 2;
  const top = (boxH - height) / 2;
  const place = (v: number, count: number, origin: number): number =>
    v < 0 ? origin - ring / 2 : v >= count ? origin + count * cell + ring / 2 : origin + (v + 0.5) * cell;
  return {
    cell,
    ring,
    left,
    top,
    width,
    height,
    goat: ring * 0.9,
    stations: stations.map((s) => ({ x: place(s.x, cols, left), y: place(s.y, rows, top) })),
  };
}

/** position -1 is waiting in the gate; the last index is arriving back at it. */
export function poseAt(layout: Layout, position: number): Pose {
  const { stations } = layout;
  const last = stations.length - 1;
  const clamped = Math.max(-1, Math.min(last, position));
  const from = Math.min(last - 1, Math.floor(clamped));
  const a = stations[from < 0 ? last : from]!;
  const b = stations[from + 1]!;
  const t = clamped - from;
  const x = a.x + (b.x - a.x) * t;
  const y = a.y + (b.y - a.y) * t;
  const dx = Math.sign(b.x - a.x);
  const dy = Math.sign(b.y - a.y);
  const out = dx
    ? { x: 0, y: y > layout.top + layout.height / 2 ? 1 : -1 }
    : { x: x > layout.left + layout.width / 2 ? 1 : -1, y: 0 };
  return { x, y, dx, dy, out };
}

/** The emoji goat faces left. Returns how to turn it, keeping hooves to the outer fence on the sides. */
export function goatTurn({ dx, dy, out }: Pose): { flip: boolean; angle: number } {
  if (!dy) return { flip: dx > 0, angle: 0 };
  return { flip: (dy < 0) === (out.x > 0), angle: out.x < 0 ? Math.PI / 2 : -Math.PI / 2 };
}
