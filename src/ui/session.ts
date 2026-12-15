import { applyAction, createState, step } from '../sim/sim';
import type { Action, ActionResult, GameState, Level, Replay, ReplayEntry, SimEvent } from '../sim/types';

const MAX_FRAME_MS = 250;

/** Owns the state, the clock and the replay log. Nothing here knows about pixels. */
export class Session {
  readonly state: GameState;
  private readonly entries: ReplayEntry[] = [];
  private accumulator = 0;
  /** False for the tick a revive finishes, where nobody moved and nothing should interpolate. */
  private moved = true;

  constructor(
    readonly level: Level,
    private readonly emit: (events: SimEvent[]) => void,
  ) {
    this.state = createState(level);
  }

  act(action: Action): ActionResult {
    const result = applyAction(this.state, action);
    if (result.ok) {
      this.entries.push({ tick: this.state.tick, action });
      this.emit(result.events);
    }
    return result;
  }

  /** Fixed timestep. A long gap (a backgrounded tab) is clamped, not caught up on. */
  advance(elapsedMs: number, tickMs: number): void {
    if (this.state.status !== 'playing') return;
    this.accumulator += Math.min(MAX_FRAME_MS, Math.max(0, elapsedMs));
    while (this.accumulator >= tickMs && this.state.status === 'playing') {
      this.accumulator -= tickMs;
      this.moved = !this.state.resume;
      const events = step(this.state);
      if (events.length) this.emit(events);
    }
  }

  progress(tickMs: number): number {
    if (!this.moved || this.state.resume || this.state.status !== 'playing') return 1;
    return Math.min(1, this.accumulator / tickMs);
  }

  replay(): Replay {
    return { levelId: this.level.id, ticks: this.state.tick, entries: this.entries.slice() };
  }
}
