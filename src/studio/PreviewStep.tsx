import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { formatTime } from '../core/format';
import type { LayoutId } from '../core/types';
import { LAYOUTS } from '../overlay/layouts';
import { RATES, type Edit, type Plan } from './edit';
import { FPS, type Film } from './film';
import { footageProblem, type Footage } from './footage';
import { FilmPlayer } from './player';

interface PreviewProps {
  footage: Footage;
  film: Film;
  onError: (message: string) => void;
  /** Stops playback while the computer is busy exporting. */
  paused: boolean;
}

export function Preview({ footage, film, onError, paused }: PreviewProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const player = useRef<FilmPlayer>(null);
  const [frame, setFrame] = useState(0);
  const [playing, setPlaying] = useState(false);
  const report = useEffectEvent((error: unknown) => onError(footageProblem(error)));

  useEffect(() => {
    const next = new FilmPlayer(canvas.current!, footage, {
      onFrame: setFrame,
      onPlaying: setPlaying,
      onError: (error) => report(error),
    });
    player.current = next;
    return () => next.close();
  }, [footage]);

  useEffect(() => player.current?.setFilm(film), [footage, film]);
  useEffect(() => {
    if (paused) player.current?.pause();
  }, [paused]);

  const { width, height } = LAYOUTS[film.layout];
  const seconds = (n: number) => formatTime((n * 1000) / FPS);
  return (
    <div className="preview">
      <canvas
        ref={canvas}
        className="preview-canvas"
        style={{ aspectRatio: `${width} / ${height}` }}
        role="img"
        aria-label="Preview of the finished video"
        data-frame={frame}
      />
      <div className="transport">
        <button
          type="button"
          className="btn"
          onClick={() => (playing ? player.current?.pause() : void player.current?.play())}
        >
          {playing ? 'Pause' : 'Play'}
        </button>
        <input
          type="range"
          aria-label="Place in the finished video"
          aria-valuetext={seconds(frame)}
          min={0}
          max={film.frameCount - 1}
          value={Math.min(frame, film.frameCount - 1)}
          onChange={(e) => player.current?.seek(e.target.valueAsNumber)}
        />
        <span className="transport-time">
          {seconds(frame)} / {seconds(film.frameCount)}
        </span>
      </div>
    </div>
  );
}

const LAYOUT_NAMES: [LayoutId, string][] = [
  ['wide', 'Wide'],
  ['vertical-full', 'Vertical, full screen'],
  ['vertical-boxed', 'Vertical, boxed'],
];

interface OptionsProps {
  footage: Footage;
  edit: Edit;
  plan: Plan;
  onChange: (change: Partial<Edit>) => void;
}

export function Options({ footage, edit, plan, onChange }: OptionsProps) {
  // A rate saved by an older version might not be on the list.
  const rates = RATES.includes(plan.playbackRate) ? RATES : [...RATES, plan.playbackRate].sort((a, b) => a - b);
  return (
    <div className="options">
      <div className="modes layouts" role="group" aria-label="Shape of the video">
        {LAYOUT_NAMES.map(([id, name]) => (
          <button key={id} type="button" aria-pressed={edit.layout === id} onClick={() => onChange({ layout: id })}>
            {name}
          </button>
        ))}
      </div>
      <label className="field">
        <span>Speed up the footage</span>
        <select value={plan.playbackRate} onChange={(e) => onChange({ playbackRate: Number(e.target.value) })}>
          {rates.map((rate) => (
            <option key={rate} value={rate}>
              {rate === 1 ? 'As filmed' : `${rate}x faster`}
            </option>
          ))}
        </select>
      </label>
      <div className="trims">
        <Seconds
          label="Before the start"
          valueMs={plan.leadInMs}
          maxMs={plan.maxLeadInMs}
          onChange={(leadInMs) => onChange({ leadInMs })}
        />
        <Seconds
          label="After the finish"
          valueMs={plan.tailMs}
          maxMs={plan.maxTailMs}
          onChange={(tailMs) => onChange({ tailMs })}
        />
      </div>
      {edit.layout !== 'wide' && (
        <label className="check">
          <input type="checkbox" checked={plan.finalCard} onChange={(e) => onChange({ finalCard: e.target.checked })} />
          End on a card with every split
        </label>
      )}
      {footage.sound === 'ok' && plan.playbackRate === 1 ? (
        <label className="check">
          <input type="checkbox" checked={plan.sound} onChange={(e) => onChange({ keepSound: e.target.checked })} />
          Keep the original sound (the preview is silent)
        </label>
      ) : (
        <p className="note">
          {footage.sound === 'ok'
            ? 'No sound, because the footage is sped up.'
            : footage.sound === 'none'
              ? 'No sound: this clip was filmed without any.'
              : 'No sound: Chrome can’t read this clip’s audio.'}
        </p>
      )}
    </div>
  );
}

interface SecondsProps {
  label: string;
  valueMs: number;
  maxMs: number;
  onChange: (ms: number) => void;
}

function Seconds({ label, valueMs, maxMs, onChange }: SecondsProps) {
  const shown = String(Math.round(valueMs / 100) / 10);
  /** What is being typed, until it is a number that fits. */
  const [draft, setDraft] = useState<string | null>(null);
  const typed = draft === null ? null : draft.trim() === '' ? NaN : Number(draft);
  const max = Math.floor(maxMs / 100) / 10;
  const problem =
    typed === null
      ? null
      : !Number.isFinite(typed) || typed < 0
        ? 'Type a number of seconds, 0 or more.'
        : typed > max
          ? `There’s only ${max} s of footage there, so all of it is used.`
          : null;
  return (
    <label className="field">
      <span>{label}, seconds</span>
      <input
        type="number"
        min={0}
        step={0.5}
        value={draft ?? shown}
        aria-invalid={problem !== null && !(typed! > max)}
        onChange={(e) => {
          setDraft(e.target.value);
          const value = e.target.value.trim() === '' ? NaN : Number(e.target.value);
          if (Number.isFinite(value) && value >= 0) onChange(value * 1000);
        }}
        onBlur={() => setDraft(null)}
      />
      {problem && <span role="alert">{problem}</span>}
    </label>
  );
}
