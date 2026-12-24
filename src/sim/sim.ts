import { CAN, baseCode, cellUnits, dietCode, isEdible } from './foods';
import { parseGrid } from './grid';
import { pickNames } from './names';
import { hashString } from './rng';
import { biteTarget, eatUnit, firstSolid, freeSlots, hasRoom, isStalled, rushDue, sendBlocker, unitFull } from './rules';
import { buildTrack } from './track';
import type { Action, ActionResult, GameState, Goat, LaneGoat, Level, LevelDef, Replay, SimEvent } from './types';
import { Where } from './types';

/** Null when nobody is listening, which is how the bots keep the sim cheap. */
type Sink = SimEvent[] | null;

export function createState(level: Level): GameState {
  const { width, height, cells } = parseGrid(level.grid, level.legend);
  const track = buildTrack(width, height, level.direction);

  const specs: LaneGoat[] = [];
  const units: number[][] = [];
  const lanes = level.lanes.map((lane) => {
    const ids: number[] = [];
    let group: string | undefined;
    for (const spec of lane) {
      const id = specs.length;
      specs.push(spec);
      ids.push(id);
      if (spec.group && spec.group === group) units[units.length - 1]!.push(id);
      else units.push([id]);
      group = spec.group;
    }
    return ids;
  });
  const unitOf: number[][] = [];
  for (const unit of units) for (const id of unit) unitOf[id] = unit;

  const names = pickNames(level.id, specs.length);
  const goats: Goat[] = specs.map((spec, id) => ({
    id,
    name: names[id]!,
    food: dietCode(spec.food),
    appetite: spec.appetite,
    kind: spec.food === 'can' ? 'junkyard' : 'normal',
    unit: unitOf[id]!,
    mystery: !!spec.mystery,
    stubborn: spec.stubborn ?? 0,
  }));

  const left = new Int32Array(CAN + 1);
  let totalUnits = 0;
  for (const cell of cells) {
    if (!isEdible(cell)) continue;
    const units = cellUnits(cell);
    left[baseCode(cell)]! += units;
    totalUnits += units;
  }

  const def: LevelDef = {
    id: level.id,
    width,
    height,
    track,
    goats,
    penSlots: level.penSlots,
    trackCap: level.trackCap,
    unlockAt: level.unlockAt ?? 0.5,
    tickMs: level.tickMs ?? 70,
    totalUnits,
  };
  const count = goats.length;
  const lockedCount = level.lockedPenSlots ?? 0;
  const state: GameState = {
    def,
    tick: 0,
    status: 'playing',
    lossReason: null,
    overflow: -1,
    resume: false,
    rush: false,
    cells,
    exposed: Int16Array.from(track.stations, (station) => firstSolid(cells, station.line)),
    left,
    unitsLeft: totalUnits,
    extinct: 0,
    where: new Uint8Array(count),
    appetite: Int16Array.from(goats, (g) => g.appetite),
    progress: new Int16Array(count).fill(-1),
    stubborn: Int16Array.from(goats, (g) => g.stubborn),
    revealed: Uint8Array.from(goats, (g) => (g.mystery ? 0 : 1)),
    sendBites: new Int16Array(count),
    lanes,
    track: [],
    pending: [],
    pen: new Array<number>(level.penSlots).fill(-1),
    locked: Array.from({ length: level.penSlots }, (_, i) => i >= level.penSlots - lockedCount),
    penPeak: 0,
    boostersUsed: 0,
    sends: 0,
    wastedSends: 0,
  };
  revealFronts(state, null);
  return state;
}

function revealFronts(s: GameState, out: Sink): void {
  for (const lane of s.lanes) {
    if (!lane.length) continue;
    for (const id of s.def.goats[lane[0]!]!.unit) reveal(s, id, out);
  }
}

function reveal(s: GameState, id: number, out: Sink): void {
  if (s.revealed[id]) return;
  s.revealed[id] = 1;
  out?.push({ type: 'MysteryRevealed', goatId: id });
}

/** Takes a whole unit out of wherever it is. A unit is never split across places. */
function detach(s: GameState, unit: readonly number[], out: Sink): void {
  const first = unit[0]!;
  const inUnit = (id: number): boolean => unit.includes(id);
  switch (s.where[first] as Where) {
    case Where.Lane:
      for (const lane of s.lanes) {
        const at = lane.indexOf(first);
        if (at < 0) continue;
        lane.splice(at, unit.length);
        if (at === 0) revealFronts(s, out);
        break;
      }
      break;
    case Where.Pen:
      for (let i = 0; i < s.pen.length; i++) if (inUnit(s.pen[i]!)) s.pen[i] = -1;
      break;
    case Where.Pending:
    case Where.Track:
      // A group that is still filing on is split between these two lists.
      s.track = s.track.filter((id) => !inUnit(id));
      s.pending = s.pending.filter((id) => !inUnit(id));
      break;
  }
}

function penUp(s: GameState, unit: readonly number[], out: Sink): void {
  detach(s, unit, out);
  const open = (slot: number): boolean => slot < s.pen.length && s.pen[slot]! < 0 && !s.locked[slot];
  // Keep yoked goats side by side when there's a run of free slots for them.
  let start = 0;
  for (let i = 0; i < s.pen.length; i++) {
    if (unit.every((_, k) => open(i + k))) {
      start = i;
      break;
    }
  }
  for (const id of unit) {
    let slot = start;
    while (!open(slot)) slot = (slot + 1) % s.pen.length;
    s.pen[slot] = id;
    s.where[id] = Where.Pen;
    out?.push({ type: 'GoatToPen', goatId: id, slot });
  }
  let used = 0;
  for (const id of s.pen) if (id >= 0) used++;
  if (used > s.penPeak) s.penPeak = used;
}

/** Step 5: units with every member full leave the track. */
function settleFull(s: GameState, out: Sink): void {
  for (let i = 0; i < s.track.length; i++) {
    const id = s.track[i]!;
    if (s.appetite[id] !== 0) continue;
    const unit = s.def.goats[id]!.unit;
    if (!unitFull(s, unit)) continue;
    detach(s, unit, out);
    for (const member of unit) {
      const from = s.where[member] as Where;
      s.where[member] = Where.Gone;
      out?.push({ type: 'GoatFull', goatId: member, from });
    }
    i = -1; // the list was rebuilt
  }
}

/** Step 6. A satisfied member of a group stays yoked until the whole group is satisfied. */
function settleExtinction(s: GameState, out: Sink): void {
  if (!s.extinct) return;
  const gone = s.extinct;
  s.extinct = 0;
  const leaving: number[] = [];
  for (const goat of s.def.goats) {
    if (!(gone & (1 << goat.food)) || s.where[goat.id] === Where.Gone || s.appetite[goat.id] === 0) continue;
    s.appetite[goat.id] = 0;
    if (unitFull(s, goat.unit)) leaving.push(goat.id);
    else out?.push({ type: 'GoatSatisfiedByExtinction', goatId: goat.id, from: s.where[goat.id] as Where, left: false });
  }
  for (const id of leaving) {
    const unit = s.def.goats[id]!.unit;
    if (s.where[id] === Where.Gone) continue;
    detach(s, unit, out);
    for (const member of unit) {
      const from = s.where[member] as Where;
      s.where[member] = Where.Gone;
      out?.push({ type: 'GoatSatisfiedByExtinction', goatId: member, from, left: true });
    }
  }
}

function settleUnlocks(s: GameState, out: Sink): void {
  if (!s.locked.includes(true)) return;
  if (s.def.totalUnits - s.unitsLeft < s.def.unlockAt * s.def.totalUnits) return;
  for (let slot = 0; slot < s.locked.length; slot++) {
    if (!s.locked[slot]) continue;
    s.locked[slot] = false;
    out?.push({ type: 'PenSlotUnlocked', slot });
  }
}

function settleWin(s: GameState, out: Sink): void {
  if (s.unitsLeft > 0) return;
  // Extinction has already satisfied and removed every goat whose food existed.
  // This catches goats whose food was never in the picture.
  for (const goat of s.def.goats) {
    if (s.where[goat.id] === Where.Gone) continue;
    detach(s, goat.unit, out);
    for (const id of goat.unit) {
      s.appetite[id] = 0;
      s.where[id] = Where.Gone;
    }
  }
  s.status = 'won';
  out?.push({ type: 'Won' });
}

/**
 * §8.4: everybody still waiting boards at once. From here laps never end, so nobody can
 * reach the pen and the level can't be lost.
 */
function settleRush(s: GameState, out: Sink): void {
  if (s.status !== 'playing' || !rushDue(s)) return;
  s.rush = true;
  out?.push({ type: 'RushStarted' });
  for (const goat of s.def.goats) {
    const from = s.where[goat.id] as Where;
    if (goat.unit[0] !== goat.id || (from !== Where.Lane && from !== Where.Pen)) continue;
    board(s, goat.unit, from, out);
  }
}

/**
 * Laps don't end in the rush, so somebody may be coming round as the next goat steps on.
 * A unit waits for a gap that fits all of it. Once it has started, it keeps going.
 */
function canEnter(s: GameState): boolean {
  if (!s.rush) return true;
  const id = s.pending[0]!;
  const { unit } = s.def.goats[id]!;
  if (unit[0] !== id) return true;
  return s.track.every((other) => {
    const at = s.progress[other]!;
    return at > 0 && at <= s.def.track.length - unit.length;
  });
}

function lose(s: GameState, reason: 'penOverflow' | 'stall', out: Sink): void {
  s.status = 'lost';
  s.lossReason = reason;
  out?.push({ type: 'Lost', reason });
}

function bite(s: GameState, id: number, out: Sink): boolean {
  const cell = biteTarget(s, id);
  if (cell < 0) return false;
  const before = s.cells[cell]!;
  eatUnit(s, cell);
  s.appetite[id]!--;
  s.sendBites[s.def.goats[id]!.unit[0]!]!++;
  out?.push({ type: 'Bite', goatId: id, cell, food: baseCode(before), unwrapped: before !== baseCode(before) });
  return s.appetite[id] === 0;
}

/** One tick, in the order §4.4 fixes. */
export function advance(s: GameState, out: Sink): void {
  if (s.status !== 'playing') return;
  s.tick++;

  if (s.resume) {
    s.resume = false; // this tick already moved and resolved its lap
  } else {
    // 2. Move.
    const { length } = s.def.track;
    for (const id of s.track) {
      s.progress[id]!++;
      if (s.rush && s.progress[id]! >= length) s.progress[id]! -= length;
    }

    // 3. Lap completion. One goat enters per tick, so at most one can finish per tick.
    const gate = length - 1;
    for (let i = 0; i < s.track.length && !s.rush; i++) {
      const id = s.track[i]!;
      if (s.progress[id] !== gate) continue;
      const unit = s.def.goats[id]!.unit;
      if (id !== unit[unit.length - 1]) break;
      if (s.sendBites[unit[0]!] === 0) s.wastedSends++;
      if (freeSlots(s) < unit.length) {
        s.overflow = id;
        lose(s, 'penOverflow', out);
        return;
      }
      penUp(s, unit, out);
      break;
    }
  }

  // 4. Bites, leader first. 5. Full. 6. Extinction.
  let anyFull = false;
  for (let i = 0; i < s.track.length; i++) if (bite(s, s.track[i]!, out)) anyFull = true;
  if (anyFull) settleFull(s, out);
  settleExtinction(s, out);

  // 7. Entry. Outside the rush, everybody just moved, so the entry station is always free. A goat
  // bites as it steps on; otherwise it would never bite at the first station.
  if (s.pending.length && canEnter(s)) {
    const id = s.pending.shift()!;
    s.track.push(id);
    s.where[id] = Where.Track;
    s.progress[id] = 0;
    out?.push({ type: 'GoatEntered', goatId: id });
    if (bite(s, id, out)) settleFull(s, out);
    settleExtinction(s, out);
  }
  settleUnlocks(s, out);

  // 8. Win, then the rush, then the stall safety net.
  settleWin(s, out);
  settleRush(s, out);
  if (s.status === 'playing' && !s.track.length && !s.pending.length && isStalled(s)) lose(s, 'stall', out);
}

export function step(s: GameState): SimEvent[] {
  const events: SimEvent[] = [];
  advance(s, events);
  return events;
}

/** Moves a unit from its lane or the pen into the entry queue. */
function board(s: GameState, unit: readonly number[], from: Where, out: Sink): void {
  detach(s, unit, out);
  for (const id of unit) {
    reveal(s, id, out);
    s.where[id] = Where.Pending;
    s.progress[id] = -1;
    s.stubborn[id] = 0;
    s.pending.push(id);
    out?.push({ type: 'GoatSent', goatId: id, from });
  }
  s.sendBites[unit[0]!] = 0;
}

/** Sends a unit. The caller has already checked that it may go. */
export function sendUnit(s: GameState, goat: number, out: Sink): void {
  const { unit } = s.def.goats[goat]!;
  board(s, unit, s.where[goat] as Where, out);
  for (let id = 0; id < s.stubborn.length; id++) {
    const knots = s.stubborn[id]!;
    if (knots === 0) continue;
    s.stubborn[id] = Math.max(0, knots - unit.length);
    if (s.stubborn[id] === 0) out?.push({ type: 'StubbornReleased', goatId: id });
  }
  s.sends++;
}

function addSlot(s: GameState, out: Sink): void {
  const slot = s.locked.indexOf(true);
  if (slot >= 0) {
    s.locked[slot] = false;
    out?.push({ type: 'PenSlotUnlocked', slot });
  } else {
    s.pen.push(-1);
    s.locked.push(false);
  }
  s.boostersUsed++;
}

/** Pen slots a revive would cost, or 0 if this isn't a revivable loss. */
export function reviveCost(s: GameState): number {
  if (s.status !== 'lost' || s.overflow < 0) return 0;
  return s.def.goats[s.overflow]!.unit.length - freeSlots(s);
}

/** Applies a player action now, i.e. before the next tick. A rejection changes nothing. */
export function applyAction(s: GameState, action: Action): ActionResult {
  const out: SimEvent[] = [];
  if (action.type === 'revive') {
    const cost = reviveCost(s);
    if (cost <= 0) return { ok: false, reason: 'over' };
    for (let i = 0; i < cost; i++) addSlot(s, out);
    penUp(s, s.def.goats[s.overflow]!.unit, out);
    s.status = 'playing';
    s.lossReason = null;
    s.overflow = -1;
    s.resume = true;
    return { ok: true, events: out };
  }
  if (s.status !== 'playing') return { ok: false, reason: 'over' };
  if (s.rush) return { ok: false, reason: 'rush' };

  switch (action.type) {
    case 'send': {
      const reason = sendBlocker(s, action.goat);
      if (reason) return { ok: false, reason };
      sendUnit(s, action.goat, out);
      break;
    }
    case 'whistle': {
      const goat = s.def.goats[action.goat];
      if (!goat || s.where[action.goat] !== Where.Lane) return { ok: false, reason: 'notSendable' };
      if (!hasRoom(s, goat.unit.length)) return { ok: false, reason: 'trackFull' };
      s.boostersUsed++;
      sendUnit(s, action.goat, out);
      break;
    }
    case 'extraSlot':
      addSlot(s, out);
      break;
    case 'bomb': {
      const { width, height } = s.def;
      const { cell } = action;
      if (!Number.isInteger(cell) || cell < 0 || cell >= width * height) return { ok: false, reason: 'nothingThere' };
      const col = cell % width;
      const row = Math.floor(cell / width);
      const targets: number[] = [];
      for (let r = Math.max(0, row - 1); r <= Math.min(height - 1, row + 1); r++) {
        for (let c = Math.max(0, col - 1); c <= Math.min(width - 1, col + 1); c++) {
          if (isEdible(s.cells[r * width + c]!)) targets.push(r * width + c);
        }
      }
      if (!targets.length) return { ok: false, reason: 'nothingThere' };
      s.boostersUsed++;
      for (const target of targets) {
        const value = s.cells[target]!;
        for (let n = cellUnits(value); n > 0; n--) eatUnit(s, target);
        out.push({ type: 'CellBombed', cell: target, food: baseCode(value) });
      }
      settleExtinction(s, out);
      settleUnlocks(s, out);
      settleWin(s, out);
      settleRush(s, out);
      break;
    }
  }
  return { ok: true, events: out };
}

/** §11. A boosted win is one star, which is also inside §10's two-star cap. */
export function starsFor(s: GameState): number {
  if (s.status !== 'won') return 0;
  if (s.boostersUsed) return 1;
  return s.penPeak <= s.def.penSlots - 2 ? 3 : 2;
}

export function stateHash(s: GameState): string {
  const { def: _def, ...dynamic } = s;
  return hashString(
    JSON.stringify(dynamic, (_key, value: unknown) => (ArrayBuffer.isView(value) ? Array.from(value as Uint8Array) : value)),
  ).toString(16);
}

export function runReplay(level: Level, replay: Replay): GameState {
  const s = createState(level);
  let next = 0;
  for (;;) {
    while (next < replay.entries.length && replay.entries[next]!.tick === s.tick) {
      applyAction(s, replay.entries[next++]!.action);
    }
    if (s.tick >= replay.ticks || s.status !== 'playing') return s;
    advance(s, null);
  }
}
