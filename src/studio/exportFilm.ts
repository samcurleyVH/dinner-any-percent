import {
  AudioSample,
  AudioSampleSink,
  AudioSampleSource,
  CanvasSource,
  Mp4OutputFormat,
  Output,
  Quality,
  StreamTarget,
  VideoSampleSink,
  type InputAudioTrack,
  type StreamTargetChunk,
} from 'mediabunny';
import { LAYOUTS } from '../overlay/layouts';
import { FPS, paintFrame, type Film, type Stretch } from './film';
import { samplesFor, type Footage } from './footage';

const VIDEO_BITRATE = 14_000_000;
const AUDIO_BITRATE = 192_000;

/** Roughly how big the video will be. A little high, so a check for free space errs on the safe side. */
export const estimateBytes = (frames: number) => ((VIDEO_BITRATE + AUDIO_BITRATE) / 8) * (frames / FPS) * 1.05 + 1_000_000;

export interface ExportInput {
  footage: Footage;
  film: Film;
  sound: boolean;
  /** Gets the file piece by piece. Pieces can arrive out of order. */
  write: (chunk: StreamTargetChunk) => void;
  signal: AbortSignal;
  onProgress: (framesDone: number) => void;
}

/** Renders the whole film to an MP4. What was written is only a usable video once this resolves. */
export async function exportFilm({ footage, film, sound, write, signal, onProgress }: ExportInput): Promise<void> {
  const { width, height } = LAYOUTS[film.layout];
  const target = new StreamTarget(new WritableStream<StreamTargetChunk>({ write }), {
    chunked: true,
    chunkSize: 4 * 1024 * 1024,
  });
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: false }), target });

  try {
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d', { alpha: false })!;
    const picture = new CanvasSource(canvas, { codec: 'avc', quality: new Quality({ bitrate: VIDEO_BITRATE }) });
    output.addVideoTrack(picture, { frameRate: FPS });
    const track = sound ? footage.audio : null;
    const voice = track && new AudioSampleSource({
      codec: 'aac',
      quality: new Quality({ bitrate: AUDIO_BITRATE }),
      // Phones can record more channels than a normal player expects.
      ...((await track.getNumberOfChannels()) > 2 && { transform: { numberOfChannels: 2 } }),
    });
    if (voice) output.addAudioTrack(voice);
    await output.start();

    const drawAll = async () => {
      const positions = (function* () {
        for (let n = 0; n < film.frameCount; n += 1) yield film.frameAt(n).videoMs;
      })();
      let n = 0;
      for await (const { sample } of samplesFor(new VideoSampleSink(footage.video), positions)) {
        signal.throwIfAborted();
        paintFrame(ctx, sample, film.frameAt(n), film.layout);
        await picture.add(n / FPS, 1 / FPS);
        n += 1;
        onProgress(n);
      }
      if (n !== film.frameCount) throw new Error(`Only ${n} of ${film.frameCount} frames could be read.`);
      picture.close();
    };
    const copySound = async () => {
      if (!voice || !track) return;
      await writeSound(track, voice, film.stretches, film.frameCount / FPS, signal);
      voice.close();
    };
    // Both at once, so neither waits in memory for the other.
    await Promise.all([drawAll(), copySound()]);
    signal.throwIfAborted();
    await output.finalize();
    signal.throwIfAborted();
  } catch (error) {
    await output.cancel().catch(() => {});
    throw error;
  }
}

/** Copies the sound under each stretch of footage, with silence while the finish is held. */
async function writeSound(
  track: InputAudioTrack,
  source: AudioSampleSource,
  stretches: Stretch[],
  totalSeconds: number,
  signal: AbortSignal,
): Promise<void> {
  const sampleRate = await track.getSampleRate();
  const numberOfChannels = await track.getNumberOfChannels();
  const sink = new AudioSampleSink(track);
  const total = Math.round(totalSeconds * sampleRate);
  let written = 0;

  const silenceUntil = async (end: number) => {
    while (written < Math.min(end, total)) {
      const frames = Math.min(sampleRate, end - written, total - written);
      const silence = new AudioSample({
        data: new Float32Array(frames * numberOfChannels),
        format: 'f32',
        numberOfChannels,
        sampleRate,
        timestamp: written / sampleRate,
      });
      await source.add(silence);
      silence.close();
      written += frames;
    }
  };

  for (const { outMs, fromMs, toMs } of stretches) {
    const base = Math.round((outMs / 1000) * sampleRate);
    const end = Math.min(total, base + Math.round(((toMs - fromMs) / 1000) * sampleRate));
    await silenceUntil(base);
    for await (const sample of sink.samples(fromMs / 1000, toMs / 1000)) {
      signal.throwIfAborted();
      const at = base + Math.round((sample.timestamp - fromMs / 1000) * sampleRate);
      const skip = Math.max(0, written - at);
      const keep = Math.min(sample.numberOfFrames, end - at);
      if (keep > skip) {
        await silenceUntil(at);
        const part = sample.trim(skip, keep);
        part.setTimestamp(written / sampleRate);
        await source.add(part);
        written += keep - skip;
        part.close();
      }
      sample.close();
    }
  }
  await silenceUntil(total);
}
