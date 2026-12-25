import { VideoSampleSink, type VideoSample } from 'mediabunny';
import { LAYOUTS } from '../overlay/layouts';
import { FPS, paintFrame, type Film } from './film';
import { sampleAt, samplesFor, type Footage } from './footage';

export interface PlayerEvents {
  onFrame: (frame: number) => void;
  onPlaying: (playing: boolean) => void;
  onError: (error: unknown) => void;
}

/** Shows a film on a canvas, using the same painting code as the export. */
export class FilmPlayer {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly sink: VideoSampleSink;
  private film: Film | null = null;
  private frame = 0;
  /** The picture for the frame on screen, kept so a new layout or option needs no decoding. */
  private shown: { videoMs: number; sample: VideoSample | null } | null = null;
  private drawing = false;
  private stale = false;
  /** Changes whenever playback starts or stops, which ends any older playback loop. */
  private session = 0;
  private playing = false;
  private closed = false;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    footage: Footage,
    private readonly events: PlayerEvents,
  ) {
    this.ctx = canvas.getContext('2d', { alpha: false })!;
    this.sink = new VideoSampleSink(footage.video);
  }

  /** Swaps in changed settings and stays at the same place in the video. */
  setFilm(film: Film): void {
    const { width, height } = LAYOUTS[film.layout];
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    this.film = film;
    this.pause();
    this.seek(this.frame);
  }

  seek(frame: number): void {
    if (!this.film) return;
    if (this.playing) this.pause();
    this.moveTo(Math.min(Math.max(Math.round(frame), 0), this.film.frameCount - 1));
    void this.draw();
  }

  pause(): void {
    this.session += 1;
    if (!this.playing) return;
    this.playing = false;
    this.events.onPlaying(false);
  }

  async play(): Promise<void> {
    const film = this.film;
    if (!film || this.playing) return;
    const session = ++this.session;
    const live = () => session === this.session && !this.closed;
    this.playing = true;
    this.events.onPlaying(true);

    const first = this.frame >= film.frameCount - 1 ? 0 : this.frame;
    let startedAt: number | null = null;
    const due = () => (startedAt === null ? first : first + Math.floor(((performance.now() - startedAt) * FPS) / 1000));

    // Frames are asked for a little ahead. If decoding falls behind, the late ones are left out so
    // the video keeps its real speed.
    const asked: number[] = [];
    const positions = (function* () {
      for (let n = first; n < film.frameCount && live(); n += 1) {
        if (due() > n + 2) n = Math.min(due() + 2, film.frameCount - 1);
        asked.push(n);
        yield film.frameAt(n).videoMs;
      }
    })();

    try {
      for await (const { videoMs, sample } of samplesFor(this.sink, positions)) {
        const n = asked.shift()!;
        startedAt ??= performance.now();
        while (live() && due() < n) await new Promise(requestAnimationFrame);
        if (!live()) return;
        this.keep(videoMs, sample?.clone() ?? null);
        paintFrame(this.ctx, sample, film.frameAt(n), film.layout);
        this.moveTo(n);
      }
      if (live()) this.pause();
    } catch (error) {
      if (!live()) return;
      this.pause();
      this.events.onError(error);
    }
  }

  close(): void {
    this.closed = true;
    this.session += 1;
    this.keep(0, null);
  }

  private moveTo(frame: number): void {
    this.frame = frame;
    this.events.onFrame(frame);
  }

  private keep(videoMs: number, sample: VideoSample | null): void {
    this.shown?.sample?.close();
    this.shown = sample && { videoMs, sample };
  }

  /** Draws the current frame. While one is being decoded, only the newest request is remembered. */
  private async draw(): Promise<void> {
    this.stale = true;
    if (this.drawing) return;
    this.drawing = true;
    try {
      while (this.stale && !this.closed && !this.playing) {
        this.stale = false;
        const wanted = this.film!.frameAt(this.frame).videoMs;
        if (this.shown?.videoMs !== wanted) {
          const sample = await sampleAt(this.sink, wanted);
          if (this.closed || this.playing) return sample?.close();
          this.keep(wanted, sample);
        }
        paintFrame(this.ctx, this.shown?.sample ?? null, this.film!.frameAt(this.frame), this.film!.layout);
      }
    } catch (error) {
      if (!this.closed) this.events.onError(error);
    } finally {
      this.drawing = false;
    }
  }
}
