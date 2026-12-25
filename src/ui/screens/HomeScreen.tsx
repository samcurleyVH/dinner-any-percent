import { useEffect, useState } from 'react';
import { formatTime } from '../../core/format';
import type { ModeId, Recipe, Run, Seed } from '../../core/types';
import { RECIPES } from '../../recipes/library';
import { MODES, parseSeedCode, recipeForSeed, rollSeed, seedForDate } from '../../recipes/seed';
import { useAppState, useNow, useStore } from '../hooks';
import { bestMs, finalMs, parMs, wasPb } from '../logic/history';
import { Page } from '../parts/Page';
import { go, href } from '../router';
import { minutes, plural, seedLine, when } from '../words';

const SPIN_MS = 1700;
const RECENT = 6;

export function HomeScreen() {
  const store = useStore();
  const { runs, plans, draw } = useAppState();
  const [mode, setMode] = useState<ModeId>('random-recipe');
  const [spin, setSpin] = useState<{ id: number; titles: string[] } | null>(null);
  const [dailyShown, setDailyShown] = useState(false);
  const [savedTitle, setSavedTitle] = useState<string | null>(null);

  const seed = mode === 'random-recipe' ? (draw?.seed ?? null) : mode === 'daily-seed' && dailyShown ? seedForDate(new Date()) : null;
  const recipe = seed && recipeForSeed(seed);

  useEffect(() => {
    if (!spin) return;
    const id = setTimeout(() => setSpin(null), SPIN_MS);
    return () => clearTimeout(id);
  }, [spin]);

  const reveal = (landed: Recipe) => {
    setSavedTitle(null);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const others = RECIPES.filter((r) => r.id !== landed.id).map((r) => r.title);
    const titles = Array.from({ length: 22 }, () => others[Math.floor(Math.random() * others.length)]!);
    titles[20] = landed.title;
    setSpin({ id: Date.now(), titles });
  };

  const roll = () => {
    if (mode === 'daily-seed') {
      setDailyShown(true);
      reveal(recipeForSeed(seedForDate(new Date()))!);
      return;
    }
    // A reroll that lands on the same dinner would look broken, so keep drawing. It counts once.
    const rerolls = seed ? seed.rerolls + 1 : 0;
    let next: Seed;
    let landed: Recipe | null;
    do {
      next = rollSeed('random-recipe', rerolls);
      landed = recipeForSeed(next);
    } while (!landed || landed.id === recipe?.id);
    store.setDraw({ seed: next });
    reveal(landed);
  };

  const accept = (cookNow: boolean) => {
    if (!seed || !recipe) return;
    const plan = store.addPlan(seed, recipe);
    if (mode === 'random-recipe') store.setDraw(null);
    setDailyShown(false);
    if (cookNow) go({ name: 'plan', id: plan.id });
    else setSavedTitle(recipe.title);
  };

  const chooseMode = (next: ModeId) => {
    setMode(next);
    setSpin(null);
    setSavedTitle(null);
  };

  const unfinished = runs.filter((r) => r.status === 'running');
  const past = runs.filter((r) => r.status !== 'running');
  const landed = !spin && recipe;

  return (
    <Page>
      {unfinished.map((run) => (
        <Unfinished key={run.id} run={run} />
      ))}

      <h1 className="sr-only">Dinner Speedrun</h1>
      <section className="drawer" aria-label="Draw a dinner">
        <div className="modes" role="group" aria-label="Mode">
          {MODES.map((m) => (
            <button key={m.id} type="button" aria-pressed={m.id === mode} onClick={() => chooseMode(m.id)}>
              {m.name}
            </button>
          ))}
        </div>
        <p className="mode-blurb">{MODES.find((m) => m.id === mode)?.blurb}</p>

        {mode === 'set-seed' ? (
          <SetSeed />
        ) : (
          <>
            <Reel spin={spin} title={recipe?.title ?? null} />
            <div aria-live="polite">
              {landed && (
                <p className="draw-facts">
                  <strong>{minutes(parMs(landed))}</strong> par · serves {landed.serves} ·{' '}
                  {plural(landed.ingredients.length, 'ingredient')}
                  <br />
                  <span className="code">{seedLine(seed!)}</span>
                </p>
              )}
              {!landed && <p className="draw-facts">{savedTitle && `${savedTitle} is saved under Up next.`}</p>}
            </div>
            <div className="actions center">
              {landed ? (
                <>
                  <button type="button" className="btn primary big" onClick={() => accept(true)}>
                    Cook this
                  </button>
                  <button type="button" className="btn big" onClick={() => accept(false)}>
                    Save for later
                  </button>
                  {mode === 'random-recipe' && (
                    <button type="button" className="btn big quiet" onClick={roll}>
                      Reroll
                    </button>
                  )}
                </>
              ) : (
                <button type="button" className="btn primary big" onClick={roll} disabled={spin !== null}>
                  {spin ? 'Rolling…' : mode === 'daily-seed' ? 'Reveal today’s dinner' : 'Roll dinner'}
                </button>
              )}
            </div>
          </>
        )}
      </section>

      <SeedCode />

      <div className="columns">
        {plans.length > 0 && (
          <section>
            <h2>Up next</h2>
            <ul className="board">
              {plans.map((plan) => (
                <li key={plan.id}>
                  <a href={href({ name: 'plan', id: plan.id })}>
                    <span className="board-name">{plan.recipe.title}</span>
                    <span className="board-time">{minutes(parMs(plan.recipe))}</span>
                    <span className="board-note code">{seedLine(plan.seed)}</span>
                    <span className="board-note right">
                      {plan.have.length} of {plan.recipe.ingredients.length} in
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}
        <section>
          <h2>Recent runs</h2>
          <RecentRuns runs={past} />
        </section>
      </div>
    </Page>
  );
}

function Reel({ spin, title }: { spin: { id: number; titles: string[] } | null; title: string | null }) {
  return (
    <div className={`reel ${spin ? 'spinning' : ''}`} aria-hidden={spin ? true : undefined}>
      {spin ? (
        <ol key={spin.id}>
          {spin.titles.map((t, i) => (
            <li key={i}>{t}</li>
          ))}
        </ol>
      ) : (
        <p className={title ? 'landed' : ''}>{title ?? 'What’s for dinner?'}</p>
      )}
    </div>
  );
}

function Unfinished({ run }: { run: Run }) {
  const now = useNow(1000);
  const current = run.recipe.splits[run.times.length];
  return (
    <a className="resume" href={href({ name: 'run', id: run.id })}>
      <span>
        <strong>{run.recipe.title} is still on the clock</strong>
        <br />
        {formatTime(now - (run.startedAt ?? now))} · {current?.name}
      </span>
      <span className="btn">Resume</span>
    </a>
  );
}

function SetSeed() {
  const store = useStore();
  const { runs } = useAppState();
  // The quickest way back in: whatever was cooked last.
  const seen = new Set<string>();
  const again = runs
    .filter((r) => r.status === 'finished' && !seen.has(r.recipe.id) && seen.add(r.recipe.id))
    .slice(0, 3)
    .map((r) => r.recipe);
  return (
    <div className="set-seed">
      <a className="btn primary big" href={href({ name: 'recipes' })}>
        Pick a recipe
      </a>
      {again.length > 0 && (
        <ul className="again" aria-label="Run one again">
          {again.map((recipe) => {
            const pb = bestMs(recipe, 'set-seed', runs);
            return (
              <li key={recipe.id}>
                <button type="button" className="btn" onClick={() => go({ name: 'plan', id: store.addSetSeedPlan(recipe).id })}>
                  {recipe.title} {pb !== null && <span className="role-pb">PB {formatTime(pb)}</span>}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function SeedCode() {
  const store = useStore();
  const { recipes } = useAppState();
  const [text, setText] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  return (
    <form
      className="seed-code"
      onSubmit={(e) => {
        e.preventDefault();
        const seed = parseSeedCode(text);
        if (!seed) return setProblem('That isn’t a seed code. They look like RR-C1-7F3K9Q.');
        const recipe = recipeForSeed(seed, recipes);
        if (!recipe) return setProblem('That code is for a recipe that isn’t saved on this Mac.');
        go({ name: 'plan', id: store.addPlan(seed, recipe).id });
      }}
    >
      <label htmlFor="seed">Got a seed code?</label>
      <input
        id="seed"
        value={text}
        placeholder="RR-C1-7F3K9Q"
        autoComplete="off"
        spellCheck={false}
        aria-describedby={problem ? 'seed-problem' : undefined}
        aria-invalid={problem !== null}
        onChange={(e) => {
          setText(e.target.value);
          setProblem(null);
        }}
      />
      <button type="submit" className="btn" disabled={!text.trim()}>
        Use it
      </button>
      {problem && (
        <p id="seed-problem" className="problem error" role="alert">
          {problem}
        </p>
      )}
    </form>
  );
}

function RecentRuns({ runs }: { runs: Run[] }) {
  const [all, setAll] = useState(false);
  if (runs.length === 0) return <p className="empty">No runs yet. The first finish of any dinner is a PB.</p>;
  return (
    <>
      <ul className="board">
        {(all ? runs : runs.slice(0, RECENT)).map((run) => (
          <li key={run.id}>
            <a href={href({ name: 'run', id: run.id })}>
              <span className="board-name">{run.recipe.title}</span>
              {run.status === 'finished' ? (
                <span className={`board-time ${wasPb(run, runs) ? 'role-pb' : ''}`}>
                  {wasPb(run, runs) && <small>PB </small>}
                  {formatTime(finalMs(run))}
                </span>
              ) : (
                <span className="board-time muted">Reset</span>
              )}
              <span className="board-note">
                {when(run.startedAt ?? 0)} · attempt {run.attempt}
              </span>
              <span className="board-note right code">{run.seed.code}</span>
            </a>
          </li>
        ))}
      </ul>
      {!all && runs.length > RECENT && (
        <button type="button" className="btn quiet" onClick={() => setAll(true)}>
          Show all {runs.length} runs
        </button>
      )}
    </>
  );
}
