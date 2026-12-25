import type { TimeRole } from '../core/types';

export const ROLE_COLORS: Record<TimeRole, string> = {
  aheadGaining: '#2FD566',
  aheadLosing: '#9BE3B1',
  behindGaining: '#F2A79E',
  behindLosing: '#FF5340',
  gold: '#FFC83D',
  pb: '#3DB2FF',
  neutral: '#FFFFFF',
  notRunning: '#ACACAC',
};

export const PANEL = '#17130F';
export const PANEL_LIGHT = '#2B241D';
export const PANEL_OVER_FOOTAGE = 'rgba(23, 19, 15, 0.84)';
export const ALTERNATE_ROW = 'rgba(255, 255, 255, 0.03)';
export const SEPARATOR = 'rgba(255, 255, 255, 0.14)';
export const CURRENT_TOP = '#B4510F';
export const CURRENT_BOTTOM = '#6E300A';
export const ACCENT = '#E8701A';
export const TEXT = '#FFFFFF';
export const TEXT_SECONDARY = '#B8AEA4';

function channels(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function withAlpha(hex: string, alpha: number): string {
  return `rgba(${channels(hex).join(', ')}, ${alpha})`;
}

/** Blend `hex` towards `other`; amount 0 keeps `hex`, 1 gives `other`. */
export function mix(hex: string, other: string, amount: number): string {
  const a = channels(hex);
  const b = channels(other);
  return `rgb(${a.map((v, i) => Math.round(v + (b[i]! - v) * amount)).join(', ')})`;
}
