import { bestPathMs, canBeGold } from './compare';
import type { Comparison, ModeId, OverlayRow, OverlayView, Run, Split, SplitTime, TimeRole } from './types';

export interface ViewInput {
  run: Run;
  /** Built from the runs before this one. See runsBefore() in compare.ts. */
  comparison: Comparison;
  runMs: number;
  showName: string;
  speed: number | null;
  flashIndex: number | null;
}

const CATEGORY: Record<ModeId, string> = {
  'random-recipe': 'Random Recipe',
  'set-seed': 'Set Seed',
  'daily-seed': 'Daily Seed',
};

/** Colour of a cumulative delta, given the last earlier one. With none, any loss is a strong loss. */
export function deltaRole(deltaMs: number, previousDeltaMs: number | null): TimeRole {
  const previous = previousDeltaMs ?? 0;
  if (deltaMs <= 0) return deltaMs <= previous ? 'aheadGaining' : 'aheadLosing';
  return deltaMs < previous ? 'behindGaining' : 'behindLosing';
}

/**
 * How many splits were completed or skipped at `runMs`. A skip has no time of its own, so in a
 * replay it takes effect when the next timed split lands. Skips with nothing after them are live
 * ones, and count at once.
 */
export function completedAt(times: readonly SplitTime[], runMs: number): number {
  const next = times.findIndex((t) => t.atMs !== null && t.atMs > runMs);
  if (next === -1) return times.length;
  return times.slice(0, next).findLastIndex((t) => t.atMs !== null) + 1;
}

/** `from` is the first split the segment covers; it is before `index` only after a skip. */
function isGold(splits: Split[], comparison: Comparison, from: number, index: number, segmentMs: number): boolean {
  let best = 0;
  for (let i = from; i <= index; i += 1) {
    const split = splits[i];
    const ms = comparison.bestSegmentMs[i] ?? null;
    if (!split || !canBeGold(split) || ms === null) return false;
    best += ms;
  }
  return segmentMs < best;
}

export function viewAt({ run, comparison, runMs, showName, speed, flashIndex }: ViewInput): OverlayView {
  const { splits } = run.recipe;
  const count = splits.length;
  const compared = (i: number) => comparison.splitMs[i] ?? null;
  const comparisonFinalMs = compared(count - 1);
  const finishMs = run.status === 'finished' ? (run.times.at(-1)?.atMs ?? null) : null;

  // Sync clamps footage from before the start to 0, so 0 means "not started yet".
  const phase =
    run.startedAt === null || runMs <= 0
      ? 'before'
      : finishMs !== null && runMs >= finishMs
        ? 'finished'
        : 'running';
  const timerMs = phase === 'before' ? 0 : phase === 'finished' ? (finishMs ?? runMs) : runMs;
  const completed = phase === 'before' ? 0 : completedAt(run.times, timerMs);

  let lastDelta: number | null = null;
  let segmentFrom = 0; // first split of the open segment
  let segmentStartMs = 0;
  let previousSegment: OverlayView['previousSegment'] = null;

  const rows = splits.map((split, i): OverlayRow => {
    const row: OverlayRow = {
      name: split.name,
      state: phase === 'running' && i === completed ? 'current' : 'upcoming',
      kind: split.kind,
      timeMs: compared(i),
      deltaMs: null,
      deltaRole: 'neutral',
      tick: false,
    };
    if (i >= completed) return row;

    previousSegment = null;
    const atMs = run.times[i]?.atMs ?? null;
    if (atMs === null) return { ...row, state: 'skipped', timeMs: null };

    const comparedMs = compared(i);
    const delta = comparedMs === null ? null : atMs - comparedMs;
    const gold = isGold(splits, comparison, segmentFrom, i, atMs - segmentStartMs);
    const role = gold ? 'gold' : delta === null ? 'neutral' : deltaRole(delta, lastDelta);
    const isGate = split.kind === 'gate';
    if (delta !== null && !isGate) {
      const gained = delta - (lastDelta ?? 0);
      previousSegment = {
        deltaMs: gained,
        role: gold ? 'gold' : gained <= 0 ? 'aheadGaining' : 'behindLosing',
      };
    }
    // A gate hides its delta but still sets the baseline for the next split's colour.
    if (delta !== null) lastDelta = delta;
    segmentFrom = i + 1;
    segmentStartMs = atMs;
    return isGate
      ? { ...row, state: 'done', timeMs: atMs, tick: true }
      : { ...row, state: 'done', timeMs: atMs, deltaMs: delta, deltaRole: role };
  });

  let timerRole: TimeRole = 'notRunning';
  let liveDeltaMs: number | null = null;
  if (phase === 'finished') {
    // Follows the PB, never PAR. A first completion is always a PB; a tie is not.
    const isPb = comparison.label === 'PAR' || comparisonFinalMs === null || timerMs < comparisonFinalMs;
    timerRole = isPb ? 'pb' : 'behindLosing';
  } else if (phase === 'running') {
    const comparedMs = compared(completed);
    const delta = comparedMs === null ? null : timerMs - comparedMs;
    timerRole = delta === null ? 'aheadGaining' : deltaRole(delta, lastDelta);

    const current = rows[completed];
    if (delta !== null && current && current.kind !== 'gate') {
      const bestSegment = bestPathMs(comparison, segmentFrom, completed + 1);
      const bestLine = bestPathMs(comparison, 0, completed + 1);
      const slowerThanBest =
        bestSegment !== null &&
        bestLine !== null &&
        timerMs - segmentStartMs > bestSegment &&
        timerMs > bestLine;
      if (delta > 0 || delta > (lastDelta ?? 0) || slowerThanBest) {
        liveDeltaMs = delta;
        current.deltaMs = delta;
      }
    }
  }

  // Without a finished run these would be guesses, so they stay hidden.
  let sumOfBestMs: number | null = null;
  let bestPossibleMs: number | null = null;
  let possibleTimeSaveMs: number | null = null;
  if (comparison.label === 'PB') {
    sumOfBestMs = bestPathMs(comparison, 0, count);
    if (phase === 'before') bestPossibleMs = sumOfBestMs;
    else if (phase === 'finished') bestPossibleMs = timerMs;
    else {
      // The next split can't land before now, so this rises once the segment passes its best.
      for (let point = completed + 1; point <= count && bestPossibleMs === null; point += 1) {
        const toPoint = bestPathMs(comparison, segmentFrom, point);
        const rest = bestPathMs(comparison, point, count);
        if (toPoint !== null && rest !== null) {
          bestPossibleMs = Math.max(segmentStartMs + toPoint, timerMs) + rest;
        }
      }
      possibleTimeSaveMs = timeSaveMs(splits, comparison, completed);
    }
  }

  return {
    showName,
    category: CATEGORY[run.seed.mode],
    recipeTitle: run.recipe.title,
    seedCode: run.seed.code,
    seedKind: run.seed.kind,
    attempt: run.attempt,
    comparisonLabel: comparison.label,
    comparisonFinalMs,
    phase,
    timerMs,
    timerRole,
    rows,
    currentIndex: phase === 'before' ? -1 : phase === 'finished' ? count : completed,
    flashIndex: flashIndex !== null && rows[flashIndex]?.state === 'done' ? flashIndex : null,
    liveDeltaMs,
    previousSegment,
    sumOfBestMs,
    bestPossibleMs,
    possibleTimeSaveMs,
    speed,
  };
}

/** The PB's segment minus the best one, for the current split. */
function timeSaveMs(splits: Split[], comparison: Comparison, index: number): number | null {
  const split = splits[index];
  if (!split) return null;
  if (!canBeGold(split)) return 0; // never suggest rushing these
  const end = comparison.splitMs[index] ?? null;
  const start = index === 0 ? 0 : (comparison.splitMs[index - 1] ?? null);
  const best = comparison.bestSegmentMs[index] ?? null;
  if (end === null || start === null || best === null) return null;
  return Math.max(0, end - start - best);
}
