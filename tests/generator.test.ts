import { describe, expect, it } from 'vitest';
import { exposure } from '../src/gen/depth';
import { generateLanes } from '../src/gen/generator';
import { validateLevel } from '../src/gen/validate';
import { parseGrid } from '../src/sim/grid';
import type { GeneratorConfig, LevelSource } from '../src/sim/types';
import { LEGEND, level, red, yellow } from './helpers';

const source: LevelSource = {
  id: 'gen',
  name: '',
  flavor: '',
  grid: ['RRRRRRRR', 'RYYYYYYR', 'RYBBBBYR', 'RYBggBYR', 'RYBggBYR', 'RYBBBBYR', 'RYYYYYYR', 'RRRRRRRR'],
  legend: LEGEND,
  penSlots: 5,
  trackCap: 5,
};
const config: GeneratorConfig = { seed: 1, lanes: 3, inversion: 0.2, capacities: [3, 4, 5] };

describe('generator', () => {
  it('is deterministic', () => {
    expect(generateLanes(source, config)).toEqual(generateLanes(source, config));
    expect(generateLanes(source, config)).not.toEqual(generateLanes(source, { ...config, seed: 2 }));
  });

  it('budgets exactly, counting wrapped cells twice', () => {
    const goats = generateLanes(source, config).flat();
    const total = (food: string) => goats.filter((g) => g.food === food).reduce((n, g) => n + g.appetite, 0);
    expect([total('red'), total('yellow'), total('blue'), total('green')]).toEqual([28, 20, 12, 8]);
  });

  it('adds slack per food', () => {
    const total = (slack: number) =>
      generateLanes(source, { ...config, slack }).flat().reduce((n, g) => n + g.appetite, 0);
    expect(total(3) - total(0)).toBe(4 * 3);
  });

  it('puts outer foods first at inversion 0 and last at 1', () => {
    const fronts = (inversion: number) =>
      generateLanes(source, { ...config, inversion, noise: 0 }).map((lane) => lane[0]!.food);
    expect(fronts(0)).toEqual(['red', 'red', 'red']);
    expect(fronts(1)).not.toContain('red');
  });

  it('yokes neighbours and never boxes a front goat', () => {
    for (let seed = 0; seed < 50; seed++) {
      const lanes = generateLanes(source, { ...config, seed, groups: { count: 2, size: 2 }, mystery: 3 });
      expect(validateLevel({ ...source, lanes })).toEqual([]);
      for (const lane of lanes) expect(lane[0]?.mystery).toBeUndefined();
    }
  });

  it('measures depth as what is in the way on the clearest side', () => {
    const { depth } = exposure(parseGrid(source.grid, source.legend));
    expect([depth[0], depth[9], depth[18], depth[27]]).toEqual([0, 1, 2, 3]);
  });
});

describe('validateLevel', () => {
  const errors = (grid: string[], lanes = [[red(1)], [red(1)]]) => validateLevel(level(grid, lanes)).join(' ');

  it('catches a short budget', () => expect(errors(['RRR'])).toMatch(/budget/));
  it('catches sealed-off cells', () => expect(errors(['###', '#R#', '###'])).toMatch(/reachability/));
  it('catches ragged grids', () => expect(errors(['RR', 'R'])).toMatch(/grid/));
  it('catches unknown letters', () => expect(errors(['Q'])).toMatch(/legend/));
  it('catches split groups', () => {
    const lanes = [[red(1, { group: 'g' }), red(1, { group: 'g' })], [yellow(1, { group: 'g' })]];
    expect(errors(['RRY'], lanes)).toMatch(/contiguous/);
  });
});
