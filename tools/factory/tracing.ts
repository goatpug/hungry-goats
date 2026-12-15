import { Resvg } from '@resvg/resvg-js';
import { FOODS } from '../../src/sim/foods';
import type { FoodId } from '../../src/sim/foods';
import type { FactoryConfig } from './common';
import { sourceSvg } from './emoji';
import type { Metrics, Picture, PictureSource } from './types';

type Vec3 = readonly [number, number, number];

const toLinear = (v: number): number => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

export function linearToOklab([r, g, b]: Vec3): Vec3 {
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

const PALETTE: Vec3[] = FOODS.map(({ tint }) => {
  const n = parseInt(tint.slice(1), 16);
  return linearToOklab([toLinear((n >> 16) / 255), toLinear(((n >> 8) & 255) / 255), toLinear((n & 255) / 255)]);
});

const distance = (a: Vec3, b: Vec3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

function nearest(color: Vec3, among: readonly number[]): number {
  let best = among[0]!;
  for (const food of among) if (distance(color, PALETTE[food]!) < distance(color, PALETTE[best]!)) best = food;
  return best;
}

export interface Sample {
  coverage: number;
  color: Vec3;
}

/** Steps 1 and 2: rasterize, then average by alpha in linear RGB. */
export function downsample(svg: string, size: number, supersample: number): Sample[] {
  const pixels = size * supersample;
  const image = new Resvg(svg, { fitTo: { mode: 'width', value: pixels } }).render();
  const data = image.pixels;
  const samples: Sample[] = [];
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      let alpha = 0;
      const sum: [number, number, number] = [0, 0, 0];
      for (let y = row * supersample; y < (row + 1) * supersample && y < image.height; y++) {
        for (let x = col * supersample; x < (col + 1) * supersample; x++) {
          const at = (y * image.width + x) * 4;
          const a = data[at + 3]!;
          if (!a) continue;
          alpha += a;
          // resvg hands back premultiplied sRGB.
          for (let k = 0; k < 3; k++) sum[k]! += a * toLinear(Math.min(1, data[at + k]! / a));
        }
      }
      samples.push({
        coverage: alpha / (255 * supersample * supersample),
        color: linearToOklab(alpha ? [sum[0] / alpha, sum[1] / alpha, sum[2] / alpha] : [0, 0, 0]),
      });
    }
  }
  return samples;
}

/** Steps 3 to 6, on samples, so tests can feed it made-up pictures. */
export function quantize(
  samples: readonly Sample[],
  size: number,
  maxFoods: number,
  minIsland: number,
): { cells: Int8Array; metrics: Metrics } {
  const cells = new Int8Array(samples.length).fill(-1);
  const all = FOODS.map((_, i) => i);
  samples.forEach((sample, i) => {
    if (sample.coverage >= 0.5) cells[i] = nearest(sample.color, all);
  });

  // 4. Fold the rarest food into its nearest used neighbour.
  for (;;) {
    const counts = new Array<number>(FOODS.length).fill(0);
    for (const food of cells) if (food >= 0) counts[food]!++;
    const used = all.filter((food) => counts[food]! > 0);
    if (used.length <= maxFoods) break;
    const rarest = used.reduce((a, b) => (counts[b]! < counts[a]! ? b : a));
    const into = nearest(PALETTE[rarest]!, used.filter((food) => food !== rarest));
    cells.forEach((food, i) => {
      if (food === rarest) cells[i] = into;
    });
  }

  const neighbours = (i: number): number[] => {
    const out: number[] = [];
    const row = Math.floor(i / size);
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const r = row + dy;
        const c = (i % size) + dx;
        if (r < 0 || c < 0 || r >= size || c >= size) continue;
        const food = cells[r * size + c]!;
        if (food >= 0) out.push(food);
      }
    }
    return out;
  };
  const isIsland = (i: number): boolean => cells[i]! >= 0 && !neighbours(i).includes(cells[i]!);

  // 5. Recolour islands only where it costs next to nothing, so eyes survive.
  for (let i = 0; i < cells.length; i++) {
    if (!isIsland(i)) continue;
    const nearby = neighbours(i);
    if (!nearby.length) continue;
    const votes = (food: number): number => nearby.filter((f) => f === food).length;
    const majority = nearby.reduce((a, b) => (votes(b) > votes(a) ? b : a));
    const { color } = samples[i]!;
    if (distance(color, PALETTE[majority]!) - distance(color, PALETTE[cells[i]!]!) < minIsland) cells[i] = majority;
  }

  // 6. Metrics.
  let filled = 0;
  let error = 0;
  let islands = 0;
  const used = new Set<number>();
  cells.forEach((food, i) => {
    if (food < 0) return;
    filled++;
    used.add(food);
    error += distance(samples[i]!.color, PALETTE[food]!);
    if (isIsland(i)) islands++;
  });
  const coverage = filled / cells.length;
  const fidelity = filled ? error / filled : 1;
  const speckle = filled ? islands / filled : 0;
  // A one-food picture is a silhouette, and a very sparse one is mostly fence.
  const readability = Math.max(
    0,
    1 - fidelity * 3 - speckle * 2 - (used.size < 2 ? 0.3 : 0) - Math.max(0, 0.4 - coverage),
  );
  const round = (v: number): number => Math.round(v * 1000) / 1000;
  return {
    cells,
    metrics: {
      coverage: round(coverage),
      fidelity: round(fidelity),
      speckle: round(speckle),
      foods: used.size,
      readability: round(readability),
    },
  };
}

/** One picture at one size, cropped to what's filled. Null if it's too sparse. */
export function traceAt(source: PictureSource, size: number, config: FactoryConfig['trace']): Picture | null {
  const samples = downsample(sourceSvg(source), size, config.supersample);
  const { cells, metrics } = quantize(samples, size, config.maxFoodsBySize[size] ?? 8, config.minIsland);
  if (metrics.coverage < config.minCoverage) return null;

  let [top, left, bottom, right] = [size, size, -1, -1];
  cells.forEach((food, i) => {
    if (food < 0) return;
    const r = Math.floor(i / size);
    top = Math.min(top, r);
    bottom = Math.max(bottom, r);
    left = Math.min(left, i % size);
    right = Math.max(right, i % size);
  });
  const legend: Record<string, FoodId> = {};
  const grid: string[] = [];
  for (let r = top; r <= bottom; r++) {
    let row = '';
    for (let c = left; c <= right; c++) {
      const food = cells[r * size + c]!;
      const letter = food < 0 ? '.' : String.fromCharCode(65 + food);
      if (food >= 0) legend[letter] = FOODS[food]!.id;
      row += letter;
    }
    grid.push(row);
  }
  const sorted = Object.fromEntries(Object.entries(legend).sort(([a], [b]) => a.localeCompare(b)));
  return { id: `t-${source.key}-s${size}`, source, size, grid, legend: sorted, metrics };
}

/** Step 7: the best size, plus the best from the other end (small or large) if it passes. */
export function traceBest(source: PictureSource, config: FactoryConfig['trace']): Picture[] {
  const passing = config.sizes
    .map((size) => traceAt(source, size, config))
    .filter((p): p is Picture => !!p && p.metrics.readability >= config.minReadability)
    .sort((a, b) => b.metrics.readability - a.metrics.readability);
  const best = passing[0];
  if (!best) return [];
  const other = passing.find((p) => p.size <= 14 !== best.size <= 14);
  return other ? [best, other] : [best];
}
