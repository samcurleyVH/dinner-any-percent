import { EncodedPacketSink, VideoSampleSink } from 'mediabunny';
import { samplesFor, type Footage } from './footage';

/**
 * Looks for the moments the app filled the screen with its start and finish colours. The result is
 * only ever a guess for the user to check: the screen may be out of shot, small or washed out.
 */

/** One look at the footage: how much of the picture has each colour, from 0 to 1. */
export interface Look {
  videoMs: number;
  start: number;
  finish: number;
}

/** How long the app shows each colour. See FLASH_MS in ui/screens/LiveRun.tsx. */
const FLASH_MS = 6000;
/** Less of the picture than this could be anything. */
const MIN_SHARE = 0.006;

interface Burst {
  fromMs: number;
  toMs: number;
  score: number;
}

/** Stretches where a colour stands out from how much of it there usually is. */
function bursts(looks: readonly Look[], key: 'start' | 'finish'): Burst[] {
  const sorted = looks.map((l) => l[key]).sort((a, b) => a - b);
  const usual = sorted[Math.floor(sorted.length / 2)] ?? 0;
  const peak = (sorted.at(-1) ?? 0) - usual;
  if (peak < MIN_SHARE) return [];
  const found: Burst[] = [];
  let open: Burst | null = null;
  for (const look of looks) {
    const score = look[key] - usual;
    if (score < Math.max(MIN_SHARE, peak * 0.3)) {
      open = null;
    } else if (open) {
      open.toMs = look.videoMs;
      open.score = Math.max(open.score, score);
    } else {
      open = { fromMs: look.videoMs, toMs: look.videoMs, score };
      found.push(open);
    }
  }
  return found;
}

/** The best pair of start and finish, or null when nothing convincing is there. */
export function chooseFlashes(
  looks: readonly Look[],
  runMs: number,
  stepMs: number,
): { startMs: number; finishMs: number } | null {
  let best: { startMs: number; finishMs: number; score: number } | null = null;
  const finishes = bursts(looks, 'finish');
  for (const start of bursts(looks, 'start')) {
    for (const finish of finishes) {
      const speed = runMs / (finish.fromMs - start.fromMs);
      if (!(speed >= 0.9 && speed <= 2000)) continue;
      // The colours last a few seconds. Longer than that is food, a towel or a wall.
      const longest = (FLASH_MS * 1.6) / speed + 2 * stepMs;
      if (start.toMs - start.fromMs > longest || finish.toMs - finish.fromMs > longest) continue;
      const score = start.score + finish.score;
      // A finish that was undone leaves an earlier flash, so a later one wins unless it is much weaker.
      if (!best || score > best.score * 1.5 || (score > best.score * 0.6 && finish.fromMs > best.finishMs)) {
        best = { startMs: start.fromMs, finishMs: finish.fromMs, score };
      }
    }
  }
  return best && { startMs: best.startMs, finishMs: best.finishMs };
}

/** How far apart to look, so a flash is caught at least twice if the clip allows it. */
export function lookEveryMs(durationMs: number, runMs: number, frameMs: number): number {
  const slowestSpeed = Math.max(1, runMs / durationMs);
  return Math.max(frameMs, FLASH_MS / slowestSpeed / 6);
}

function hueOf(hex: string): number {
  const n = parseInt(hex.replace('#', ''), 16);
  return hue((n >> 16) & 255, (n >> 8) & 255, n & 255) ?? 0;
}

/** Null for colours too grey or dark to name. */
function hue(r: number, g: number, b: number): number | null {
  const max = Math.max(r, g, b);
  const range = max - Math.min(r, g, b);
  if (max < 90 || range < max * 0.35) return null;
  const sixth = max === r ? ((g - b) / range + 6) % 6 : max === g ? (b - r) / range + 2 : (r - g) / range + 4;
  return sixth * 60;
}

export function sharesOf(pixels: Uint8ClampedArray, startHue: number, finishHue: number): { start: number; finish: number } {
  const near = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180) < 24;
  let start = 0;
  let finish = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    const h = hue(pixels[i]!, pixels[i + 1]!, pixels[i + 2]!);
    if (h === null) continue;
    if (near(h, startHue)) start += 1;
    else if (near(h, finishHue)) finish += 1;
  }
  const count = pixels.length / 4;
  return { start: start / count, finish: finish / count };
}

export interface FlashSearch {
  footage: Footage;
  runMs: number;
  colors: { start: string; finish: string };
  onProgress: (share: number) => void;
}

const THUMB = 96;

export async function findFlashes({ footage, runMs, colors, onProgress }: FlashSearch) {
  const { durationMs, frameMs, video } = footage;
  const sink = new VideoSampleSink(video);
  const [startHue, finishHue] = [hueOf(colors.start), hueOf(colors.finish)];
  const scale = THUMB / Math.max(footage.width, footage.height);
  const w = Math.max(1, Math.round(footage.width * scale));
  const h = Math.max(1, Math.round(footage.height * scale));
  const ctx = new OffscreenCanvas(w, h).getContext('2d', { alpha: false })!;

  const lookAt = async (positions: number[], onLook?: (videoMs: number) => void): Promise<Look[]> => {
    const looks: Look[] = [];
    for await (const { videoMs, sample } of samplesFor(sink, positions)) {
      if (!sample) continue;
      sample.draw(ctx, 0, 0, w, h);
      const shares = sharesOf(ctx.getImageData(0, 0, w, h).data, startHue, finishHue);
      looks.push({ videoMs: Math.max(0, sample.timestamp * 1000), ...shares });
      onLook?.(videoMs);
    }
    return looks;
  };

  let stepMs = lookEveryMs(durationMs, runMs, frameMs);
  let positions = Array.from({ length: Math.ceil(durationMs / stepMs) }, (_, i) => i * stepMs);
  if (stepMs >= 500) {
    // Long footage: keyframes can be shown on their own, which is far quicker than decoding up to
    // an exact moment.
    const packets = new EncodedPacketSink(video);
    const keys = new Set<number>();
    for (const at of positions) {
      const packet = await packets.getKeyPacket(at / 1000, { metadataOnly: true });
      if (packet) keys.add(packet.timestamp * 1000);
    }
    positions = [...keys].sort((a, b) => a - b);
    stepMs = positions.reduce((widest, at, i) => (i === 0 ? widest : Math.max(widest, at - positions[i - 1]!)), stepMs);
  }

  const looks = await lookAt(positions, (videoMs) => onProgress(videoMs / durationMs));
  const found = chooseFlashes(looks, runMs, stepMs);
  if (!found || stepMs <= frameMs * 1.5) return found;

  // Step through the gap before each hit to find the very first frame.
  const firstFrame = async (videoMs: number, key: 'start' | 'finish') => {
    const from = Math.max(0, videoMs - stepMs);
    const count = Math.ceil((videoMs - from) / frameMs) + 1;
    const close = await lookAt(Array.from({ length: count }, (_, i) => Math.min(videoMs, from + i * frameMs)));
    const [before, after] = [close[0]?.[key] ?? 0, close.at(-1)?.[key] ?? 0];
    return close.find((l) => l[key] > (before + after) / 2)?.videoMs ?? videoMs;
  };
  return { startMs: await firstFrame(found.startMs, 'start'), finishMs: await firstFrame(found.finishMs, 'finish') };
}
