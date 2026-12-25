import { expect, it } from 'vitest';
import { spaceProblem } from './exportFiles';

it('needs room for the working copy and the download', () => {
  expect(spaceProblem(400e6, { quota: 2e9, usage: 1e9 })).toBeNull();
  expect(spaceProblem(600e6, { quota: 2e9, usage: 1e9 })).toMatch(/needs about 1\.2 GB.*Chrome has 1\.0 GB/);
  expect(spaceProblem(600e6, {})).toBeNull();
});
