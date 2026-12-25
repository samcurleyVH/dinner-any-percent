import type { ModeId, Seed, SplitKind, TimeRole } from '../core/types';
import { MODES } from '../recipes/seed';

export const modeName = (mode: ModeId) => MODES.find((m) => m.id === mode)?.name ?? mode;

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export const minutes = (ms: number) => `${Math.round(ms / 60_000)} min`;

export function when(epochMs: number, now = new Date()): string {
  const date = new Date(epochMs);
  const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((midnight(now) - midnight(date)) / 86_400_000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    ...(date.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  });
}

export function seedLine(seed: Seed): string {
  return seed.rerolls > 0 ? `${seed.code} · ${plural(seed.rerolls, 'reroll')}` : seed.code;
}

export const kindLabel: Record<SplitKind, string> = { active: '', passive: 'hands free', gate: 'safety check' };

/** Class names; the colours are in styles.css and match the video overlay. */
export const roleClass = (role: TimeRole) => `role-${role}`;
