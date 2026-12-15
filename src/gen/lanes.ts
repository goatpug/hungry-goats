/** Split three ways, fewer goats than this leaves lines under five deep. */
const SHALLOW_BELOW = 15;

/**
 * A short roster gets two lines: in three, nearly every goat is at or next to a front,
 * so there's no queue to plan around. Long rosters keep theirs, because two lines that
 * deep take away the choices and careful players start losing.
 */
export const wantsTwoLanes = (goats: number): boolean => goats < SHALLOW_BELOW;
