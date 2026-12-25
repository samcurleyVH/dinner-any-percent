import { splitsKey } from './run';
import type { Recipe, Run, RunStatus, Seed, Split } from './types';

export const T0 = 1_800_000_000_000;

export const seed: Seed = { code: 'RR-C1-7F3K9Q', mode: 'random-recipe', pool: 'core-1', kind: 'random', rerolls: 0 };

export function makeSplit(id: string, target: number, extra: Partial<Split> = {}): Split {
  return { id, name: id, doneWhen: `${id} is done`, target, kind: 'active', ...extra };
}

export function gate(id: string, target: number, confirmedByCook = true): Split {
  return makeSplit(id, target, {
    kind: 'gate',
    noGold: true,
    gate: { type: 'temperature', minF: 165, minC: 74, confirmedByCook },
  });
}

export function makeRecipe(splits: Split[]): Recipe {
  return {
    schemaVersion: 1,
    id: 'core/test',
    title: 'Test Dinner',
    serves: 2,
    tags: [],
    source: { kind: 'bundled', name: 'Test', url: null },
    ingredients: [],
    startWhen: 'Hands on the board',
    method: [],
    splits,
    lanes: [],
    splitsMadeBy: 'hand',
  };
}

/** Four plain splits with targets of 60 s each: PAR is 60, 120, 180, 240 s. */
export const plain = makeRecipe(['a', 'b', 'c', 'd'].map((id) => makeSplit(id, 60)));

let nextId = 0;

/** Cumulative split times in seconds; null is a skip. */
export function makeRun(recipe: Recipe, seconds: (number | null)[], status?: RunStatus): Run {
  nextId += 1;
  return {
    schemaVersion: 1,
    id: `run-${nextId}`,
    seed,
    recipe,
    splitsKey: splitsKey(recipe),
    attempt: nextId,
    status: status ?? (seconds.length === recipe.splits.length ? 'finished' : 'reset'),
    startedAt: T0 + nextId * 86_400_000,
    times: seconds.map((s, i) => ({ splitId: recipe.splits[i]!.id, atMs: s === null ? null : Math.round(s * 1000) })),
  };
}
