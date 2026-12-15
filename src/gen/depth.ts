import { EMPTY, ROCK, WRAPPED } from '../sim/foods';
import type { Board } from '../sim/grid';
import { buildTrack } from '../sim/track';
import type { Direction } from '../sim/types';

export interface Exposure {
  /** Things in the way on the clearest side. Infinity when rocks block every side. */
  depth: Float64Array;
  /** Where on the lap (0..1) that clearest side comes round first. */
  arrival: Float64Array;
}

/** §13.3 step 1. */
export function exposure(board: Board, direction: Direction = 'cw'): Exposure {
  const { width, height, cells } = board;
  const track = buildTrack(width, height, direction);
  const depth = new Float64Array(cells.length).fill(Infinity);
  const arrival = new Float64Array(cells.length).fill(1);
  track.stations.forEach((station, index) => {
    let blocking = 0;
    for (const cell of station.line) {
      const value = cells[cell]!;
      if (value === ROCK) break;
      if (value === EMPTY) continue;
      if (blocking < depth[cell]!) {
        depth[cell] = blocking;
        arrival[cell] = index / track.length;
      }
      blocking += value & WRAPPED ? 2 : 1;
    }
  });
  return { depth, arrival };
}
