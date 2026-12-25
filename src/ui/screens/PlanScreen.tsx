import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { canStart, createRun, startRun } from '../../core/run';
import { formatTime } from '../../core/format';
import type { Split } from '../../core/types';
import { validateRecipe } from '../../recipes/validate';
import type { Plan } from '../../store/types';
import { useAppState, useStore, useWakeLock } from '../hooks';
import { comparisonFor, parMs } from '../logic/history';
import { Confirm } from '../parts/Confirm';
import { Missing, Page } from '../parts/Page';
import { go, href } from '../router';
import { kindLabel, modeName, seedLine } from '../words';

export function PlanScreen({ id }: { id: string }) {
  const plan = useAppState().plans.find((p) => p.id === id);
  return plan ? <PreRun plan={plan} /> : <Missing what="dinner" />;
}

function PreRun({ plan }: { plan: Plan }) {
  const store = useStore();
  const { runs } = useAppState();
  const { recipe, seed } = plan;
  const [counting, setCounting] = useState(false);
  const [dropping, setDropping] = useState(false);
  const [nudged, setNudged] = useState(false);
  const checks = useRef<HTMLElement>(null);

  // A trial copy, only to ask the timing module what it would say.
  const trial = useMemo(() => createRun({ recipe, seed, pastRuns: runs, now: 0 }), [recipe, seed, runs]);
  const comparison = useMemo(() => comparisonFor(trial, runs), [trial, runs]);
  const errors = useMemo(() => validateRecipe(recipe).filter((p) => p.level === 'error'), [recipe]);
  const unfinished = runs.find((r) => r.status === 'running');
  const ready = canStart(trial);

  const toggleHave = (index: number) =>
    store.savePlan({
      ...plan,
      have: plan.have.includes(index) ? plan.have.filter((i) => i !== index) : [...plan.have, index],
    });
  const haveAll = plan.have.length === recipe.ingredients.length;

  const confirmGate = (index: number, confirmedByCook: boolean) => {
    const splits = recipe.splits.map((s, i) => (i === index && s.gate ? { ...s, gate: { ...s.gate, confirmedByCook } } : s));
    store.savePlan({ ...plan, recipe: { ...recipe, splits } });
  };

  const pressStart = () => {
    if (!ready) {
      setNudged(true);
      checks.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      checks.current?.querySelector('input')?.focus({ preventScroll: true });
      return;
    }
    setCounting(true);
  };

  const begin = () => {
    const now = Date.now();
    const run = startRun(createRun({ recipe, seed, pastRuns: runs, now }), now);
    store.startRun(plan.id, run);
    go({ name: 'run', id: run.id }, { replace: true });
  };

  if (counting) return <Countdown startWhen={recipe.startWhen} onGo={begin} onCancel={() => setCounting(false)} />;

  const gates = recipe.splits.map((split, index) => ({ split, index })).filter(({ split }) => split.gate);

  return (
    <Page>
      <header className="title-block">
        <p className="category">
          {modeName(seed.mode)} · attempt {trial.attempt}
        </p>
        <h1>{recipe.title}</h1>
        <p className="lead">
          {comparison.label} {formatTime(comparison.splitMs.at(-1) ?? parMs(recipe))} · serves {recipe.serves} ·{' '}
          <span className="code">{seedLine(seed)}</span>
        </p>
      </header>

      <div className="prep">
        <section>
          <div className="section-head">
            <h2>Ingredients</h2>
            <button
              type="button"
              className="btn small"
              onClick={() => store.savePlan({ ...plan, have: haveAll ? [] : recipe.ingredients.map((_, i) => i) })}
            >
              {haveAll ? 'Clear ticks' : 'Got everything'}
            </button>
          </div>
          <ul className="checklist">
            {recipe.ingredients.map((ingredient, i) => (
              <li key={i}>
                <label>
                  <input type="checkbox" checked={plan.have.includes(i)} onChange={() => toggleHave(i)} />
                  <span>{ingredient.item}</span>
                  <span className="qty">{ingredient.qty}</span>
                </label>
              </li>
            ))}
          </ul>
        </section>

        <section>
          <h2>Splits</h2>
          <TargetSplits splits={recipe.splits} splitMs={comparison.splitMs} />
          {recipe.lanes.length > 0 && (
            <p className="note">
              Timers that start themselves: {recipe.lanes.map((l) => `${l.name} (${formatTime(l.duration * 1000)})`).join(', ')}.
            </p>
          )}
          <details>
            <summary>Read the method</summary>
            <ol className="method">
              {recipe.method.map((step, i) => (
                <li key={i}>{step}</li>
              ))}
            </ol>
          </details>
        </section>
      </div>

      <section className="launch" aria-label="Start the run">
        {gates.length > 0 && (
          <fieldset ref={checks as never} className={`gate-checks ${nudged && !ready ? 'nudge' : ''}`}>
            <legend>Before you can start</legend>
            {gates.map(({ split, index }) => (
              <label key={split.id}>
                <input
                  type="checkbox"
                  checked={split.gate!.confirmedByCook}
                  onChange={(e) => confirmGate(index, e.target.checked)}
                />
                <span>
                  I’ll check for{' '}
                  <strong>
                    {split.gate!.minF}F / {split.gate!.minC}C
                  </strong>{' '}
                  with a thermometer at “{split.name}”, and that’s right for this food.
                </span>
              </label>
            ))}
          </fieldset>
        )}
        <p>
          <strong className="tag">Clock starts when</strong> {recipe.startWhen}.
        </p>
        <p className="note">
          Filming? Start the timelapse now with this screen in shot. It turns solid green at the start and pink at the
          finish, so you can find both later.
        </p>
        {errors.length > 0 ? (
          <div className="problem error">
            This recipe needs fixing before it can be run: {errors[0]!.message}{' '}
            {recipe.source.kind === 'custom' && <a href={href({ name: 'edit', id: recipe.id })}>Fix it</a>}
          </div>
        ) : unfinished ? (
          <div className="problem error">
            {unfinished.recipe.title} is still on the clock.{' '}
            <a href={href({ name: 'run', id: unfinished.id })}>Go back to it</a> to finish or reset it first.
          </div>
        ) : (
          <button type="button" className="btn primary huge" onClick={pressStart} aria-disabled={!ready}>
            {ready ? 'Start the clock' : 'Confirm the temperature to start'}
          </button>
        )}
        <div className="actions center">
          <a className="btn quiet" href={href({ name: 'home' })}>
            Keep it for later
          </a>
          <button type="button" className="btn quiet" onClick={() => setDropping(true)}>
            Drop this dinner
          </button>
        </div>
      </section>

      {dropping && (
        <Confirm
          title={`Drop ${recipe.title}?`}
          confirmLabel="Drop it"
          cancelLabel="Keep it"
          onCancel={() => setDropping(false)}
          onConfirm={() => {
            store.removePlan(plan.id);
            go({ name: 'home' }, { replace: true });
          }}
        >
          <p>
            It leaves your Up next list. The code <span className="code">{seed.code}</span> will still bring it back.
          </p>
        </Confirm>
      )}
    </Page>
  );
}

function TargetSplits({ splits, splitMs }: { splits: Split[]; splitMs: (number | null)[] }) {
  return (
    <ol className="splits">
      {splits.map((split, i) => (
        <li key={split.id} className={split.kind === 'gate' ? 'gate' : ''}>
          <span className="split-name">{split.name}</span>
          {kindLabel[split.kind] && <span className="split-kind">{kindLabel[split.kind]}</span>}
          <span className="split-time">{formatTime(splitMs[i] ?? null)}</span>
          <span className="split-done">{split.doneWhen}</span>
        </li>
      ))}
    </ol>
  );
}

function Countdown({ startWhen, onGo, onCancel }: { startWhen: string; onGo: () => void; onCancel: () => void }) {
  useWakeLock();
  const [left, setLeft] = useState(3);
  const start = useEffectEvent(onGo);
  const cancel = useEffectEvent(onCancel);
  useEffect(() => {
    const id = setTimeout(() => (left === 1 ? start() : setLeft(left - 1)), 1000);
    return () => clearTimeout(id);
  }, [left]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && cancel();
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);
  return (
    <div className="countdown">
      <p>{startWhen}</p>
      <strong key={left} role="timer" aria-live="assertive">
        {left}
      </strong>
      <button type="button" className="btn" onClick={onCancel}>
        Not ready (Esc)
      </button>
    </div>
  );
}
