import { lastTimedMs } from '../../core/run';
import type { Comparison, OverlayRow, Recipe, Run, SplitKind } from '../../core/types';

export interface ResultRow {
  name: string;
  kind: SplitKind;
  state: 'done' | 'skipped' | 'missing';
  segmentMs: number | null;
  /** Against the same stretch of the comparison. Null for gates, which are never a race. */
  segmentDeltaMs: number | null;
  clockMs: number | null;
  gold: boolean;
  /** How many skipped splits this segment also covers. */
  covers: number;
}

/** `rows` come from viewAt(), which decides what is a gold. */
export function resultRows(run: Run, comparison: Comparison, rows: readonly OverlayRow[]): ResultRow[] {
  let from = -1; // last timed split so far
  return run.recipe.splits.map((split, i) => {
    const base: ResultRow = {
      name: split.name,
      kind: split.kind,
      state: i < run.times.length ? 'skipped' : 'missing',
      segmentMs: null,
      segmentDeltaMs: null,
      clockMs: null,
      gold: false,
      covers: 0,
    };
    const atMs = run.times[i]?.atMs ?? null;
    if (atMs === null) return base;
    const segmentMs = atMs - lastTimedMs(run.times.slice(0, i));
    const end = comparison.splitMs[i] ?? null;
    const start = from === -1 ? 0 : (comparison.splitMs[from] ?? null);
    const covers = i - from - 1;
    from = i;
    return {
      ...base,
      state: 'done',
      segmentMs,
      segmentDeltaMs: split.kind === 'gate' || end === null || start === null ? null : segmentMs - (end - start),
      clockMs: atMs,
      gold: rows[i]?.deltaRole === 'gold',
      covers,
    };
  });
}

/** Targets taken from a run. Splits that were skipped, or that cover a skip, keep their old target. */
export function withTargetsFrom(recipe: Recipe, run: Run): Recipe {
  const measured = new Map<string, number>();
  run.times.forEach((time, i) => {
    const start = i === 0 ? 0 : (run.times[i - 1]?.atMs ?? null);
    if (time.atMs === null || start === null) return;
    measured.set(time.splitId, Math.max(1, Math.round((time.atMs - start) / 1000)));
  });
  return { ...recipe, splits: recipe.splits.map((s) => ({ ...s, target: measured.get(s.id) ?? s.target })) };
}
