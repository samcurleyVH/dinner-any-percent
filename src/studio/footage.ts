import {
  ALL_FORMATS,
  BlobSource,
  Input,
  VideoSampleSink,
  type InputAudioTrack,
  type InputVideoTrack,
  type VideoSample,
} from 'mediabunny';

/** An opened video. The file is read in place, a piece at a time, and never copied. */
export interface Footage {
  file: File;
  video: InputVideoTrack;
  /** Null when there is no sound, or none Chrome can read. */
  audio: InputAudioTrack | null;
  sound: 'none' | 'ok' | 'unreadable';
  durationMs: number;
  /** As seen, after rotation. */
  width: number;
  height: number;
  /** Usual time between frames. Clips can vary, so step with nextFrameMs(). */
  frameMs: number;
  hdr: boolean;
  close: () => void;
}

/** Its message is written for the user. */
export class FootageError extends Error {}

const CODEC_NAMES: Record<string, string> = { hevc: 'HEVC', prores: 'ProRes', avc: 'H.264', av1: 'AV1', vp9: 'VP9', vp8: 'VP8' };
const CONVERT_TIP = 'Open it in QuickTime Player, choose File > Export As > 1080p, and pick the new file.';

/** Words for anything that can go wrong while reading a file. */
export function footageProblem(error: unknown): string {
  if (error instanceof FootageError) return error.message;
  const name = error instanceof Error ? error.name : '';
  if (name === 'NotReadableError' || name === 'NotFoundError' || name === 'NotAllowedError') {
    return 'Chrome can’t read that file any more. If it was moved or changed, or is still in iCloud, sort that out and pick it again.';
  }
  return `That video can’t be read. It may be damaged. ${CONVERT_TIP}`;
}

export async function openFootage(file: File): Promise<Footage> {
  if (file.size === 0) throw new FootageError('That file is empty. If it’s still copying, wait and pick it again.');
  // Fails early, with a clear reason, when the file can't be read at all.
  await file.slice(0, 1).arrayBuffer();
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  try {
    if (!(await input.canRead())) {
      throw new FootageError('That isn’t a video this app can read. Pick the MOV or MP4 straight from the phone.');
    }
    const video = await input.getPrimaryVideoTrack();
    if (!video) throw new FootageError('That file has sound but no picture. Pick the video from the phone.');
    const codec = await video.getCodec();
    if (codec === null || !(await video.canDecode())) {
      const kind = codec ? (CODEC_NAMES[codec] ?? codec.toUpperCase()) : 'this kind of';
      throw new FootageError(`Chrome can’t play ${kind} video. ${CONVERT_TIP}`);
    }
    const durationMs = (await video.computeDuration()) * 1000;
    if (!(durationMs >= 500)) throw new FootageError('That clip is too short to use. It needs to cover the whole run.');

    const { bestGuessFrameRate } = await video.computeFrameRateMetrics();
    const first = await sampleAt(new VideoSampleSink(video), 0);
    if (!first) throw new FootageError(`Chrome can’t show that video. ${CONVERT_TIP}`);
    first.close();

    const audio = await input.getPrimaryAudioTrack();
    const audible = audio !== null && (await audio.getCodec()) !== null && (await audio.canDecode());
    return {
      file,
      video,
      audio: audible ? audio : null,
      sound: audio === null ? 'none' : audible ? 'ok' : 'unreadable',
      durationMs,
      width: await video.getDisplayWidth(),
      height: await video.getDisplayHeight(),
      frameMs: bestGuessFrameRate > 0 ? 1000 / bestGuessFrameRate : 1000 / 30,
      hdr: await video.hasHighDynamicRange(),
      close: () => input.dispose(),
    };
  } catch (error) {
    input.dispose();
    throw error;
  }
}

/**
 * Frame times are stored rounded, so ask a hair late. Otherwise a request for exactly the start of
 * a frame can land on the one before it.
 */
const NUDGE_S = 0.001;

export const askSeconds = (videoMs: number) => videoMs / 1000 + NUDGE_S;

/** The frame on screen at `videoMs`. Before the first frame, that is the first one. Close it after use. */
export async function sampleAt(sink: VideoSampleSink, videoMs: number): Promise<VideoSample | null> {
  const sample = await sink.getSample(askSeconds(videoMs));
  if (sample) return sample;
  for await (const first of sink.samples()) return first;
  return null;
}

/**
 * Decodes the frames for a list of positions, in order and without seeking back. Yields once per
 * position. The sample is only valid until the next one is asked for.
 */
export async function* samplesFor(
  sink: VideoSampleSink,
  positions: Iterable<number>,
): AsyncGenerator<{ videoMs: number; sample: VideoSample | null }, void, unknown> {
  // A held picture repeats one position many times, so decode it once.
  const asked: { videoMs: number; repeats: number }[] = [];
  const iterator = positions[Symbol.iterator]();
  let next = iterator.next();
  function* distinct() {
    while (!next.done) {
      const entry = { videoMs: next.value, repeats: 0 };
      while (!next.done && next.value === entry.videoMs) {
        entry.repeats += 1;
        next = iterator.next();
      }
      asked.push(entry);
      yield askSeconds(entry.videoMs);
    }
  }
  let current: VideoSample | null = null;
  try {
    for await (const decoded of sink.samplesAtTimestamps(distinct())) {
      const entry = asked.shift()!;
      const sample: VideoSample | null = decoded ?? current ?? (await sampleAt(sink, entry.videoMs));
      if (sample !== current) current?.close();
      current = sample;
      for (let i = 0; i < entry.repeats; i += 1) yield { videoMs: entry.videoMs, sample };
    }
  } finally {
    current?.close();
  }
}
