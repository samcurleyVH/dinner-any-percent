import type { Ingredient, Lane, Recipe } from '../core/types';
import { active, gate, lane, passive, SAFE, START_WHEN, type Step } from './data/helpers';

export type TemplateId = 'pan-sauce' | 'stir-fry' | 'sheet-pan' | 'pasta' | 'tacos-burgers' | 'soup-curry';

interface Template {
  id: TemplateId;
  name: string;
  blurb: string;
  tags: string[];
  ingredients: Ingredient[];
  steps: Step[];
  lanes: Lane[];
}

// The kind of meat is a guess until the cook edits the draft, so every gate starts at 165F / 74C,
// which is high enough for anything in the safety table.
const meatGate = (doneWhen: string) => gate('Meat 165F', doneWhen, SAFE.poultry);
const GATE_STEP = 'Check the thickest piece. If it is under temperature, tap "Not yet" and keep cooking.';
const HANDS = 'raw board in the sink, hands washed 20 s';

const TEMPLATE_LIST: Template[] = [
  {
    id: 'pan-sauce',
    name: 'Pan and sauce',
    blurb: 'Sear something, then build a sauce in the same pan.',
    tags: ['stovetop'],
    ingredients: [
      { item: 'Chicken, or your main', qty: '600 g (1.3 lb)', safety: 'poultry' },
      { item: 'Vegetables for the sauce', qty: '250 g (9 oz)' },
      { item: 'Stock or wine', qty: '200 ml (3/4 cup)' },
      { item: 'Butter or oil', qty: '2 tbsp' },
    ],
    steps: [
      [active('veg', 'Veg Chopped', 'All vegetables in bowls, knife down', 240), 'Chop the vegetables first, while the board is clean.'],
      [active('prep', 'Meat Seasoned', `Seasoned meat on a tray, ${HANDS}`, 240, { noGold: true }), 'Season the meat, clear the raw board and wash your hands for 20 seconds.'],
      [active('sear', 'Meat Seared', 'Last piece is out of the pan, on a clean plate', 540), 'Sear in batches and move to a clean plate.'],
      [active('base', 'Veg Softened', 'Liquid goes into the softened vegetables', 330), 'Cook the vegetables in the same pan. Take the pan off the heat before adding wine.'],
      [active('sauce', 'Sauce Reduced', 'A spoon dragged across the pan leaves a clear line', 240), 'Reduce the sauce.'],
      [passive('simmer', 'Meat Simmered', 'Meat has simmered in the sauce, burner off', 240), 'Return the meat and simmer it through.'],
      [meatGate('Thermometer in the thickest piece reads 165F / 74C'), GATE_STEP],
      [active('plate', 'Plated', 'All plates down, hands off', 120), 'Plate up.'],
    ],
    lanes: [],
  },
  {
    id: 'stir-fry',
    name: 'Stir-fry',
    blurb: 'Rice on, everything chopped, then fast and hot.',
    tags: ['stovetop', 'stir-fry'],
    ingredients: [
      { item: 'Chicken, or your main', qty: '600 g (1.3 lb)', safety: 'poultry' },
      { item: 'Vegetables', qty: '500 g (1.1 lb)' },
      { item: 'Stir-fry sauce', qty: '120 ml (1/2 cup)' },
      { item: 'Rice', qty: '300 g (1 1/2 cups)' },
      { item: 'Neutral oil', qty: '3 tbsp' },
    ],
    steps: [
      [active('rice', 'Rice On', 'Rice and water in the pan, lid on, burner on', 120), 'Start the rice.'],
      [active('veg', 'Veg Chopped', 'All vegetables in bowls, knife down', 360), 'Chop the vegetables first, while the board is clean.'],
      [active('mix', 'Sauce Mixed', 'Sauce is in one jug, bottles closed', 90), 'Mix the sauce.'],
      [active('prep', 'Meat Sliced', `Sliced meat in a bowl, ${HANDS}`, 300, { noGold: true }), 'Slice the meat, clear the raw board and wash your hands for 20 seconds.'],
      [active('sear', 'Meat Seared', 'Last piece is out of the pan, on a clean plate', 360), 'Sear in batches over high heat.'],
      [active('fry', 'Veg Fried', 'Sauce goes into the vegetables', 240), 'Stir-fry the vegetables, then add the sauce.'],
      [active('toss', 'Stir-Fry Tossed', 'Meat is back in and the sauce coats the spoon', 90), 'Return the meat and toss until glossy.'],
      [meatGate('Thermometer in the thickest piece reads 165F / 74C'), GATE_STEP],
      [active('plate', 'Plated', 'All plates down, hands off', 90), 'Serve over the rice.'],
    ],
    lanes: [lane('rice', 'Rice', 'rice', 'toss', 1320)],
  },
  {
    id: 'sheet-pan',
    name: 'Sheet pan',
    blurb: 'Chop, load the tray, and let the oven do the work.',
    tags: ['oven', 'one-pan'],
    ingredients: [
      { item: 'Chicken, or your main', qty: '600 g (1.3 lb)', safety: 'poultry' },
      { item: 'Vegetables', qty: '800 g (1.75 lb)' },
      { item: 'Olive oil', qty: '3 tbsp' },
      { item: 'Spices or herbs', qty: '1 tbsp' },
    ],
    steps: [
      [active('oven', 'Oven On', 'Oven is set to 220C / 425F, door shut', 45), 'Heat the oven.'],
      [active('veg', 'Veg Chopped', 'All vegetables on the tray, knife down', 360), 'Chop the vegetables first, while the board is clean.'],
      [active('sauce', 'Sauce Mixed', 'Sauce is in its serving bowl, spoon in', 180), 'Make a sauce or dressing.'],
      [active('load', 'Tray Loaded', `Tray is in the oven, ${HANDS}`, 300, { noGold: true }), 'Add the meat, put the tray in and wash your hands for 20 seconds.'],
      [passive('roast', 'Tray Roasted', 'Tray is out of the oven, on the stovetop', 1500), 'Roast, turning once.'],
      [meatGate('Thermometer in the thickest piece reads 165F / 74C'), GATE_STEP],
      [active('plate', 'Plated', 'All plates down, hands off', 120), 'Plate up.'],
    ],
    lanes: [lane('preheat', 'Oven heating', 'oven', 'load', 840)],
  },
  {
    id: 'pasta',
    name: 'Pasta',
    blurb: 'Water on, sauce built while it boils, tossed at the end.',
    tags: ['pasta', 'stovetop'],
    ingredients: [
      { item: 'Ground beef, or your main', qty: '500 g (1.1 lb)', safety: 'ground-meat' },
      { item: 'Pasta', qty: '400 g (14 oz)' },
      { item: 'Onion and garlic', qty: '1 onion, 3 cloves' },
      { item: 'Chopped tomatoes', qty: '2 cans (400 g / 14 oz each)' },
      { item: 'Olive oil', qty: '2 tbsp' },
    ],
    steps: [
      [active('water', 'Water On', 'Lid is on the salted water, burner on high', 60), 'Put the salted water on.'],
      [active('veg', 'Veg Chopped', 'All vegetables in bowls, knife down', 240), 'Chop the vegetables first, while the board is clean.'],
      [active('brown', 'Meat Browned', 'Hands are washed 20 s and the vegetables go into the browned meat', 480, { noGold: true }), 'Brown the meat. Wash your hands for 20 seconds after handling it raw.'],
      [active('sauce', 'Sauce Bubbling', 'Everything is in the pan and bubbles cover the surface', 300), 'Soften the vegetables, then add the tomatoes.'],
      [active('drop', 'Pasta Dropped', 'Pasta is under the boiling water', 45), 'Drop the pasta.'],
      [passive('drain', 'Pasta Drained', 'Pasta is in the colander', 660), 'Simmer the sauce while the pasta cooks.'],
      [meatGate('Thermometer in the middle of the sauce reads 165F / 74C'), 'Check the middle of the sauce. If it is under temperature, tap "Not yet" and keep simmering.'],
      [active('plate', 'Plated', 'All plates down, hands off', 120), 'Toss together and plate.'],
    ],
    lanes: [lane('boil', 'Water boiling', 'water', 'sauce', 720), lane('pasta', 'Pasta', 'drop', 'drain', 600)],
  },
  {
    id: 'tacos-burgers',
    name: 'Tacos or burgers',
    blurb: 'Toppings first, then cook the filling and build.',
    tags: ['stovetop'],
    ingredients: [
      { item: 'Ground beef, or your main', qty: '600 g (1.3 lb)', safety: 'ground-meat' },
      { item: 'Tortillas or buns', qty: '8 tortillas or 4 buns' },
      { item: 'Toppings', qty: 'your choice' },
      { item: 'Sauce', qty: 'to serve' },
    ],
    steps: [
      [active('toppings', 'Toppings Chopped', 'All toppings in bowls, knife down', 360), 'Chop the toppings first, while the board is clean.'],
      [active('sauce', 'Sauce Mixed', 'Sauce is in its serving bowl, spoon in', 120), 'Mix the sauce.'],
      [active('prep', 'Meat Seasoned', 'Seasoned or shaped meat on a tray, hands washed 20 s', 240, { noGold: true }), 'Season or shape the meat and wash your hands for 20 seconds.'],
      [active('cook', 'Meat Browned', 'Last piece is browned on both sides', 540), 'Cook the meat in a hot pan.'],
      [meatGate('Thermometer in the thickest part reads 165F / 74C'), GATE_STEP],
      [active('bread', 'Bread Warmed', 'Last tortilla or bun is out of the pan', 120), 'Warm the tortillas or toast the buns in a clean pan.'],
      [active('plate', 'Plated', 'All plates down, hands off', 150), 'Build and plate.'],
    ],
    lanes: [],
  },
  {
    id: 'soup-curry',
    name: 'Soup or curry',
    blurb: 'One pot: soften, bubble, simmer, serve.',
    tags: ['stovetop', 'one-pan'],
    ingredients: [
      { item: 'Chicken, or your main', qty: '600 g (1.3 lb)', safety: 'poultry' },
      { item: 'Onion, garlic and ginger', qty: '1 onion, 3 cloves, 1 thumb' },
      { item: 'Vegetables', qty: '400 g (14 oz)' },
      { item: 'Stock or coconut milk', qty: '800 ml (3 1/3 cups)' },
      { item: 'Spices', qty: '2 tbsp' },
    ],
    steps: [
      [active('veg', 'Veg Chopped', 'All vegetables in bowls, knife down', 360), 'Chop the vegetables first, while the board is clean.'],
      [active('prep', 'Meat Cut', `Cut meat in a bowl, ${HANDS}`, 240, { noGold: true }), 'Cut the meat, clear the raw board and wash your hands for 20 seconds.'],
      [active('base', 'Onions Softened', 'Spices go into the softened onions', 360), 'Soften the onions, then add the spices.'],
      [active('bubble', 'Pot Bubbling', 'Everything is in the pot and bubbles cover the surface', 300), 'Add the meat, vegetables and liquid and bring to a bubble.'],
      [passive('simmer', 'Pot Simmered', 'Burner is off and a fork goes into the biggest vegetable', 1200), 'Simmer until everything is tender.'],
      [meatGate('Thermometer in the thickest piece reads 165F / 74C'), GATE_STEP],
      [active('plate', 'Plated', 'All bowls down, hands off', 120), 'Ladle into bowls.'],
    ],
    lanes: [],
  },
];

/** For the template picker. */
export const TEMPLATES: { id: TemplateId; name: string; blurb: string }[] = TEMPLATE_LIST.map(
  ({ id, name, blurb }) => ({ id, name, blurb }),
);

function customId(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 40)
    .replace(/^-+|-+$/g, '');
  const suffix = Math.random().toString(36).slice(2, 8).padEnd(6, '0');
  return `custom/${slug || 'recipe'}-${suffix}`;
}

/** An editable first draft. Each call returns a fresh copy with its own id. */
export function draftFromTemplate(templateId: TemplateId, title: string): Recipe {
  const template = TEMPLATE_LIST.find((t) => t.id === templateId);
  if (!template) throw new Error(`Unknown template: ${templateId}`);
  const cleanTitle = title.trim() || `My ${template.name}`;
  return structuredClone({
    schemaVersion: 1,
    id: customId(cleanTitle),
    title: cleanTitle,
    serves: 4,
    tags: template.tags,
    source: { kind: 'custom', name: 'My recipe', url: null },
    ingredients: template.ingredients,
    startWhen: START_WHEN,
    method: template.steps.map(([, how]) => how),
    splits: template.steps.map(([split]) => split),
    lanes: template.lanes,
    splitsMadeBy: 'template',
  } satisfies Recipe);
}
