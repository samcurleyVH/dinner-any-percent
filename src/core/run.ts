import type { Recipe, Run, Seed, SplitTime } from './types';

/**
 * Identity of a recipe's splits. Runs are comparable only when this matches.
 * Names and targets are left out, so fixing a typo or retuning PAR keeps the PB.
 */
export function splitsKey(recipe: Recipe): string {
  return JSON.stringify([
    recipe.id,
    ...recipe.splits.map((s) => [
      s.id,
      s.kind,
      s.doneWhen.trim(),
      s.minSeconds ?? 0,
      s.gate ? [s.gate.type, s.gate.minF, s.gate.minC] : null,
    ]),
  ]);
}

export interface CreateRunInput {
  recipe: Recipe;
  seed: Seed;
  /** Every stored run; used only to number the attempt. */
  pastRuns: readonly Run[];
  now: number;
}

export function createRun({ recipe, seed, pastRuns, now }: CreateRunInput): Run {
  const key = splitsKey(recipe);
  // Attempts count from the start tap, so resets count and never-started runs do not.
  const lastAttempt = pastRuns
    .filter((r) => r.splitsKey === key && r.startedAt !== null)
    .reduce((max, r) => Math.max(max, r.attempt), 0);
  return {
    schemaVersion: 1,
    id: `${now.toString(36)}-${seed.code}`,
    seed: { ...seed },
    recipe: structuredClone(recipe),
    splitsKey: key,
    attempt: lastAttempt + 1,
    status: 'ready',
    startedAt: null,
    times: [],
  };
}

/** Time of the last split that has one, or 0 (the run start). */
export function lastTimedMs(times: readonly SplitTime[]): number {
  return times.findLast((t) => t.atMs !== null)?.atMs ?? 0;
}

/** The run clock. It is derived from the wall clock, so nothing is lost on a page reload. */
export function elapsedMs(run: Run, now: number): number {
  if (run.startedAt === null) return 0;
  if (run.status !== 'running') return lastTimedMs(run.times);
  // The wall clock can be corrected backwards; the run clock must not pass an earlier split.
  return Math.max(Math.round(now - run.startedAt), lastTimedMs(run.times));
}

export function canStart(run: Run): boolean {
  return (
    run.status === 'ready' &&
    run.recipe.splits.length > 0 &&
    run.recipe.splits.every((s) => s.kind !== 'gate' || s.gate?.confirmedByCook === true)
  );
}

export interface SplitCheck {
  allowed: boolean;
  reason: 'not-running' | 'min-seconds' | null;
  /** How long until the split is allowed. 0 unless the reason is 'min-seconds'. */
  remainingMs: number;
}

export function canSplit(run: Run, now: number): SplitCheck {
  const index = run.times.length;
  if (run.status !== 'running' || index >= run.recipe.splits.length) {
    return { allowed: false, reason: 'not-running', remainingMs: 0 };
  }
  // After a skip the segment covers several splits, so all their minimums must have passed.
  const segmentStart = run.times.findLastIndex((t) => t.atMs !== null) + 1;
  const minMs = run.recipe.splits
    .slice(segmentStart, index + 1)
    .reduce((sum, s) => sum + (s.minSeconds ?? 0) * 1000, 0);
  const remainingMs = minMs - (elapsedMs(run, now) - lastTimedMs(run.times));
  return remainingMs > 0
    ? { allowed: false, reason: 'min-seconds', remainingMs }
    : { allowed: true, reason: null, remainingMs: 0 };
}

export function canSkip(run: Run): boolean {
  const index = run.times.length;
  return (
    run.status === 'running' &&
    index < run.recipe.splits.length - 1 &&
    run.recipe.splits[index]?.kind !== 'gate'
  );
}

// Each action below returns the same run object when it is not allowed.

export function startRun(run: Run, now: number): Run {
  return canStart(run) ? { ...run, status: 'running', startedAt: now } : run;
}

export function split(run: Run, now: number): Run {
  const current = run.recipe.splits[run.times.length];
  if (!current || !canSplit(run, now).allowed) return run;
  const times = [...run.times, { splitId: current.id, atMs: elapsedMs(run, now) }];
  return { ...run, times, status: times.length === run.recipe.splits.length ? 'finished' : 'running' };
}

export function skipSplit(run: Run, _now: number): Run {
  const current = run.recipe.splits[run.times.length];
  if (!current || !canSkip(run)) return run;
  return { ...run, times: [...run.times, { splitId: current.id, atMs: null }] };
}

/** Takes back the last split or skip. The clock never stopped, so undoing the finish resumes the run. */
export function undoSplit(run: Run, _now: number): Run {
  if ((run.status !== 'running' && run.status !== 'finished') || run.times.length === 0) return run;
  return { ...run, times: run.times.slice(0, -1), status: 'running' };
}

/** Abandons a run in progress. Its times are kept, because its best segments still count. */
export function resetRun(run: Run, _now: number): Run {
  return run.status === 'running' ? { ...run, status: 'reset' } : run;
}
