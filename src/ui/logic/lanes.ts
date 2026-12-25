import { lastTimedMs } from '../../core/run';
import type { Lane, Run } from '../../core/types';

export interface LaneState {
  lane: Lane;
  status: 'waiting' | 'running' | 'due' | 'done';
  /** Counts down, then goes negative once it is due. */
  remainingMs: number;
}

export function laneStates(run: Run, runMs: number): LaneState[] {
  const { splits, lanes } = run.recipe;
  const completed = run.times.length;
  return lanes.map((lane) => {
    const start = splits.findIndex((s) => s.id === lane.startsAfter);
    const end = splits.findIndex((s) => s.id === lane.neededBy);
    const durationMs = lane.duration * 1000;
    if (start === -1 || start >= completed) return { lane, status: 'waiting', remainingMs: durationMs };
    // A skipped split has no time. Counting from the one before it errs towards an early alarm.
    const startedMs = lastTimedMs(run.times.slice(0, start + 1));
    const remainingMs = startedMs + durationMs - runMs;
    if (end !== -1 && end < completed) return { lane, status: 'done', remainingMs };
    return { lane, status: remainingMs <= 0 ? 'due' : 'running', remainingMs };
  });
}
