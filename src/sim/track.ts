import type { Direction, Side, Station, Track } from './types';

/**
 * Builds the loop of §4.2. Index 0 is the entry station and the last index is the gate.
 * Counter-clockwise is the clockwise loop mirrored left to right.
 */
export function buildTrack(width: number, height: number, direction: Direction = 'cw'): Track {
  const ccw = direction === 'ccw';
  const stations: Station[] = [];

  const add = (side: Side, cx: number, cy: number, dx = 0, dy = 0): void => {
    const x = ccw ? width - 1 - cx : cx;
    const stepX = ccw ? -dx : dx;
    const line: number[] = [];
    if (side !== 'corner') {
      for (let c = x + stepX, r = cy + dy; c >= 0 && c < width && r >= 0 && r < height; c += stepX, r += dy) {
        line.push(r * width + c);
      }
    }
    const actual = ccw && side === 'L' ? 'R' : ccw && side === 'R' ? 'L' : side;
    const index = side === 'corner' ? -1 : side === 'B' || side === 'T' ? x : cy;
    stations.push({ side: actual, index, line, x, y: cy });
  };

  for (let c = width - 1; c >= 0; c--) add('B', c, height, 0, -1);
  add('corner', -1, height);
  for (let r = height - 1; r >= 0; r--) add('L', -1, r, 1, 0);
  add('corner', -1, -1);
  for (let c = 0; c < width; c++) add('T', c, -1, 0, 1);
  add('corner', width, -1);
  for (let r = 0; r < height; r++) add('R', width, r, -1, 0);
  add('corner', width, height);

  const watchers = new Int16Array(width * height * 4);
  const seen = new Uint8Array(width * height);
  stations.forEach((station, s) => {
    for (const cell of station.line) watchers[cell * 4 + seen[cell]!++] = s;
  });
  return { stations, length: stations.length, watchers };
}
