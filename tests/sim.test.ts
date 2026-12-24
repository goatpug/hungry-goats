import { describe, expect, it } from 'vitest';
import { EMPTY, ROCK, dietCode } from '../src/sim/foods';
import { applyAction, createState, runReplay, starsFor, stateHash, step } from '../src/sim/sim';
import { buildTrack } from '../src/sim/track';
import type { Level, SimEvent } from '../src/sim/types';
import { Where } from '../src/sim/types';
import { bites, blue, junk, level, red, send, start, ticks, walkTo, yellow } from './helpers';

const lapOf = (s: { def: { track: { length: number } } }) => s.def.track.length;
const ofType = <T extends SimEvent['type']>(events: SimEvent[], type: T) => events.filter((e) => e.type === type);

describe('§4.2 track', () => {
  it('follows the station table, clockwise from the gate', () => {
    const { stations, length } = buildTrack(3, 2);
    expect(length).toBe(2 * 3 + 2 * 2 + 4);
    expect(stations.map((s) => `${s.side}${s.index}`)).toEqual([
      'B2', 'B1', 'B0', 'corner-1', 'L1', 'L0', 'corner-1', 'T0', 'T1', 'T2', 'corner-1', 'R0', 'R1', 'corner-1',
    ]);
    expect(stations[0]!.line).toEqual([5, 2]);
    expect(stations[4]!.line).toEqual([3, 4, 5]);
    expect(stations[11]!.line).toEqual([2, 1, 0]);
    expect(stations.at(-1)).toMatchObject({ x: 3, y: 2 });
  });

  it('ccw mirrors it, so the gate is bottom-left and the first stretch runs right', () => {
    const { stations } = buildTrack(3, 2, 'ccw');
    expect(stations.slice(0, 6).map((s) => `${s.side}${s.index}`)).toEqual(['B0', 'B1', 'B2', 'corner-1', 'R1', 'R0']);
    expect(stations[4]!.line).toEqual([5, 4, 3]);
    expect(stations.at(-1)).toMatchObject({ x: -1, y: 2 });
  });
});

describe('§16 acceptance', () => {
  it('1. T(c) eats the first non-empty matching cell from the top', () => {
    // Rocks shut the sides; the Y shuts the bottom.
    const s = start(['#.#', '#R#', '#R#', '#Y#'], [[red(5)]]);
    send(s, 0);
    expect(bites(walkTo(s, 0, 'L', 0))).toHaveLength(0);
    expect(bites(walkTo(s, 0, 'T', 1))).toEqual([expect.objectContaining({ cell: 4 })]);
    expect(s.cells[7]).not.toBe(EMPTY);
  });

  it('2. a mismatched exposed cell blocks', () => {
    const s = start(['YYY', 'YRY', 'YYY'], [[red(1)], [yellow(8)]]);
    send(s, 0);
    expect(bites(ticks(s, lapOf(s)))).toHaveLength(0);
    expect(s.where[0]).toBe(Where.Pen);
  });

  it('3. at most one bite per station', () => {
    // Rocks shut the sides, so only the top and bottom stations see the column.
    const s = start(['#R#', '#R#', '#R#', '#R#', '#R#'], [[red(5)]]);
    send(s, 0);
    const before = walkTo(s, 0, 'L', 0);
    expect(bites(before)).toHaveLength(1);
    expect(bites(walkTo(s, 0, 'T', 1))).toEqual([expect.objectContaining({ cell: 1 })]);
    expect(s.cells[4]).not.toBe(EMPTY);
  });

  it('4. corners never bite', () => {
    const s = start(['RRR', 'RRR', 'RRR'], [[red(30)]]);
    send(s, 0);
    while (s.status === 'playing' && s.where[0] !== Where.Pen) {
      const bitten = bites(step(s)).length;
      if (s.where[0] === Where.Track && s.def.track.stations[s.progress[0]!]!.side === 'corner') {
        expect(bitten).toBe(0);
      }
    }
    const corners = s.def.track.stations.filter((station) => station.side === 'corner');
    expect(corners).toHaveLength(4);
    for (const corner of corners) expect(corner.line).toEqual([]);
  });

  it('5. appetite 0 leaves the same tick and frees capacity', () => {
    const s = start(['RRR', 'RRR'], [[red(2), red(3), red(1)]], { trackCap: 1 });
    send(s, 0);
    ticks(s, 1);
    expect(applyAction(s, { type: 'send', goat: 1 }).ok).toBe(false);
    const events = ticks(s, 1);
    expect(ofType(events, 'GoatFull')).toHaveLength(1);
    expect(s.track).toEqual([]);
    expect(applyAction(s, { type: 'send', goat: 1 }).ok).toBe(true);
  });

  it('6. a hungry goat reaches the pen after exactly 2W+2H+4 stations', () => {
    const s = start(['YYY', 'YRY', 'YYY', 'YYY'], [[red(1)], [yellow(11)]]);
    send(s, 0);
    const lap = 2 * 3 + 2 * 4 + 4;
    ticks(s, lap - 1);
    expect(s.where[0]).toBe(Where.Track);
    expect(s.progress[0]).toBe(lap - 2);
    expect(ticks(s, 1)).toContainEqual({ type: 'GoatToPen', goatId: 0, slot: 0 });
  });

  it('7. a hungry goat with nowhere to go loses', () => {
    const s = start(['YYY', 'YRY', 'YYY'], [[red(1), red(1), red(1), red(1)], [yellow(8)]], { penSlots: 3 });
    for (let goat = 0; goat < 3; goat++) {
      send(s, goat);
      ticks(s, lapOf(s));
    }
    expect(s.status).toBe('playing');
    send(s, 3);
    expect(ticks(s, lapOf(s))).toContainEqual({ type: 'Lost', reason: 'penOverflow' });
  });

  it('8. sending past trackCap changes nothing, pending included', () => {
    const s = start(['RRR', 'RRR'], [[red(2), red(2), red(2), red(2)]], { trackCap: 3 });
    for (let goat = 0; goat < 3; goat++) send(s, goat);
    expect(s.pending).toHaveLength(3);
    const before = stateHash(s);
    expect(applyAction(s, { type: 'send', goat: 3 })).toEqual({ ok: false, reason: 'trackFull' });
    expect(stateHash(s)).toBe(before);
  });

  it('9. the leader bites first and the trailer sees what that exposed, same tick', () => {
    // At tick 4 the red goat stands at L1 and the blue one at B0, two stations behind.
    const s = start(['BY', 'RY'], [[red(1), blue(1)], [yellow(2)]]);
    send(s, 0);
    // Keep the leader off the bottom-left cell until it has gone past B0.
    const blocked = s.cells[2]!;
    s.cells[2] = ROCK;
    ticks(s, 2);
    send(s, 1);
    ticks(s, 1);
    s.cells[2] = blocked;
    const events = ticks(s, 1);
    expect(s.tick).toBe(4);
    expect(bites(events).map((e) => [e.goatId, e.cell])).toEqual([[0, 2], [1, 0]]);
  });

  it('10. wrapped cells take two bites and two appetite', () => {
    const s = start(['r'], [[red(2)]]);
    send(s, 0);
    const first = ticks(s, 1);
    expect(bites(first)[0]).toMatchObject({ unwrapped: true });
    expect(s.cells[0]).toBe(dietCode('red'));
    expect(s.appetite[0]).toBe(1);
    expect(ofType(ticks(s, 6), 'Won')).toHaveLength(1);
    expect(s.appetite[0]).toBe(0);
  });

  it('11. cans block normal goats; Junkyard Goats eat only cans', () => {
    const s = start(['%%%', '%R%', '%%%'], [[red(1)], [junk(8)]]);
    send(s, 0);
    expect(bites(ticks(s, lapOf(s)))).toHaveLength(0);
    send(s, 1);
    const eaten = bites(ticks(s, lapOf(s)));
    expect(eaten.length).toBeGreaterThan(0);
    for (const bite of eaten) expect(bite.food).toBe(dietCode('can'));
    expect(s.left[dietCode('red')]).toBe(1);
  });

  it('12. rocks are never eaten and always block', () => {
    const s = start(['###', '#R#', '.#.'], [[red(1)]]);
    send(s, 0);
    expect(bites(ticks(s, lapOf(s)))).toHaveLength(0);
    expect([...s.cells].filter((c) => c === ROCK)).toHaveLength(6);
  });

  describe('13. buddy groups', () => {
    it('count k toward capacity and enter one per tick, front first', () => {
      const s = start(['RRR', 'RRR'], [[red(3, { group: 'g' }), red(3, { group: 'g' })], [red(1)]], { trackCap: 2 });
      send(s, 0);
      expect(applyAction(s, { type: 'send', goat: 2 })).toEqual({ ok: false, reason: 'trackFull' });
      ticks(s, 1);
      expect([s.track, s.pending]).toEqual([[0], [1]]);
    });

    it('keep full members attached and not biting until all are full', () => {
      const s = start(['RRRRR', '.....', 'YYYYY'], [[yellow(1, { group: 'g' }), yellow(2, { group: 'g' })], [red(5), yellow(2)]]);
      send(s, 0);
      const events = ticks(s, 2);
      expect(s.appetite[0]).toBe(0);
      expect(s.where[0]).toBe(Where.Track);
      expect(ofType(events, 'GoatFull')).toHaveLength(0);
      const rest = ticks(s, 3);
      expect(bites(rest, 0)).toHaveLength(0);
      expect(ofType(rest, 'GoatFull')).toHaveLength(2);
      expect(s.track).toEqual([]);
    });

    it('finish when the last member reaches the gate', () => {
      const s = start(['YYY', 'YRY', 'YYY'], [[red(1, { group: 'g' }), red(1, { group: 'g' })], [yellow(8)]]);
      send(s, 0);
      ticks(s, lapOf(s));
      expect(s.where[0]).toBe(Where.Track);
      expect(ofType(ticks(s, 1), 'GoatToPen')).toHaveLength(2);
      expect(s.penPeak).toBe(2);
    });

    it('need k free pen slots', () => {
      const lanes = [[red(1), red(1), red(1, { group: 'g' }), red(1, { group: 'g' })], [yellow(8)]];
      const s = start(['YYY', 'YRY', 'YYY'], lanes, { penSlots: 3 });
      for (const goat of [0, 1]) {
        send(s, goat);
        ticks(s, lapOf(s));
      }
      send(s, 2);
      expect(ticks(s, lapOf(s) + 1)).toContainEqual({ type: 'Lost', reason: 'penOverflow' });
    });
  });

  it('14. extinction satisfies that food in lane, pen, track and pending', () => {
    const lanes = [[red(9), red(9), red(1), red(9), red(9)], [yellow(9)]];
    const s = start(['YYY', 'YYY', 'YYY', '...', '#R#', '###'], lanes);
    send(s, 0);
    ticks(s, lapOf(s));
    expect(s.where[0]).toBe(Where.Pen);
    send(s, 1);
    ticks(s, 3);
    send(s, 2);
    expect([s.where[1], s.where[2], s.where[3]]).toEqual([Where.Track, Where.Pending, Where.Lane]);
    const result = applyAction(s, { type: 'bomb', cell: 13 });
    expect(result.ok).toBe(true);
    for (let goat = 0; goat < 5; goat++) expect(s.where[goat]).toBe(Where.Gone);
    expect([s.lanes[0], s.track, s.pending]).toEqual([[], [], []]);
    expect(s.pen.every((id) => id === -1)).toBe(true);
    expect(s.where[5]).toBe(Where.Lane);
  });

  describe('15. mystery goats', () => {
    it('reveal exactly on becoming the front', () => {
      const s = start(['RRR', 'RRR'], [[red(2), red(2), red(2, { mystery: true })]]);
      expect(s.revealed[2]).toBe(0);
      send(s, 0);
      expect(s.revealed[2]).toBe(0);
      expect(send(s, 1)).toContainEqual({ type: 'MysteryRevealed', goatId: 2 });
    });

    it('reveal when extinction clears the goat in front', () => {
      const s = start(['R...Y'], [[red(1), red(1), yellow(1, { mystery: true })]]);
      const result = applyAction(s, { type: 'bomb', cell: 0 });
      expect(result.ok && result.events).toContainEqual({ type: 'MysteryRevealed', goatId: 2 });
    });
  });

  it('16. stubborn counts down on any send and blocks until 0', () => {
    const s = start(['YYY', 'YRY', 'YYY'], [[yellow(4, { stubborn: 2 })], [red(1)], [yellow(4)]]);
    expect(applyAction(s, { type: 'send', goat: 0 })).toEqual({ ok: false, reason: 'stubborn' });
    send(s, 1);
    expect(s.stubborn[0]).toBe(1);
    ticks(s, lapOf(s));
    expect(s.where[1]).toBe(Where.Pen);
    send(s, 1); // a resend from the pen counts
    expect(s.stubborn[0]).toBe(0);
    expect(applyAction(s, { type: 'send', goat: 0 }).ok).toBe(true);
  });

  it('17. win ignores rocks', () => {
    const s = start(['R#'], [[red(1)]]);
    send(s, 0);
    expect(ticks(s, 8)).toContainEqual({ type: 'Won' });
    expect(s.cells[1]).toBe(ROCK);
  });

  it('18. same level and replay, same hash', () => {
    const lvl = level(['RRRR', 'RYYR', 'RYYR', 'RRRR'], [[red(6), yellow(4)], [red(6)]]);
    const replay = {
      levelId: lvl.id,
      ticks: 90,
      entries: [0, 2, 1].map((goat, i) => ({ tick: i * 7, action: { type: 'send', goat } as const })),
    };
    expect(stateHash(runReplay(lvl, replay))).toBe(stateHash(runReplay(lvl, replay)));
    expect(stateHash(runReplay(lvl, replay))).not.toBe(stateHash(createState(lvl)));
  });
});

describe('§8.4 the rush', () => {
  // Two on the track at most, so the rush is due once two goats are left.
  const make = (extra: Partial<Level> = {}) =>
    start(['YYY', 'YRY', 'YYY'], [[yellow(4), red(1, { mystery: true, stubborn: 9 })], [yellow(2)], [yellow(2)]], { trackCap: 2, ...extra });

  it('starts when everybody left fits on the track, and pulls them all on', () => {
    const s = make();
    send(s, 2);
    expect(ofType(ticks(s, 1), 'RushStarted')).toHaveLength(0);
    send(s, 3);
    const events: SimEvent[] = [];
    while (!s.rush && s.tick < 200) events.push(...step(s));
    expect(ofType(events, 'RushStarted')).toHaveLength(1);
    expect(s.lanes.flat()).toEqual([]);
    expect(s.revealed[1]).toBe(1);
    expect(s.track.length + s.pending.length).toBe(2);
  });

  it('never ends a lap, takes no orders and always wins', () => {
    const s = make({ penSlots: 1 });
    send(s, 2);
    ticks(s, 1);
    send(s, 3);
    while (!s.rush && s.tick < 200) step(s);
    for (const action of [{ type: 'extraSlot' }, { type: 'bomb', cell: 4 }, { type: 'whistle', goat: 0 }] as const) {
      expect(applyAction(s, action)).toEqual({ ok: false, reason: 'rush' });
    }
    const events = ticks(s, 200);
    expect(ofType(events, 'GoatToPen')).toEqual([]);
    expect(s.status).toBe('won');
    expect(s.boostersUsed).toBe(0);
  });

  it('leaves small rosters alone', () => {
    const s = start(['YYY', 'YRY', 'YYY'], [[yellow(8), red(1)]], { trackCap: 2 });
    send(s, 0);
    ticks(s, 5);
    expect(s.rush).toBe(false);
  });
});

describe('rules §16 leaves out', () => {
  it('buddies graze two layers in one pass: the second eats what the first uncovered', () => {
    // Sharon's burger bite. Keep it: it makes the order within a yoke matter.
    const pair = [red(1, { group: 'g' }), yellow(1, { group: 'g' })];
    const s = start(['#Y#', '#R#'], [pair]);
    send(s, 0);
    expect(bites(ticks(s, 3)).map((bite) => [bite.goatId, bite.cell])).toEqual([[0, 4], [1, 1]]);
  });

  it('a goat can bite at the entry station', () => {
    const s = start(['YYY', 'YYR'], [[red(1)], [yellow(5)]]);
    send(s, 0);
    expect(bites(ticks(s, 1))).toEqual([expect.objectContaining({ cell: 5 })]);
  });

  it('a revive ends up where an extra slot bought earlier would have', () => {
    const make = () =>
      start(['YYY', 'YRY', 'YYY'], [[red(1), red(1), red(1), red(1)], [yellow(8)]], { penSlots: 3 });
    const early = make();
    const late = make();
    applyAction(early, { type: 'extraSlot' });
    for (const s of [early, late]) {
      for (let goat = 0; goat < 4; goat++) {
        send(s, goat);
        ticks(s, lapOf(s));
      }
    }
    expect(late.status).toBe('lost');
    expect(applyAction(late, { type: 'revive' }).ok).toBe(true);
    ticks(late, 1);
    expect(late.pen).toEqual(early.pen);
    expect([...late.cells]).toEqual([...early.cells]);
    expect(late.status).toBe('playing');
  });

  it('locked slots open at the threshold, or at once with a booster', () => {
    const eaten = start(['RRRR'], [[red(4)]], { lockedPenSlots: 2 });
    send(eaten, 0);
    ticks(eaten, 1);
    expect(eaten.locked.filter(Boolean)).toHaveLength(2);
    expect(ofType(ticks(eaten, 1), 'PenSlotUnlocked')).toHaveLength(2);
    const boosted = start(['RRRR'], [[red(4)]], { lockedPenSlots: 2 });
    applyAction(boosted, { type: 'extraSlot' });
    expect(boosted.pen).toHaveLength(5);
    expect(boosted.locked.filter(Boolean)).toHaveLength(1);
  });

  it('the whistle takes any lane goat, stubborn or not, and closes the gap', () => {
    const s = start(['RRRR'], [[red(1), red(1, { stubborn: 9 }), red(2)]]);
    expect(applyAction(s, { type: 'whistle', goat: 1 }).ok).toBe(true);
    expect(s.lanes[0]).toEqual([0, 2]);
  });

  it('a bomb clears 3x3 of wrapped food and cans but leaves rocks', () => {
    const s = start(['r%#.', 'RR..', '...R'], [[red(5)], [junk(1)]]);
    applyAction(s, { type: 'bomb', cell: 1 });
    expect([...s.cells.slice(0, 6)]).toEqual([0, 0, ROCK, 0, 0, 0]);
    expect(s.unitsLeft).toBe(1);
  });

  it('a stubborn deadlock is a stall', () => {
    const s = start(['RR'], [[red(2, { stubborn: 3 })]]);
    expect(ticks(s, 1)).toContainEqual({ type: 'Lost', reason: 'stall' });
  });

  it('an all-pen board where nobody can bite is a stall', () => {
    const s = start(['YYY', 'YRY', 'YYY'], [[red(1)]]);
    send(s, 0);
    expect(ticks(s, lapOf(s))).toContainEqual({ type: 'Lost', reason: 'stall' });
  });

  it('stars', () => {
    const s = start(['R'], [[red(1)]]);
    send(s, 0);
    ticks(s, 1);
    expect(starsFor(s)).toBe(3);
    s.penPeak = 4;
    expect(starsFor(s)).toBe(2);
    s.boostersUsed = 1;
    expect(starsFor(s)).toBe(1);
  });
});
