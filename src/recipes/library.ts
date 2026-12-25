import type { Recipe } from '../core/types';
import { FISH } from './data/fish';
import { MEAT } from './data/meat';
import { POULTRY } from './data/poultry';
import { VEGETARIAN } from './data/vegetarian';

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object') {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

/**
 * Every bundled recipe. Frozen, so confirming a gate on a run's copy can never
 * leak into the library. Use structuredClone() to get an editable copy.
 */
export const RECIPES: Recipe[] = deepFreeze([...POULTRY, ...MEAT, ...FISH, ...VEGETARIAN]);

const byId = new Map(RECIPES.map((r) => [r.id, r]));

export function getRecipe(id: string): Recipe | null {
  return byId.get(id) ?? null;
}
