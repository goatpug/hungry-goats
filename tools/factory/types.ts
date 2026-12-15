import type { FoodId } from '../../src/sim/foods';
import type { GeneratorConfig, Direction } from '../../src/sim/types';
import type { VariantKind } from './common';
import type { Score } from './score';

export interface PictureSource {
  /** Codepoints for an emoji, file slug for a PNG. */
  key: string;
  kind: 'emoji' | 'png';
  label: string;
  category: string;
}

export interface Metrics {
  coverage: number;
  fidelity: number;
  speckle: number;
  foods: number;
  readability: number;
}

export interface Picture {
  id: string;
  source: PictureSource;
  size: number;
  grid: string[];
  legend: Record<string, FoodId>;
  metrics: Metrics;
}

export interface Recipe {
  v: number;
  penSlots: number;
  lockedPenSlots: number;
  trackCap: number;
  direction: Direction;
  generator: GeneratorConfig;
}

export interface Variant {
  recipe: Recipe;
  challenge: VariantKind;
  score: Score;
  pressure: { tapperWins: number; toPen: number; attentiveWins: number };
}

export interface Candidate {
  picture: Picture;
  variants: Variant[];
}

export interface Rating {
  levelId: string;
  felt: number;
  /** Snapshotted so the weights can be refit after the code moves on. */
  winRate: number;
  peakPenRatio: number;
  wastedRatio: number;
}

export interface Decision {
  status?: 'approved' | 'rejected';
  name?: string;
  caption?: string;
  /** Saved on approval, so what ships is exactly what was reviewed. */
  approved?: Candidate;
}

export interface Decisions {
  pictures: Record<string, Decision>;
  ratings: Rating[];
}
