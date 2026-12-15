import type { IncomingMessage, ServerResponse } from 'node:http';
import { existsSync, readdirSync } from 'node:fs';
import type { Level } from '../../src/sim/types';
import { assemble } from './assembly';
import { contentHash, loadConfig, path, readJson, writeJson } from './common';
import { loadDenylist, sourceSvg } from './emoji';
import { VARIANT_SPAN, verifiedLevel } from './recipes';
import { scoreLevel } from './score';
import { traceAt } from './tracing';
import type { Candidate, Decisions, Variant } from './types';
import { variantsFor } from './variant-jobs';

const DECISIONS = path('factory/decisions.json');
const WORKING = path('factory/cache/review-working.json');
const MAX_BODY = 64 * 1024;
const LOCAL = new Set(['localhost', '127.0.0.1', '[::1]']);

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const loadDecisions = (): Decisions => readJson(DECISIONS, { pictures: {}, ratings: [] });

/**
 * These endpoints write files, and Vite's own host check doesn't cover plugin middleware.
 * So: this machine only, same origin only, and JSON only (which forces a CORS preflight).
 */
export function allowed(method: string, headers: IncomingMessage['headers']): boolean {
  const host = headers.host ?? '';
  if (!LOCAL.has(host.replace(/:\d+$/, ''))) return false;
  if (headers.origin && headers.origin !== `http://${host}`) return false;
  return method === 'GET' || (method === 'POST' && !!headers['content-type']?.startsWith('application/json'));
}

/** A reroll or resize, and the batch entry it was made from. */
interface Working {
  base: string;
  candidate: Candidate;
}

function loadBatches(): Map<string, Candidate> {
  const byKey = new Map<string, Candidate>();
  const dir = path('factory/candidates');
  if (existsSync(dir)) {
    for (const file of readdirSync(dir).filter((name) => name.endsWith('.json')).sort()) {
      for (const candidate of readJson<Candidate[]>(`${dir}/${file}`)) byKey.set(candidate.picture.source.key, candidate);
    }
  }
  return byKey;
}

/** The committed batches, with any reroll or resize still being considered on top. */
function loadCandidates(): Map<string, Candidate> {
  const byKey = loadBatches();
  for (const [key, { base, candidate }] of Object.entries(readJson<Record<string, Working>>(WORKING, {}))) {
    const original = byKey.get(key);
    // A rebuilt batch retires edits made to the old one, or stale variants would hide the new ones.
    if (original && contentHash(original) === base) byKey.set(key, candidate);
  }
  for (const [key, { approved }] of Object.entries(loadDecisions().pictures)) {
    if (approved) byKey.set(key, approved);
  }
  return byKey;
}

function candidateFor(key: unknown): Candidate {
  const found = typeof key === 'string' ? loadCandidates().get(key) : undefined;
  if (!found) throw new HttpError(404, 'No such candidate');
  return found;
}

function findLevel(id: string): { level: Level; variant?: Variant } {
  for (const { picture, variants } of loadCandidates().values()) {
    const variant = variants.find(({ recipe }) => `${picture.id}-v${recipe.v}` === id);
    if (!variant) continue;
    const { key, label } = picture.source;
    const decision = loadDecisions().pictures[key];
    const caption = readJson<Record<string, { name: string; caption: string }>>(path('factory/captions.json'), {})[key];
    const name = decision?.name || caption?.name || label;
    const flavor = decision?.caption || caption?.caption || `The goats ate the ${label}.`;
    return { level: verifiedLevel(picture, variant.recipe, name, flavor), variant };
  }
  const shipped = assemble().levels.find((level) => level.id === id);
  if (!shipped) throw new HttpError(404, 'No such level');
  return { level: shipped };
}

function getState(): unknown {
  const captions = readJson<Record<string, { name: string; caption: string }>>(path('factory/captions.json'), {});
  return {
    candidates: [...loadCandidates().values()].map((candidate) => ({
      ...candidate,
      svg: sourceSvg(candidate.picture.source),
      suggested: captions[candidate.picture.source.key] ?? { name: '', caption: '' },
    })),
    decisions: loadDecisions(),
    sizes: loadConfig().trace.sizes,
    sharonsCall: loadDenylist().sharonsCall,
  };
}

function decide(body: Record<string, unknown>): unknown {
  const candidate = candidateFor(body.key);
  const { key } = candidate.picture.source;
  const decisions = loadDecisions();
  const decision = (decisions.pictures[key] ??= {});
  for (const field of ['name', 'caption'] as const) {
    const value = body[field];
    if (typeof value !== 'string') continue;
    if (value.trim()) decision[field] = value.trim().slice(0, 240);
    else delete decision[field];
  }
  if (body.status === 'approved') {
    decision.status = 'approved';
    decision.approved = candidate;
  } else if (body.status === 'rejected' || body.status === 'pending') {
    if (body.status === 'rejected') decision.status = 'rejected';
    else delete decision.status;
    delete decision.approved;
  }
  if (!Object.keys(decision).length) delete decisions.pictures[key];
  writeJson(DECISIONS, decisions, 1);
  return { decisions };
}

function rate(body: Record<string, unknown>): unknown {
  const { levelId, felt } = body;
  if (typeof levelId !== 'string' || !Number.isInteger(felt) || (felt as number) < 1 || (felt as number) > 5) {
    throw new HttpError(400, 'A rating is a level id and 1 to 5');
  }
  const { level, variant } = findLevel(levelId);
  const score = variant?.score ?? scoreLevel(level, loadConfig());
  if (!score) throw new HttpError(409, "The bot can't win that level");
  const { winRate, peakPenRatio, wastedRatio } = score;
  const decisions = loadDecisions();
  decisions.ratings = decisions.ratings.filter((rating) => rating.levelId !== levelId);
  decisions.ratings.push({ levelId, felt: felt as number, winRate, peakPenRatio, wastedRatio });
  writeJson(DECISIONS, decisions, 1);
  return { decisions };
}

function replaceCandidate(key: string, candidate: Candidate): unknown {
  if (loadDecisions().pictures[key]?.status === 'approved') {
    throw new HttpError(409, 'Un-approve it before changing it');
  }
  if (!candidate.variants.length) throw new HttpError(409, 'None of those were both losable and fair');
  const original = loadBatches().get(key);
  if (!original) throw new HttpError(409, 'That picture is no longer in a batch');
  const working = readJson<Record<string, Working>>(WORKING, {});
  working[key] = { base: contentHash(original), candidate };
  writeJson(WORKING, working);
  return { candidate };
}

async function reroll(body: Record<string, unknown>): Promise<unknown> {
  const { picture, variants } = candidateFor(body.key);
  const config = loadConfig();
  const round = Math.floor((Math.max(...variants.map((v) => v.recipe.v)) - 1) / VARIANT_SPAN) + 1;
  const [found = []] = await variantsFor([picture], config, 'reroll', round);
  return replaceCandidate(picture.source.key, { picture, variants: found });
}

async function resize(body: Record<string, unknown>): Promise<unknown> {
  const { picture } = candidateFor(body.key);
  const config = loadConfig();
  const { sizes } = config.trace;
  const size = sizes[sizes.indexOf(picture.size) + (body.delta === -1 ? -1 : 1)];
  if (!size) throw new HttpError(409, "That's as far as sizes go");
  const next = traceAt(picture.source, size, config.trace);
  if (!next) throw new HttpError(409, 'Too sparse at that size');
  const [found = []] = await variantsFor([next], config, 'resize');
  return replaceCandidate(picture.source.key, { picture: next, variants: found });
}

async function readBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  let text = '';
  for await (const chunk of req) {
    text += String(chunk);
    if (text.length > MAX_BODY) throw new HttpError(413, 'Too big');
  }
  try {
    const value: unknown = JSON.parse(text);
    if (value && typeof value === 'object') return value as Record<string, unknown>;
  } catch {
    // Falls through to the same error.
  }
  throw new HttpError(400, 'Expected a JSON object');
}

export async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const method = req.method ?? 'GET';
  let status = 200;
  let result: unknown;
  try {
    if (!allowed(method, req.headers)) throw new HttpError(403, 'Local, same-origin JSON only');
    const url = new URL(req.url ?? '/', 'http://localhost');
    const route = `${method} ${url.pathname}`;
    const posts: Record<string, (body: Record<string, unknown>) => unknown> = {
      'POST /decide': decide,
      'POST /rate': rate,
      'POST /reroll': reroll,
      'POST /resize': resize,
    };
    if (route === 'GET /state') result = getState();
    else if (route === 'GET /level') result = findLevel(url.searchParams.get('id') ?? '').level;
    else if (Object.hasOwn(posts, route)) result = await posts[route]!(await readBody(req));
    else throw new HttpError(404, 'No such endpoint');
  } catch (error) {
    status = error instanceof HttpError ? error.status : 500;
    if (status === 500) console.error(error);
    result = { error: (error as Error).message };
  }
  res.statusCode = status;
  res.setHeader('content-type', 'application/json');
  res.end(JSON.stringify(result));
}
