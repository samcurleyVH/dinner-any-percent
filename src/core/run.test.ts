import { describe, expect, it } from 'vitest';
import { RECIPES, recipeForSeed, rollSeed } from './recipes/library';
import { clock, createRun, elapsedMs, finalMs, signed, split, undo, viewAt } from './run';
import type { Run } from './types';

const recipe = RECIPES[0]!;
const n = recipe.steps.length;
const go = (every: number, at = 1000, all: Run[] = [], count = n): Run => {
  let run: Run = { ...createRun(recipe, 'RR-TEST22', true, all, at), startedAt: at };
  for (let i = 1; i <= count; i++) run = split(run, at + i * every);
  return run;
};

describe('recipes', () => {
  it('are all cookable and have no safety gates left', () => {
    expect(RECIPES).toHaveLength(24);
    expect(new Set(RECIPES.map((r) => r.id)).size).toBe(24);
    for (const r of RECIPES) {
      expect(r.ingredients.length).toBeGreaterThan(4);
      expect(r.steps.length).toBeGreaterThan(4);
      expect(new Set(r.steps.map((s) => s.id)).size).toBe(r.steps.length);
      for (const s of r.steps) {
        expect(s.how.length).toBeGreaterThan(10);
        expect(`${s.name} ${s.doneWhen} ${s.how}`).not.toMatch(/thermometer|wash your hands|not yet|undefined/i);
      }
    }
  });
  it('come back from the same seed, and every dinner can be rolled', () => {
    const seed = rollSeed();
    expect(recipeForSeed(seed)).toBe(recipeForSeed(seed));
    const seen = new Set(Array.from({ length: 3000 }, () => recipeForSeed(rollSeed()).id));
    expect(seen.size).toBe(24);
  });
});

describe('a run', () => {
  it('finishes on the last split and stops the clock', () => {
    const run = go(60_000);
    expect(finalMs(run)).toBe(n * 60_000);
    expect(elapsedMs(run, 9e9)).toBe(n * 60_000);
    expect(split(run, 9e9)).toBe(run);
  });
  it('ignores a double tap and undoes a split without stopping the clock', () => {
    const run = go(60_000, 1000, [], 2);
    expect(split(run, 1000 + 120_100)).toBe(run);
    expect(undo(run).splits).toEqual([60_000]);
    expect(elapsedMs(undo(go(60_000)), 1000 + 9_000_000)).toBe(9_000_000);
  });
  it('races the targets first, then the PB', () => {
    const first = go(60_000);
    const v = viewAt(first, [first], 9e9);
    expect(v).toMatchObject({ finished: true, newPb: true, pbMs: null, sumOfBest: null, tone: 'pb' });
    const second = go(50_000, 9_000_000, [first]);
    expect(second.attempt).toBe(2);
    const w = viewAt(second, [first, second], 9e9);
    expect(w).toMatchObject({ newPb: true, pbMs: n * 60_000, lastDelta: -n * 10_000, segmentDelta: -10_000 });
    expect(w.rows.every((r) => r.tone === 'gold')).toBe(true);
    // The first run must not be compared with a run that came after it.
    expect(viewAt(first, [first, second], 9e9).pbMs).toBeNull();
    const slow = go(70_000, 19_000_000, [first, second]);
    expect(viewAt(slow, [first, second, slow], 9e9)).toMatchObject({ newPb: false, tone: 'behind' });
  });
  it('shows only what had happened by that moment', () => {
    const run = go(60_000);
    const v = viewAt(run, [run], 150_000);
    expect(v).toMatchObject({ current: 2, ms: 150_000, finished: false, sinceSplit: 30_000 });
    expect(v.rows[2]!.ms).not.toBe(run.splits[2]);
  });
});

it('formats times', () => {
  expect([clock(0), clock(59_999, true), clock(3_727_000), signed(31_400), signed(-8_900), signed(67_000)]).toEqual(['0:00', '0:59.9', '1:02:07', '+31', '-8', '+1:07']);
});
