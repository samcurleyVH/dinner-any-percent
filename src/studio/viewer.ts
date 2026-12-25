import { VideoSampleSink } from 'mediabunny';
import { drawPicture } from './film';
import { sampleAt, type Footage } from './footage';

/** Wide enough to spot a small green screen in the shot. */
const MAX_SIDE = 1280;

export interface ShownFrame {
  videoMs: number;
  /** Until the next frame. */
  durationMs: number;
}

/** Shows single frames of the raw footage, for finding the start and the finish. */
export class FootageViewer {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly sink: VideoSampleSink;
  private target = 0;
  private steps = 0;
  private busy = false;
  private stale = false;
  private closed = false;
  private shown: ShownFrame | null = null;

  constructor(
    canvas: HTMLCanvasElement,
    private readonly footage: Footage,
    private readonly events: { onFrame: (frame: ShownFrame) => void; onError: (error: unknown) => void },
  ) {
    const scale = Math.min(1, MAX_SIDE / Math.max(footage.width, footage.height));
    canvas.width = Math.round(footage.width * scale);
    canvas.height = Math.round(footage.height * scale);
    this.ctx = canvas.getContext('2d', { alpha: false })!;
    this.sink = new VideoSampleSink(footage.video);
  }

  goTo(videoMs: number): void {
    this.steps = 0;
    this.target = Math.min(Math.max(videoMs, 0), this.footage.durationMs);
    this.stale = true;
    void this.work();
  }

  /** Moves by whole frames of the clip, however unevenly they are spaced. */
  step(frames: number): void {
    this.steps += frames;
    void this.work();
  }

  close(): void {
    this.closed = true;
  }

  private async work(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      while ((this.stale || this.steps !== 0) && !this.closed) {
        if (!this.stale && this.shown) {
          const { videoMs, durationMs } = this.shown;
          const forward = this.steps > 0;
          this.steps -= Math.sign(this.steps);
          this.target = forward ? videoMs + durationMs : videoMs - 2;
          if (this.target < 0 || this.target >= this.footage.durationMs - 1) {
            this.steps = 0;
            continue;
          }
        }
        this.stale = false;
        const sample = await sampleAt(this.sink, this.target);
        if (!sample) continue;
        if (!this.closed) {
          const { width, height } = this.ctx.canvas;
          const whole = { x: 0, y: 0, w: sample.displayWidth, h: sample.displayHeight };
          drawPicture(this.ctx, sample, whole, { x: 0, y: 0, w: width, h: height });
          this.shown = {
            videoMs: Math.max(0, sample.timestamp * 1000),
            durationMs: sample.duration > 0 ? sample.duration * 1000 : this.footage.frameMs,
          };
          // While dragging, the newest target matters more than the frame that just arrived.
          if (!this.stale) this.events.onFrame(this.shown);
        }
        sample.close();
      }
    } catch (error) {
      if (!this.closed) this.events.onError(error);
    } finally {
      this.busy = false;
    }
  }
}
