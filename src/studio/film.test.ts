import { describe, expect, it } from 'vitest';
import { buildComparison } from '../core/compare';
import { makeRun, plain } from '../core/testHelpers';
import { LAYOUTS } from '../overlay/layouts';
import { buildFilm, placeFootage, tidySpeed, type FilmSettings } from './film';

const run = makeRun(plain, [300, 700, 1200, 1800]);
const comparison = buildComparison(run.recipe, []);
const settings: FilmSettings = {
  layout: 'vertical-full',
  sync: { anchors: [{ videoMs: 2000, runMs: 0 }, { videoMs: 32_000, runMs: 1_800_000 }] },
  trimStartMs: 1000,
  trimEndMs: 34_000,
  playbackRate: 1,
  finalCard: true,
};
const film = (change: Partial<FilmSettings> = {}) =>
  buildFilm({ run, comparison, showName: 'Show', footageDurationMs: 36_000, settings: { ...settings, ...change } });

describe('buildFilm', () => {
  it('counts frames, with the finish held for three seconds', () => {
    // 33 s of footage and 3 s of hold.
    expect(film().frameCount).toBe(36 * 30);
    expect(film({ playbackRate: 2 }).frameCount).toBe(Math.round(19.5 * 30));
  });

  it('shows the start, a split and the finish on the right frames', () => {
    const f = film();
    expect(f.frameAt(30).view).toMatchObject({ phase: 'before', timerMs: 0 });
    expect(f.frameAt(31).view.phase).toBe('running');
    // The first split lands 300 s in: 5 s of footage after the start.
    expect(f.frameAt(179).view.currentIndex).toBe(0);
    expect(f.frameAt(180).view).toMatchObject({ currentIndex: 1, flashIndex: 0 });
    expect(f.finishFrame).toBe(31 * 30);
    expect(f.frameAt(f.finishFrame! - 1).view.phase).toBe('running');
    expect(f.frameAt(f.finishFrame!).view).toMatchObject({ phase: 'finished', timerMs: 1_800_000 });
  });

  it('never goes backwards in the footage', () => {
    const f = film({ playbackRate: 1.5 });
    let last = -1;
    for (let n = 0; n < f.frameCount; n += 1) {
      const { videoMs } = f.frameAt(n);
      expect(videoMs).toBeGreaterThanOrEqual(last);
      last = videoMs;
    }
    expect(last).toBeLessThanOrEqual(34_000);
  });

  it('puts the card at the end, after the finish has been seen, and never in wide', () => {
    const f = film();
    expect(f.frameAt(f.finishFrame!).finalCard).toBe(false);
    expect(f.frameAt(f.frameCount - 1).finalCard).toBe(true);
    expect(f.frameAt(f.frameCount - 121).finalCard).toBe(false);
    expect(film({ layout: 'wide' }).frameAt(1079).finalCard).toBe(false);
  });

  it('leaves a gap in the sound where the picture is held', () => {
    const f = film();
    expect(f.stretches).toEqual([
      { outMs: 0, fromMs: 1000, toMs: 32_000 },
      { outMs: 34_000, fromMs: 32_000, toMs: 34_000 },
    ]);
    for (const s of f.stretches) expect(f.frameAt((s.outMs * 30) / 1000 + 15).videoMs).toBeCloseTo(s.fromMs + 500);
  });

  it('copes with a clip that stops at the finish, or before it', () => {
    const atFinish = film({ trimEndMs: 32_000 });
    expect(atFinish.stretches).toHaveLength(1);
    expect(atFinish.frameAt(atFinish.frameCount - 1)).toMatchObject({ videoMs: 32_000, finalCard: true });
    const early = film({ trimEndMs: 20_000 });
    expect(early.finishFrame).toBeNull();
    expect(early.frameAt(early.frameCount - 1).finalCard).toBe(false);
  });

  it('refuses an empty trim in plain words', () => {
    expect(() => film({ trimStartMs: 5000, trimEndMs: 5000 })).toThrow('The trimmed video is empty.');
  });
});

describe('placeFootage', () => {
  it('fills the vertical frame by cropping the sides', () => {
    const { from, to } = placeFootage(LAYOUTS['vertical-full'], 1920, 1080);
    expect(to).toEqual({ x: 0, y: 0, w: 1080, h: 1920 });
    expect(from.h).toBeCloseTo(1080);
    expect(from.w).toBeCloseTo(607.5);
    expect(from.x).toBeCloseTo((1920 - 607.5) / 2);
  });

  it('keeps the whole picture in the wide frame, centred', () => {
    const { from, to } = placeFootage(LAYOUTS.wide, 1080, 1920);
    expect(from).toEqual({ x: 0, y: 0, w: 1080, h: 1920 });
    expect(to.h).toBeCloseTo(810);
    expect(to.x + to.w / 2).toBeCloseTo(480 + 720);
  });
});

it('rounds speeds for the overlay', () => {
  expect([59.98, 9.97, 1.0004, 4.26].map(tidySpeed)).toEqual([60, 10, 1, 4.3]);
});
