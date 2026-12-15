import { CAN, EMPTY, ROCK, WRAPPED, dietCode } from './foods';

export interface Board {
  width: number;
  height: number;
  cells: Uint8Array;
}

/** Reads the §13.1 grid format. */
export function parseGrid(grid: readonly string[], legend: Record<string, string>): Board {
  const height = grid.length;
  const width = grid[0]?.length ?? 0;
  const cells = new Uint8Array(width * height);
  grid.forEach((row, r) => {
    if (row.length !== width) throw new Error(`Row ${r} is ${row.length} wide, expected ${width}`);
    for (let c = 0; c < width; c++) {
      const char = row[c]!;
      let value: number;
      if (char === '.') value = EMPTY;
      else if (char === '%') value = CAN;
      else if (char === '#') value = ROCK;
      else if (/^[A-Za-z]$/.test(char)) {
        const food = legend[char.toUpperCase()];
        if (!food || food === 'can') throw new Error(`No food in the legend for "${char}"`);
        value = dietCode(food) | (char === char.toLowerCase() ? WRAPPED : 0);
      } else throw new Error(`Bad grid character "${char}" at ${c},${r}`);
      cells[r * width + c] = value;
    }
  });
  return { width, height, cells };
}
