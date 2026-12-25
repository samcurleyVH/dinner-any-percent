import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { formatDelta, formatTime } from '../../core/format';
import { canSkip, canSplit, elapsedMs, resetRun, skipSplit, split, undoSplit } from '../../core/run';
import type { OverlayView, Run } from '../../core/types';
import { viewAt } from '../../core/view';
import { chime } from '../chime';
import { useAppState, useNow, useStore, useWakeLock } from '../hooks';
import { comparisonFor, finalMs } from '../logic/history';
import { laneStates, type LaneState } from '../logic/lanes';
import { Clock } from '../parts/Clock';
import { Confirm } from '../parts/Confirm';
import { roleClass } from '../words';

/** How long the screen stays one solid colour, so a slow timelapse is sure to catch it. */
export const FLASH_MS = 6000;
/** A second tap this soon after the last is a bounce, not a split. Real splits are far longer. */
const TAP_LOCK_MS = 1200;
const UNDO_LOCK_MS = 500;

export function LiveRun({ run }: { run: Run }) {
  const store = useStore();
  const { runs, settings } = useAppState();
  const now = useNow();
  const awake = useWakeLock();
  const lastTap = useRef(-Infinity);
  const [armedGate, setArmedGate] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [resetting, setResetting] = useState(false);
  const [showRecipe, setShowRecipe] = useState(false);
  const [seenLanes, setSeenLanes] = useState<readonly string[]>([]);

  const { recipe } = run;
  const runMs = elapsedMs(run, now);
  const comparison = useMemo(() => comparisonFor(run, runs), [run, runs]);
  const view = viewAt({ run, comparison, runMs: Math.max(1, runMs), showName: settings.showName, speed: null, flashIndex: null });
  const index = run.times.length;
  const current = recipe.splits[index];
  const next = recipe.splits[index + 1];
  const finished = run.status === 'finished';
  const check = canSplit(run, now);
  const isGate = current?.kind === 'gate';
  const armed = isGate && armedGate === current.id;
  const lanes = laneStates(run, runMs);
  const due = lanes.filter((l) => l.status === 'due');
  const dueNames = due.map((l) => l.lane.id).join();

  useEffect(() => {
    if (dueNames) chime();
  }, [dueNames]);

  useEffect(() => {
    // Taps in the first moment belong to the Start button.
    lastTap.current = performance.now();
  }, []);

  useEffect(() => {
    if (!message) return;
    const id = setTimeout(() => setMessage(null), 4000);
    return () => clearTimeout(id);
  }, [message]);

  // The saved run is always the newest, even when two taps land before the next render.
  const latest = () => store.getState().runs.find((r) => r.id === run.id) ?? run;

  /** False when this tap is only a bounce of the one before. */
  const freshTap = (lockMs: number) => {
    const tap = performance.now();
    if (tap - lastTap.current < lockMs) return false;
    lastTap.current = tap;
    return true;
  };

  const land = () => {
    const before = latest();
    const at = Date.now();
    const after = split(before, at);
    if (after === before) {
      const { reason, remainingMs } = canSplit(before, at);
      if (reason === 'min-seconds') setMessage(`Too soon. This one needs ${formatTime(remainingMs + 999)} more.`);
      return;
    }
    store.saveRun(after);
    setArmedGate(null);
    setMessage(null);
  };

  const pressSplit = () => {
    if (!freshTap(TAP_LOCK_MS)) return;
    const live = latest();
    const waiting = live.recipe.splits[live.times.length];
    if (waiting?.kind === 'gate') setArmedGate(waiting.id);
    else land();
  };

  const passGate = () => {
    if (armed && freshTap(TAP_LOCK_MS)) land();
  };

  const notYet = () => {
    if (!freshTap(UNDO_LOCK_MS)) return;
    setArmedGate(null);
    setMessage('Keep cooking. The clock is still running. Check again when it’s hotter.');
  };

  const undo = () => {
    if (!freshTap(UNDO_LOCK_MS)) return;
    const before = latest();
    const removed = before.recipe.splits[before.times.length - 1];
    const after = undoSplit(before, Date.now());
    if (after === before) return setMessage('Nothing to undo yet.');
    store.saveRun(after);
    setArmedGate(null);
    setMessage(`Took back ${removed?.name}.`);
  };

  const skip = () => {
    const before = latest();
    if (!canSkip(before)) {
      const kind = before.recipe.splits[before.times.length]?.kind;
      return setMessage(kind === 'gate' ? 'The temperature check can’t be skipped.' : 'The last split can’t be skipped.');
    }
    if (!freshTap(TAP_LOCK_MS)) return;
    store.saveRun(skipSplit(before, Date.now()));
    setMessage(`Skipped ${current?.name}. Undo brings it back.`);
  };

  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const onButton = e.target instanceof HTMLButtonElement;
    // A held key repeats, and would press a focused button again and again.
    if (e.repeat && (e.key === ' ' || e.key === 'Enter')) return e.preventDefault();
    if (resetting) return;
    if (e.key === ' ') {
      // Space always means the big button, whatever was clicked last.
      e.preventDefault();
      if (finished) return;
      if (armed) notYet();
      else pressSplit();
    } else if (e.key === 'Enter' && armed && !onButton) {
      e.preventDefault();
      passGate();
    } else if (e.key === 'u') undo();
    else if (e.key === 'r') setShowRecipe((shown) => !shown);
  });
  useEffect(() => {
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);

  if (finished) {
    return (
      <main className="live-flash finish">
        <p className="flash-title">{recipe.title}</p>
        <Clock text={formatTime(finalMs(run), { tenths: true })} className="timer" />
        <p className="flash-line">{view.timerRole === 'pb' ? 'Time! That’s a PB.' : 'Time! Dinner is served.'}</p>
        <button type="button" className="btn" onClick={undo}>
          Not finished? Undo
        </button>
      </main>
    );
  }

  const time = <Clock text={formatTime(view.timerMs)} className={`timer ${roleClass(view.timerRole)}`} />;

  if (runMs < FLASH_MS) {
    return (
      <main className="live-flash start">
        <p className="flash-title">Go! First up: {current?.name}</p>
        {time}
        <button type="button" className="split-button" onClick={pressSplit}>
          <strong>{current?.name}</strong>
          <span>Tap or press space when it’s done</span>
        </button>
      </main>
    );
  }

  const lockedMs = check.reason === 'min-seconds' ? check.remainingMs : 0;

  return (
    <main className={`live ${showRecipe ? 'with-recipe' : ''}`}>
      <header className="live-top">
        <p>
          <strong>{recipe.title}</strong>
          <span>
            {view.category} · attempt {run.attempt} · {index + 1}/{recipe.splits.length}
          </span>
        </p>
        <div className="tools">
          <button type="button" className="btn" onClick={undo} disabled={index === 0}>
            Undo <kbd>U</kbd>
          </button>
          <button type="button" className="btn" aria-pressed={showRecipe} onClick={() => setShowRecipe(!showRecipe)}>
            Recipe <kbd>R</kbd>
          </button>
          <button type="button" className="btn quiet" onClick={skip}>
            Skip
          </button>
          <button type="button" className="btn quiet" onClick={() => setResetting(true)}>
            Reset
          </button>
        </div>
      </header>

      <section className="live-main">
        <div className="clock-row">
          {time}
          <Delta view={view} />
        </div>

        <Lanes
          lanes={lanes}
          seen={seenLanes}
          onSeen={(id) => setSeenLanes([...seenLanes, id])}
          neededBy={(id) => recipe.splits.find((s) => s.id === id)?.name ?? ''}
        />

        <div className="now">
          <p className="tag">{isGate ? 'Safety check' : 'Done when'}</p>
          <p className="done-when">{current?.doneWhen}</p>
          {recipe.method.length === recipe.splits.length && <p className="how">{recipe.method[index]}</p>}
        </div>
      </section>

      <aside className="live-side">
        {showRecipe ? (
          <div className="live-recipe">
            <h2>Ingredients</h2>
            <ul>
              {recipe.ingredients.map((item, i) => (
                <li key={i}>
                  {item.item} <span className="muted">{item.qty}</span>
                </li>
              ))}
            </ul>
            <h2>Method</h2>
            <ol>
              {recipe.method.map((step, i) => (
                <li key={i} aria-current={i === index ? 'step' : undefined}>
                  {step}
                </li>
              ))}
            </ol>
          </div>
        ) : (
          <LiveSplits view={view} />
        )}
      </aside>

      <footer className="live-bottom">
        <div className="live-status">
          <p className="next">
            {next ? (
              <>
                Next: <strong>{next.name}</strong>
              </>
            ) : (
              'Last one. This stops the clock.'
            )}
          </p>
          <p className="live-message" role="status">
            {message ?? (awake ? '' : 'Chrome won’t keep this screen awake. Set the display not to sleep.')}
          </p>
        </div>
        {armed ? (
          <div className="gate-panel">
            <button type="button" className="split-button not-yet" onClick={notYet}>
              <strong>Not yet</strong>
              <span>Space: keep cooking</span>
            </button>
            <button type="button" className="split-button pass" onClick={passGate}>
              <strong>
                It reads {current.gate!.minF}F / {current.gate!.minC}C or more
              </strong>
              <span>Enter: pass the check</span>
            </button>
          </div>
        ) : (
          <button
            type="button"
            className={`split-button ${isGate ? 'gate' : ''} ${lockedMs > 0 ? 'locked' : ''}`}
            aria-disabled={lockedMs > 0}
            onClick={pressSplit}
          >
            <strong>{isGate ? 'Check the temperature' : current?.name}</strong>
            <span>
              {lockedMs > 0
                ? `Minimum time: ${formatTime(lockedMs + 999)} to go`
                : isGate
                  ? 'Tap or press space with the thermometer in'
                  : 'Tap or press space when it’s done'}
            </span>
          </button>
        )}
      </footer>

      {resetting && (
        <Confirm
          title="End this run?"
          confirmLabel="End the run"
          cancelLabel="Keep cooking"
          onCancel={() => setResetting(false)}
          onConfirm={() => store.saveRun(resetRun(latest(), Date.now()))}
        >
          <p>It’s kept as a reset. The splits you’ve landed still count towards your golds, but there’s no way to restart this clock.</p>
        </Confirm>
      )}
    </main>
  );
}

/** Shows the live delta once it matters, and the last split's delta until then. */
function Delta({ view }: { view: OverlayView }) {
  const lastDone = view.rows.findLast((r) => r.state === 'done' && r.deltaMs !== null);
  const delta = view.liveDeltaMs ?? lastDone?.deltaMs ?? null;
  const role = view.liveDeltaMs === null && lastDone ? lastDone.deltaRole : view.timerRole;
  return (
    <p className="delta">
      <span className={`delta-value ${delta === null ? '' : roleClass(role)}`}>{delta === null ? 'On pace' : formatDelta(delta)}</span>
      <span>
        {view.liveDeltaMs === null && lastDone && <span className="delta-from">at {lastDone.name}</span>}
        vs {view.comparisonLabel} {formatTime(view.comparisonFinalMs)}
      </span>
    </p>
  );
}

function LiveSplits({ view }: { view: OverlayView }) {
  return (
    <>
      <ol className="splits compact">
        {view.rows.map((row, i) => (
          <li key={i} className={`${row.state} ${row.kind === 'gate' ? 'gate' : ''}`} aria-current={row.state === 'current' ? 'step' : undefined}>
            <span className="split-name">{row.name}</span>
            <span className={`split-delta ${row.state === 'current' ? '' : roleClass(row.deltaRole)}`}>
              {row.tick ? '✓' : row.deltaMs !== null && formatDelta(row.deltaMs)}
            </span>
            <span className="split-time">{row.state === 'skipped' ? 'skipped' : formatTime(row.timeMs)}</span>
          </li>
        ))}
      </ol>
      {view.bestPossibleMs !== null && (
        <p className="live-stats">
          Best possible <strong>{formatTime(view.bestPossibleMs)}</strong>
        </p>
      )}
    </>
  );
}

interface LanesProps {
  lanes: LaneState[];
  seen: readonly string[];
  onSeen: (id: string) => void;
  neededBy: (splitId: string) => string;
}

function Lanes({ lanes, seen, onSeen, neededBy }: LanesProps) {
  const active = lanes.filter((l) => l.status === 'running' || l.status === 'due');
  if (active.length === 0) return null;
  return (
    <ul className="lanes">
      {active.map(({ lane, status, remainingMs }) => {
        const late = status === 'due';
        const loud = late && !seen.includes(lane.id);
        return (
          <li key={lane.id} className={`${status} ${loud ? 'loud' : ''}`}>
            <span className="lane-name" role={late ? 'alert' : undefined}>{late ? `${lane.name}: due` : lane.name}</span>
            {/* Not announced again every second. */}
            <span className="lane-time" aria-hidden={late || undefined}>
              {late ? `+${formatTime(-remainingMs)}` : formatTime(remainingMs + 999)}
            </span>
            {loud ? (
              <button type="button" className="btn small" onClick={() => onSeen(lane.id)}>
                Got it
              </button>
            ) : (
              <span className="lane-for">for {neededBy(lane.neededBy)}</span>
            )}
            {!late && (
              <span className="lane-bar" aria-hidden="true">
                <span style={{ width: `${100 - (remainingMs / (lane.duration * 1000)) * 100}%` }} />
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
