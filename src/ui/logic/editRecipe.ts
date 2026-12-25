import type { Ingredient, Recipe, Split } from '../../core/types';
import { validateRecipe } from '../../recipes/validate';

// Every function returns a new recipe, or the same object when the change is not allowed.

/** The method has one step per split in our own recipes. Only then can the two be edited together. */
const methodMatches = (r: Recipe) => r.method.length === r.splits.length;

function freshId(recipe: Recipe, base: string): string {
  const taken = new Set([...recipe.splits.map((s) => s.id), ...recipe.lanes.map((l) => l.id)]);
  let n = 2;
  while (taken.has(`${base}-${n}`)) n += 1;
  return `${base}-${n}`;
}

export function updateSplit(recipe: Recipe, index: number, change: Partial<Split>): Recipe {
  return { ...recipe, splits: recipe.splits.map((s, i) => (i === index ? { ...s, ...change } : s)) };
}

/** Gates stay where they are, nothing may pass one, and the last split stays last. */
export function canMove(recipe: Recipe, index: number, by: -1 | 1): boolean {
  const last = recipe.splits.length - 1;
  const other = index + by;
  if (other < 0 || Math.max(index, other) >= last) return false;
  return recipe.splits[index]?.kind !== 'gate' && recipe.splits[other]?.kind !== 'gate';
}

export function moveSplit(recipe: Recipe, index: number, by: -1 | 1): Recipe {
  if (!canMove(recipe, index, by)) return recipe;
  const swap = <T>(items: T[]) => {
    const copy = [...items];
    [copy[index], copy[index + by]] = [copy[index + by]!, copy[index]!];
    return copy;
  };
  return { ...recipe, splits: swap(recipe.splits), method: methodMatches(recipe) ? swap(recipe.method) : recipe.method };
}

export function canMerge(recipe: Recipe, index: number): boolean {
  const a = recipe.splits[index];
  const b = recipe.splits[index + 1];
  return !!a && !!b && a.kind !== 'gate' && b.kind !== 'gate';
}

/** Joins a split with the next one. The result ends when the later one ends, so it keeps that name. */
export function mergeWithNext(recipe: Recipe, index: number): Recipe {
  if (!canMerge(recipe, index)) return recipe;
  const a = recipe.splits[index]!;
  const b = recipe.splits[index + 1]!;
  const { noGold: _a, minSeconds: _b, ...rest } = b;
  const minSeconds = (a.minSeconds ?? 0) + (b.minSeconds ?? 0);
  const merged: Split = {
    ...rest,
    target: a.target + b.target,
    kind: a.kind === 'passive' && b.kind === 'passive' ? 'passive' : 'active',
    ...(a.noGold || b.noGold ? { noGold: true } : {}),
    ...(minSeconds > 0 ? { minSeconds } : {}),
  };
  const moved = (id: string) => (id === a.id ? b.id : id);
  return {
    ...recipe,
    splits: recipe.splits.toSpliced(index, 2, merged),
    method: methodMatches(recipe)
      ? recipe.method.toSpliced(index, 2, `${recipe.method[index]} ${recipe.method[index + 1]}`.trim())
      : recipe.method,
    lanes: recipe.lanes.map((l) => ({ ...l, startsAfter: moved(l.startsAfter), neededBy: moved(l.neededBy) })),
  };
}

/** Puts a new blank split in front, taking half the time. The original keeps its name and ending. */
export function splitInTwo(recipe: Recipe, index: number): Recipe {
  const original = recipe.splits[index];
  if (!original || original.kind === 'gate') return recipe;
  const spare = original.target - (original.minSeconds ?? 0);
  const first = Math.max(1, Math.floor(Math.min(original.target / 2, spare)));
  const blank: Split = {
    id: freshId(recipe, original.id),
    name: '',
    doneWhen: '',
    target: first,
    kind: 'active',
    // Either half could now hold the raw-meat handling.
    ...(original.noGold ? { noGold: true } : {}),
  };
  return {
    ...recipe,
    splits: recipe.splits.toSpliced(index, 1, blank, { ...original, target: Math.max(1, original.target - first) }),
    method: methodMatches(recipe) ? recipe.method.toSpliced(index, 0, '') : recipe.method,
  };
}

/** Changes a gate's temperature, along with the old number wherever the split mentions it. */
export function setGateTemperature(recipe: Recipe, index: number, temp: { minF: number; minC: number }): Recipe {
  const split = recipe.splits[index];
  if (!split?.gate) return recipe;
  const { minF, minC } = split.gate;
  const reword = (text: string) => text.replaceAll(`${minF}F`, `${temp.minF}F`).replaceAll(`${minC}C`, `${temp.minC}C`);
  return updateSplit(recipe, index, {
    name: reword(split.name),
    doneWhen: reword(split.doneWhen),
    gate: { ...split.gate, ...temp, confirmedByCook: false },
  });
}

/** Adds a temperature check just before plating. It starts at 165F, which is safe for everything. */
export function addGate(recipe: Recipe): Recipe {
  const at = Math.max(0, recipe.splits.length - 1);
  const gate: Split = {
    id: freshId(recipe, 'temp'),
    name: 'Meat 165F',
    doneWhen: 'Thermometer in the thickest piece reads 165F / 74C',
    target: 30,
    kind: 'gate',
    noGold: true,
    gate: { type: 'temperature', minF: 165, minC: 74, confirmedByCook: false },
  };
  return {
    ...recipe,
    splits: recipe.splits.toSpliced(at, 0, gate),
    method: methodMatches(recipe)
      ? recipe.method.toSpliced(at, 0, 'Check the thickest piece. If it is under temperature, tap "Not yet" and keep cooking.')
      : recipe.method,
  };
}

function withoutSplit(recipe: Recipe, index: number): Recipe {
  const id = recipe.splits[index]?.id;
  const before = recipe.splits[index - 1]?.id ?? '';
  const moved = (laneEnd: string) => (laneEnd === id ? before : laneEnd);
  return {
    ...recipe,
    splits: recipe.splits.toSpliced(index, 1),
    method: methodMatches(recipe) ? recipe.method.toSpliced(index, 1) : recipe.method,
    lanes: recipe.lanes.map((l) => ({ ...l, startsAfter: moved(l.startsAfter), neededBy: moved(l.neededBy) })),
  };
}

/** A check can go only when nothing in the recipe is, or sounds like, meat, fish or egg. */
export function canRemoveGate(recipe: Recipe, index: number): boolean {
  if (recipe.splits[index]?.kind !== 'gate' || recipe.ingredients.length === 0) return false;
  if (recipe.ingredients.some((i) => i.safety)) return false;
  const known = new Set(validateRecipe(recipe).map((p) => p.message));
  return validateRecipe(withoutSplit(recipe, index)).every((p) => known.has(p.message) || p.message.includes('splits'));
}

export function removeGate(recipe: Recipe, index: number): Recipe {
  return canRemoveGate(recipe, index) ? withoutSplit(recipe, index) : recipe;
}

export function updateIngredient(recipe: Recipe, index: number, change: Partial<Ingredient>): Recipe {
  return { ...recipe, ingredients: recipe.ingredients.map((item, i) => (i === index ? { ...item, ...change } : item)) };
}

/** An editable copy of any recipe, owned by the cook. */
export function copyRecipe(recipe: Recipe, now: number): Recipe {
  const slug = recipe.id.split('/').at(-1);
  const copy = structuredClone(recipe);
  for (const split of copy.splits) if (split.gate) split.gate.confirmedByCook = false;
  return {
    ...copy,
    id: `custom/${slug}-${now.toString(36)}`,
    title: `My ${recipe.title.replace(/^My /, '')}`,
    source: { kind: 'custom', name: 'My recipe', url: null },
  };
}
