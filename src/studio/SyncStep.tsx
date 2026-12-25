import { useEffect, useEffectEvent, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { formatTime } from '../core/format';
import { runMsAt } from '../core/sync';
import type { Run } from '../core/types';
import { describeSpeed, finishOf, pinnableSplits, type Edit, type Plan } from './edit';
import { Filmstrip } from './Filmstrip';
import { footageProblem, type Footage } from './footage';
import { FootageViewer, type ShownFrame } from './viewer';

export type SearchState = { state: 'looking'; share: number } | { state: 'found' | 'nothing' | 'off' };

interface Props {
  run: Run;
  footage: Footage;
  edit: Edit;
  plan: Plan;
  search: SearchState;
  onChange: (change: Partial<Edit>) => void;
  onError: (message: string) => void;
  /** Called when the last guess has been replaced by a real mark. */
  onLinedUp: () => void;
}

const place = (ms: number) => formatTime(ms, { tenths: true });

export function SyncStep({ run, footage, edit, plan, search, onChange, onError, onLinedUp }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const viewer = useRef<FootageViewer>(null);
  const [shown, setShown] = useState<ShownFrame>({ videoMs: 0, durationMs: footage.frameMs });
  /** Follows the slider at once, while the picture catches up. */
  const [atMs, setAtMs] = useState(edit.startMs);
  const [splitIndex, setSplitIndex] = useState<number | null>(null);
  const touched = useRef(false);
  const report = useEffectEvent((error: unknown) => onError(footageProblem(error)));

  useEffect(() => {
    const next = new FootageViewer(canvas.current!, footage, {
      onFrame: (frame) => {
        setShown(frame);
        setAtMs(frame.videoMs);
      },
      onError: (error) => report(error),
    });
    viewer.current = next;
    return () => next.close();
  }, [footage]);

  const goTo = (videoMs: number) => {
    setAtMs(videoMs);
    viewer.current?.goTo(videoMs);
  };

  // Show the start guess, and move along with a better one until the user takes over.
  const showStart = useEffectEvent(() => {
    if (!touched.current) goTo(edit.startMs);
  });
  useEffect(() => showStart(), [footage, edit.startMs]);

  const move = (videoMs: number) => {
    touched.current = true;
    goTo(videoMs);
  };

  const keys = (e: KeyboardEvent | ReactKeyboardEvent) => {
    if ((e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') || e.metaKey || e.ctrlKey || e.altKey) return;
    e.preventDefault();
    touched.current = true;
    const way = e.key === 'ArrowRight' ? 1 : -1;
    if (e.shiftKey) move(atMs + way * 1000);
    else viewer.current?.step(way);
  };
  const onPageKey = useEffectEvent((e: KeyboardEvent) => {
    // Sliders, menus and boxes have their own use for the arrows.
    if (e.target instanceof Element && e.target.closest('input, select, textarea, [inert], dialog')) return;
    keys(e);
  });
  useEffect(() => {
    const listener = (e: KeyboardEvent) => onPageKey(e);
    addEventListener('keydown', listener);
    return () => removeEventListener('keydown', listener);
  }, []);

  const markStart = () => {
    touched.current = true;
    onChange({ startMs: shown.videoMs, startGuessed: false });
    if (edit.finishGuessed) goTo(Math.max(edit.finishMs, shown.videoMs));
    else if (edit.startGuessed) onLinedUp();
  };
  const markFinish = () => {
    touched.current = true;
    onChange({ finishMs: shown.videoMs, finishGuessed: false });
    if (edit.startGuessed) goTo(edit.startMs);
    else if (edit.finishGuessed) onLinedUp();
  };

  const pinnable = pinnableSplits(run);
  const unpinned = pinnable.filter((i) => !edit.pins.some((p) => p.index === i));
  const chosen = splitIndex !== null && unpinned.includes(splitIndex) ? splitIndex : (unpinned[0] ?? null);
  const splitName = (i: number) => run.recipe.splits[i]?.name ?? '';
  const pin = () => {
    if (chosen === null) return;
    const pins = [...edit.pins, { index: chosen, videoMs: shown.videoMs }].sort((a, b) => a.index - b.index);
    onChange({ pins });
    setSplitIndex(null);
  };

  const inSync = plan.problems.length === 0;
  const caption =
    atMs < edit.startMs ? 'before the run' : atMs >= edit.finishMs ? 'after the finish' : inSync ? `run clock ${formatTime(runMsAt(plan.sync, atMs))}` : '';
  const runMs = finishOf(run);

  return (
    <section className="sync" aria-labelledby="sync-title">
      <h2 id="sync-title">Line it up</h2>
      <p>
        Your screen turned <strong className="swatch start">solid green</strong> for 6 seconds at the start and{' '}
        <strong className="swatch finish">solid pink</strong> at the finish. Find the first frame of each.
      </p>
      <p className="note" role="status">
        {search.state === 'looking' && `Looking for both colours… ${Math.round(search.share * 100)}%`}
        {search.state === 'found' && 'Found what look like the green and pink screens. Check each one, then press its button.'}
        {search.state === 'nothing' && 'Couldn’t spot the colours, so both marks are rough guesses from the clip’s length.'}
      </p>

      <div className="footage-frame">
        <canvas ref={canvas} role="img" aria-label={`Footage at ${place(shown.videoMs)}`} data-ms={shown.videoMs} />
      </div>

      <Filmstrip
        footage={footage}
        atMs={atMs}
        onMove={move}
        onKeyDown={keys}
        kept={{ fromMs: plan.trimStartMs, toMs: plan.trimEndMs }}
        marks={[
          { key: 'start', videoMs: edit.startMs, label: 'Start', kind: 'start' },
          ...edit.pins.map((p) => ({ key: `pin-${p.index}`, videoMs: p.videoMs, label: splitName(p.index), kind: 'pin' as const })),
          { key: 'finish', videoMs: edit.finishMs, label: 'Finish', kind: 'finish' },
        ]}
      />

      <div className="stepper">
        <button type="button" className="btn small" onClick={() => move(atMs - 1000)}>
          −1 s
        </button>
        <button type="button" className="btn small" onClick={() => ((touched.current = true), viewer.current?.step(-1))}>
          ‹ Frame
        </button>
        <p className="stepper-at">
          <strong>{place(atMs)}</strong> <span>{caption}</span>
        </p>
        <button type="button" className="btn small" onClick={() => ((touched.current = true), viewer.current?.step(1))}>
          Frame ›
        </button>
        <button type="button" className="btn small" onClick={() => move(atMs + 1000)}>
          +1 s
        </button>
      </div>
      <p className="note stepper-note">Arrow keys move one frame. Hold shift for a second.</p>

      <div className="marks">
        <MarkCard
          kind="start"
          label="Run starts here"
          videoMs={edit.startMs}
          guessed={edit.startGuessed}
          next={edit.startGuessed}
          onMark={markStart}
          onShow={() => move(edit.startMs)}
        />
        <MarkCard
          kind="finish"
          label="Run ends here"
          videoMs={edit.finishMs}
          guessed={edit.finishGuessed}
          next={!edit.startGuessed && edit.finishGuessed}
          onMark={markFinish}
          onShow={() => move(edit.finishMs)}
        />
      </div>

      {plan.problems.map((p) => (
        <p key={p} className="problem error" role="alert">
          {p}
        </p>
      ))}
      {plan.warnings.map((w) => (
        <p key={w} className="problem warning" role="status">
          {w}
        </p>
      ))}
      {inSync && (
        <p className="speed-line">
          {formatTime(runMs)} of cooking in {formatTime(edit.finishMs - edit.startMs)} of footage:{' '}
          <strong>{describeSpeed(plan.footageSpeed)}</strong>
        </p>
      )}

      {pinnable.length > 0 && (
        <details open={edit.pins.length > 0 || undefined}>
          <summary>Timer drifting in the middle?</summary>
          <div className="pins">
            <p className="note">
              Some phones change speed while they film. If the timer is off partway through, go to the moment a split
              happened and pin it. Most clips don’t need this.
            </p>
            {edit.pins.length > 0 && (
              <ul className="pin-list">
                {edit.pins.map((p) => (
                  <li key={p.index}>
                    <span>{splitName(p.index)}</span>
                    <span className="muted">
                      {formatTime(run.times[p.index]?.atMs ?? null)} on the clock, {place(p.videoMs)} in the footage
                    </span>
                    <button type="button" className="btn small quiet" onClick={() => move(p.videoMs)}>
                      Show
                    </button>
                    <button
                      type="button"
                      className="btn small quiet"
                      onClick={() => onChange({ pins: edit.pins.filter((q) => q.index !== p.index) })}
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {chosen !== null && (
              <div className="pin-add">
                <label className="field">
                  <span>Split</span>
                  <select value={chosen} onChange={(e) => setSplitIndex(Number(e.target.value))}>
                    {unpinned.map((i) => (
                      <option key={i} value={i}>
                        {splitName(i)} ({formatTime(run.times[i]?.atMs ?? null)})
                      </option>
                    ))}
                  </select>
                </label>
                <button type="button" className="btn" onClick={pin}>
                  This split happened here
                </button>
              </div>
            )}
          </div>
        </details>
      )}
    </section>
  );
}

interface MarkCardProps {
  kind: 'start' | 'finish';
  label: string;
  videoMs: number;
  guessed: boolean;
  /** The one to press now. */
  next: boolean;
  onMark: () => void;
  onShow: () => void;
}

function MarkCard({ kind, label, videoMs, guessed, next, onMark, onShow }: MarkCardProps) {
  return (
    <div className={`mark-card ${kind}`}>
      <button type="button" className={`btn big ${next ? 'primary' : ''}`} onClick={onMark}>
        {label}
      </button>
      <p>
        <span className={guessed ? 'guess' : 'set'}>{guessed ? 'Guess' : 'Set'}</span>{' '}
        <button type="button" className="link" onClick={onShow}>
          {place(videoMs)}
        </button>
      </p>
    </div>
  );
}
