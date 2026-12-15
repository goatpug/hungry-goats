import type { Level } from '../sim/types';

/** The §9 mechanics, plus the CCW track, which also gets an intro. */
export const MECHANICS = ['buddy', 'mystery', 'wrapped', 'cans', 'rocks', 'stubborn', 'locked', 'ccw'] as const;
export type Mechanic = (typeof MECHANICS)[number];

export function levelMechanics(level: Level): Mechanic[] {
  const art = level.grid.join('');
  const goats = level.lanes.flat();
  const present: Record<Mechanic, boolean> = {
    buddy: goats.some((g) => g.group),
    mystery: goats.some((g) => g.mystery),
    wrapped: /[a-z]/.test(art),
    cans: art.includes('%'),
    rocks: art.includes('#'),
    stubborn: goats.some((g) => g.stubborn),
    locked: (level.lockedPenSlots ?? 0) > 0,
    ccw: level.direction === 'ccw',
  };
  return MECHANICS.filter((m) => present[m]);
}
