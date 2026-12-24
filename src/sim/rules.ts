import { CAN, EMPTY, ROCK, WRAPPED, baseCode } from './foods';
import type { GameState } from './types';
import { Where } from './types';

export function firstSolid(cells: Uint8Array, line: readonly number[]): number {
  for (const cell of line) if (cells[cell] !== EMPTY) return cell;
  return -1;
}

/** Takes one unit off a cell: a wrapper, or the food itself. */
export function eatUnit(s: GameState, cell: number): void {
  const value = s.cells[cell]!;
  const food = baseCode(value);
  s.unitsLeft--;
  s.left[food]!--;
  if (s.left[food] === 0) s.extinct |= 1 << food;
  if (value & WRAPPED) {
    s.cells[cell] = food;
    return;
  }
  s.cells[cell] = EMPTY;
  const { stations, watchers } = s.def.track;
  for (let i = cell * 4, end = i + 4; i < end; i++) {
    const station = watchers[i]!;
    if (s.exposed[station] === cell) s.exposed[station] = firstSolid(s.cells, stations[station]!.line);
  }
}

/** The bite rule (§4.3). Returns the bitten cell, or -1. */
export function biteTarget(s: GameState, goat: number): number {
  if (s.appetite[goat]! <= 0) return -1;
  const station = s.progress[goat]!;
  // Group members parked at the gate keep counting past the end of the loop.
  if (station >= s.def.track.length) return -1;
  const cell = s.exposed[station]!;
  if (cell < 0) return -1;
  return baseCode(s.cells[cell]!) === s.def.goats[goat]!.food ? cell : -1;
}

/** One bit per food code that some station could bite right now. */
export function exposedFoods(s: GameState): number {
  let mask = 0;
  for (const cell of s.exposed) if (cell >= 0) mask |= 1 << baseCode(s.cells[cell]!);
  return mask & ~(1 << ROCK) & ((1 << (CAN + 1)) - 1);
}

export function unitFull(s: GameState, unit: readonly number[]): boolean {
  for (const id of unit) if (s.appetite[id]! > 0) return false;
  return true;
}

/** Why this goat can't be sent by an ordinary tap, or null if it can. */
export function sendBlocker(s: GameState, goat: number): 'notSendable' | 'stubborn' | 'trackFull' | null {
  const info = s.def.goats[goat];
  if (!info) return 'notSendable';
  const where = s.where[goat];
  if (where === Where.Lane) {
    if (!s.lanes.some((lane) => lane[0] === info.unit[0])) return 'notSendable';
    if (info.unit.some((id) => s.stubborn[id]! > 0)) return 'stubborn';
  } else if (where !== Where.Pen) {
    return 'notSendable';
  }
  return hasRoom(s, info.unit.length) ? null : 'trackFull';
}

export const hasRoom = (s: GameState, size: number): boolean =>
  s.track.length + s.pending.length + size <= s.def.trackCap;

/** A roster smaller than this many full tracks would spend most of the level rushing. */
const RUSH_MIN_TRACKS = 2;

/** §8.4: true once everybody left would fit on the track together. */
export function rushDue(s: GameState): boolean {
  const { goats, trackCap } = s.def;
  if (s.rush || goats.length < trackCap * RUSH_MIN_TRACKS) return false;
  let left = 0;
  for (const where of s.where) if (where !== Where.Gone && ++left > trackCap) return false;
  return left > 0;
}

export function freeSlots(s: GameState): number {
  let free = 0;
  for (let i = 0; i < s.pen.length; i++) if (s.pen[i]! < 0 && !s.locked[i]) free++;
  return free;
}

/** §7's safety net. Only meaningful while nothing is on the track or pending. */
export function isStalled(s: GameState): boolean {
  let laneBlocked = false;
  for (const lane of s.lanes) {
    if (!lane.length) continue;
    const unit = s.def.goats[lane[0]!]!.unit;
    if (!unit.some((id) => s.stubborn[id]! > 0)) return false;
    laneBlocked = true;
  }
  let penned = false;
  const mask = exposedFoods(s);
  for (const id of s.pen) {
    if (id < 0) continue;
    penned = true;
    if (s.appetite[id]! > 0 && mask & (1 << s.def.goats[id]!.food)) return false;
  }
  // Even a pointless resend unties a stubborn goat, so that is still progress.
  return !(laneBlocked && penned);
}
