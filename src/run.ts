import type { Recipe, Run } from './types';

/** Stops a double tap from eating the next split. */
export const MIN_SPLIT_MS = 700;

const key = (recipe: Recipe) => [recipe.id, ...recipe.steps.map((s) => s.id)].join('|');

export const isFinished = (run: Run) => run.splits.length === run.recipe.steps.length;
export const finalMs = (run: Run) => (isFinished(run) ? run.splits.at(-1)! : null);
export const lastSplitMs = (run: Run) => run.splits.at(-1) ?? 0;

export function createRun(recipe: Recipe, seed: string, random: boolean, all: readonly Run[], now: number): Run {
  const tries = all.filter((r) => r.startedAt !== null && key(r.recipe) === key(recipe)).map((r) => r.attempt);
  return { id: now.toString(36), recipe: structuredClone(recipe), seed, random, attempt: Math.max(0, ...tries) + 1, startedAt: null, splits: [] };
}

export function elapsedMs(run: Run, now: number): number {
  if (run.startedAt === null) return 0;
  return finalMs(run) ?? Math.max(now - run.startedAt, lastSplitMs(run));
}

/** Returns the same run when the split is not allowed. */
export function split(run: Run, now: number): Run {
  if (run.startedAt === null || isFinished(run)) return run;
  const ms = elapsedMs(run, now);
  return ms - lastSplitMs(run) < MIN_SPLIT_MS ? run : { ...run, splits: [...run.splits, ms] };
}

/** The clock never stopped, so undoing the last split carries on as if it never happened. */
export const undo = (run: Run): Run => (run.splits.length ? { ...run, splits: run.splits.slice(0, -1) } : run);

export type Tone = 'ahead' | 'behind' | 'gold' | 'pb' | 'idle';

export interface Row {
  name: string;
  /** This run's time once done, the time to beat before that. */
  ms: number;
  delta: number | null;
  tone: Tone;
}

/** Everything a look needs for one frame. */
export interface View {
  title: string;
  random: boolean;
  seed: string;
  attempt: number;
  rows: Row[];
  /** The split being worked on. rows.length when finished. */
  current: number;
  ms: number;
  tone: Tone;
  started: boolean;
  finished: boolean;
  newPb: boolean;
  /** How far ahead (negative) or behind, as of the last split. */
  lastDelta: number | null;
  /** Time won or lost on the last split alone. */
  segmentDelta: number | null;
  sinceSplit: number;
  /** Null until there is a finished run to beat. */
  pbMs: number | null;
  sumOfBest: number | null;
}

export function viewAt(run: Run, all: readonly Run[], ms: number): View {
  const { steps } = run.recipe;
  // Only earlier runs count: comparing a run with itself would make every delta zero.
  const past = all.filter((r) => r.id !== run.id && r.startedAt !== null && r.startedAt < (run.startedAt ?? Infinity) && key(r.recipe) === key(run.recipe));
  const finished = past.filter(isFinished);
  const pb = finished.length ? finished.reduce((a, b) => (finalMs(b)! < finalMs(a)! ? b : a)) : null;
  let target = 0;
  const beat = steps.map((s, i) => pb?.splits[i] ?? (target += s.target * 1000));
  const best = steps.map((_, i) => Math.min(...past.map((r) => (r.splits[i] ?? Infinity) - (i ? r.splits[i - 1]! : 0))));

  const current = run.splits.filter((s) => s <= ms).length;
  const done = current === steps.length;
  const delta = (i: number) => (i < 0 ? 0 : run.splits[i]! - beat[i]!);
  const rows = steps.map((s, i): Row => {
    if (i >= current) {
      const late = i === current && run.startedAt !== null ? ms - beat[i]! : 0;
      return { name: s.name, ms: beat[i]!, delta: late > 0 ? late : null, tone: late > 0 ? 'behind' : 'idle' };
    }
    const segment = run.splits[i]! - (i ? run.splits[i - 1]! : 0);
    return { name: s.name, ms: run.splits[i]!, delta: delta(i), tone: segment < best[i]! && past.length > 0 && best[i] !== Infinity ? 'gold' : delta(i) > 0 ? 'behind' : 'ahead' };
  });

  const total = done ? run.splits.at(-1)! : ms;
  const newPb = done && (!pb || total < finalMs(pb)!);
  const late = !done && total > beat[current]!;
  const sum = best.reduce((a, b) => a + b, 0);
  return {
    title: run.recipe.title,
    random: run.random,
    seed: run.seed,
    attempt: run.attempt,
    rows,
    current,
    ms: total,
    tone: run.startedAt === null ? 'idle' : done ? (newPb ? 'pb' : 'behind') : late || (current > 0 && delta(current - 1) > 0) ? 'behind' : 'ahead',
    started: run.startedAt !== null,
    finished: done,
    newPb,
    lastDelta: current ? delta(current - 1) : null,
    segmentDelta: current ? delta(current - 1) - delta(current - 2) : null,
    sinceSplit: current ? ms - run.splits[current - 1]! : Infinity,
    pbMs: pb ? finalMs(pb) : null,
    sumOfBest: Number.isFinite(sum) && pb ? sum : null,
  };
}

/** 0:42, 12:07, 1:02:07. Cuts instead of rounding, so a clock never shows a second that hasn't passed. */
export function clock(ms: number, tenths = false): string {
  const t = Math.floor(Math.max(0, ms) / 100), s = Math.floor(t / 10), h = Math.floor(s / 3600);
  const two = (n: number) => String(n).padStart(2, '0');
  const m = Math.floor(s / 60) % 60;
  return (h ? `${h}:${two(m)}` : `${m}`) + `:${two(s % 60)}` + (tenths ? `.${t % 10}` : '');
}

export function signed(ms: number): string {
  const abs = Math.abs(ms);
  return (ms > 0 ? '+' : '-') + (abs >= 60_000 ? clock(abs) : String(Math.floor(abs / 1000)));
}
