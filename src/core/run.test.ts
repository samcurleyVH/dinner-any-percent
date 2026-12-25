import { describe, expect, it } from 'vitest';
import { canSkip, canSplit, createRun, elapsedMs, resetRun, skipSplit, split, splitsKey, startRun, undoSplit } from './run';
import { gate, makeRecipe, makeRun, makeSplit, plain, seed, T0 } from './testHelpers';
import type { Recipe, Run } from './types';

const at = (s: number) => T0 + s * 1000;
const started = (recipe: Recipe = plain) =>
  startRun(createRun({ recipe, seed, pastRuns: [], now: T0 - 5000 }), T0);
const times = (run: Run) => run.times.map((t) => t.atMs);

describe('splitsKey', () => {
  const base = makeRecipe([makeSplit('a', 60), gate('g', 30)]);
  const edit = (change: (r: Recipe) => void) => {
    const copy = structuredClone(base);
    change(copy);
    return splitsKey(copy);
  };

  it('ignores targets, gate confirmation and names', () => {
    expect(edit((r) => (r.splits[0]!.target = 99))).toBe(splitsKey(base));
    expect(edit((r) => (r.splits[1]!.gate!.confirmedByCook = false))).toBe(splitsKey(base));
    expect(edit((r) => (r.splits[0]!.name = 'Renamed'))).toBe(splitsKey(base));
  });

  it('changes with id, order, kind and meaning', () => {
    const keys = [
      splitsKey(base),
      edit((r) => (r.splits[0]!.id = 'z')),
      edit((r) => r.splits.reverse()),
      edit((r) => (r.splits[0]!.kind = 'passive')),
      edit((r) => (r.splits[0]!.doneWhen = 'something else')),
      edit((r) => (r.splits[0]!.minSeconds = 600)),
      edit((r) => (r.splits[1]!.gate!.minF = 145)),
      edit((r) => (r.id = 'core/other')),
    ];
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe('createRun', () => {
  it('copies the recipe', () => {
    const recipe = structuredClone(plain);
    const run = createRun({ recipe, seed, pastRuns: [], now: T0 });
    recipe.splits[0]!.name = 'Changed';
    expect(run.recipe.splits[0]!.name).toBe('a');
  });

  it('numbers attempts per splitsKey, counting resets but not unstarted runs', () => {
    const reset = resetRun(started(), at(10));
    const unstarted = createRun({ recipe: plain, seed, pastRuns: [reset], now: T0 });
    const other = started(makeRecipe([makeSplit('x', 10)]));
    expect(unstarted.attempt).toBe(2);
    expect(createRun({ recipe: plain, seed, pastRuns: [reset, unstarted, other], now: T0 }).attempt).toBe(2);
  });
});

describe('running', () => {
  it('will not start with an unconfirmed gate', () => {
    const ready = createRun({ recipe: makeRecipe([gate('g', 30, false), makeSplit('a', 1)]), seed, pastRuns: [], now: T0 });
    expect(startRun(ready, T0)).toBe(ready);
  });

  it('finishes on the last split and then ignores taps', () => {
    let run = started();
    for (const s of [10, 20, 30]) run = split(run, at(s));
    expect(run.status).toBe('running');
    run = split(run, at(40));
    expect(run.status).toBe('finished');
    expect(times(run)).toEqual([10_000, 20_000, 30_000, 40_000]);
    expect(split(run, at(50))).toBe(run);
    expect(resetRun(run, at(50))).toBe(run);
    expect(elapsedMs(run, at(999))).toBe(40_000);
  });

  it('does not change its input', () => {
    const run = Object.freeze(started());
    Object.freeze(run.times);
    split(run, at(1));
    skipSplit(run, at(1));
    expect(run.times).toEqual([]);
  });

  it('undoes and re-splits against the original start', () => {
    let run = split(split(started(), at(10)), at(12));
    run = undoSplit(run, at(13));
    expect(times(run)).toEqual([10_000]);
    expect(times(split(run, at(25)))).toEqual([10_000, 25_000]);
  });

  it('undoes the finish and resumes the clock', () => {
    let run = started();
    for (const s of [10, 20, 30, 40]) run = split(run, at(s));
    run = undoSplit(run, at(45));
    expect(run.status).toBe('running');
    expect(elapsedMs(run, at(50))).toBe(50_000);
    run = split(run, at(55));
    expect(run.status).toBe('finished');
    expect(times(run).at(-1)).toBe(55_000);
  });

  it('undoes a skip, and does nothing with no splits', () => {
    const run = started();
    expect(undoSplit(skipSplit(run, at(1)), at(2)).times).toEqual([]);
    expect(undoSplit(run, at(1))).toBe(run);
  });

  it('never skips a gate or the last split', () => {
    const run = started(makeRecipe([gate('g', 30), makeSplit('a', 1), makeSplit('b', 1)]));
    expect(canSkip(run)).toBe(false);
    expect(skipSplit(run, at(1))).toBe(run);
    const last = skipSplit(split(run, at(1)), at(2));
    expect(times(last)).toEqual([1000, null]);
    expect(skipSplit(last, at(3))).toBe(last);
  });

  it('survives a reload mid-run', () => {
    const before = split(started(), at(10));
    const after = JSON.parse(JSON.stringify(before)) as Run;
    expect(elapsedMs(after, at(500))).toBe(500_000);
    expect(split(after, at(500))).toEqual(split(before, at(500)));
  });

  it('keeps splits in order when the wall clock is corrected backwards', () => {
    const run = split(split(started(), at(10)), at(8));
    expect(times(run)).toEqual([10_000, 10_000]);
  });

  it('keeps times on reset', () => {
    const run = resetRun(split(started(), at(10)), at(11));
    expect(run.status).toBe('reset');
    expect(times(run)).toEqual([10_000]);
    expect(undoSplit(run, at(12))).toBe(run);
  });
});

describe('minSeconds', () => {
  const recipe = makeRecipe([
    makeSplit('a', 10),
    makeSplit('simmer', 60, { minSeconds: 60 }),
    makeSplit('rest', 30, { minSeconds: 30 }),
  ]);

  it('blocks until exactly the minimum, measured from the last split', () => {
    const run = split(started(recipe), at(10));
    expect(canSplit(run, at(69.999))).toEqual({ allowed: false, reason: 'min-seconds', remainingMs: 1 });
    expect(split(run, at(69.999))).toBe(run);
    expect(canSplit(run, at(70))).toEqual({ allowed: true, reason: null, remainingMs: 0 });
  });

  it('carries over a skipped split, so a skip cannot dodge it', () => {
    const run = skipSplit(split(started(recipe), at(10)), at(11));
    expect(canSplit(run, at(50)).remainingMs).toBe(50_000);
    expect(canSplit(run, at(100)).allowed).toBe(true);
  });

  it('reports a run that is not running', () => {
    expect(canSplit(makeRun(plain, [1, 2, 3, 4]), T0).reason).toBe('not-running');
  });
});
