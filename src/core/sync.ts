import type { Anchor, Run, SyncMap } from './types';

/** Problems in plain words; an empty list means valid. Pass `finishMs` to check the last anchor too. */
export function validateSync(sync: SyncMap, finishMs?: number): string[] {
  const { anchors } = sync;
  const first = anchors[0];
  const last = anchors.at(-1);
  if (!first || !last || anchors.length < 2) return ['Set at least two sync points: the start and the finish.'];
  if (anchors.some((a) => !Number.isFinite(a.videoMs) || !Number.isFinite(a.runMs))) {
    return ['Every sync point needs a video time and a run time.'];
  }
  const problems: string[] = [];
  anchors.slice(1).forEach((b, i) => {
    const a = anchors[i]!;
    if (b.videoMs <= a.videoMs) problems.push(`Sync point ${i + 2} must be later in the video than point ${i + 1}.`);
    if (b.runMs <= a.runMs) problems.push(`Sync point ${i + 2} must be later in the run than point ${i + 1}.`);
  });
  if (first.runMs !== 0) problems.push('The first sync point must be the start of the run.');
  if (finishMs !== undefined && last.runMs !== finishMs) {
    problems.push('The last sync point must be the finish of the run.');
  }
  return problems;
}

/** The two anchors around a value. A value on a middle anchor belongs to the stretch after it. */
function stretchAt(sync: SyncMap, axis: keyof Anchor, value: number): [Anchor, Anchor] {
  const { anchors } = sync;
  let i = 0;
  while (i < anchors.length - 2 && anchors[i + 1]![axis] <= value) i += 1;
  const a = anchors[i];
  const b = anchors[i + 1];
  if (!a || !b) throw new Error('Sync needs at least two anchors');
  return [a, b];
}

function convert(sync: SyncMap, from: keyof Anchor, to: keyof Anchor, value: number): number {
  const [a, b] = stretchAt(sync, from, value);
  if (value <= a[from]) return a[to];
  if (value >= b[from]) return b[to];
  return a[to] + ((value - a[from]) * (b[to] - a[to])) / (b[from] - a[from]);
}

/** Clamps to the run start before the first anchor, and to the finish after the last. */
export function runMsAt(sync: SyncMap, videoMs: number): number {
  return convert(sync, 'videoMs', 'runMs', videoMs);
}

export function videoMsAt(sync: SyncMap, runMs: number): number {
  return convert(sync, 'runMs', 'videoMs', runMs);
}

/**
 * How much faster than real life the picture moves, such as 30. Outside the anchors the footage
 * is assumed to keep the nearest speed. Pass the export's playbackRate to include it.
 */
export function speedAt(sync: SyncMap, videoMs: number, playbackRate = 1): number {
  const [a, b] = stretchAt(sync, 'videoMs', videoMs);
  return ((b.runMs - a.runMs) / (b.videoMs - a.videoMs)) * playbackRate;
}

export interface TimelineInput {
  sync: SyncMap;
  run: Run;
  videoDurationMs: number;
  /** Positions in the footage, not amounts to cut. */
  trimStartMs?: number;
  trimEndMs?: number;
  playbackRate?: number;
  finishHoldMs?: number;
  splitFlashMs?: number;
}

export interface TimelineFrame {
  videoMs: number;
  runMs: number;
  flashIndex: number | null;
  /** True while the finish is held on screen. */
  frozen: boolean;
}

export interface Timeline {
  durationMs: number;
  frameAt: (outMs: number) => TimelineFrame;
}

/** Throws when the sync, trim or playback rate is unusable. */
export function buildTimeline({
  sync,
  run,
  videoDurationMs,
  trimStartMs = 0,
  trimEndMs = videoDurationMs,
  playbackRate = 1,
  finishHoldMs = 3000,
  splitFlashMs = 1000,
}: TimelineInput): Timeline {
  const finishMs = run.status === 'finished' ? (run.times.at(-1)?.atMs ?? null) : null;
  const problems = validateSync(sync, finishMs ?? undefined);
  if (problems.length > 0) throw new Error(problems.join(' '));
  if (!(playbackRate > 0) || !Number.isFinite(playbackRate)) throw new Error('Playback rate must be above 0.');

  const start = Math.max(0, trimStartMs);
  const end = Math.min(videoDurationMs, trimEndMs);
  if (!(end > start)) throw new Error('The trimmed video is empty.');

  // Only hold the finish when it is inside the trimmed footage.
  const finishVideoMs = finishMs === null ? null : videoMsAt(sync, finishMs);
  const hold =
    finishVideoMs !== null && finishVideoMs >= start && finishVideoMs <= end && finishHoldMs > 0
      ? { videoMs: finishVideoMs, outMs: (finishVideoMs - start) / playbackRate, lengthMs: finishHoldMs }
      : null;
  const durationMs = (end - start) / playbackRate + (hold?.lengthMs ?? 0);

  // No split comes after the finish, so the hold never shifts these.
  const landed = run.times.flatMap((t, index) =>
    t.atMs === null
      ? []
      : [{ index, atMs: t.atMs, outMs: (videoMsAt(sync, t.atMs) - start) / playbackRate }],
  );

  const flashAt = (outMs: number, runMs: number): number | null => {
    const newest = landed.findLast((s) => s.atMs <= runMs);
    // A split before the trim point already happened off screen, so it does not flash.
    if (!newest || newest.outMs < 0 || outMs - newest.outMs >= splitFlashMs) return null;
    return newest.index;
  };

  const frameAt = (requestedMs: number): TimelineFrame => {
    const outMs = Math.min(Math.max(requestedMs, 0), durationMs);
    if (hold && outMs >= hold.outMs && (outMs < hold.outMs + hold.lengthMs || hold.videoMs === end)) {
      const runMs = finishMs ?? 0;
      return { videoMs: hold.videoMs, runMs, flashIndex: flashAt(outMs, runMs), frozen: true };
    }
    const heldMs = hold && outMs >= hold.outMs ? hold.lengthMs : 0;
    const videoMs = Math.min(start + (outMs - heldMs) * playbackRate, end);
    // Splits are whole ms. Rounding stops float error from showing one a frame late.
    const runMs = Math.round(runMsAt(sync, videoMs));
    return { videoMs, runMs, flashIndex: flashAt(outMs, runMs), frozen: false };
  };

  return { durationMs, frameAt };
}
