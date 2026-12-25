/** "4:30" is minutes and seconds, "1:05:00" has hours, and a bare "4" means 4 minutes. Null if unreadable. */
export function parseDuration(text: string): number | null {
  const match = /^\s*(?:(\d{1,2}):(?=\d{1,2}:))?(\d{1,3})(?::([0-5]?\d))?\s*$/.exec(text);
  if (!match) return null;
  const [, hours = '0', minutes = '0', seconds = '0'] = match;
  return Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds);
}

export function formatDuration(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
}
