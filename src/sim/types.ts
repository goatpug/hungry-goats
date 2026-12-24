import type { Diet, FoodId } from './foods';

export type Direction = 'cw' | 'ccw';

export interface LaneGoat {
  food: Diet;
  appetite: number;
  kind?: 'normal' | 'junkyard';
  /** Consecutive goats in one lane with the same group are yoked. */
  group?: string;
  mystery?: boolean;
  stubborn?: number;
}

export interface GeneratorConfig {
  seed: number;
  lanes: number;
  capacities?: number[];
  inversion: number;
  noise?: number;
  groups?: { count: number; size: number };
  mystery?: number;
  stubborn?: { sends: number }[];
  slack?: number;
}

/** A level as authored: it has either lanes or a generator. */
export interface LevelSource {
  id: string;
  name: string;
  flavor: string;
  grid: string[];
  legend: Record<string, FoodId>;
  penSlots: number;
  lockedPenSlots?: number;
  /** Fraction eaten at which locked slots open. */
  unlockAt?: number;
  trackCap: number;
  direction?: Direction;
  tickMs?: number;
  lanes?: LaneGoat[][];
  generator?: GeneratorConfig | null;
}

/** A level as shipped: always has lanes. */
export interface Level extends Omit<LevelSource, 'generator'> {
  lanes: LaneGoat[][];
}

export interface Goat {
  id: number;
  name: string;
  food: number;
  appetite: number;
  kind: 'normal' | 'junkyard';
  /** Every goat yoked to this one (itself included), front first. */
  unit: readonly number[];
  mystery: boolean;
  stubborn: number;
}

export type Side = 'B' | 'L' | 'T' | 'R' | 'corner';

export interface Station {
  side: Side;
  /** Column for B and T, row for L and R, -1 for corners. */
  index: number;
  /** Cell indices scanned from this station, nearest first. */
  line: readonly number[];
  /** Where the station sits, in cells. The ring is column/row -1 and W/H. */
  x: number;
  y: number;
}

export interface Track {
  stations: readonly Station[];
  length: number;
  /** Four entries per cell: the stations whose line passes through it. */
  watchers: Int16Array;
}

/** Everything that never changes during play. Clones share it. */
export interface LevelDef {
  id: string;
  width: number;
  height: number;
  track: Track;
  goats: readonly Goat[];
  penSlots: number;
  trackCap: number;
  unlockAt: number;
  tickMs: number;
  totalUnits: number;
}

export const enum Where { Lane, Pending, Track, Pen, Gone }

export type LossReason = 'penOverflow' | 'stall';

export interface GameState {
  readonly def: LevelDef;
  /** Number of step() calls so far. Replays key on this. */
  tick: number;
  status: 'playing' | 'won' | 'lost';
  lossReason: LossReason | null;
  /** The goat whose unit overflowed the pen, else -1. */
  overflow: number;
  /** A revive interrupted a tick, which the next step finishes. */
  resume: boolean;
  /** The last goats are all aboard and lap until the picture is gone (§8.4). */
  rush: boolean;
  cells: Uint8Array;
  /** Cached exposed cell for each station, -1 if the line is clear. */
  exposed: Int16Array;
  /** Edible units left, by food code. */
  left: Int32Array;
  unitsLeft: number;
  /** Bitmask of food codes that just hit zero and await the extinction check. */
  extinct: number;
  where: Uint8Array;
  appetite: Int16Array;
  progress: Int16Array;
  stubborn: Int16Array;
  revealed: Uint8Array;
  /** Bites by this unit since it was last sent, stored on its front member. */
  sendBites: Int16Array;
  lanes: number[][];
  /** Entry order, so also lap progress, highest first. */
  track: number[];
  pending: number[];
  /** Goat id per slot, or -1. */
  pen: number[];
  locked: boolean[];
  penPeak: number;
  boostersUsed: number;
  sends: number;
  wastedSends: number;
}

export type Action =
  | { type: 'send'; goat: number }
  | { type: 'whistle'; goat: number }
  | { type: 'bomb'; cell: number }
  | { type: 'extraSlot' }
  | { type: 'revive' };

export type SimEvent =
  | { type: 'GoatSent'; goatId: number; from: Where }
  | { type: 'GoatEntered'; goatId: number }
  | { type: 'Bite'; goatId: number; cell: number; food: number; unwrapped: boolean }
  | { type: 'CellBombed'; cell: number; food: number }
  | { type: 'GoatFull'; goatId: number; from: Where }
  | { type: 'GoatSatisfiedByExtinction'; goatId: number; from: Where; left: boolean }
  | { type: 'GoatToPen'; goatId: number; slot: number }
  | { type: 'MysteryRevealed'; goatId: number }
  | { type: 'StubbornReleased'; goatId: number }
  | { type: 'PenSlotUnlocked'; slot: number }
  | { type: 'RushStarted' }
  | { type: 'Won' }
  | { type: 'Lost'; reason: LossReason };

export type Rejection = 'over' | 'trackFull' | 'notSendable' | 'stubborn' | 'nothingThere' | 'rush';

export type ActionResult = { ok: true; events: SimEvent[] } | { ok: false; reason: Rejection };

export interface ReplayEntry {
  tick: number;
  action: Action;
}

export interface Replay {
  levelId: string;
  ticks: number;
  entries: ReplayEntry[];
}
