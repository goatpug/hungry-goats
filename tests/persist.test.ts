import { afterEach, describe, expect, it, vi } from 'vitest';
import { freshSave, loadSave, parseSave, recordWin, unlockedIndex, writeSave } from '../src/persist';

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

  it('keeps progress when levels are inserted or reordered', () => {
    const save = freshSave();
    save.stars = { a: 1, b: 2 };
    const order = (...ids: string[]) => ids.map((id) => ({ id }));
    expect(unlockedIndex(save, order('a', 'b', 'c'))).toBe(2);
    expect(unlockedIndex(save, order('a', 'new', 'b', 'c'))).toBe(1);
    expect(save.stars.b).toBe(2);
  });
});
