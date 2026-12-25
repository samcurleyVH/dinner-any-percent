import { formatTime } from '../core/format';

/** Display helpers that core/format.ts does not have. */

/**
 * The final time cut in two, so the tenths can be drawn smaller: ["12:07", ".4"]. Both halves come
 * from one formatted string, so they cannot disagree about rounding.
 */
export function splitTenths(ms: number): [main: string, tenths: string] {
  const text = formatTime(ms, { tenths: true });
  return [text.slice(0, -2), text.slice(-2)];
}

export function formatSpeed(speed: number): string {
  return `${Number.isInteger(speed) ? speed : speed.toFixed(1)}x`;
}
