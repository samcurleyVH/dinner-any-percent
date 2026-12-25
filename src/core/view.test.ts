import { describe, expect, it } from 'vitest';
import { buildComparison } from './compare';
import { split, undoSplit } from './run';
import { gate, makeRecipe, makeRun, makeSplit, plain } from './testHelpers';
import type { Run } from './types';
import { deltaRole, viewAt } from './view';

const look = (run: Run, past: Run[], seconds: number, flashIndex: number | null = null) =>
  viewAt({
    run,
    comparison: buildComparison(run.recipe, past),
    runMs: seconds * 1000,
    showName: 'Dinner Any%',
    speed: 30,
    flashIndex,
  });
const states = (run: Run, seconds: number) => look(run, [], seconds).rows.map((r) => r.state);

describe('deltaRole', () => {
  it.each([
    [-5, null, 'aheadGaining'],
    [0, null, 'aheadGaining'],
    [5, null, 'behindLosing'],
    [-5, -5, 'aheadGaining'],
    [-3, -5, 'aheadLosing'],
    [0, -5, 'aheadLosing'],
    [0, 5, 'aheadGaining'],
    [3, 5, 'behindGaining'],
    [5, 5, 'behindLosing'],
    [7, 5, 'behindLosing'],
  ] as const)('%d after %s is %s', (delta, previous, role) => {
    expect(deltaRole(delta, previous)).toBe(role);
  });
});

describe('a first run against PAR', () => {
  const run = makeRun(plain, [50, 115, 190, 235]);

  it('colours deltas, awards no gold and hides the best-segment stats', () => {
    const v = look(run, [], 235);
    expect(v.comparisonLabel).toBe('PAR');
    expect(v.rows.map((r) => r.deltaMs)).toEqual([-10_000, -5000, 10_000, -5000]);
    expect(v.rows.map((r) => r.deltaRole)).toEqual(['aheadGaining', 'aheadLosing', 'behindLosing', 'aheadGaining']);
    expect([v.sumOfBestMs, v.bestPossibleMs, v.possibleTimeSaveMs]).toEqual([null, null, null]);
  });

  it('finishes blue even when slower than PAR', () => {
    expect(look(makeRun(plain, [100, 200, 300, 400]), [], 400).timerRole).toBe('pb');
  });
});

describe('scrubbing', () => {
  const run = makeRun(plain, [50, 115, 190, 235]);

  it('gives the same view going backwards, with later splits upcoming', () => {
    const early = look(run, [], 60);
    look(run, [], 235);
    expect(look(run, [], 60)).toEqual(early);
    expect(early.rows.map((r) => r.state)).toEqual(['done', 'current', 'upcoming', 'upcoming']);
    expect(early.rows.map((r) => r.timeMs)).toEqual([50_000, 120_000, 180_000, 240_000]);
    expect(early.phase).toBe('running');
    expect(early.currentIndex).toBe(1);
  });

  it('counts a split from its exact time', () => {
    expect(look(run, [], 49.999).currentIndex).toBe(0);
    expect(look(run, [], 50).currentIndex).toBe(1);
    expect(look(run, [], 234.999).phase).toBe('running');
    expect(look(run, [], 235).phase).toBe('finished');
  });

  it('is before the start at 0, and stops the clock at the finish', () => {
    const before = look(run, [], 0);
    expect(before).toMatchObject({ phase: 'before', currentIndex: -1, timerMs: 0, timerRole: 'notRunning' });
    expect(before.rows.every((r) => r.state === 'upcoming')).toBe(true);
    expect(look(run, [], 999)).toMatchObject({ phase: 'finished', currentIndex: 4, timerMs: 235_000 });
  });

  it('drops a flash for a split that has not happened', () => {
    expect(look(run, [], 60, 0).flashIndex).toBe(0);
    expect(look(run, [], 60, 2).flashIndex).toBeNull();
  });
});

describe('skipped splits', () => {
  it('measures the next delta from the last real one', () => {
    // PAR deltas: -10, skipped, -5: five seconds lost over b and c together.
    const v = look(makeRun(plain, [50, null, 175, 240]), [], 200);
    expect(v.rows[1]).toMatchObject({ state: 'skipped', timeMs: null, deltaMs: null });
    expect(v.rows[2]).toMatchObject({ deltaMs: -5000, deltaRole: 'aheadLosing' });
    expect(v.previousSegment).toEqual({ deltaMs: 5000, role: 'behindLosing' });
  });

  it('judges gold against both bests combined', () => {
    const past = [makeRun(plain, [50, 100, 150, 200])];
    expect(look(makeRun(plain, [50, null, 149, 250]), past, 150).rows[2]!.deltaRole).toBe('gold');
    expect(look(makeRun(plain, [50, null, 150, 250]), past, 150).rows[2]!.deltaRole).not.toBe('gold');
  });

  it('gives no gold when a skipped split has no best', () => {
    const recipe = makeRecipe([makeSplit('a', 60), makeSplit('raw', 60, { noGold: true }), makeSplit('c', 60)]);
    const v = look(makeRun(recipe, [50, null, 60]), [makeRun(recipe, [50, 100, 150])], 60);
    expect(v.rows[2]!.deltaRole).toBe('aheadGaining');
  });

  it('has no delta where the PB skipped', () => {
    const v = look(makeRun(plain, [50, 90, 140, 190]), [makeRun(plain, [50, null, 150, 200])], 150);
    expect(v.rows.map((r) => r.deltaMs)).toEqual([0, null, -10_000, null]);
  });

  it('shows a live skip at once, but in a replay only when the next split lands', () => {
    expect(states(makeRun(plain, [50, null], 'running'), 60)).toEqual(['done', 'skipped', 'current', 'upcoming']);
    const finished = makeRun(plain, [50, null, 175, 240]);
    expect(states(finished, 60)).toEqual(['done', 'current', 'upcoming', 'upcoming']);
    expect(states(finished, 175)).toEqual(['done', 'skipped', 'done', 'current']);
  });
});

describe('golds', () => {
  const past = [makeRun(plain, [50, 100, 150, 200])];

  it('needs a strictly faster segment, and does not need to be ahead', () => {
    const v = look(makeRun(plain, [80, 129, 179, 230]), past, 200);
    expect(v.rows.map((r) => r.deltaRole)).toEqual(['behindLosing', 'gold', 'behindLosing', 'neutral']);
    expect(look(makeRun(plain, [80, 129, 179, 230]), past, 130).previousSegment).toEqual({ deltaMs: -1000, role: 'gold' });
  });

  it('disappears after an undo and a slower re-split', () => {
    const run = makeRun(plain, [50, 60], 'running');
    expect(look(run, past, 61).rows[1]!.deltaRole).toBe('gold');
    const again = split(undoSplit(run, 0), run.startedAt! + 110_000);
    expect(look(again, past, 111).rows[1]).toMatchObject({ deltaMs: 10_000, deltaRole: 'behindLosing' });
  });

  it('can come from a second attempt after a reset, while still on PAR', () => {
    const v = look(makeRun(plain, [40, 110, 170, 230]), [makeRun(plain, [50])], 230);
    expect(v.comparisonLabel).toBe('PAR');
    expect(v.rows.map((r) => r.deltaRole)).toEqual(['gold', 'aheadLosing', 'aheadGaining', 'aheadGaining']);
  });
});

describe('gates', () => {
  const recipe = makeRecipe([makeSplit('a', 60), gate('g', 60), makeSplit('c', 60)]);
  const run = makeRun(recipe, [60, 150, 200]);

  it('ticks with no delta, live or final', () => {
    expect(look(run, [], 145)).toMatchObject({ liveDeltaMs: null, timerRole: 'behindLosing' });
    const v = look(run, [], 160);
    expect(v.rows[1]).toMatchObject({ state: 'done', timeMs: 150_000, tick: true, deltaMs: null, deltaRole: 'neutral' });
    expect(v.previousSegment).toBeNull();
    expect(look(run, [], 100).rows[1]!.tick).toBe(false);
  });

  it('still sets the baseline for the next colour', () => {
    expect(look(run, [], 200).rows[2]).toMatchObject({ deltaMs: 20_000, deltaRole: 'behindGaining' });
  });
});

describe('live delta', () => {
  const run = makeRun(plain, [50], 'running');

  it('appears once the segment has lost time, and may be negative', () => {
    expect(look(run, [], 110).liveDeltaMs).toBeNull();
    const v = look(run, [], 111);
    expect(v.liveDeltaMs).toBe(-9000);
    expect(v.rows[1]).toMatchObject({ state: 'current', deltaMs: -9000, deltaRole: 'neutral' });
    expect(v.timerRole).toBe('aheadLosing');
  });

  it('is blank exactly on the comparison time', () => {
    const first = makeRun(plain, [], 'running');
    expect(look(first, [], 60).liveDeltaMs).toBeNull();
    expect(look(first, [], 60.001).liveDeltaMs).toBe(1);
  });

  it('appears early when past the best segment and the best line', () => {
    const past = [makeRun(plain, [50, 100, 150, 200]), makeRun(plain, [50, 80])];
    expect(look(run, past, 80).liveDeltaMs).toBeNull();
    expect(look(run, past, 81).liveDeltaMs).toBe(-19_000);
  });
});

describe('finish colour and stats against a PB', () => {
  // Best segments: 40, 50, 50, 50.
  const past = [makeRun(plain, [50, 100, 150, 200]), makeRun(plain, [40, 100])];

  it('is blue only when strictly faster', () => {
    expect(look(makeRun(plain, [50, 100, 150, 199]), past, 199).timerRole).toBe('pb');
    expect(look(makeRun(plain, [50, 100, 150, 200]), past, 200).timerRole).toBe('behindLosing');
  });

  it('tracks Sum of Best, Best Possible Time and Possible Time Save', () => {
    const run = makeRun(plain, [45, 105, 155, 205]);
    expect(look(run, past, 0)).toMatchObject({ sumOfBestMs: 190_000, bestPossibleMs: 190_000, possibleTimeSaveMs: null });
    expect(look(run, past, 10)).toMatchObject({ bestPossibleMs: 190_000, possibleTimeSaveMs: 10_000 });
    expect(look(run, past, 44).bestPossibleMs).toBe(194_000);
    expect(look(run, past, 50)).toMatchObject({ bestPossibleMs: 195_000, possibleTimeSaveMs: 0 });
    expect(look(run, past, 205)).toMatchObject({ sumOfBestMs: 190_000, bestPossibleMs: 205_000 });
  });

  it('still has a Sum of Best with noGold splits, and suggests no saving on them', () => {
    const recipe = makeRecipe([makeSplit('raw', 60, { noGold: true }), gate('g', 60), makeSplit('c', 60)]);
    const v = look(makeRun(recipe, [], 'running'), [makeRun(recipe, [50, 100, 150]), makeRun(recipe, [30, 60])], 10);
    expect(v).toMatchObject({ sumOfBestMs: 150_000, possibleTimeSaveMs: 0 });
  });
});
