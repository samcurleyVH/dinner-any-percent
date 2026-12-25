import { describe, expect, it } from 'vitest';
import { chooseFlashes, lookEveryMs, sharesOf, type Look } from './flashes';

/** A 40 s clip at 30 fps of a 1800 s run at 60x, so each colour lasts three frames. */
const STEP = 1000 / 30;
const looks = (paint: (i: number) => Partial<Look> = () => ({})): Look[] =>
  Array.from({ length: 1200 }, (_, i) => ({ videoMs: i * STEP, start: 0.01, finish: 0, ...paint(i) }));
const during = (i: number, from: number, frames = 3) => i >= from && i < from + frames;

describe('chooseFlashes', () => {
  it('finds the first frame of each colour', () => {
    const found = chooseFlashes(
      looks((i) => ({ ...(during(i, 60) && { start: 0.05 }), ...(during(i, 960) && { finish: 0.04 }) })),
      1_800_000,
      STEP,
    );
    expect(found).toEqual({ startMs: 60 * STEP, finishMs: 960 * STEP });
  });

  it('ignores green food that stays in shot', () => {
    const found = chooseFlashes(
      looks((i) => ({ ...(during(i, 300, 200) && { start: 0.06 }), ...(during(i, 60) && { start: 0.05 }), ...(during(i, 960) && { finish: 0.04 }) })),
      1_800_000,
      STEP,
    );
    expect(found?.startMs).toBeCloseTo(60 * STEP);
  });

  it('takes the later finish when the first one was undone', () => {
    const found = chooseFlashes(
      looks((i) => ({ ...(during(i, 60) && { start: 0.05 }), ...((during(i, 900) || during(i, 960)) && { finish: 0.04 }) })),
      1_800_000,
      STEP,
    );
    expect(found?.finishMs).toBeCloseTo(960 * STEP);
  });

  it('gives up when a colour is missing', () => {
    expect(chooseFlashes(looks(), 1_800_000, STEP)).toBeNull();
    expect(chooseFlashes(looks((i) => (during(i, 60) ? { start: 0.05 } : {})), 1_800_000, STEP)).toBeNull();
    expect(chooseFlashes([], 1_800_000, STEP)).toBeNull();
  });
});

it('looks often enough to catch six seconds of real time', () => {
  expect(lookEveryMs(2_400_000, 1_800_000, STEP)).toBe(1000);
  expect(lookEveryMs(30_000, 1_800_000, STEP)).toBe(STEP);
});

it('measures how much of a picture has each colour', () => {
  const pixels = new Uint8ClampedArray([47, 213, 102, 255, 255, 92, 184, 255, 128, 128, 128, 255, 200, 60, 40, 255]);
  expect(sharesOf(pixels, 140, 326)).toEqual({ start: 0.25, finish: 0.25 });
});
