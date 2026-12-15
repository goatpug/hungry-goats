import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { NoisyConfig } from '../../src/bot/noisy';
import type { LevelSource } from '../../src/sim/types';

// Vite bundles the dev plugin, so this can't be relative to the module alone.
function findRoot(): string {
  let dir = dirname(fileURLToPath(import.meta.url));
  while (!existsSync(join(dir, 'SPEC.md'))) {
    const parent = dirname(dir);
    if (parent === dir) return process.cwd();
    dir = parent;
  }
  return dir;
}

export const ROOT = findRoot();
export const path = (...parts: string[]): string => join(ROOT, ...parts);

export function readJson<T>(file: string, fallback?: T): T {
  if (fallback !== undefined && !existsSync(file)) return fallback;
  return JSON.parse(readFileSync(file, 'utf8')) as T;
}

/** Writes beside the target and renames, so a crash can't leave half a decisions file. */
export function writeText(file: string, text: string): void {
  mkdirSync(dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  writeFileSync(temp, text);
  renameSync(temp, file);
}

export const writeJson = (file: string, value: unknown, indent?: number): void =>
  writeText(file, `${JSON.stringify(value, null, indent)}\n`);

export const contentHash = (...parts: unknown[]): string =>
  createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 24);

/** A hash of source files, so cached results die with the code that made them. */
export function codeVersion(...dirsOrFiles: string[]): string {
  const files = dirsOrFiles.flatMap((entry) =>
    entry.endsWith('.ts') ? [entry] : readdirSync(path(entry)).sort().map((name) => join(entry, name)),
  );
  return contentHash(files.map((file) => readFileSync(path(file), 'utf8')));
}

export type Challenge = 'easy' | 'medium' | 'hard';
/** A breather can't be lost. It's only for pictures too simple to ever block a goat. */
export type VariantKind = Challenge | 'breather';

export interface ChallengeRule {
  /** How often random tapping may win. Under 1, so every variant can be lost. */
  tapperWins: [number, number];
  /** How often the attentive bot has to win, so it's also fair. */
  attentiveWins: number;
}

export interface FactoryConfig {
  weights: { lossRate: number; peakPenRatio: number; wastedRatio: number };
  bot: NoisyConfig;
  /** Someone who looks at the picture, but isn't perfect. The fairness check. */
  attentiveBot: NoisyConfig;
  challenges: Record<Challenge, ChallengeRule>;
  /** Least share of a random tapper's trips that must end in the pen. */
  minToPen: number;
  /** Rosters tried for each variant before giving up on it. */
  searchTries: number;
  trace: {
    sizes: number[];
    maxFoodsBySize: Record<string, number>;
    supersample: number;
    minCoverage: number;
    minIsland: number;
    minReadability: number;
  };
  variantsPerPicture: number;
}

export const loadConfig = (): FactoryConfig => readJson(path('factory/config.json'));

export interface HandSource extends LevelSource {
  /** Order within the hand-drawn set (§13.5). */
  set: number;
  /** Where it belongs on the difficulty curve. */
  target: number;
  /** What `levels:tune` aims for. Absent on the pressure-free first level. */
  pressure?: {
    /** Share of a random tapper's trips that end in the pen. */
    toPen: number;
    /** How often random tapping should still win. 1 means the level can't be lost. */
    tapperWins: number;
  };
}

export function loadHand(): (HandSource & { file: string })[] {
  return readdirSync(path('factory/hand'))
    .filter((name) => name.endsWith('.json'))
    .map((name) => ({ ...readJson<HandSource>(path('factory/hand', name)), file: path('factory/hand', name) }))
    .sort((a, b) => a.set - b.set);
}
