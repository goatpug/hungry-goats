import { CAN, baseCode, cellUnits, dietCode, isDiet, isEdible } from '../sim/foods';
import { parseGrid } from '../sim/grid';
import type { Level } from '../sim/types';
import { exposure } from './depth';

const inRange = (n: unknown, min: number, max: number): boolean =>
  Number.isInteger(n) && (n as number) >= min && (n as number) <= max;

/** §13.4. Returns every problem it finds; an empty list is a valid level. */
export function validateLevel(level: Level): string[] {
  const problems: string[] = [];
  let board;
  try {
    board = parseGrid(level.grid, level.legend);
  } catch (error) {
    return [`grid: ${(error as Error).message}`];
  }
  if (!board.width || !board.height) return ['grid: empty'];
  for (const [char, food] of Object.entries(level.legend)) {
    if (!/^[A-Z]$/.test(char) || !isDiet(food)) problems.push(`legend: bad entry ${char}=${food}`);
  }

  const locked = level.lockedPenSlots ?? 0;
  if (!inRange(level.penSlots, 3, 7)) problems.push('penSlots must be 3..7');
  if (!inRange(locked, 0, level.penSlots - 1)) problems.push('lockedPenSlots must leave a slot open');
  if (!inRange(level.trackCap, 3, 7)) problems.push('trackCap must be 3..7');
  if (!inRange(level.lanes.length, 2, 4)) problems.push('there must be 2..4 lanes');
  if (level.tickMs !== undefined && !inRange(level.tickMs, 40, 120)) problems.push('tickMs must be 40..120');

  const balance = new Array<number>(CAN + 1).fill(0);
  for (const cell of board.cells) if (isEdible(cell)) balance[baseCode(cell)]! -= cellUnits(cell);

  const groups = new Set<string>();
  level.lanes.forEach((lane, l) => {
    lane.forEach((goat, at) => {
      const label = `lane ${l} goat ${at}`;
      if (!isDiet(goat.food)) {
        problems.push(`${label}: unknown food ${goat.food}`);
        return;
      }
      if (!inRange(goat.appetite, 1, 30)) problems.push(`${label}: appetite must be 1..30`);
      if ((goat.kind === 'junkyard') !== (goat.food === 'can')) {
        problems.push(`${label}: Junkyard Goats, and only they, eat cans`);
      }
      if (goat.stubborn !== undefined && !inRange(goat.stubborn, 1, 99)) problems.push(`${label}: bad stubborn count`);
      balance[dietCode(goat.food)]! += goat.appetite;

      if (!goat.group || lane[at - 1]?.group === goat.group) return;
      if (groups.has(goat.group)) problems.push(`${label}: group ${goat.group} is not contiguous in one lane`);
      groups.add(goat.group);
      let size = 1;
      while (lane[at + size]?.group === goat.group) size++;
      if (size < 2 || size > 3) problems.push(`${label}: groups have 2 or 3 goats`);
      if (size > level.trackCap) problems.push(`${label}: group is bigger than trackCap`);
      if (size > level.penSlots - locked) problems.push(`${label}: group can never fit in the open pen`);
    });
  });

  balance.forEach((slack, code) => {
    if (slack < 0) problems.push(`budget: food ${code} is ${-slack} appetite short`);
  });

  const { depth } = exposure(board, level.direction);
  board.cells.forEach((value, cell) => {
    if (!isEdible(value) || Number.isFinite(depth[cell])) return;
    problems.push(`reachability: rocks seal off ${cell % board.width},${Math.floor(cell / board.width)}`);
  });
  return problems;
}
