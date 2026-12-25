import { describe, expect, it } from 'vitest';
import { formatTime } from '../core/format';
import type { OverlayRow } from '../core/types';
import { ROLE_COLORS, TEXT, TEXT_SECONDARY } from './colors';
import { FIXTURES } from './fixtures';
import { formatSpeed, splitTenths } from './format';
import { LAYOUTS } from './layouts';
import { headlineDelta, liveDeltaText, pinnedWindow, rowCells, trailingWindow } from './rows';
import { drawOverlay, type OverlayContext } from './render';
import { fitText, layoutDigits } from './text';

type DrawArgs = Parameters<typeof drawOverlay> extends [unknown, ...infer Rest] ? Rest : never;

describe('formats', () => {
  it('splits the tenths off without changing what core shows', () => {
    expect(splitTenths(727_490)).toEqual(['12:07', '.4']);
    // Sub-millisecond input, where separate rounding of the halves could disagree by a second.
    for (const ms of [0, 99.6, 999.5, 59_999.7, 3_599_999.6, 8_183_700]) {
      expect(splitTenths(ms).join('')).toBe(formatTime(ms, { tenths: true }));
    }
    expect(splitTenths(3_599_999.6)).toEqual(['1:00:00', '.0']);
  });
  it('formats speeds', () => {
    expect(formatSpeed(30)).toBe('30x');
    expect(formatSpeed(1.5)).toBe('1.5x');
  });
});

describe('liveDeltaText', () => {
  const view = { ...FIXTURES['mid-run-ahead'], liveDeltaMs: -9_400 };
  it('has tenths only when the footage is not sped up', () => {
    expect(liveDeltaText({ ...view, speed: 30 })).toBe('\u22129');
    expect(liveDeltaText({ ...view, speed: 1 })).toBe('\u22129.4');
    expect(liveDeltaText({ ...view, speed: null })).toBe('\u22129.4');
  });
});

describe('pinnedWindow', () => {
  it('shows everything when it fits', () => {
    expect(pinnedWindow(3, 10, 1)).toEqual([0, 1, 2]);
    expect(pinnedWindow(0, 0, -1)).toEqual([]);
  });
  it('always shows the current row, the next one and the last one', () => {
    for (const total of [11, 12, 20]) {
      for (let current = -1; current <= total; current++) {
        const rows = pinnedWindow(total, 10, current);
        expect(rows).toHaveLength(10);
        expect(new Set(rows).size).toBe(10);
        expect(rows.at(-1)).toBe(total - 1);
        if (current >= 0 && current < total) expect(rows).toContain(current);
        if (current >= 0 && current < total - 1) expect(rows).toContain(current + 1);
        if (current > 0) expect(rows).toContain(current - 1);
      }
    }
  });
});

describe('trailingWindow', () => {
  it('shows previous, current, next', () => {
    expect(trailingWindow(9, 3, 4)).toEqual([3, 4, 5]);
    expect(trailingWindow(9, 5, 4)).toEqual([3, 4, 5, 6, 7]);
  });
  it('stays inside the list at both ends', () => {
    expect(trailingWindow(9, 3, -1)).toEqual([0, 1, 2]);
    expect(trailingWindow(9, 3, 0)).toEqual([0, 1, 2]);
    expect(trailingWindow(9, 3, 8)).toEqual([6, 7, 8]);
    expect(trailingWindow(9, 3, 9)).toEqual([6, 7, 8]);
    expect(trailingWindow(2, 3, 1)).toEqual([0, 1]);
  });
});

describe('fitText', () => {
  const measure = (text: string, size: number) => Array.from(text).length * size;
  it('keeps the size, then shrinks, then cuts', () => {
    expect(fitText('abcd', 40, 10, 8, measure)).toEqual({ text: 'abcd', size: 10 });
    expect(fitText('abcd', 36, 10, 8, measure)).toEqual({ text: 'abcd', size: 9 });
    expect(fitText('abcdef', 32, 10, 8, measure)).toEqual({ text: 'abc\u2026', size: 8 });
  });
  it('leaves no space before the ellipsis and never overflows', () => {
    expect(fitText('ab cdef', 32, 10, 8, measure).text).toBe('ab\u2026');
    expect(fitText('abc', 4, 10, 8, measure).text).toBe('');
  });
});

describe('layoutDigits', () => {
  // Uneven digit widths, as in Jost: "1" is narrow.
  const measure = (c: string) => (c === '1' ? 4 : c === ':' ? 3 : 10);
  it('gives every time of the same shape the same width and cells', () => {
    const a = layoutDigits('11:11', measure);
    const b = layoutDigits('08:52', measure);
    expect(a.width).toBe(43);
    expect(b.width).toBe(43);
    expect(a.glyphs[2]).toEqual(b.glyphs[2]);
    expect(a.glyphs[0]!.x).toBe(3); // centred in its cell
    expect(b.glyphs.map((g) => g.x)).toEqual([0, 10, 20, 23, 33]);
  });
});

describe('row cells', () => {
  const view = FIXTURES['mid-run-ahead'];
  const row = (patch: Partial<OverlayRow>): OverlayRow => ({
    name: 'Test',
    state: 'done',
    kind: 'active',
    timeMs: 60_000,
    deltaMs: -1_000,
    deltaRole: 'gold',
    tick: false,
    ...patch,
  });
  it('colours a done delta by its role', () => {
    expect(rowCells(row({}), view).delta).toEqual({ kind: 'text', text: '\u22121.0', color: ROLE_COLORS.gold });
  });
  it('draws a passed gate as a tick, whatever the delta says', () => {
    expect(rowCells(row({ kind: 'gate', tick: true }), view).delta).toEqual({ kind: 'tick', color: TEXT });
  });
  it('draws a gate that is still to come as an empty box', () => {
    const gate = row({ kind: 'gate', state: 'upcoming', deltaMs: null });
    expect(rowCells(gate, view).delta.kind).toBe('box');
    expect(rowCells({ ...gate, state: 'current' }, { ...view, liveDeltaMs: null }).delta.kind).toBe('box');
  });
  it('keeps the live delta white on the current row', () => {
    const cells = rowCells(row({ state: 'current', deltaRole: 'behindLosing' }), view);
    expect(cells.delta).toEqual({ kind: 'text', text: '\u22129', color: TEXT });
  });
  it('dims a skipped row and gives it no delta', () => {
    const cells = rowCells(row({ state: 'skipped', timeMs: null, deltaMs: null }), view);
    expect(cells).toEqual({
      nameColor: TEXT_SECONDARY,
      time: { text: '\u2014', color: TEXT_SECONDARY },
      delta: { kind: 'none' },
    });
  });
});

describe('headlineDelta', () => {
  it('is hidden before the start', () => {
    expect(headlineDelta(FIXTURES['before-start'])).toBeNull();
  });
  it('uses the live delta in the timer colour', () => {
    expect(headlineDelta(FIXTURES['mid-run-behind'])).toEqual({ text: '+1:18', color: ROLE_COLORS.behindLosing });
  });
  it('falls back to the last split with a delta, passing over gates', () => {
    const view = FIXTURES['finished-pb'];
    expect(headlineDelta({ ...view, rows: view.rows.slice(0, 8) })).toEqual({
      text: '\u221244.3',
      color: ROLE_COLORS.aheadGaining,
    });
  });
});

describe('final card option', () => {
  /** Records the text drawn, on a fake context where every character is half its size wide. */
  function drawnText(...args: DrawArgs): string {
    let size = 0;
    let text = '';
    const known: Record<string, unknown> = {
      measureText: (t: string) => ({ width: t.length * size * 0.5 }),
      fillText: (t: string) => void (text += t),
      createLinearGradient: () => ({ addColorStop: () => {} }),
    };
    const ctx = new Proxy(known, {
      get: (target, key: string) => target[key] ?? (() => {}),
      set: (_, key, value) => {
        if (key === 'font') size = Number(/(\d+)px/.exec(value)![1]);
        return true;
      },
    }) as unknown as OverlayContext;
    drawOverlay(ctx, ...args);
    return text;
  }
  const finished = FIXTURES['finished-pb'];
  it('is off by default, so only the last splits are listed', () => {
    for (const id of ['vertical-full', 'vertical-boxed'] as const) {
      expect(drawnText(finished, id)).toContain('Plated');
      expect(drawnText(finished, id)).toContain('32:06.4');
      expect(drawnText(finished, id)).not.toContain('Water On');
      expect(drawnText(finished, id, { finalCard: true })).toContain('Water On');
    }
  });
  it('is ignored in wide and before the finish', () => {
    const running = FIXTURES['at-gate'];
    expect(drawnText(finished, 'wide', { finalCard: true })).toBe(drawnText(finished, 'wide'));
    expect(drawnText(running, 'vertical-full', { finalCard: true })).toBe(drawnText(running, 'vertical-full'));
  });
});

describe('layouts', () => {
  it('keeps the footage inside the frame', () => {
    for (const [id, layout] of Object.entries(LAYOUTS)) {
      const { footage: f, width, height } = layout;
      expect(layout.id).toBe(id);
      expect(f.x + f.w).toBeLessThanOrEqual(width);
      expect(f.y + f.h).toBeLessThanOrEqual(height);
    }
  });
});
