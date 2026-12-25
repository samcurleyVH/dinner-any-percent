import { describe, expect, it } from 'vitest';
import { gate, makeRecipe, makeRun, makeSplit, plain, T0 } from '../../core/testHelpers';
import type { Recipe, Run } from '../../core/types';
import { viewAt } from '../../core/view';
import { getRecipe } from '../../recipes/library';
import { draftFromTemplate } from '../../recipes/templates';
import { validateRecipe } from '../../recipes/validate';
import { formatDuration, parseDuration } from './duration';
import {
  addGate, canMerge, canMove, canRemoveGate, copyRecipe, mergeWithNext, moveSplit, removeGate, setGateTemperature, splitInTwo,
} from './editRecipe';
import { comparisonFor, wasPb } from './history';
import { laneStates } from './lanes';
import { resultRows, withTargetsFrom } from './results';

const marsala = () => copyRecipe(getRecipe('core/chicken-marsala')!, T0);
const errors = (r: Recipe) => validateRecipe(r).filter((p) => p.level === 'error').map((p) => p.message);
const ids = (r: Recipe) => r.splits.map((s) => s.id);

describe('durations', () => {
  it.each([['4:30', 270], ['4', 240], ['0:45', 45], ['4:5', 245], ['75', 4500], ['1:05:00', 3900], [' 2:00 ', 120]])(
    'reads "%s"', (text, seconds) => expect(parseDuration(text)).toBe(seconds));
  it.each(['', 'abc', '4:75', '-1', ':30', '1:2:3:4', '4.5'])('rejects "%s"', (text) => expect(parseDuration(text)).toBeNull());
  it('round-trips', () => {
    for (const s of [0, 5, 60, 659, 3900]) expect(parseDuration(formatDuration(s))).toBe(s);
  });
});

describe('lanes', () => {
  const recipe: Recipe = { ...plain, lanes: [{ id: 'l', name: 'Pasta', startsAfter: 'a', neededBy: 'c', duration: 100 }] };
  const at = (seconds: (number | null)[], now: number) => laneStates(makeRun(recipe, seconds, 'running'), now * 1000)[0]!;

  it('waits, counts down, comes due, then ends with the split that needs it', () => {
    expect(at([], 30)).toMatchObject({ status: 'waiting' });
    expect(at([50], 60)).toMatchObject({ status: 'running', remainingMs: 90_000 });
    expect(at([50], 150)).toMatchObject({ status: 'due', remainingMs: 0 });
    expect(at([50, 100], 162)).toMatchObject({ status: 'due', remainingMs: -12_000 });
    expect(at([50, 100, 163], 164)).toMatchObject({ status: 'done' });
  });

  it('counts from the split before when its start was skipped', () => {
    const later = { ...recipe, lanes: [{ ...recipe.lanes[0]!, startsAfter: 'b' }] };
    expect(laneStates(makeRun(later, [50, null], 'running'), 60_000)[0]).toMatchObject({ status: 'running', remainingMs: 90_000 });
  });
});

describe('history', () => {
  it('compares only with earlier runs in the same mode', () => {
    const daily = makeRun(plain, [1, 2, 3, 4]);
    daily.seed = { ...daily.seed, mode: 'daily-seed' };
    const first = makeRun(plain, [50, 100, 150, 200]);
    const second = makeRun(plain, [50, 100, 150, 210]);
    const all = [second, first, daily];
    expect(comparisonFor(first, all).label).toBe('PAR');
    expect(comparisonFor(second, all).splitMs.at(-1)).toBe(200_000);
    expect([wasPb(first, all), wasPb(second, all), wasPb(daily, all)]).toEqual([true, false, true]);
  });
});

describe('results', () => {
  const rowsOf = (run: Run, all: Run[]) => {
    const comparison = comparisonFor(run, all);
    const view = viewAt({ run, comparison, runMs: run.times.at(-1)!.atMs!, showName: '', speed: null, flashIndex: null });
    return resultRows(run, comparison, view.rows);
  };

  it('shows segments against the comparison, golds, and nothing to race at a gate', () => {
    const recipe = makeRecipe([makeSplit('a', 60), gate('t', 30), makeSplit('p', 60)]);
    const first = makeRun(recipe, [60, 90, 150]);
    const second = makeRun(recipe, [50, 100, 165]);
    const rows = rowsOf(second, [first]);
    expect(rows.map((r) => r.segmentMs)).toEqual([50_000, 50_000, 65_000]);
    expect(rows.map((r) => r.segmentDeltaMs)).toEqual([-10_000, null, 5000]);
    expect(rows.map((r) => r.gold)).toEqual([true, false, false]);
  });

  it('measures a segment after a skip over the whole stretch', () => {
    const rows = rowsOf(makeRun(plain, [60, null, 170, 240]), []);
    expect(rows[1]).toMatchObject({ state: 'skipped', segmentMs: null });
    expect(rows[2]).toMatchObject({ segmentMs: 110_000, segmentDeltaMs: -10_000, covers: 1 });
  });

  it('turns times into targets, but not across a skip', () => {
    const next = withTargetsFrom(plain, makeRun(plain, [41.6, null, 170, 200]));
    expect(next.splits.map((s) => s.target)).toEqual([42, 60, 60, 30]);
  });
});

describe('editing', () => {
  it('copies a frozen bundled recipe without touching it', () => {
    const copy = marsala();
    expect(copy).toMatchObject({ title: 'My Chicken Marsala', source: { kind: 'custom' } });
    expect(copy.id).toMatch(/^custom\/chicken-marsala-/);
    expect(errors(copy)).toEqual([]);
  });

  it('never moves a gate, passes one, or moves the last split', () => {
    const r = marsala(); // gate is 7, Plated is 8
    expect(canMove(r, 7, -1) || canMove(r, 7, 1) || canMove(r, 6, 1) || canMove(r, 8, -1) || canMove(r, 0, -1)).toBe(false);
    expect(moveSplit(r, 7, -1)).toBe(r);
    const moved = moveSplit(r, 1, -1);
    expect(ids(moved).slice(0, 2)).toEqual(['veg', 'water']);
    expect(moved.method[0]).toBe(r.method[1]);
  });

  it('merges times, safety flags, method and lanes, but never a gate', () => {
    const r = marsala();
    expect(canMerge(r, 6) || canMerge(r, 7)).toBe(false);
    const merged = mergeWithNext(r, 2); // flour (no gold) + sear
    expect(merged.splits[2]).toMatchObject({ id: 'sear', name: 'Chicken Seared', target: 840, noGold: true });
    expect(merged.method).toHaveLength(merged.splits.length);
    const lanes = mergeWithNext(r, 0).lanes; // water + veg: the boil now starts after veg
    expect(lanes[0]).toMatchObject({ startsAfter: 'veg', neededBy: 'sear' });
    expect(errors(merged)).toEqual([]);
  });

  it('splits in two, keeps the total and asks for the missing words', () => {
    const r = marsala();
    const two = splitInTwo(r, 3);
    expect(two.splits[3]!.target + two.splits[4]!.target).toBe(540);
    expect(new Set(ids(two)).size).toBe(two.splits.length);
    expect(errors(two).join()).toMatch(/needs a name/);
    expect(splitInTwo(r, 7)).toBe(r);
  });

  it('rewrites the temperature wherever the gate names it', () => {
    const next = setGateTemperature(draftFromTemplate('pan-sauce', 'Chops'), 6, { minF: 145, minC: 63 });
    expect(next.splits[6]).toMatchObject({ name: 'Meat 145F', doneWhen: 'Thermometer in the thickest piece reads 145F / 63C' });
  });

  it('removes a gate only from a recipe with no meat, fish or egg', () => {
    const r = marsala();
    expect(removeGate(r, 7)).toBe(r);
    const unmarked = { ...r, ingredients: r.ingredients.map(({ safety: _s, ...i }) => i) };
    expect(canRemoveGate(unmarked, 7)).toBe(false); // still says "chicken"
    const veg = { ...r, title: 'My Mushroom Marsala', ingredients: [{ item: 'Mushrooms', qty: '1' }] };
    expect(ids(removeGate(veg, 7))).not.toContain('temp');
    const added = addGate(copyRecipe(getRecipe('core/mushroom-risotto')!, T0));
    expect(added.splits.at(-2)!.kind).toBe('gate');
    expect(added.splits.at(-1)!.name).toBe('Plated');
  });
});
