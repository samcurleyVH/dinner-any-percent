import { expect, it, vi } from 'vitest';
vi.stubGlobal('OffscreenCanvas', class { getContext() { return {}; } });
const { frameBefore, timing } = await import('./render');

it('packs any dinner into a minute, and never slows a short one down', () => {
  expect(timing(33 * 60_000)).toMatchObject({ totalS: 60, runS: 51 });
  expect(timing(90 * 60_000).totalS).toBe(60);
  expect(timing(20_000)).toEqual({ runS: 20, totalS: 29, speed: 1 });
});

it('never shows a picture from the future', () => {
  const times = [0, 500, 1000, 5000];
  expect([-5, 0, 499, 500, 4999, 9e9].map((ms) => frameBefore(times, ms))).toEqual([0, 0, 0, 500, 1000, 5000]);
  expect(frameBefore([], 10)).toBeNull();
});
