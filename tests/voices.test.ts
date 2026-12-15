import { describe, expect, it } from 'vitest';
import { BLEATERS, GARY, bleaterFor } from '../src/audio/voices';

describe('bleats', () => {
  it('gives each goat its own voice, and keeps it', () => {
    const goat = { id: 4, name: 'Pam' };
    expect(bleaterFor('h-burger', goat)).toBe(bleaterFor('h-burger', { ...goat }));
  });

  it('hands out all three, about evenly', () => {
    const counts = BLEATERS.map(() => 0);
    for (let id = 0; id < 600; id++) counts[bleaterFor('h-burger', { id, name: 'Pam' })]!++;
    for (const count of counts) expect(count).toBeGreaterThan(150);
  });

  it('always lets Gary be Gary', () => {
    for (let id = 0; id < 20; id++) expect(BLEATERS[bleaterFor('anywhere', { id, name: 'Gary' })]).toBe(GARY);
  });
});
