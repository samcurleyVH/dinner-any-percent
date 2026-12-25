import { describe, expect, it } from 'vitest';
import { makeRecipe, makeRun, makeSplit, plain } from '../core/testHelpers';
import { checkVideoEdit } from '../store/check';
import {
  defaultLayout,
  defaultRate,
  describeSpeed,
  fromVideoEdit,
  isSameFootage,
  newEdit,
  pinnableSplits,
  planEdit,
  roughGuess,
  suggestFilename,
  toVideoEdit,
  type Clip,
  type Edit,
} from './edit';

const run = makeRun(plain, [300, 700, 1200, 1800]);
const clip: Clip = { durationMs: 36_000, width: 1920, height: 1080, frameMs: 1000 / 30, sound: 'none' };
const file = { name: 'IMG_1.MOV', size: 123, lastModified: 456 };
/** 1800 s in 30 s of footage: 60x. */
const edit: Edit = { ...newEdit(clip, run), startMs: 2000, finishMs: 32_000, startGuessed: false, finishGuessed: false };

describe('guesses', () => {
  it('always puts the run inside the clip, in order', () => {
    for (const duration of [600, 20_000, 40_000, 600_000, 1_790_000, 1_800_000, 4_000_000]) {
      const { startMs, finishMs } = roughGuess(duration, 1_800_000);
      expect(startMs).toBeGreaterThanOrEqual(0);
      expect(finishMs).toBeGreaterThan(startMs);
      expect(finishMs).toBeLessThanOrEqual(duration);
    }
  });

  it('guesses real time for footage longer than the run', () => {
    const { startMs, finishMs } = roughGuess(2_000_000, 1_800_000);
    expect(finishMs - startMs).toBe(1_800_000);
  });

  it('picks the layout from the shape', () => {
    expect(defaultLayout({ width: 1920, height: 1080 })).toBe('wide');
    expect(defaultLayout({ width: 1080, height: 1920 })).toBe('vertical-full');
  });
});

describe('planEdit', () => {
  it('trims a little either side of the marks by default', () => {
    const plan = planEdit(edit, run, clip);
    expect(plan).toMatchObject({ trimStartMs: 1000, trimEndMs: 34_000, playbackRate: 1, problems: [], warnings: [], sound: false });
  });

  it('never trims outside the clip', () => {
    const plan = planEdit({ ...edit, startMs: 400, finishMs: 30_400, leadInMs: 9000, tailMs: 99_000 }, run, clip);
    expect(plan.trimStartMs).toBe(0);
    expect(plan.trimEndMs).toBe(36_000);
    expect(plan.leadInMs).toBe(400);
  });

  it('speeds up normal-speed footage, leaves a timelapse alone, and scales the trims', () => {
    const long: Clip = { ...clip, durationMs: 2_000_000, sound: 'ok' };
    const plan = planEdit({ ...edit, startMs: 60_000, finishMs: 1_860_000 }, run, long);
    expect(plan.playbackRate).toBe(30);
    expect(plan.trimStartMs).toBe(30_000);
    expect(plan.trimEndMs).toBe(1_920_000);
    expect(plan.sound).toBe(false);
    expect(defaultRate(60, 1_800_000)).toBe(1);
  });

  it('keeps sound only at 1x, and only when wanted', () => {
    const loud: Clip = { ...clip, sound: 'ok' };
    expect(planEdit(edit, run, loud).sound).toBe(true);
    expect(planEdit({ ...edit, playbackRate: 2 }, run, loud).sound).toBe(false);
    expect(planEdit({ ...edit, keepSound: false }, run, loud).sound).toBe(false);
    expect(planEdit(edit, run, { ...clip, sound: 'unreadable' }).sound).toBe(false);
  });

  it('uses the results card on vertical layouts only', () => {
    expect(planEdit(edit, run, clip).finalCard).toBe(false);
    expect(planEdit({ ...edit, layout: 'vertical-boxed' }, run, clip).finalCard).toBe(true);
    expect(planEdit({ ...edit, layout: 'vertical-full', finalCard: false }, run, clip).finalCard).toBe(false);
  });
});

describe('problems and warnings', () => {
  const planFor = (change: Partial<Edit>, c = clip) => planEdit({ ...edit, ...change }, run, c);

  it('explains marks in the wrong order', () => {
    expect(planFor({ startMs: 32_000, finishMs: 2000 }).problems[0]).toMatch(/finish has to come after/);
    expect(planFor({ startMs: 2000, finishMs: 2000 }).problems).toHaveLength(1);
  });

  it('names a pin that is out of place', () => {
    expect(planFor({ pins: [{ index: 1, videoMs: 1000 }] }).problems[0]).toMatch(/“b” is pinned at or before the start/);
    expect(planFor({ pins: [{ index: 1, videoMs: 33_000 }] }).problems[0]).toMatch(/“b” is pinned after the finish/);
    const crossed = planFor({ pins: [{ index: 0, videoMs: 20_000 }, { index: 1, videoMs: 10_000 }] });
    expect(crossed.problems[0]).toMatch(/“b” is pinned at or before “a”/);
  });

  it('warns about speeds that make no sense', () => {
    const long = { ...clip, durationMs: 4_000_000 };
    expect(planFor({ finishMs: 3_000_000 }, long).warnings[0]).toMatch(/slower than real life/);
    expect(planFor({ finishMs: 3000 }).warnings[0]).toMatch(/too close together/);
    expect(planFor({ finishMs: 1_300_000 }, long).warnings[0]).toMatch(/odd speed/);
    expect(planFor({ finishMs: 47_000 }, long).warnings[0]).toMatch(/40x isn’t a usual/);
    expect(planFor({ pins: [{ index: 2, videoMs: 3000 }] }).warnings[0]).toMatch(/pin is in the wrong place/);
  });

  it('describes the speed', () => {
    expect(describeSpeed(59.98)).toBe('about 60x, a usual timelapse speed');
    expect(describeSpeed(1.001)).toBe('normal speed');
    expect(describeSpeed(43.2)).toBe('about 43x');
  });
});

describe('saving', () => {
  const restore = (e: Edit, r = run) => {
    const saved = toVideoEdit(e, run, clip, file, 99);
    expect(checkVideoEdit(JSON.parse(JSON.stringify(saved)), 'edit')).toBeNull();
    return fromVideoEdit(saved, r, clip);
  };

  it('brings everything back', () => {
    const full: Edit = {
      ...edit,
      pins: [{ index: 1, videoMs: 14_000 }],
      layout: 'vertical-boxed',
      leadInMs: 500,
      tailMs: 1500,
      playbackRate: 2,
      finalCard: false,
      keepSound: false,
      finishGuessed: true,
    };
    expect(restore(full)).toEqual(full);
    expect(restore(edit)).toEqual(edit);
  });

  it('saves marks that are still wrong', () => {
    const wrong = { ...edit, startMs: 32_000, finishMs: 2000 };
    expect(restore(wrong)).toEqual(wrong);
  });

  it('guesses the finish again when the final time changed', () => {
    const again = restore(edit, { ...run, times: [...run.times.slice(0, -1), { splitId: 'd', atMs: 1_900_000 }] });
    expect(again).toMatchObject({ startMs: 2000, startGuessed: false, finishGuessed: true });
  });

  it('recognises the same file after a copy', () => {
    const saved = toVideoEdit(edit, run, clip, file, 99);
    expect(isSameFootage(saved, file)).toBe(true);
    expect(isSameFootage(saved, { ...file, lastModified: 1 })).toBe(true);
    expect(isSameFootage(saved, { ...file, size: 1 })).toBe(false);
    expect(isSameFootage(null, file)).toBe(false);
  });
});

it('offers only splits with their own time for pinning', () => {
  expect(pinnableSplits(makeRun(plain, [10, null, 30, 40]))).toEqual([0, 2]);
});

it('suggests a file name that Finder accepts', () => {
  expect(suggestFilename(run)).toBe('Test Dinner 30m00s.mp4');
  const odd = makeRecipe([makeSplit('a', 60)]);
  odd.title = '../Mac: "cheese"/peas';
  expect(suggestFilename(makeRun(odd, [3725.9]))).toBe('Mac cheese peas 1h02m05s.mp4');
});
