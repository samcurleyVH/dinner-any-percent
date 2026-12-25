import { buildTimeline, speedAt, videoMsAt } from '../core/sync';
import type { Comparison, LayoutId, LayoutInfo, OverlayView, Rect, Run, SyncMap } from '../core/types';
import { viewAt } from '../core/view';
import { LAYOUTS } from '../overlay/layouts';
import { drawOverlay, type OverlayContext } from '../overlay/render';

/**
 * The finished video, frame by frame. The preview and the export both go through buildFilm() and
 * paintFrame(), so what you see is what you get.
 */

export const FPS = 30;
/** The final time stays on screen this long before the footage moves on. */
export const FINISH_HOLD_MS = 3000;
/** The results card covers the end of the video, but lets the finish itself be seen first. */
const CARD_MS = 4000;
const CARD_DELAY_MS = 1000;

/** Everything the edit decides, with the defaults filled in. Plain data, so it can go to a worker. */
export interface FilmSettings {
  layout: LayoutId;
  sync: SyncMap;
  trimStartMs: number;
  trimEndMs: number;
  playbackRate: number;
  finalCard: boolean;
}

export interface FilmInput {
  run: Run;
  comparison: Comparison;
  showName: string;
  footageDurationMs: number;
  settings: FilmSettings;
}

export interface FilmFrame {
  videoMs: number;
  runMs: number;
  view: OverlayView;
  finalCard: boolean;
}

/** A stretch of footage that plays without a break, for the sound. */
export interface Stretch {
  outMs: number;
  fromMs: number;
  toMs: number;
}

export interface Film {
  layout: LayoutId;
  frameCount: number;
  durationMs: number;
  /** The output frame that first shows the final time, or null when the finish is cut off. */
  finishFrame: number | null;
  stretches: Stretch[];
  frameAt: (frame: number) => FilmFrame;
}

/** "29.87x" is noise: whole numbers once it is fast, one decimal while it is slow. */
export function tidySpeed(speed: number): number {
  return speed >= 9.95 ? Math.round(speed) : Math.round(speed * 10) / 10;
}

/** Throws in plain words when the settings can't make a video. */
export function buildFilm({ run, comparison, showName, footageDurationMs, settings }: FilmInput): Film {
  const { sync, playbackRate, layout } = settings;
  const timeline = buildTimeline({
    sync,
    run,
    videoDurationMs: footageDurationMs,
    trimStartMs: settings.trimStartMs,
    trimEndMs: settings.trimEndMs,
    playbackRate,
    finishHoldMs: FINISH_HOLD_MS,
  });
  const frameCount = Math.max(1, Math.round((timeline.durationMs * FPS) / 1000));

  const startMs = Math.max(0, settings.trimStartMs);
  const endMs = Math.min(footageDurationMs, settings.trimEndMs);
  const finishMs = run.times.at(-1)?.atMs ?? 0;
  const finishVideoMs = videoMsAt(sync, finishMs);
  const finishShown = finishVideoMs >= startMs && finishVideoMs <= endMs;
  const finishOutMs = (finishVideoMs - startMs) / playbackRate;
  const finishFrame = finishShown ? Math.min(Math.ceil((finishOutMs * FPS) / 1000 - 1e-6), frameCount - 1) : null;

  const stretches: Stretch[] = finishShown
    ? [
        { outMs: 0, fromMs: startMs, toMs: finishVideoMs },
        { outMs: finishOutMs + FINISH_HOLD_MS, fromMs: finishVideoMs, toMs: endMs },
      ].filter((s) => s.toMs > s.fromMs)
    : [{ outMs: 0, fromMs: startMs, toMs: endMs }];

  const cardFromMs = Math.max(finishOutMs + CARD_DELAY_MS, timeline.durationMs - CARD_MS);

  return {
    layout,
    frameCount,
    durationMs: timeline.durationMs,
    finishFrame,
    stretches,
    frameAt(frame) {
      const outMs = (Math.min(Math.max(frame, 0), frameCount - 1) * 1000) / FPS;
      const { videoMs, runMs, flashIndex } = timeline.frameAt(outMs);
      const speed = tidySpeed(speedAt(sync, videoMs, playbackRate));
      return {
        videoMs,
        runMs,
        view: viewAt({ run, comparison, runMs, showName, speed, flashIndex }),
        finalCard: settings.finalCard && layout !== 'wide' && finishShown && outMs >= cardFromMs,
      };
    },
  };
}

/** Which part of the picture to use, and where it goes. */
export function placeFootage(info: LayoutInfo, width: number, height: number): { from: Rect; to: Rect } {
  const box = info.footage;
  const scale =
    info.footageFit === 'cover'
      ? Math.max(box.w / width, box.h / height)
      : Math.min(box.w / width, box.h / height);
  const w = Math.min(box.w, width * scale);
  const h = Math.min(box.h, height * scale);
  const from = { w: w / scale, h: h / scale };
  return {
    from: { x: (width - from.w) / 2, y: (height - from.h) / 2, ...from },
    to: { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h },
  };
}

/** A decoded picture that already knows its own rotation, such as a Mediabunny VideoSample. */
export interface Picture {
  readonly displayWidth: number;
  readonly displayHeight: number;
  readonly colorSpace: { readonly transfer?: string | null };
  draw(
    ctx: OverlayContext,
    sx: number, sy: number, sw: number, sh: number,
    dx: number, dy: number, dw: number, dh: number,
  ): void;
}

/**
 * Chrome squeezes HDR into normal colour without losing highlights, but leaves everyday tones too
 * dark: a grey card lands at 72 of 255 instead of about 100, and white paper at 184 instead of
 * about 225 (measured with HLG, the iPhone's format). Laying the picture over itself with "screen"
 * brings both to within a few steps of that and still can't clip.
 */
const HDR_LIFT = 0.7;

/** Draws part of a picture, with HDR footage brought to normal brightness. */
export function drawPicture(ctx: OverlayContext, picture: Picture, from: Rect, to: Rect): void {
  const draw = () => picture.draw(ctx, from.x, from.y, from.w, from.h, to.x, to.y, to.w, to.h);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  draw();
  const { transfer } = picture.colorSpace;
  if (transfer !== 'hlg' && transfer !== 'pq') return;
  ctx.globalCompositeOperation = 'screen';
  ctx.globalAlpha = HDR_LIFT;
  draw();
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
}

/** Draws one whole output frame at the layout's full size. */
export function paintFrame(ctx: OverlayContext, picture: Picture | null, frame: FilmFrame, layout: LayoutId): void {
  const info = LAYOUTS[layout];
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, info.width, info.height);
  if (picture) {
    const { from, to } = placeFootage(info, picture.displayWidth, picture.displayHeight);
    drawPicture(ctx, picture, from, to);
  }
  drawOverlay(ctx, frame.view, layout, { finalCard: frame.finalCard });
}
