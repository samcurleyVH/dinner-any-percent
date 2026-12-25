import { describe, expect, it } from 'vitest';
import { RECIPES } from './library';
import { MODES, parseSeedCode, POOLS, recipeForSeed, rollSeed, seedForDate, setSeed } from './seed';
import { draftFromTemplate } from './templates';

const POOL = POOLS['core-1']!;
const resolve = (code: string) => recipeForSeed(parseSeedCode(code)!)?.id;

/** If this table ever changes, every seed code already shared or filmed is broken. Fix the code, not the table. */
const FIXED: [string, string][] = [
  ['RR-C1-7F3K9Q', 'core/cod-in-tomato-sauce'],
  ['RR-C1-222222', 'core/pasta-alla-norma'],
  ['RR-C1-ZZZZZZ', 'core/sausage-and-peppers'],
  ['RR-C1-CHEF42', 'core/pork-chops-cider-apples'],
  ['RR-C1-H8M5TW', 'core/fish-tacos'],
  ['RR-C1-QX7RBN', 'core/lamb-kofta'],
  ['RR-C1-9PAJ3D', 'core/turkey-chili'],
  ['RR-C1-DUNKET', 'core/sheet-pan-gnocchi'],
  ['DS-C1-20261224', 'core/spaghetti-bolognese'],
  ['DS-C1-20261225', 'core/sheet-pan-chicken-fajitas'],
  ['DS-C1-20270101', 'core/steak-chimichurri'],
  ['DS-C1-20280229', 'core/chicken-katsu'],
  ['SS-C1-Y7TRND', 'core/chicken-marsala'],
  ['SS-C1-8NE3QM', 'core/kung-pao-tofu'],
];

describe('seeds', () => {
  it('has a pool that matches the library', () => {
    expect([...POOL].sort()).toEqual(RECIPES.map((r) => r.id).sort());
    expect(MODES.map((m) => m.id)).toEqual(['random-recipe', 'set-seed', 'daily-seed']);
  });

  it.each(FIXED)('%s is always %s', (code, id) => {
    expect(resolve(code)).toBe(id);
  });

  it('draws evenly', () => {
    const draws = 12_000;
    const counts = new Map<string, number>();
    for (let i = 0; i < draws; i++) {
      // Counted codes, not random ones, so this test can never flake.
      const letters = i.toString(8).padStart(6, '0').replace(/\d/g, (d) => '23456789'[Number(d)]!);
      const id = resolve(`RR-C1-${letters}`)!;
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    const expected = draws / POOL.length;
    expect(counts.size).toBe(POOL.length);
    for (const [id, n] of counts) expect(Math.abs(n - expected) / expected, id).toBeLessThan(0.2);
  });

  it('round-trips random codes', () => {
    for (let i = 0; i < 200; i++) {
      const seed = rollSeed('random-recipe');
      expect(seed.code).toMatch(/^RR-C1-[2-9A-HJKMNP-Z]{6}$/);
      expect(parseSeedCode(seed.code)).toEqual(seed);
      expect(recipeForSeed(seed)).not.toBeNull();
    }
    expect(rollSeed('random-recipe', 3).rerolls).toBe(3);
  });

  it('round-trips a set seed for every recipe', () => {
    for (const { id } of RECIPES) {
      const seed = setSeed(id);
      expect(seed.kind).toBe('set');
      expect(parseSeedCode(seed.code)).toEqual(seed);
      expect(resolve(seed.code)).toBe(id);
    }
    expect(new Set(RECIPES.map((r) => setSeed(r.id).code)).size).toBe(RECIPES.length);
  });

  it('resolves a custom set seed only when the recipe is supplied', () => {
    const mine = draftFromTemplate('pasta', 'Mine');
    const seed = parseSeedCode(setSeed(mine.id).code)!;
    expect(seed).toEqual(setSeed(mine.id));
    expect(recipeForSeed(seed)).toBeNull();
    expect(recipeForSeed(seed, [mine])).toBe(mine);
  });

  it('uses the local calendar date for the daily seed', () => {
    const lateEvening = seedForDate(new Date(2026, 11, 24, 23, 59));
    expect(lateEvening.code).toBe('DS-C1-20261224');
    expect(seedForDate(new Date(2026, 11, 24, 0, 0))).toEqual(lateEvening);
    expect(parseSeedCode(lateEvening.code)).toEqual(lateEvening);
    expect(rollSeed('daily-seed').kind).toBe('daily');
  });

  it('forgives case, spaces and missing dashes', () => {
    for (const text of ['rr-c1-7f3k9q', '  RR - C1 - 7F3 K9Q\n', 'rr c1 7f3k9q']) {
      expect(parseSeedCode(text)?.code).toBe('RR-C1-7F3K9Q');
    }
  });

  it.each(['', 'hello', 'RR-C1-7F3K9', 'RR-C1-7F3K9QQ', 'RR-C1-7F3K9O', 'RR-C1-7F3K91', 'XX-C1-7F3K9Q', 'RR-C9-7F3K9Q', 'RR-CU-7F3K9Q', 'DS-C1-20260230', 'DS-C1-7F3K9Q'])(
    'rejects "%s"', (text) => {
      expect(parseSeedCode(text)).toBeNull();
    });
});
