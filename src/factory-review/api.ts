import type { Candidate, Decisions } from '../../tools/factory/types';

export interface Card extends Candidate {
  svg: string;
  suggested: { name: string; caption: string };
}

export interface ReviewState {
  candidates: Card[];
  decisions: Decisions;
  sizes: number[];
  sharonsCall: string[];
}

async function request<T>(route: string, body?: unknown): Promise<T> {
  const init: RequestInit =
    body === undefined
      ? {}
      : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) };
  const response = await fetch(`/__factory/${route}`, init);
  const result = (await response.json()) as T & { error?: string };
  if (!response.ok) throw new Error(result.error ?? response.statusText);
  return result;
}

export const api = {
  state: () => request<ReviewState>('state'),
  decide: (body: { key: string; status?: string; name?: string; caption?: string }) =>
    request<{ decisions: Decisions }>('decide', body),
  rate: (levelId: string, felt: number) => request<{ decisions: Decisions }>('rate', { levelId, felt }),
  reroll: (key: string) => request<{ candidate: Candidate }>('reroll', { key }),
  resize: (key: string, delta: 1 | -1) => request<{ candidate: Candidate }>('resize', { key, delta }),
};
