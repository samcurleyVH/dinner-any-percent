import { EncodedPacketSink, VideoSampleSink } from 'mediabunny';
import { useEffect, useRef, type KeyboardEvent } from 'react';
import { formatTime } from '../core/format';
import { samplesFor, type Footage } from './footage';

const HEIGHT = 64;

interface Props {
  footage: Footage;
  atMs: number;
  onMove: (videoMs: number) => void;
  onKeyDown: (event: KeyboardEvent) => void;
  marks: { key: string; videoMs: number; label: string; kind: 'start' | 'finish' | 'pin' }[];
  /** The part that ends up in the video. */
  kept: { fromMs: number; toMs: number };
}

/** The whole clip at a glance, with a slider over it. */
export function Filmstrip({ footage, atMs, onMove, onKeyDown, marks, kept }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { durationMs } = footage;
  const share = (ms: number) => `${(Math.min(Math.max(ms / durationMs, 0), 1) * 100).toFixed(3)}%`;

  useEffect(() => {
    let stopped = false;
    void drawStrip(canvas.current!, footage, () => stopped).catch(() => {
      // Only decoration: the slider still works without pictures.
    });
    return () => {
      stopped = true;
    };
  }, [footage]);

  return (
    <div className="filmstrip">
      <canvas ref={canvas} aria-hidden="true" />
      <span className="strip-cut" style={{ left: 0, width: share(kept.fromMs) }} />
      <span className="strip-cut" style={{ left: share(kept.toMs), right: 0 }} />
      {marks.map(({ key, videoMs, label, kind }) => (
        <span key={key} className={`strip-mark ${kind}`} style={{ left: share(videoMs) }} title={label} />
      ))}
      <span className="strip-head" style={{ left: share(atMs) }} />
      <input
        type="range"
        aria-label="Place in the footage"
        aria-valuetext={formatTime(atMs, { tenths: true })}
        min={0}
        max={durationMs}
        step="any"
        value={atMs}
        onChange={(e) => onMove(e.target.valueAsNumber)}
        onKeyDown={onKeyDown}
      />
    </div>
  );
}

async function drawStrip(canvas: HTMLCanvasElement, footage: Footage, stopped: () => boolean): Promise<void> {
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  const width = canvas.clientWidth || 1000;
  const aspect = footage.width / footage.height;
  const count = Math.min(30, Math.max(6, Math.round(width / (HEIGHT * aspect))));
  canvas.width = Math.round(width * ratio);
  canvas.height = HEIGHT * ratio;
  const ctx = canvas.getContext('2d', { alpha: false })!;
  const cell = canvas.width / count;
  const scale = Math.max(cell / footage.width, canvas.height / footage.height);
  const [sw, sh] = [cell / scale, canvas.height / scale];

  // The nearest keyframe is close enough here, and much quicker to decode.
  const packets = new EncodedPacketSink(footage.video);
  const middles = Array.from({ length: count }, (_, i) => ((i + 0.5) / count) * footage.durationMs);
  let positions: number[] = [];
  for (const middle of middles) {
    const key = await packets.getKeyPacket(middle / 1000, { metadataOnly: true });
    positions.push(key ? Math.max(0, key.timestamp * 1000) : middle);
    if (stopped()) return;
  }
  // Some clips have so few keyframes that the same picture would show up again and again.
  if (new Set(positions).size < count) positions = middles;
  let i = 0;
  for await (const { sample } of samplesFor(new VideoSampleSink(footage.video), positions)) {
    if (stopped()) return;
    sample?.draw(ctx, (footage.width - sw) / 2, (footage.height - sh) / 2, sw, sh, i * cell, 0, cell, canvas.height);
    i += 1;
  }
}
