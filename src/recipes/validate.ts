import type { Ingredient, Recipe } from '../core/types';

export interface Problem {
  splitId?: string;
  level: 'error' | 'warning';
  message: string;
}

export const MIN_SPLITS = 5;
export const MAX_SPLITS = 9;
export const MAX_NAME_LENGTH = 18;
const SHORT_SPLIT_SECONDS = 45;
const REST_SECONDS = 180;
/** From this temperature up, a whole cut is safe without the 3 minute rest. */
const NO_REST_F = 160;

type Safety = NonNullable<Ingredient['safety']>;

const SAFE_MINIMUM: Record<Safety, { minF: number; minC: number; label: string }> = {
  poultry: { minF: 165, minC: 74, label: 'poultry' },
  'ground-meat': { minF: 160, minC: 71, label: 'ground meat or sausage' },
  'whole-cut': { minF: 145, minC: 63, label: 'steaks, chops and roasts' },
  fish: { minF: 145, minC: 63, label: 'fish' },
  egg: { minF: 160, minC: 71, label: 'egg dishes' },
};

const MEAT_WORDS =
  /\b(chicken|turkey|duck|beef|steaks?|pork|bacon|ham|sausages?|chorizo|lamb|veal|mince|meatballs?|salmon|cod|tuna|halibut|tilapia|trout|haddock|fish|shrimp|prawns?|scallops?|crab|mussels|clams)\b/i;
/** Things named after meat that do not need a temperature check. */
const NOT_MEAT = /\b(stock|broth|bouillon|sauce|seasoning|vegetarian|vegan|veggie|meatless|plant-based|tofu)\b/i;
const VAGUE_DONE = /\b(until|golden|fragrant|to taste|looks (?:good|done|ready))\b/i;

/** Checks a recipe's splits, safety gates and lanes. Errors must be fixed before a run; warnings are advice. */
export function validateRecipe(recipe: Recipe): Problem[] {
  const problems: Problem[] = [];
  const error = (message: string, splitId?: string) =>
    problems.push({ level: 'error', message, ...(splitId ? { splitId } : {}) });
  const warn = (message: string, splitId?: string) =>
    problems.push({ level: 'warning', message, ...(splitId ? { splitId } : {}) });

  if (!recipe.title.trim()) error('Give the recipe a title.');
  if (recipe.ingredients.length === 0) warn('No ingredients are listed, so the meat and fish check has nothing to go on.');

  checkSplits(recipe, error, warn);
  checkSafety(recipe, error, warn);
  checkLanes(recipe, error, warn);
  return problems;
}

type Report = (message: string, splitId?: string) => void;

function checkSplits({ splits }: Recipe, error: Report, warn: Report) {
  if (splits.length < MIN_SPLITS) error(`Only ${splits.length} splits. Use ${MIN_SPLITS} to ${MAX_SPLITS}.`);
  if (splits.length > MAX_SPLITS) error(`${splits.length} splits is too many. Use ${MIN_SPLITS} to ${MAX_SPLITS}.`);

  const names = new Set<string>();
  const ids = new Set<string>();
  splits.forEach((split, i) => {
    const name = split.name.trim();
    const label = name ? `"${name}"` : `Split ${i + 1}`;
    const isLast = i === splits.length - 1;

    if (!split.id) error(`${label} has no id. Delete it and add it again.`);
    else if (ids.has(split.id)) error(`${label} shares its id with another split. Delete it and add it again.`, split.id);
    ids.add(split.id);

    if (!name) error(`Split ${i + 1} needs a name.`, split.id);
    else {
      if (name.length > MAX_NAME_LENGTH) {
        error(`${label} is ${name.length} characters. The limit is ${MAX_NAME_LENGTH}.`, split.id);
      }
      if (names.has(name.toLowerCase())) error(`${label} is used twice. Each split needs its own name.`, split.id);
      names.add(name.toLowerCase());
      if (!isLast && !/\s/.test(name)) {
        warn(`${label} is one word. Say what and what happened, like "Chicken Seared".`, split.id);
      }
    }

    if (!split.doneWhen.trim()) error(`${label} needs a "done when": one moment a camera could see.`, split.id);
    else if (VAGUE_DONE.test(split.doneWhen)) {
      warn(`${label} has a vague "done when". Pick one clear moment, like the last piece leaving the pan.`, split.id);
    }

    if (!Number.isFinite(split.target) || split.target <= 0) {
      error(`${label} needs a target time above zero.`, split.id);
    } else if (split.kind !== 'gate' && split.target < SHORT_SPLIT_SECONDS) {
      warn(`${label} is under ${SHORT_SPLIT_SECONDS} seconds. Consider merging it with a neighbor.`, split.id);
    }

    if (split.minSeconds !== undefined) {
      if (!Number.isFinite(split.minSeconds) || split.minSeconds < 0) {
        error(`${label} has a minimum time that is not a real length.`, split.id);
      } else if (split.minSeconds > split.target) {
        warn(`${label} has a target shorter than its minimum time, so the target can't be met.`, split.id);
      }
    }
  });

  const last = splits.at(-1);
  if (last && last.name.trim() !== 'Plated') error('The last split must be called "Plated".', last.id);
}

function checkSafety({ title, ingredients, splits }: Recipe, error: Report, warn: Report) {
  const marked = [...new Set(ingredients.flatMap((i) => (i.safety ? [i.safety] : [])))];
  const meats = marked.filter((s) => s !== 'egg').map((s) => SAFE_MINIMUM[s]);

  const gates = splits.flatMap((split, index) => {
    if (split.kind !== 'gate') {
      if (split.gate) error(`"${split.name}" has a temperature but is not set as a safety check.`, split.id);
      return [];
    }
    if (!split.gate) {
      error(`"${split.name}" is a safety check with no temperature.`, split.id);
      return [];
    }
    if (split.noGold !== true) warn(`"${split.name}" is a safety check, so it should never earn a gold.`, split.id);
    if (index === 0) error(`"${split.name}" comes before any cooking. Move the check after the meat or fish is cooked.`, split.id);
    return [{ split, index, temp: split.gate }];
  });

  // Every gate must reach the lowest minimum that could apply to it.
  const lowest = meats.length > 0 ? meats.reduce((a, b) => (b.minF < a.minF ? b : a)) : SAFE_MINIMUM.fish;
  for (const { split, temp } of gates) {
    if (!(temp.minF >= lowest.minF && temp.minC >= lowest.minC)) {
      error(
        `"${split.name}" is set to ${temp.minF}F / ${temp.minC}C. That is too low: the safe minimum is ${lowest.minF}F / ${lowest.minC}C.`,
        split.id,
      );
    } else if (Math.abs(((temp.minF - 32) * 5) / 9 - temp.minC) > 1.5) {
      warn(`"${split.name}": ${temp.minF}F and ${temp.minC}C are not the same temperature.`, split.id);
    }
  }

  // One gate must cover the food that needs the most heat.
  if (meats.length > 0) {
    const highest = meats.reduce((a, b) => (b.minF > a.minF ? b : a));
    const need = `${highest.minF}F / ${highest.minC}C for ${highest.label}`;
    if (gates.length === 0) {
      error(`This recipe has meat or fish but no temperature check. Add one at ${need}.`);
    } else if (
      highest.minF > lowest.minF &&
      !gates.some((g) => g.temp.minF >= highest.minF && g.temp.minC >= highest.minC)
    ) {
      error(`The temperature check is too low. This recipe needs ${need}.`, gates[0]?.split.id);
    }
  }

  if (marked.includes('whole-cut')) {
    for (const { split, index, temp } of gates) {
      const rests = splits.slice(index + 1).some((s) => (s.minSeconds ?? 0) >= REST_SECONDS);
      if (temp.minF < NO_REST_F && !rests) {
        error(
          `After "${split.name}", the meat must rest for 3 minutes. Give a later split a minimum time of 3:00.`,
          split.id,
        );
      }
    }
  }

  if (meats.length > 0 && !splits.some((s) => s.kind !== 'gate' && s.noGold)) {
    warn('Mark the split where you handle raw meat or fish as "no gold", so nobody rushes the hand washing.');
  }

  if (marked.includes('egg')) {
    const { minF, minC } = SAFE_MINIMUM.egg;
    const checked = gates.some((g) => g.temp.minF >= minF && g.temp.minC >= minC);
    const seenFirm = splits.some((s) => /\b(eggs?|yolks?)\b/i.test(s.doneWhen) && /\b(firm|set)\b/i.test(s.doneWhen));
    if (!checked && !seenFirm) {
      warn(`This recipe has egg. Cook it until the white and yolk are firm, or add a check at ${minF}F / ${minC}C.`);
    }
  }

  // Guessing from words is unreliable, so an unmarked meat is only a warning.
  if (!gates.some((g) => g.temp.minF >= SAFE_MINIMUM.poultry.minF)) {
    const soundsLikeMeat = (text: string) => MEAT_WORDS.test(text) && !NOT_MEAT.test(text);
    const unmarked = ingredients.filter((i) => !i.safety && soundsLikeMeat(i.item));
    for (const { item } of unmarked) {
      warn(`"${item}" sounds like meat or fish. If it is, mark its type so the temperature can be checked. If unsure, use 165F / 74C.`);
    }
    if (unmarked.length === 0 && meats.length === 0 && soundsLikeMeat(title)) {
      warn('The title sounds like meat or fish, but no ingredient is marked as either, so no temperature is being checked.');
    }
  }
}

function checkLanes({ lanes, splits }: Recipe, error: Report, warn: Report) {
  const ids = new Set<string>();
  for (const lane of lanes) {
    const label = lane.name.trim() ? `Background timer "${lane.name.trim()}"` : 'A background timer';
    if (!lane.name.trim()) error('A background timer needs a name.');
    if (ids.has(lane.id)) error(`${label} shares its id with another timer. Delete it and add it again.`);
    ids.add(lane.id);

    const durationOk = Number.isFinite(lane.duration) && lane.duration > 0;
    if (!durationOk) error(`${label} needs a length above zero.`);

    const start = splits.findIndex((s) => s.id === lane.startsAfter);
    const end = splits.findIndex((s) => s.id === lane.neededBy);
    if (start === -1) error(`${label} starts after a split that no longer exists.`);
    if (end === -1) error(`${label} is needed by a split that no longer exists.`);
    if (start === -1 || end === -1) continue;
    if (start >= end) {
      error(`${label} is needed by "${splits[end]?.name}", which does not come after its start, "${splits[start]?.name}".`, lane.neededBy);
      continue;
    }
    const available = splits.slice(start + 1, end + 1).reduce((sum, s) => sum + s.target, 0);
    if (durationOk && lane.duration > available) {
      warn(`${label} won't be ready by the end of "${splits[end]?.name}", so you will be waiting on it. Allow more time there or start it sooner.`, lane.neededBy);
    }
  }
}
