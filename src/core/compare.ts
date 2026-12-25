import { splitsKey } from './run';
import type { Comparison, Recipe, Run, Split } from './types';

/** Gates and noGold splits never have a best segment. */
export function canBeGold(split: Split): boolean {
  return split.kind !== 'gate' && !split.noGold;
}

/**
 * The runs that count as history for `run`. Use this when viewing or exporting an old run:
 * comparing a run against itself would turn every delta into zero.
 */
export function runsBefore(run: Run, allRuns: readonly Run[]): Run[] {
  const start = run.startedAt ?? Infinity;
  return allRuns.filter((r) => r.id !== run.id && r.startedAt !== null && r.startedAt < start);
}

function finalMs(run: Run): number | null {
  return run.status === 'finished' ? (run.times.at(-1)?.atMs ?? null) : null;
}

export function buildComparison(recipe: Recipe, pastRuns: readonly Run[]): Comparison {
  const key = splitsKey(recipe);
  // A run still in progress is not history yet: its bests count once it is finished or reset.
  const history = pastRuns.filter(
    (r) => r.splitsKey === key && (r.status === 'finished' || r.status === 'reset'),
  );

  let pb: Run | null = null;
  let pbMs = Infinity;
  let finishedRuns = 0;
  for (const run of history) {
    const ms = finalMs(run);
    if (ms === null) continue;
    finishedRuns += 1;
    if (ms < pbMs) {
      pb = run;
      pbMs = ms;
    }
  }

  const bestSegmentMs = recipe.splits.map((split, i) => {
    if (!canBeGold(split)) return null;
    let best: number | null = null;
    for (const run of history) {
      const end = run.times[i]?.atMs ?? null;
      const start = i === 0 ? 0 : (run.times[i - 1]?.atMs ?? null);
      // After a skipped split the time covers two segments, so it says nothing about this one.
      if (end === null || start === null) continue;
      if (best === null || end - start < best) best = end - start;
    }
    return best;
  });

  let parMs = 0;
  const splitMs = pb
    ? recipe.splits.map((_, i) => pb.times[i]?.atMs ?? null)
    : recipe.splits.map((s) => (parMs += s.target * 1000));

  return { label: pb ? 'PB' : 'PAR', splitMs, bestSegmentMs, finishedRuns };
}

/**
 * Fastest known time from one point to another, where point n means "n splits completed".
 * Built from best segments, plus the PB's own segments. The PB fills the gaps: splits that
 * can't be gold, and pairs of segments joined by a skip. Null when there is no known route.
 */
export function bestPathMs(comparison: Comparison, from: number, to: number): number | null {
  const reach: (number | null)[] = Array.from({ length: to + 1 }, () => null);
  reach[from] = 0;
  const relax = (a: number, b: number, ms: number) => {
    const start = reach[a] ?? null;
    if (start === null) return;
    const current = reach[b] ?? null;
    if (current === null || start + ms < current) reach[b] = start + ms;
  };
  // The PB's last timed point before the one being looked at.
  let pbPoint = 0;
  let pbMs = 0;
  for (let point = 1; point <= to; point += 1) {
    const best = comparison.bestSegmentMs[point - 1] ?? null;
    if (best !== null && point > from) relax(point - 1, point, best);
    const split = comparison.label === 'PB' ? (comparison.splitMs[point - 1] ?? null) : null;
    if (split !== null) {
      if (pbPoint >= from) relax(pbPoint, point, split - pbMs);
      pbPoint = point;
      pbMs = split;
    }
  }
  return reach[to] ?? null;
}
