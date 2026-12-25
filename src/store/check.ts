import { splitsKey } from '../core/run';
import type { Run } from '../core/types';

/** Returns what is wrong, or null. `path` says where, such as "runs[3].times". */
export type Check = (value: unknown, path: string) => string | null;

const is =
  (test: (v: unknown) => boolean, expected: string): Check =>
  (v, path) =>
    test(v) ? null : `${path} should be ${expected}`;

const text = is((v) => typeof v === 'string', 'text');
const filled = is((v) => typeof v === 'string' && v !== '', 'text that is not empty');
const number = is((v) => Number.isFinite(v), 'a number');
const amount = is((v) => Number.isFinite(v) && (v as number) >= 0, 'a number of 0 or more');
const count = is((v) => Number.isInteger(v) && (v as number) >= 0, 'a whole number of 0 or more');
const bool = is((v) => typeof v === 'boolean', 'true or false');
const one = (...allowed: unknown[]) => is((v) => allowed.includes(v), `one of: ${allowed.join(', ')}`);
const orNull = (check: Check): Check => (v, path) => (v === null ? null : check(v, path));
const optional = (check: Check): Check => (v, path) => (v === undefined ? null : check(v, path));

export const list =
  (check: Check): Check =>
  (v, path) => {
    if (!Array.isArray(v)) return `${path} should be a list`;
    for (const [i, item] of v.entries()) {
      const problem = check(item, `${path}[${i + 1}]`);
      if (problem) return problem;
    }
    return null;
  };

export const shape =
  (fields: Record<string, Check>): Check =>
  (v, path) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) return `${path} should be an object`;
    for (const [key, check] of Object.entries(fields)) {
      const problem = check((v as Record<string, unknown>)[key], `${path}.${key}`);
      if (problem) return problem;
    }
    return null;
  };

const both =
  (first: Check, second: Check): Check =>
  (v, path) =>
    first(v, path) ?? second(v, path);

const seed = shape({
  code: filled,
  mode: one('random-recipe', 'set-seed', 'daily-seed'),
  pool: text,
  kind: one('random', 'set', 'daily'),
  rerolls: count,
});

const split = both(
  shape({
    id: filled,
    name: text,
    doneWhen: text,
    target: amount,
    kind: one('active', 'passive', 'gate'),
    noGold: optional(bool),
    minSeconds: optional(amount),
    gate: optional(shape({ type: one('temperature'), minF: number, minC: number, confirmedByCook: bool })),
  }),
  (v, path) => {
    const s = v as { kind: string; gate?: unknown };
    return s.kind === 'gate' && !s.gate ? `${path} is a temperature check without a temperature` : null;
  },
);

/** Shape only. A half-edited recipe is allowed; validateRecipe() decides whether it can be run. */
export const checkRecipe: Check = shape({
  schemaVersion: one(1),
  id: filled,
  title: text,
  serves: amount,
  tags: list(text),
  source: shape({ kind: one('bundled', 'custom'), name: text, url: orNull(text) }),
  ingredients: list(
    shape({
      item: text,
      qty: text,
      safety: optional(one('poultry', 'ground-meat', 'whole-cut', 'fish', 'egg')),
    }),
  ),
  startWhen: text,
  method: list(text),
  splits: list(split),
  lanes: list(shape({ id: filled, name: text, startsAfter: text, neededBy: text, duration: amount })),
  splitsMadeBy: one('hand', 'template'),
});

export const checkRun: Check = both(
  shape({
    schemaVersion: one(1),
    id: filled,
    seed,
    recipe: checkRecipe,
    splitsKey: filled,
    attempt: count,
    status: one('running', 'finished', 'reset'),
    startedAt: amount,
    times: list(shape({ splitId: filled, atMs: orNull(amount) })),
  }),
  (v, path) => {
    const run = v as Run;
    const { splits } = run.recipe;
    if (run.splitsKey !== splitsKey(run.recipe)) return `${path} does not match its own recipe`;
    if (run.times.length > splits.length) return `${path} has more times than splits`;
    let last = 0;
    for (const [i, time] of run.times.entries()) {
      if (time.splitId !== splits[i]?.id) return `${path}.times[${i + 1}] belongs to a different split`;
      if (time.atMs === null) continue;
      if (time.atMs < last) return `${path}.times[${i + 1}] is earlier than the split before it`;
      last = time.atMs;
    }
    const complete = splits.length > 0 && run.times.length === splits.length;
    if (complete !== (run.status === 'finished')) return `${path} is marked "${run.status}" but its times disagree`;
    if (complete && run.times.at(-1)?.atMs === null) return `${path} has no finish time`;
    return null;
  },
);

export const checkPlan: Check = shape({
  schemaVersion: one(1),
  id: filled,
  seed,
  recipe: checkRecipe,
  createdAt: amount,
  have: list(count),
});

export const checkVideoEdit: Check = shape({
  schemaVersion: one(1),
  runId: filled,
  updatedAt: amount,
  footage: optional(shape({ name: text, size: amount, lastModified: number, durationMs: amount })),
  sync: optional(shape({ anchors: list(shape({ videoMs: number, runMs: number })) })),
  layout: optional(one('wide', 'vertical-full', 'vertical-boxed')),
  trimStartMs: optional(amount),
  trimEndMs: optional(amount),
  playbackRate: optional(amount),
  finalCard: optional(bool),
  keepSound: optional(bool),
  guessed: optional(shape({ start: bool, finish: bool })),
});

export const checkSettings: Check = shape({ showName: text });
