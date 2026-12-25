import { describe, expect, it } from 'vitest';
import { bestPathMs, buildComparison, runsBefore } from './compare';
import { gate, makeRecipe, makeRun, makeSplit, plain } from './testHelpers';

describe('buildComparison', () => {
  it('uses cumulative targets as PAR with no history', () => {
    expect(buildComparison(plain, [])).toEqual({
      label: 'PAR',
      splitMs: [60_000, 120_000, 180_000, 240_000],
      bestSegmentMs: [null, null, null, null],
      finishedRuns: 0,
    });
  });

  it('stays on PAR after only a reset run, but keeps its segments', () => {
    const c = buildComparison(plain, [makeRun(plain, [50, 105])]);
    expect(c.label).toBe('PAR');
    expect(c.bestSegmentMs).toEqual([50_000, 55_000, null, null]);
  });

  it('takes the fastest finish as PB and bests from every run', () => {
    const c = buildComparison(plain, [
      makeRun(plain, [50, 100, 150, 220]),
      makeRun(plain, [60, 100, 160, 210]),
      makeRun(plain, [30]),
    ]);
    expect(c).toEqual({
      label: 'PB',
      splitMs: [60_000, 100_000, 160_000, 210_000],
      bestSegmentMs: [30_000, 40_000, 50_000, 50_000],
      finishedRuns: 2,
    });
  });

  it('does not take a joined segment after a skip as a best', () => {
    const c = buildComparison(plain, [makeRun(plain, [50, null, 130, 200])]);
    expect(c.splitMs).toEqual([50_000, null, 130_000, 200_000]);
    expect(c.bestSegmentMs).toEqual([50_000, null, null, 70_000]);
  });

  it('gives noGold splits and gates no best', () => {
    const recipe = makeRecipe([makeSplit('raw', 10, { noGold: true }), { ...gate('g', 10), noGold: false }, makeSplit('b', 10)]);
    expect(buildComparison(recipe, [makeRun(recipe, [10, 20, 30])]).bestSegmentMs).toEqual([null, null, 10_000]);
  });

  it('ignores other recipes and runs in progress', () => {
    const other = makeRecipe(['a', 'b', 'c', 'e'].map((id) => makeSplit(id, 60)));
    const c = buildComparison(plain, [makeRun(other, [1, 2, 3, 4]), makeRun(plain, [1, 2], 'running')]);
    expect(c).toEqual(buildComparison(plain, []));
  });
});

describe('runsBefore', () => {
  it('leaves out the run itself and later ones', () => {
    const runs = [1, 2, 3].map(() => makeRun(plain, [1, 2, 3, 4]));
    expect(runsBefore(runs[1]!, runs)).toEqual([runs[0]]);
  });
});

describe('bestPathMs', () => {
  it('uses the PB for splits without a best, including across a skip', () => {
    const recipe = makeRecipe([makeSplit('a', 9), makeSplit('raw', 9, { noGold: true }), makeSplit('c', 9), makeSplit('d', 9)]);
    const c = buildComparison(recipe, [makeRun(recipe, [10, 30, null, 70]), makeRun(recipe, [8, 40])]);
    // 8 (gold) + 20 (PB's raw segment) + 40 (PB's joined c + d)
    expect(bestPathMs(c, 0, 4)).toBe(68_000);
    expect(bestPathMs(c, 3, 4)).toBeNull();
  });
});
