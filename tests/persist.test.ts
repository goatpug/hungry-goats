import { afterEach, describe, expect, it, vi } from 'vitest';
import { BALE_EVERY, bitesToBale, countBite, freshSave, loadSave, parseSave, recordWin, skipLevel, unlockedIndex, writeSave } from '../src/persist';

afterEach(() => vi.unstubAllGlobals());

describe('persistence', () => {
  it.each(['not json', '[]', 'null', '{"stars":5,"boosters":"lots"}'])('survives junk: %s', (text) => {
    expect(parseSave(text)).toEqual(freshSave());
  });

  it('keeps the good parts of a damaged save', () => {
    const save = parseSave('{"stars":{"a":3,"b":9},"boosters":{"bomb":-1,"slot":4},"settings":{"speed":1.5}}');
    expect(save.stars).toEqual({ a: 3 });
    expect(save.boosters).toEqual({ slot: 4, whistle: 2, bomb: 2 });
    expect(save.settings.speed).toBe(1.5);
  });

  it('runs without storage', () => {
    const boom = () => {
      throw new Error('blocked');
    };
    vi.stubGlobal('localStorage', { getItem: boom, setItem: boom });
    expect(loadSave()).toEqual(freshSave());
    expect(() => writeSave(freshSave())).not.toThrow();
  });

  it('pays out once, on the first three-star', () => {
    const save = freshSave();
    expect(recordWin(save, 'a', 2)).toBeNull();
    expect(recordWin(save, 'a', 3, () => 0)).toBe('slot');
    expect(recordWin(save, 'a', 3)).toBeNull();
    recordWin(save, 'a', 1);
    expect(save.stars.a).toBe(3);
  });

  it('tops up spent hay bales, and never past the starting stock', () => {
    const save = freshSave();
    const chew = (bites: number) => Array.from({ length: bites }, () => countBite(save, () => 0)).filter(Boolean);
    expect(bitesToBale(save)).toBeNull();
    expect(chew(BALE_EVERY * 3)).toEqual([]);
    save.boosters = { slot: 1, whistle: 5, bomb: 0 };
    expect(bitesToBale(save)).toBe(BALE_EVERY);
    expect(chew(BALE_EVERY - 1)).toEqual([]);
    expect(parseSave(JSON.stringify(save)).baleBites).toBe(BALE_EVERY - 1);
    expect(chew(1)).toEqual(['bomb']); // the emptiest first
    expect(chew(BALE_EVERY * 10)).toHaveLength(2);
    expect(save.boosters).toEqual({ slot: 2, whistle: 5, bomb: 2 });
  });

  it('skipping opens the next level until the skipped one is beaten', () => {
    const save = freshSave();
    const order = ['a', 'b', 'c'].map((id) => ({ id }));
    skipLevel(save, 'a');
    skipLevel(save, 'a');
    expect(save.skipped).toEqual(['a']);
    expect(unlockedIndex(save, order)).toBe(1);
    expect(parseSave(JSON.stringify(save)).skipped).toEqual(['a']);
    recordWin(save, 'a', 1);
    expect(save.skipped).toEqual([]);
    expect(unlockedIndex(save, order)).toBe(1);
    skipLevel(save, 'a'); // already beaten
    expect(save.skipped).toEqual([]);
  });

  it('keeps progress when levels are inserted or reordered', () => {
    const save = freshSave();
    save.stars = { a: 1, b: 2 };
    const order = (...ids: string[]) => ids.map((id) => ({ id }));
    expect(unlockedIndex(save, order('a', 'b', 'c'))).toBe(2);
    expect(unlockedIndex(save, order('a', 'new', 'b', 'c'))).toBe(1);
    expect(save.stars.b).toBe(2);
  });
});
