import { buildComparison, runsBefore } from '../../core/compare';
import { splitsKey } from '../../core/run';
import type { Comparison, ModeId, Recipe, Run } from '../../core/types';

/** The runs this one is measured against: earlier ones in the same mode. */
export function pastRunsFor(run: Run, allRuns: readonly Run[]): Run[] {
  return runsBefore(
    run,
    allRuns.filter((r) => r.seed.mode === run.seed.mode),
  );
}

export function comparisonFor(run: Run, allRuns: readonly Run[]): Comparison {
  return buildComparison(run.recipe, pastRunsFor(run, allRuns));
}

export function parMs(recipe: Recipe): number {
  return recipe.splits.reduce((sum, s) => sum + s.target * 1000, 0);
}

export function finalMs(run: Run): number | null {
  return run.status === 'finished' ? (run.times.at(-1)?.atMs ?? null) : null;
}

/** Fastest finish of this recipe with its current splits, in one mode. */
export function bestMs(recipe: Recipe, mode: ModeId, runs: readonly Run[]): number | null {
  const key = splitsKey(recipe);
  const times = runs
    .filter((r) => r.splitsKey === key && r.seed.mode === mode)
    .map(finalMs)
    .filter((ms) => ms !== null);
  return times.length > 0 ? Math.min(...times) : null;
}

/** Did this run set a personal best when it finished? */
export function wasPb(run: Run, allRuns: readonly Run[]): boolean {
  const ms = finalMs(run);
  if (ms === null) return false;
  const before = comparisonFor(run, allRuns);
  return before.label === 'PAR' || ms < (before.splitMs.at(-1) ?? Infinity);
}
