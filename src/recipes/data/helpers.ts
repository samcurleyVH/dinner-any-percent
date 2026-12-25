import type { Ingredient, Lane, Recipe, Split } from '../../core/types';

/** A split and the instruction that gets the cook there. Method steps line up one-to-one with splits. */
export type Step = [split: Split, how: string];

interface BundledRecipe {
  slug: string;
  title: string;
  serves: number;
  tags: string[];
  ingredients: Ingredient[];
  steps: Step[];
  lanes?: Lane[];
}

export const START_WHEN = 'Ingredients out but unopened, pans empty, burners and oven off';

/** Safe minimums from research/recipes.md section 3. */
export const SAFE = {
  poultry: { minF: 165, minC: 74 },
  ground: { minF: 160, minC: 71 },
  wholeCut: { minF: 145, minC: 63 },
  fish: { minF: 145, minC: 63 },
} as const;

/** A whole cut taken to 145F must rest this long before it is safe to eat. */
export const REST_SECONDS = 180;

type Extra = Pick<Split, 'noGold' | 'minSeconds'>;

export function active(id: string, name: string, doneWhen: string, target: number, extra: Extra = {}): Split {
  return { id, name, doneWhen, target, kind: 'active', ...extra };
}

export function passive(id: string, name: string, doneWhen: string, target: number, extra: Extra = {}): Split {
  return { id, name, doneWhen, target, kind: 'passive', ...extra };
}

export function gate(name: string, doneWhen: string, temp: { minF: number; minC: number }): Split {
  return {
    id: 'temp',
    name,
    doneWhen,
    target: 30,
    kind: 'gate',
    noGold: true,
    gate: { type: 'temperature', minF: temp.minF, minC: temp.minC, confirmedByCook: false },
  };
}

export function lane(id: string, name: string, startsAfter: string, neededBy: string, duration: number): Lane {
  return { id, name, startsAfter, neededBy, duration };
}

export function bundled(r: BundledRecipe): Recipe {
  return {
    schemaVersion: 1,
    id: `core/${r.slug}`,
    title: r.title,
    serves: r.serves,
    tags: r.tags,
    source: { kind: 'bundled', name: 'Own recipe', url: null },
    ingredients: r.ingredients,
    startWhen: START_WHEN,
    method: r.steps.map(([, how]) => how),
    splits: r.steps.map(([split]) => split),
    lanes: r.lanes ?? [],
    splitsMadeBy: 'hand',
  };
}
