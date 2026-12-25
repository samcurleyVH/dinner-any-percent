import { formatTime } from '../core/format';
import { validateSync } from '../core/sync';
import type { LayoutId, Run, SyncMap } from '../core/types';
import type { VideoEdit } from '../store/types';
import type { FilmSettings } from './film';

/** The user's choices. `null` means "use the default", so defaults keep following the marks. */
export interface Edit {
  startMs: number;
  finishMs: number;
  /** True until the user has set that mark. */
  startGuessed: boolean;
  finishGuessed: boolean;
  /** Extra marks, by split index. */
  pins: { index: number; videoMs: number }[];
  layout: LayoutId;
  /** Seconds of finished video, so they survive a change of mark or speed. */
  leadInMs: number | null;
  tailMs: number | null;
  playbackRate: number | null;
  finalCard: boolean | null;
  keepSound: boolean | null;
}

/** What the edit needs to know about the clip. */
export interface Clip {
  durationMs: number;
  width: number;
  height: number;
  frameMs: number;
  sound: 'none' | 'ok' | 'unreadable';
}

export const finishOf = (run: Run): number => run.times.at(-1)?.atMs ?? 0;

// ---------- First guesses ----------

export const defaultLayout = (clip: Pick<Clip, 'width' | 'height'>): LayoutId =>
  clip.width >= clip.height ? 'wide' : 'vertical-full';

/** Speeds phones and action cameras commonly use for timelapses. */
const USUAL_SPEEDS = [5, 10, 15, 20, 30, 60, 120, 240];

/** Where the run probably sits in the clip, going by the lengths alone. */
export function roughGuess(durationMs: number, runMs: number): { startMs: number; finishMs: number } {
  const fits = USUAL_SPEEDS.find((speed) => runMs / speed <= durationMs * 0.98);
  const length =
    durationMs >= runMs * 0.95 ? Math.min(runMs, durationMs * 0.98) : fits ? runMs / fits : durationMs * 0.9;
  // People start the run soon after the camera, and leave it filming for longer at the end.
  const startMs = Math.min((durationMs - length) * 0.3, 60_000);
  return { startMs, finishMs: startMs + length };
}

export function newEdit(clip: Clip, run: Run): Edit {
  return {
    ...roughGuess(clip.durationMs, finishOf(run)),
    startGuessed: true,
    finishGuessed: true,
    pins: [],
    layout: defaultLayout(clip),
    leadInMs: null,
    tailMs: null,
    playbackRate: null,
    finalCard: null,
    keepSound: null,
  };
}

// ---------- Working out the settings ----------

export const DEFAULT_LEAD_IN_MS = 1000;
export const DEFAULT_TAIL_MS = 2000;
export const RATES = [1, 2, 4, 8, 10, 15, 20, 30, 40, 60];
/** Normal-speed footage is sped up until the run takes about this long. */
const TARGET_RUN_MS = 60_000;

export function syncOf(edit: Edit, run: Run): SyncMap {
  const pins = edit.pins
    .map(({ index, videoMs }) => ({ videoMs, runMs: run.times[index]?.atMs ?? NaN }))
    .sort((a, b) => a.runMs - b.runMs);
  return { anchors: [{ videoMs: edit.startMs, runMs: 0 }, ...pins, { videoMs: edit.finishMs, runMs: finishOf(run) }] };
}

/** Splits that can be pinned: they have a time of their own and aren't the finish. */
export function pinnableSplits(run: Run): number[] {
  const last = run.times.length - 1;
  return run.times.flatMap(({ atMs }, i) => (atMs !== null && atMs > 0 && i < last && atMs < finishOf(run) ? [i] : []));
}

/** How fast the footage itself runs, between the two marks. */
export const footageSpeed = (edit: Pick<Edit, 'startMs' | 'finishMs'>, run: Run): number =>
  finishOf(run) / (edit.finishMs - edit.startMs);

export function defaultRate(speed: number, runMs: number): number {
  // Already a timelapse. (Also covers marks that make no sense yet.)
  if (!(speed > 0 && speed < 3)) return 1;
  const wanted = runMs / speed / TARGET_RUN_MS;
  return RATES.find((rate) => rate >= wanted) ?? RATES.at(-1)!;
}

export interface Plan extends FilmSettings {
  /** What stops this from being a video, in plain words. */
  problems: string[];
  /** Worth a look, but not wrong. */
  warnings: string[];
  footageSpeed: number;
  /** Seconds of finished video there is room for. */
  leadInMs: number;
  tailMs: number;
  maxLeadInMs: number;
  maxTailMs: number;
  sound: boolean;
}

export function planEdit(edit: Edit, run: Run, clip: Clip): Plan {
  const speed = footageSpeed(edit, run);
  const playbackRate = edit.playbackRate ?? defaultRate(speed, finishOf(run));
  const maxLeadInMs = Math.max(0, edit.startMs / playbackRate);
  const maxTailMs = Math.max(0, (clip.durationMs - edit.finishMs) / playbackRate);
  const leadInMs = Math.min(edit.leadInMs ?? DEFAULT_LEAD_IN_MS, maxLeadInMs);
  const tailMs = Math.min(edit.tailMs ?? DEFAULT_TAIL_MS, maxTailMs);
  const sync = syncOf(edit, run);
  const problems = syncProblems(edit, run, sync);
  return {
    layout: edit.layout,
    sync,
    trimStartMs: Math.max(0, edit.startMs - leadInMs * playbackRate),
    trimEndMs: Math.min(clip.durationMs, edit.finishMs + tailMs * playbackRate),
    playbackRate,
    finalCard: edit.layout !== 'wide' && (edit.finalCard ?? true),
    problems,
    warnings: problems.length > 0 ? [] : speedWarnings(edit, run, clip, sync),
    footageSpeed: speed,
    leadInMs,
    tailMs,
    maxLeadInMs,
    maxTailMs,
    sound: clip.sound === 'ok' && playbackRate === 1 && (edit.keepSound ?? true),
  };
}

function syncProblems(edit: Edit, run: Run, sync: SyncMap): string[] {
  if (edit.finishMs <= edit.startMs) {
    return ['The finish has to come after the start. Find the pink screen, after the green one, and press “Run ends here”.'];
  }
  const name = (index: number) => run.recipe.splits[index]?.name ?? 'That split';
  const problems: string[] = [];
  let previous: { videoMs: number; label: string } = { videoMs: edit.startMs, label: 'the start' };
  for (const pin of [...edit.pins].sort((a, b) => a.index - b.index)) {
    if (pin.videoMs <= previous.videoMs) {
      problems.push(`“${name(pin.index)}” is pinned at or before ${previous.label}, but it happened later. Pin it again or remove it.`);
    } else if (pin.videoMs >= edit.finishMs) {
      problems.push(`“${name(pin.index)}” is pinned after the finish. Pin it again or remove it.`);
    }
    previous = { videoMs: pin.videoMs, label: `“${name(pin.index)}”` };
  }
  return problems.length > 0 ? problems : validateSync(sync, finishOf(run));
}

function speedWarnings(edit: Edit, run: Run, clip: Clip, sync: SyncMap): string[] {
  const speed = footageSpeed(edit, run);
  if (speed < 0.95) {
    return [
      `The marks are ${formatTime(edit.finishMs - edit.startMs)} apart, but the run took ${formatTime(finishOf(run))}. Footage can’t be slower than real life, so one mark is probably wrong.`,
    ];
  }
  const warnings: string[] = [];
  if (speed > 1.1 && speed < 1.9) {
    warnings.push(`${speed.toFixed(1)}x is an odd speed for a phone. Check both marks.`);
  } else if (speed > 500) {
    warnings.push(`That makes the footage ${Math.round(speed)}x, faster than phones film. The marks are probably too close together.`);
  } else if (edit.finishMs - edit.startMs < clip.frameMs * 60) {
    warnings.push('The marks are very close together, so the timer will jump. Check both marks.');
  } else if (speed >= 1.9 && !usualSpeed(speed) && edit.pins.length === 0) {
    warnings.push(
      `${Math.round(speed)}x isn’t a usual timelapse speed. Check both marks. If they’re right, your phone may have changed speed while filming, so pin a split or two below.`,
    );
  }
  if (edit.pins.length > 0) {
    const speeds = sync.anchors.slice(1).map((b, i) => (b.runMs - sync.anchors[i]!.runMs) / (b.videoMs - sync.anchors[i]!.videoMs));
    const slowest = Math.min(...speeds);
    const fastest = Math.max(...speeds);
    if (slowest < 0.9 || fastest / slowest > 3) {
      warnings.push(
        `With these pins the footage goes from ${slowest.toFixed(1)}x to ${fastest.toFixed(1)}x. If your phone doesn’t change speed that much, a pin is in the wrong place.`,
      );
    }
  }
  return warnings;
}

const usualSpeed = (speed: number) => USUAL_SPEEDS.find((s) => Math.abs(speed / s - 1) < 0.08);

/** "about 60x, a usual timelapse speed" */
export function describeSpeed(speed: number): string {
  if (!(speed > 0) || !Number.isFinite(speed)) return '';
  if (speed >= 0.95 && speed <= 1.05) return 'normal speed';
  const shown = speed >= 10 ? String(Math.round(speed)) : speed.toFixed(1);
  return usualSpeed(speed) ? `about ${shown}x, a usual timelapse speed` : `about ${shown}x`;
}

// ---------- Saving ----------

type FileFacts = Pick<File, 'name' | 'size' | 'lastModified'>;

/** Copies keep their size but may lose their name or their date, rarely both. */
export function isSameFootage(saved: VideoEdit | null, file: FileFacts): boolean {
  const footage = saved?.footage;
  return (
    !!footage && footage.size === file.size && (footage.name === file.name || footage.lastModified === file.lastModified)
  );
}

export function toVideoEdit(edit: Edit, run: Run, clip: Clip, file: FileFacts, now: number): VideoEdit {
  const plan = planEdit(edit, run, clip);
  return {
    schemaVersion: 1,
    runId: run.id,
    updatedAt: now,
    footage: { name: file.name, size: file.size, lastModified: file.lastModified, durationMs: clip.durationMs },
    sync: plan.sync,
    layout: edit.layout,
    ...(edit.leadInMs !== null && { trimStartMs: plan.trimStartMs }),
    ...(edit.tailMs !== null && { trimEndMs: plan.trimEndMs }),
    ...(edit.playbackRate !== null && { playbackRate: edit.playbackRate }),
    ...(edit.finalCard !== null && { finalCard: edit.finalCard }),
    ...(edit.keepSound !== null && { keepSound: edit.keepSound }),
    guessed: { start: edit.startGuessed, finish: edit.finishGuessed },
  };
}

/** Reads saved settings back. Anything that no longer fits the run falls back to a fresh guess. */
export function fromVideoEdit(saved: VideoEdit, run: Run, clip: Clip): Edit {
  const fresh = newEdit(clip, run);
  const edit: Edit = { ...fresh, layout: saved.layout ?? fresh.layout };
  const inClip = (ms: number) => ms >= 0 && ms <= clip.durationMs;
  const anchors = saved.sync?.anchors ?? [];
  const first = anchors[0];
  const last = anchors.at(-1);
  if (first && first.runMs === 0 && inClip(first.videoMs)) {
    edit.startMs = first.videoMs;
    edit.startGuessed = saved.guessed?.start ?? false;
  }
  // Undoing the finish and landing it again changes the final time, and the moment to look for.
  if (last && anchors.length > 1 && last.runMs === finishOf(run) && inClip(last.videoMs)) {
    edit.finishMs = last.videoMs;
    edit.finishGuessed = saved.guessed?.finish ?? false;
  }
  const pinnable = pinnableSplits(run);
  for (const { videoMs, runMs } of anchors.slice(1, -1)) {
    const index = pinnable.find((i) => run.times[i]?.atMs === runMs && !edit.pins.some((p) => p.index === i));
    if (index !== undefined && inClip(videoMs)) edit.pins.push({ index, videoMs });
  }
  if (saved.playbackRate !== undefined && saved.playbackRate > 0) edit.playbackRate = saved.playbackRate;
  const rate = edit.playbackRate ?? defaultRate(footageSpeed(edit, run), finishOf(run));
  if (saved.trimStartMs !== undefined) edit.leadInMs = Math.max(0, (edit.startMs - saved.trimStartMs) / rate);
  if (saved.trimEndMs !== undefined) edit.tailMs = Math.max(0, (saved.trimEndMs - edit.finishMs) / rate);
  edit.finalCard = saved.finalCard ?? null;
  edit.keepSound = saved.keepSound ?? null;
  return edit;
}

/** "Chicken Marsala 33m12s.mp4". Colons and slashes aren't allowed in file names. */
export function suggestFilename(run: Run): string {
  const title = run.recipe.title
    .replace(/[\\/:*?"<>|\p{Cc}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s]+/, '')
    .trim()
    .slice(0, 80)
    .trim();
  const total = Math.floor(finishOf(run) / 1000);
  const [h, m, s] = [Math.floor(total / 3600), Math.floor(total / 60) % 60, total % 60];
  const two = (n: number) => String(n).padStart(2, '0');
  const time = h > 0 ? `${h}h${two(m)}m${two(s)}s` : `${m}m${two(s)}s`;
  return `${title || 'Dinner'} ${time}.mp4`;
}
