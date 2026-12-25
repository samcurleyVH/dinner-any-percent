import { clock, finalMs, signed, viewAt } from '../core/run';
import type { Run } from '../core/types';

export function tweets(run: Run, all: readonly Run[]): string[] {
  const ms = finalMs(run)!, v = viewAt(run, all, ms), time = clock(ms), dish = run.recipe.title.toLowerCase();
  const worst = v.rows.map((r, i) => ({ name: r.name.toLowerCase(), lost: (r.delta ?? 0) - (i ? (v.rows[i - 1]!.delta ?? 0) : 0) })).sort((a, b) => b.lost - a.lost)[0]!;
  const result = v.pbMs === null ? 'first ever clear' : v.newPb ? `new pb (${signed(ms - v.pbMs)})` : `${signed(ms - v.pbMs)} off pb`;
  return [
    `${dish} any% in ${time}`,
    `${dish} speedrun, ${time}. ${result}`,
    worst.lost >= 1000 ? `lost ${clock(worst.lost)} to "${worst.name}" and i think about it constantly\n\n${dish} any%, ${time}` : `clean run. no notes. dinner was hot\n\n${dish} any%, ${time}`,
    run.random ? `rolled a random dinner and had to speedrun it\n\nseed: ${run.seed} (${dish})\ntime: ${time}` : `attempt #${run.attempt} at ${dish} any%\n\n${time}. ${result}`,
  ];
}
