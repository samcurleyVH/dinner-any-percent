import { useCallback, useEffect, useRef, useState } from 'react';
import { CRUNCH, crunch, drawLook, H, W } from '../clip/looks';
import { saveFrame } from '../integrations/db';
import { elapsedMs, isFinished, split, undo, viewAt } from '../core/run';
import type { Run } from '../core/types';
import { go, LookToggle, type Shared } from './App';
import { snap, steadyTimer, useCamera } from '../integrations/camera';

const SNAP_MS = 500;
const SAVE_AGAIN_MS = 2000;
/** Keeps filming after the last split, so the clip can end on the plate. */
const PLATE_MS = 6000;

const PROBLEMS = {
  starting: 'Turning the camera on...',
  blocked: 'Chrome isn’t allowed to use the camera. Click the camera icon in the address bar, allow it, then try again.',
  missing: 'No camera found. Plug one in, or put your iPhone nearby and unlocked.',
  lost: 'The camera dropped out! Getting it back. The timer is still going.',
};

export function RecordScreen({ run: saved, runs, save, remove, look, setLook }: Shared & { run: Run }) {
  const [run, setRun] = useState(saved);
  // Kept apart, so a picture that saves can't hide a split that didn't.
  const [runFailed, setRunFailed] = useState(false);
  const [footageFailed, setFootageFailed] = useState(false);
  const [plateLeft, setPlateLeft] = useState<number | null>(null);
  const camera = useCamera();
  const canvas = useRef<HTMLCanvasElement>(null);
  // The timers below outlive renders, so they read the newest values from here.
  const now = useRef({ run, runs, look });
  now.current = { run, runs, look };
  const started = run.startedAt !== null, finished = isFinished(run);

  const store = useCallback((next: Run) => void save(next).then(() => setRunFailed(false), () => setRunFailed(true)), [save]);
  const change = useCallback((next: Run) => {
    if (next === now.current.run) return;
    now.current.run = next;
    setRun(next);
    store(next);
  }, [store]);

  useEffect(() => {
    if (!runFailed) return;
    const timer = setInterval(() => store(now.current.run), SAVE_AGAIN_MS);
    return () => clearInterval(timer);
  }, [runFailed, store]);

  const live = camera.state === 'live';
  const hit = useCallback(() => {
    const current = now.current.run;
    if (current.startedAt === null) { if (live) change({ ...current, startedAt: Date.now() }); }
    else change(split(current, Date.now()));
  }, [change, live]);
  const back = useCallback(() => change(undo(now.current.run)), [change]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.target instanceof HTMLSelectElement) return;
      const isHit = e.code === 'Space' || e.key === 'Enter', isBack = e.key === 'u' || e.key === 'Backspace';
      if (!isHit && !isBack) return;
      e.preventDefault();
      if (!e.repeat) (isHit ? hit : back)();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [hit, back]);

  // What you see while cooking is what the clip looks like.
  useEffect(() => {
    const g = canvas.current!.getContext('2d', { alpha: false })!;
    const timer = setInterval(() => {
      const { run, runs, look } = now.current, video = camera.video.current;
      const picture = video && video.videoWidth ? { image: video, width: video.videoWidth, height: video.videoHeight } : null;
      drawLook(g, { look, view: viewAt(run, runs, elapsedMs(run, Date.now())), picture, t: performance.now() / 1000, flashMs: 5000 });
      crunch(g, CRUNCH[look]);
    }, 1000 / 12);
    return () => clearInterval(timer);
  }, [camera.video]);

  useEffect(() => {
    if (!started) return;
    let busy = false;
    return steadyTimer(SNAP_MS, () => {
      const { run } = now.current, ms = Date.now() - run.startedAt!;
      const over = isFinished(run) ? ms - run.splits.at(-1)! : 0;
      if (busy || over > PLATE_MS) return;
      busy = true;
      snap(camera.video.current)
        .then((jpeg) => jpeg && saveFrame(run.id, ms, jpeg).then(() => setFootageFailed(false)))
        .catch(() => setFootageFailed(true))
        .finally(() => { busy = false; });
    });
  }, [started, camera.video]);

  useEffect(() => {
    if (!finished) return setPlateLeft(null);
    const end = run.startedAt! + run.splits.at(-1)! + PLATE_MS;
    const tick = () => {
      const left = end - Date.now();
      setPlateLeft(Math.max(0, Math.ceil(left / 1000)));
      // Leaving would hide the warning and stop the retries.
      // Replaces this page, or Back from the clip would land here and bounce forward again.
      if (left < -300 && !runFailed) location.replace(`#/clip/${run.id}`);
    };
    tick();
    const timer = setInterval(tick, 200);
    return () => clearInterval(timer);
  }, [finished, run, runFailed]);

  // Keeps the Mac's screen on. Chrome lets go of it whenever the tab is hidden.
  useEffect(() => {
    let lock: WakeLockSentinel | null = null, gone = false;
    const hold = () => { if (document.visibilityState === 'visible') navigator.wakeLock?.request('screen').then((l) => { if (gone) void l.release(); else lock = l; }, () => {}); };
    hold();
    document.addEventListener('visibilitychange', hold);
    return () => { gone = true; document.removeEventListener('visibilitychange', hold); void lock?.release(); };
  }, []);

  const quit = () => {
    if (started && !confirm('Quit this run and delete its footage?')) return;
    void remove(run).then(() => go(`/recipe/${run.recipe.id}${run.random ? `/${run.seed}` : ''}`));
  };

  const step = run.recipe.steps[run.splits.length], next = run.recipe.steps[run.splits.length + 1];
  return (
    <main className="record">
      <canvas ref={canvas} width={W} height={H} />
      {camera.state !== 'live' && <p className="problem">{PROBLEMS[camera.state]}{camera.state === 'blocked' && <button type="button" onClick={camera.retry}>Try again</button>}</p>}
      {(runFailed || footageFailed) && <p className="problem">{runFailed ? 'Your splits aren’t saving. Don’t close or reload this page.' : 'Footage isn’t saving.'} The Mac is probably out of space, so free some up now.</p>}
      <section className="now">
        {finished ? <p className="how">Show the plate to the camera! {plateLeft}</p>
          : !started ? <p className="how">Point the camera at the kitchen, then hit start.</p>
          : <><p className="how">{step!.how}</p><p className="dim">Split when: {step!.doneWhen}{next && `. Next: ${next.name}`}</p></>}
      </section>
      <div className="controls">
        <button type="button" className={`big ${started ? '' : 'rec'}`} disabled={finished || (!started && !live)} onClick={(e) => { hit(); e.currentTarget.blur(); }}>{started ? (next || finished ? 'Split' : 'Finish') : 'Start'} <kbd>space</kbd></button>
        <button type="button" disabled={!run.splits.length} onClick={(e) => { back(); e.currentTarget.blur(); }}>Undo <kbd>U</kbd></button>
        <LookToggle look={look} setLook={setLook} />
        {camera.cameras.length > 1 && (
          <select aria-label="Camera" value={camera.current} onChange={(e) => { camera.choose(e.target.value); e.currentTarget.blur(); }}>
            {camera.cameras.map((c) => <option key={c.deviceId} value={c.deviceId}>{c.label}</option>)}
          </select>
        )}
        <button type="button" onClick={quit}>Quit</button>
      </div>
    </main>
  );
}
