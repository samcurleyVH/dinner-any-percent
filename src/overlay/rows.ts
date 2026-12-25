import { formatDelta, formatTime } from '../core/format';
import type { OverlayRow, OverlayView } from '../core/types';
import { ROLE_COLORS, TEXT, TEXT_SECONDARY } from './colors';

const range = (start: number, count: number) => Array.from({ length: count }, (_, i) => start + i);
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

/** Solo-column scrolling: the last row is pinned and one upcoming row stays visible. */
export function pinnedWindow(total: number, visible: number, current: number): number[] {
  if (total <= visible) return range(0, total);
  const body = visible - 1;
  const start = clamp(current + 2 - body, 0, total - 1 - body);
  return [...range(start, body), total - 1];
}

/** Short vertical lists: previous row, current row, then what comes next. */
export function trailingWindow(total: number, visible: number, current: number): number[] {
  if (total <= visible) return range(0, total);
  return range(clamp(current - 1, 0, total - visible), visible);
}

/** Live delta as text. Tenths are noise once the footage is sped up. */
export function liveDeltaText(view: OverlayView): string | null {
  if (view.liveDeltaMs === null) return null;
  return formatDelta(view.liveDeltaMs, { tenths: view.speed === null || view.speed <= 1 });
}

export type DeltaCell =
  | { kind: 'none' }
  | { kind: 'text'; text: string; color: string }
  | { kind: 'tick'; color: string }
  /** A gate that has not been passed yet: an empty checkbox. */
  | { kind: 'box'; color: string };

export interface RowCells {
  nameColor: string;
  time: { text: string; color: string };
  delta: DeltaCell;
}

export function rowCells(row: OverlayRow, view: OverlayView): RowCells {
  const time = { text: formatTime(row.timeMs), color: TEXT };
  switch (row.state) {
    case 'done': {
      let delta: DeltaCell;
      if (row.tick) delta = { kind: 'tick', color: TEXT };
      else if (row.deltaMs === null) delta = { kind: 'none' };
      else delta = { kind: 'text', text: formatDelta(row.deltaMs, { tenths: true }), color: ROLE_COLORS[row.deltaRole] };
      return { nameColor: TEXT, time, delta };
    }
    case 'skipped':
      return {
        nameColor: TEXT_SECONDARY,
        time: { text: formatTime(null), color: TEXT_SECONDARY },
        delta: { kind: 'none' },
      };
    case 'current': {
      // White on the orange row: red or green would be unreadable there.
      const live = liveDeltaText(view);
      let delta: DeltaCell = { kind: 'none' };
      if (live !== null) delta = { kind: 'text', text: live, color: TEXT };
      else if (row.kind === 'gate') delta = { kind: 'box', color: TEXT };
      return { nameColor: TEXT, time, delta };
    }
    case 'upcoming':
      return {
        nameColor: TEXT,
        time: { ...time, color: TEXT_SECONDARY },
        delta: row.kind === 'gate' ? { kind: 'box', color: TEXT_SECONDARY } : { kind: 'none' },
      };
  }
}

/**
 * The single big delta beside the vertical timer: live when there is one, otherwise the latest
 * completed split that has a delta.
 */
export function headlineDelta(view: OverlayView): { text: string; color: string } | null {
  if (view.phase === 'before') return null;
  const live = view.phase === 'running' ? liveDeltaText(view) : null;
  if (live !== null) return { text: live, color: ROLE_COLORS[view.timerRole] };
  for (let i = view.rows.length - 1; i >= 0; i--) {
    const row = view.rows[i]!;
    if (row.state === 'done' && !row.tick && row.deltaMs !== null) {
      return { text: formatDelta(row.deltaMs, { tenths: true }), color: ROLE_COLORS[row.deltaRole] };
    }
  }
  return null;
}
