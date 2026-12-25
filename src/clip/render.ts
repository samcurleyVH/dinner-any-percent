import { AudioBufferSource, BufferTarget, CanvasSource, Mp4OutputFormat, Output } from 'mediabunny';
import { frameTimes, readFrame } from '../db';
import { RECIPES } from '../recipes/library';
import { finalMs, viewAt } from '../run';
import type { Look, Run } from '../types';
import { CRUNCH, drawEnding, drawIntro, drawLook, fry, H, INTRO_S, W, type Picture } from './looks';
import { makeSound, RATE } from './sound';

/** Choppy on purpose. Every picture is written twice, because sites expect a normal frame rate. */
const FPS = 12;
const ENDING_S = 6;
const CLIP_S = 60;
const FLASH_S = 2.2;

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

export async function renderClip(run: Run, all: readonly Run[], look: Look, onProgress: (share: number) => void, signal: AbortSignal): Promise<Blob> {
  const final = finalMs(run);
  if (final === null) throw new Error('This run was never finished, so there is no clip.');
  const times = await frameTimes(run.id);
  if (!times.length) throw new Error('No footage was saved for this run.');

  const { runS, totalS, speed } = timing(final);
  const canvas = new OffscreenCanvas(W, H);
  const g = canvas.getContext('2d', { alpha: false })!;
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
  const video = new CanvasSource(canvas, { codec: 'avc', bitrate: 1_500_000 });
  const audio = new AudioBufferSource({ codec: 'aac', bitrate: 128_000 });
  output.addVideoTrack(video, { frameRate: FPS * 2 });
  output.addAudioTrack(audio);

  const names = RECIPES.map((r) => r.title);
  const begin = viewAt(run, all, 0), end = viewAt(run, all, final);
  let shownMs = -1;
  let image: ImageBitmap | null = null;
  try {
    await output.start();
    const samples = makeSound(totalS, INTRO_S, INTRO_S + runS, end.rows.slice(0, -1).map((r) => ({ t: INTRO_S + r.ms / 1000 / speed, good: (r.delta ?? 0) <= 0 })), run.random);
    const buffer = new AudioBuffer({ length: samples.length, sampleRate: RATE, numberOfChannels: 1 });
    buffer.copyToChannel(samples, 0);
    await audio.add(buffer);

    const count = Math.round(totalS * FPS);
    for (let i = 0; i < count; i++) {
      signal.throwIfAborted();
      const t = i / FPS, past = t - INTRO_S - runS;
      if (t < INTRO_S) {
        drawIntro(g, begin, names, t);
      } else {
        // After the finish the footage plays at normal speed, to show off the plate.
        const ms = past < 0 ? (t - INTRO_S) * speed * 1000 : final + past * 1000;
        const at = frameBefore(times, ms)!;
        if (shownMs !== at || !image) {
          image?.close();
          image = await createImageBitmap(await readFrame(run.id, at));
          shownMs = at;
        }
        const picture: Picture = { image, width: image.width, height: image.height };
        const view = past < 0 ? viewAt(run, all, ms) : end;
        if (past > 1.5) drawEnding(g, end, picture, past - 1.5);
        else drawLook(g, { look, view, picture, t, flashMs: FLASH_S * speed * 1000 });
      }
      await fry(g, CRUNCH[look]);
      await video.add(t, 0.5 / FPS);
      await video.add(t + 0.5 / FPS, 0.5 / FPS);
      if (i % 6 === 0) onProgress(i / count);
    }
    await output.finalize();
  } catch (error) {
    if (output.state !== 'finalized') await output.cancel().catch(() => {});
    throw error;
  } finally {
    image?.close();
  }
  return new Blob([(output.target as BufferTarget).buffer!], { type: 'video/mp4' });
}
