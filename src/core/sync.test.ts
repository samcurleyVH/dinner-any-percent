import { describe, expect, it } from 'vitest';
import { buildTimeline, runMsAt, speedAt, validateSync, videoMsAt } from './sync';
import { makeRun, plain } from './testHelpers';
import type { SyncMap } from './types';

const sync = (...pairs: [number, number][]): SyncMap => ({
  anchors: pairs.map(([videoMs, runMs]) => ({ videoMs, runMs })),
});

// 30x for the first 4 s of footage, then 60x.
const middle = sync([1000, 0], [5000, 120_000], [7000, 240_000]);

describe('mapping', () => {
  it('is piecewise linear, exact on anchors and clamped outside', () => {
    const cases = [[0, 0], [1000, 0], [3000, 60_000], [5000, 120_000], [6000, 180_000], [7000, 240_000], [9000, 240_000]];
    for (const [video, run] of cases) expect(runMsAt(middle, video!)).toBe(run);
  });

  it('inverts', () => {
    for (const run of [0, 1, 60_000, 120_000, 200_001, 240_000]) {
      expect(runMsAt(middle, videoMsAt(middle, run))).toBeCloseTo(run, 6);
    }
    expect(videoMsAt(middle, 999_999)).toBe(7000);
  });

  it('changes speed on the middle anchor', () => {
    expect([0, 4999, 5000, 8000].map((v) => speedAt(middle, v))).toEqual([30, 30, 60, 60]);
    expect(speedAt(middle, 0, 2)).toBe(60);
  });
});

describe('validateSync', () => {
  it('accepts a good map and rejects bad ones', () => {
    expect(validateSync(middle, 240_000)).toEqual([]);
    expect(validateSync(sync([0, 0]))).toHaveLength(1);
    expect(validateSync(sync([0, 0], [0, 5]))).toHaveLength(1);
    expect(validateSync(sync([0, 0], [5, 0]))).toHaveLength(1);
    expect(validateSync(sync([0, 0], [9, 9], [5, 5]))).toHaveLength(2);
    expect(validateSync(sync([0, 0], [NaN, 5]))).toHaveLength(1);
    expect(validateSync(sync([0, 10], [5, 20]))).toHaveLength(1);
    expect(validateSync(middle, 250_000)).toHaveLength(1);
  });
});

describe('buildTimeline', () => {
  const run = makeRun(plain, [60, 75, 180, 240]);
  const base = { sync: middle, run, videoDurationMs: 9000 };

  it('holds the finish, then plays the rest', () => {
    const t = buildTimeline(base);
    expect(t.durationMs).toBe(12_000);
    expect(t.frameAt(6999)).toMatchObject({ videoMs: 6999, frozen: false });
    expect(t.frameAt(7000)).toEqual({ videoMs: 7000, runMs: 240_000, flashIndex: 3, frozen: true });
    expect(t.frameAt(9999)).toEqual({ videoMs: 7000, runMs: 240_000, flashIndex: null, frozen: true });
    expect(t.frameAt(10_000)).toMatchObject({ videoMs: 7000, frozen: false });
    expect(t.frameAt(99_999)).toMatchObject({ videoMs: 9000, runMs: 240_000 });
  });

  it('stays frozen to the end when trimmed at the finish, and does not hold when trimmed before it', () => {
    const atFinish = buildTimeline({ ...base, trimEndMs: 7000 });
    expect(atFinish.durationMs).toBe(10_000);
    expect(atFinish.frameAt(10_000)).toMatchObject({ videoMs: 7000, frozen: true });
    expect(buildTimeline({ ...base, trimEndMs: 6000 }).durationMs).toBe(6000);
  });

  it('flashes for exactly the window, and the newest split wins', () => {
    // a lands at 3000 out, b at 3500.
    const flash = (outMs: number) => buildTimeline(base).frameAt(outMs).flashIndex;
    expect([2999, 3000, 3499, 3500, 4499, 4500].map(flash)).toEqual([null, 0, 0, 1, 1, null]);
  });

  it('measures the flash and hold in output time when sped up', () => {
    const t = buildTimeline({ ...base, playbackRate: 2, trimStartMs: 1000 });
    expect(t.durationMs).toBe(4000 + 3000);
    expect(t.frameAt(1000)).toMatchObject({ videoMs: 3000, runMs: 60_000, flashIndex: 0 });
    expect([2249, 2250].map((o) => t.frameAt(o).flashIndex)).toEqual([1, null]);
    expect(t.frameAt(3000)).toMatchObject({ videoMs: 7000, frozen: true });
  });

  it('does not flash a split from before the trim point', () => {
    expect(buildTimeline({ ...base, trimStartMs: 3600 }).frameAt(0).flashIndex).toBeNull();
  });

  it('shows a split on its own frame despite float error', () => {
    const odd = makeRun(plain, [1.001, 77.777, 133.331, 240]);
    const t = buildTimeline({ sync: sync([13, 0], [7919, 240_000]), run: odd, videoDurationMs: 9000 });
    odd.times.forEach(({ atMs }, i) => {
      const out = 13 + (atMs! * (7919 - 13)) / 240_000;
      expect(t.frameAt(out)).toMatchObject({ runMs: atMs, flashIndex: i });
    });
  });

  it('gives an unfinished run no hold, and rejects unusable input', () => {
    expect(buildTimeline({ ...base, run: makeRun(plain, [60]) }).durationMs).toBe(9000);
    expect(() => buildTimeline({ ...base, playbackRate: 0 })).toThrow();
    expect(() => buildTimeline({ ...base, trimStartMs: 9000 })).toThrow();
    expect(() => buildTimeline({ ...base, sync: sync([0, 0], [1, 1]) })).toThrow();
  });
});
