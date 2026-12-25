import type { Mode, ModeId, Recipe, Seed } from '../core/types';
import { getRecipe } from './library';

export const MODES: Mode[] = [
  { id: 'random-recipe', name: 'Random Recipe', blurb: 'Roll a dinner and race whatever comes up.' },
  { id: 'set-seed', name: 'Set Seed', blurb: 'Pick the recipe and chase your best time.' },
  { id: 'daily-seed', name: 'Daily Seed', blurb: 'One dinner per calendar date, the same for everyone.' },
];

/**
 * Released pools are frozen: never add, remove or rename an id here, or old
 * seed codes will point at different dinners. New recipes go in a new pool.
 */
const CORE_1: readonly string[] = Object.freeze([
  'core/chicken-marsala',
  'core/butter-chicken',
  'core/sheet-pan-chicken-fajitas',
  'core/thai-basil-chicken',
  'core/greek-lemon-chicken',
  'core/chicken-katsu',
  'core/turkey-chili',
  'core/cheeseburgers',
  'core/spaghetti-bolognese',
  'core/beef-and-broccoli',
  'core/steak-chimichurri',
  'core/pork-chops-cider-apples',
  'core/sausage-and-peppers',
  'core/dan-dan-noodles',
  'core/lamb-kofta',
  'core/sheet-pan-salmon',
  'core/fish-tacos',
  'core/cod-in-tomato-sauce',
  'core/mushroom-risotto',
  'core/chickpea-spinach-curry',
  'core/pasta-alla-norma',
  'core/black-bean-enchiladas',
  'core/kung-pao-tofu',
  'core/sheet-pan-gnocchi',
]);

export const POOLS: Readonly<Record<string, readonly string[]>> = Object.freeze({ 'core-1': CORE_1 });
export const CURRENT_POOL = 'core-1';
/** Set seeds of the cook's own recipes. These only resolve where that recipe is saved. */
export const CUSTOM_POOL = 'custom';

const POOL_BY_TAG: Record<string, string> = { C1: 'core-1', CU: CUSTOM_POOL };
const KIND_BY_PREFIX: Record<string, Pick<Seed, 'mode' | 'kind'>> = {
  RR: { mode: 'random-recipe', kind: 'random' },
  SS: { mode: 'set-seed', kind: 'set' },
  DS: { mode: 'daily-seed', kind: 'daily' },
};

/** No 0/O or 1/I/L, so a code can be read off a video. */
const ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const CODE_LENGTH = 6;

/** Evenly spread 53-bit string hash (cyrb53). Integer maths only, so it matches everywhere. Not secure. */
export function hash53(text: string): number {
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return 4294967296 * (2097151 & b) + (a >>> 0);
}

/** Highest-score pick: score every id against the code and take the top one. */
export function pickFromPool(code: string, ids: readonly string[]): string | null {
  let best: string | null = null;
  let bestScore = -1;
  for (const id of ids) {
    const score = hash53(`${code}|${id}`);
    if (score > bestScore || (score === bestScore && best !== null && id < best)) {
      best = id;
      bestScore = score;
    }
  }
  return best;
}

function lettersFromNumber(n: number): string {
  let out = '';
  for (let i = 0; i < CODE_LENGTH; i++) {
    out += ALPHABET[n % ALPHABET.length];
    n = Math.floor(n / ALPHABET.length);
  }
  return out;
}

function randomLetters(): string {
  let out = '';
  for (let i = 0; i < CODE_LENGTH; i++) out += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
  return out;
}

/** Set seeds need a recipe, so they come from setSeed() instead. */
export function rollSeed(mode: Exclude<ModeId, 'set-seed'>, rerolls = 0): Seed {
  if (mode === 'daily-seed') return seedForDate(new Date());
  return { code: `RR-C1-${randomLetters()}`, mode, pool: CURRENT_POOL, kind: 'random', rerolls };
}

/** The daily seed for a date on the cook's own calendar, not UTC. */
export function seedForDate(date: Date): Seed {
  const ymd =
    String(date.getFullYear()).padStart(4, '0') +
    String(date.getMonth() + 1).padStart(2, '0') +
    String(date.getDate()).padStart(2, '0');
  return { code: `DS-C1-${ymd}`, mode: 'daily-seed', pool: CURRENT_POOL, kind: 'daily', rerolls: 0 };
}

const setCodes = new Map<string, string>();

/**
 * The seed for a hand-picked recipe. A recipe always gets the same code. For a
 * bundled recipe we search for a code that the normal pick lands on, so typing
 * the code back in needs no lookup table.
 */
export function setSeed(recipeId: string): Seed {
  const inPool = CORE_1.includes(recipeId);
  let code = setCodes.get(recipeId);
  if (code === undefined) {
    if (inPool) {
      let attempt = 0;
      do {
        code = `SS-C1-${lettersFromNumber(hash53(`set|${recipeId}|${attempt++}`))}`;
      } while (pickFromPool(code, CORE_1) !== recipeId);
    } else {
      code = `SS-CU-${lettersFromNumber(hash53(`set|${recipeId}`))}`;
    }
    setCodes.set(recipeId, code);
  }
  return { code, mode: 'set-seed', pool: inPool ? CURRENT_POOL : CUSTOM_POOL, kind: 'set', rerolls: 0 };
}

/**
 * The recipe a seed stands for. Pass the cook's saved recipes to resolve set
 * seeds of custom recipes. Null when the pool or recipe is not on this machine.
 */
export function recipeForSeed(seed: Seed, customRecipes: readonly Recipe[] = []): Recipe | null {
  if (seed.pool === CUSTOM_POOL) {
    return customRecipes.find((r) => setSeed(r.id).code === seed.code) ?? null;
  }
  const ids = POOLS[seed.pool];
  if (!ids) return null;
  const id = pickFromPool(seed.code, ids);
  return id === null ? null : getRecipe(id);
}

function isRealDate(ymd: string): boolean {
  const y = Number(ymd.slice(0, 4));
  const m = Number(ymd.slice(4, 6));
  const d = Number(ymd.slice(6, 8));
  const date = new Date(Date.UTC(y, m - 1, d));
  return y >= 1000 && date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/**
 * Reads a typed code. Case, spaces and missing dashes do not matter. The code
 * does not carry the reroll count, so a typed seed always has rerolls 0.
 */
export function parseSeedCode(text: string): Seed | null {
  const compact = text.toUpperCase().replace(/[\s\-\u2010-\u2015]/g, '');
  const match = /^(RR|SS|DS)(C1|CU)([0-9A-Z]+)$/.exec(compact);
  if (!match) return null;
  const [, prefix = '', tag = '', body = ''] = match;
  const kind = KIND_BY_PREFIX[prefix];
  const pool = POOL_BY_TAG[tag];
  if (!kind || !pool) return null;
  if (pool === CUSTOM_POOL && kind.kind !== 'set') return null;
  const bodyOk =
    kind.kind === 'daily'
      ? /^\d{8}$/.test(body) && isRealDate(body)
      : body.length === CODE_LENGTH && [...body].every((ch) => ALPHABET.includes(ch));
  if (!bodyOk) return null;
  return { code: `${prefix}-${tag}-${body}`, ...kind, pool, rerolls: 0 };
}
