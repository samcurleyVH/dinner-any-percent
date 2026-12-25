export const INTRO_S = 3;
const ENDING_S = 6;
const CLIP_S = 60;

export interface Timing { runS: number; totalS: number; speed: number }

/** One minute in all, unless the whole run was shorter than that. */
export function timing(final: number): Timing {
  const runS = Math.min(CLIP_S - INTRO_S - ENDING_S, final / 1000);
  return { runS, totalS: INTRO_S + runS + ENDING_S, speed: final / 1000 / runS };
}

/** The newest picture taken by then, or the first one there is. */
export function frameBefore(times: readonly number[], ms: number): number | null {
  let lo = 0, hi = times.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (times[mid]! <= ms) lo = mid + 1;
    else hi = mid;
  }
  return times[Math.max(0, lo - 1)] ?? null;
}
