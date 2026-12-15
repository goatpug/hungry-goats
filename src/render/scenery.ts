import type { Atlas } from './atlas';
import type { Layout } from './geometry';

export interface Theme {
  paddock: string;
  path: string;
  pathEdge: string;
  fence: string;
  fenceDark: string;
}

export function readTheme(): Theme {
  const css = getComputedStyle(document.documentElement);
  const read = (name: string): string => css.getPropertyValue(name).trim();
  return {
    paddock: read('--paddock'),
    path: read('--path'),
    pathEdge: read('--path-edge'),
    fence: read('--fence'),
    fenceDark: read('--fence-dark'),
  };
}

/** The parts that never move: dirt path, two fences, a few tufts, the gate. */
export function paintScenery(g: CanvasRenderingContext2D, l: Layout, theme: Theme, atlas: Atlas): void {
  const { ring, left, top, width, height } = l;
  const [x0, y0, x1, y1] = [left - ring, top - ring, left + width + ring, top + height + ring];

  g.fillStyle = theme.path;
  g.beginPath();
  g.roundRect(x0, y0, x1 - x0, y1 - y0, ring * 0.45);
  g.fill();

  g.fillStyle = theme.pathEdge;
  for (let i = 0; i < 220; i++) {
    // Pebbles, scattered the same way on every repaint.
    const along = (i * 0.618034) % 1;
    const across = ((i * 0.414214) % 1) * ring * 0.8 + ring * 0.1;
    const x = x0 + along * (x1 - x0);
    const y = y0 + along * (y1 - y0);
    const spots = [[x, y0 + across], [x, y1 - across], [x0 + across, y], [x1 - across, y]] as const;
    const [px, py] = spots[i % 4]!;
    g.fillRect(px, py, 2, 2);
  }

  g.fillStyle = theme.paddock;
  g.beginPath();
  g.roundRect(left - 2, top - 2, width + 4, height + 4, 5);
  g.fill();
  g.strokeStyle = theme.fence;
  g.lineWidth = 2;
  g.stroke();

  g.strokeStyle = theme.fence;
  g.lineWidth = 3;
  g.beginPath();
  g.roundRect(x0, y0, x1 - x0, y1 - y0, ring * 0.45);
  g.stroke();

  g.fillStyle = theme.fenceDark;
  const post = (x: number, y: number): void => {
    g.fillRect(x - 2.5, y - 2.5, 5, 5);
  };
  const across = Math.max(2, Math.round((x1 - x0) / 34));
  const down = Math.max(2, Math.round((y1 - y0) / 34));
  for (let i = 1; i < across; i++) {
    const x = x0 + ((x1 - x0) * i) / across;
    post(x, y0);
    post(x, y1);
  }
  for (let i = 1; i < down; i++) {
    const y = y0 + ((y1 - y0) * i) / down;
    post(x0, y);
    post(x1, y);
  }

  // The gate is the last station, bottom-right (bottom-left when the loop is reversed).
  const gate = l.stations[l.stations.length - 1]!;
  const size = ring * 0.8;
  g.strokeStyle = theme.fenceDark;
  g.lineWidth = 3;
  g.beginPath();
  g.rect(gate.x - size / 2, gate.y - size / 2, size, size);
  g.moveTo(gate.x - size / 2, gate.y + size / 2);
  g.lineTo(gate.x + size / 2, gate.y - size / 2);
  g.stroke();

  for (const [x, y] of [[x0 + 5, y0 + 5], [x1 - 5, y0 + 5]] as const) {
    g.drawImage(atlas.sprite('tuft', 14), x - 7, y - 7, 14, 14);
  }
}
