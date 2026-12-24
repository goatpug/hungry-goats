import type { GameState } from './types';

/** A fast copy for lookahead. The immutable def is shared. */
export function cloneState(s: GameState): GameState {
  return {
    def: s.def,
    tick: s.tick,
    status: s.status,
    lossReason: s.lossReason,
    overflow: s.overflow,
    resume: s.resume,
    rush: s.rush,
    cells: s.cells.slice(),
    exposed: s.exposed.slice(),
    left: s.left.slice(),
    unitsLeft: s.unitsLeft,
    extinct: s.extinct,
    where: s.where.slice(),
    appetite: s.appetite.slice(),
    progress: s.progress.slice(),
    stubborn: s.stubborn.slice(),
    revealed: s.revealed.slice(),
    sendBites: s.sendBites.slice(),
    lanes: s.lanes.map((lane) => lane.slice()),
    track: s.track.slice(),
    pending: s.pending.slice(),
    pen: s.pen.slice(),
    locked: s.locked.slice(),
    penPeak: s.penPeak,
    boostersUsed: s.boostersUsed,
    sends: s.sends,
    wastedSends: s.wastedSends,
  };
}
