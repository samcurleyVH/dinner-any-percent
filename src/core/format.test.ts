import { expect, it } from 'vitest';
import { formatDelta, formatTime } from './format';

it('formats times, cutting instead of rounding', () => {
  expect([0, 42_999, 727_420, 3_599_999, 3_600_000, 3_727_420, null].map((ms) => formatTime(ms))).toEqual([
    '0:00', '0:42', '12:07', '59:59', '1:00:00', '1:02:07', '—',
  ]);
  expect(formatTime(727_490, { tenths: true })).toBe('12:07.4');
});

it('formats deltas with a real minus sign', () => {
  expect([4200, -12_399, 59_999, 60_000, -67_900, 3_727_000, 0, -300, null].map((ms) => formatDelta(ms))).toEqual([
    '+4', '\u221212', '+59', '+1:00', '\u22121:07', '+1:02:07', '0', '\u22120', '—',
  ]);
});

it('shows tenths on deltas only under a minute', () => {
  expect([4200, -12_390, 0, 67_900].map((ms) => formatDelta(ms, { tenths: true }))).toEqual([
    '+4.2', '\u221212.3', '0.0', '+1:07',
  ]);
});
