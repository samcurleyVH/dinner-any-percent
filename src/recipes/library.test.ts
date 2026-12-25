import { describe, expect, it } from 'vitest';
import { getRecipe, RECIPES } from './library';
import { validateRecipe } from './validate';

describe('bundled recipes', () => {
  it('has 24 dinners with unique ids, including vegetarian ones', () => {
    expect(RECIPES).toHaveLength(24);
    expect(new Set(RECIPES.map((r) => r.id)).size).toBe(24);
    expect(RECIPES.filter((r) => r.tags.includes('vegetarian')).length).toBeGreaterThanOrEqual(4);
  });

  it.each(RECIPES.map((r) => [r.title, r] as const))('%s has no errors or warnings', (_title, recipe) => {
    expect(validateRecipe(recipe)).toEqual([]);
    expect(recipe.method).toHaveLength(recipe.splits.length);
  });

  it('puts an unconfirmed gate on everything except the vegetarian recipes', () => {
    for (const r of RECIPES) {
      const gates = r.splits.filter((s) => s.kind === 'gate');
      expect(gates.length, r.title).toBe(r.tags.includes('vegetarian') ? 0 : 1);
      expect(gates.every((s) => s.gate?.confirmedByCook === false && s.noGold), r.title).toBe(true);
      if (r.tags.includes('vegetarian')) expect(r.ingredients.some((i) => i.safety), r.title).toBe(false);
    }
  });

  it('never suggests washing or rinsing meat', () => {
    for (const r of RECIPES) {
      const text = [...r.method, ...r.splits.map((s) => s.doneWhen)].join(' ');
      expect(text, r.title).not.toMatch(/\b(rinse|wash)\b(?! your hands)[^.]*\b(chicken|turkey|meat|pork|beef|lamb|fish|cod|salmon)\b/i);
    }
  });

  it('looks up by id and cannot be mutated', () => {
    const marsala = getRecipe('core/chicken-marsala');
    expect(marsala?.splits.map((s) => s.target)).toEqual([60, 240, 300, 540, 330, 180, 240, 30, 120]);
    expect(Object.isFrozen(marsala?.splits[7]?.gate)).toBe(true);
    expect(getRecipe('core/nope')).toBeNull();
  });
});
