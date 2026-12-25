import type { Recipe } from '../types';
import { FISH } from './data/fish';
import { MEAT } from './data/meat';
import { POULTRY } from './data/poultry';
import { VEGETARIAN } from './data/vegetarian';

export const RECIPES: Recipe[] = [...POULTRY, ...MEAT, ...FISH, ...VEGETARIAN];

export const getRecipe = (id: string) => RECIPES.find((r) => r.id === id) ?? null;

/** No 0/O or 1/I/L, so a seed can be read off a crunchy video. */
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';

function hash(text: string): number {
  let h = 0x811c9dc5;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return (h ^ (h >>> 13)) >>> 0;
}

/** The dinner a seed stands for. The same seed always gives the same dinner. */
export const recipeForSeed = (seed: string): Recipe => RECIPES[hash(seed) % RECIPES.length]!;

export function rollSeed(): string {
  return 'RR-' + Array.from({ length: 6 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join('');
}
