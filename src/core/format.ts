const MINUS = '\u2212';
const MISSING = '\u2014';

export interface FormatOptions {
  tenths?: boolean;
}

/** Cuts extra digits instead of rounding, so a clock never shows a second that hasn't passed. */
function parts(ms: number) {
  const tenths = Math.floor(Math.round(Math.abs(ms)) / 100);
  const seconds = Math.floor(tenths / 10);
  return {
    hours: Math.floor(seconds / 3600),
    minutes: Math.floor(seconds / 60) % 60,
    seconds: seconds % 60,
    tenth: tenths % 10,
  };
}

function clock(ms: number): string {
  const { hours, minutes, seconds } = parts(ms);
  const ss = String(seconds).padStart(2, '0');
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${ss}` : `${minutes}:${ss}`;
}

/** `0:42`, `12:07`, `1:02:07`; with tenths `12:07.4`. */
export function formatTime(ms: number | null, { tenths = false }: FormatOptions = {}): string {
  if (ms === null) return MISSING;
  return `${Math.round(ms) < 0 ? MINUS : ''}${clock(ms)}${tenths ? `.${parts(ms).tenth}` : ''}`;
}

/**
 * `+4`, `−12`, `+1:07`; with tenths `+4.2`, dropped from one minute up.
 * Only an exact zero has no sign: −0.3 s shows as `−0`, because the sign carries the meaning.
 */
export function formatDelta(ms: number | null, { tenths = false }: FormatOptions = {}): string {
  if (ms === null) return MISSING;
  const whole = Math.round(ms);
  const sign = whole > 0 ? '+' : whole < 0 ? MINUS : '';
  if (Math.abs(whole) >= 60_000) return sign + clock(whole);
  const { seconds, tenth } = parts(whole);
  return `${sign}${seconds}${tenths ? `.${tenth}` : ''}`;
}
