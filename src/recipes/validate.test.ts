import { describe, expect, it } from 'vitest';
import type { Recipe } from '../core/types';
import { getRecipe } from './library';
import { draftFromTemplate, TEMPLATES } from './templates';
import { validateRecipe } from './validate';

function edited(id: string, change: (r: Recipe) => void): Recipe {
  const copy = structuredClone(getRecipe(id)!);
  change(copy);
  return copy;
}
const errors = (r: Recipe) => validateRecipe(r).filter((p) => p.level === 'error').map((p) => p.message);
const warnings = (r: Recipe) => validateRecipe(r).filter((p) => p.level === 'warning').map((p) => p.message);
const gateOf = (r: Recipe) => r.splits.find((s) => s.kind === 'gate')!;

const MARSALA = 'core/chicken-marsala';
const CHOPS = 'core/pork-chops-cider-apples';

describe('split rules', () => {
  it.each<[string, (r: Recipe) => void, RegExp]>([
    ['too few', (r) => { r.lanes = []; r.splits = r.splits.slice(-4); }, /Only 4 splits/],
    ['too many', (r) => { r.splits.unshift({ ...r.splits[0]!, id: 'x', name: 'Extra Split' }); }, /too many/],
    ['long name', (r) => { r.splits[1]!.name = 'Nineteen Characters'; }, /19 characters/],
    ['repeated name', (r) => { r.splits[1]!.name = 'water on'; }, /used twice/],
    ['empty name', (r) => { r.splits[1]!.name = ' '; }, /needs a name/],
    ['no done-when', (r) => { r.splits[1]!.doneWhen = ''; }, /done when/],
    ['last not Plated', (r) => { r.splits.at(-1)!.name = 'Served Up'; }, /"Plated"/],
    ['zero target', (r) => { r.splits[1]!.target = 0; }, /above zero/],
  ])('%s', (_name, change, message) => {
    expect(errors(edited(MARSALA, change)).join('\n')).toMatch(message);
  });

  it('accepts a name of exactly 18 characters', () => {
    expect(errors(edited(MARSALA, (r) => { r.splits[1]!.name = 'Eighteen Character'; }))).toEqual([]);
  });

  it('only warns about style', () => {
    const r = edited(MARSALA, (x) => { x.splits[3]!.name = 'Fried'; x.splits[3]!.doneWhen = 'Cook until golden'; });
    expect(errors(r)).toEqual([]);
    expect(warnings(r)).toHaveLength(2);
  });
});

describe('food safety', () => {
  it('needs a gate when there is meat or fish', () => {
    for (const id of [MARSALA, CHOPS, 'core/cheeseburgers', 'core/fish-tacos']) {
      const r = edited(id, (x) => { x.splits = x.splits.filter((s) => s.kind !== 'gate'); });
      expect(errors(r).join(), id).toMatch(/no temperature check/);
    }
  });

  it.each([[MARSALA, 164, 74], [MARSALA, 165, 73], ['core/cheeseburgers', 159, 71], [CHOPS, 144, 63], ['core/fish-tacos', 140, 60], [MARSALA, NaN, 74]])(
    '%s rejects a gate at %dF / %dC', (id, minF, minC) => {
      const r = edited(id, (x) => { Object.assign(gateOf(x).gate!, { minF, minC }); });
      expect(errors(r).join()).toMatch(/too low/);
    });

  it('uses the hottest requirement when meats are mixed', () => {
    const r = edited('core/fish-tacos', (x) => { x.ingredients.push({ item: 'Chicken', qty: '1', safety: 'poultry' }); });
    expect(errors(r).join()).toMatch(/165F/);
  });

  it('needs a gate to carry a temperature', () => {
    expect(errors(edited(MARSALA, (r) => { delete gateOf(r).gate; })).join()).toMatch(/no temperature/);
  });

  it('needs a 3 minute rest after a whole cut at 145F, but not at 160F', () => {
    const noRest = (r: Recipe) => r.splits.forEach((s) => { delete s.minSeconds; });
    expect(errors(edited(CHOPS, noRest)).join()).toMatch(/rest for 3 minutes/);
    expect(errors(edited(CHOPS, (r) => { noRest(r); Object.assign(gateOf(r).gate!, { minF: 160, minC: 71 }); }))).toEqual([]);
  });

  it('warns about meat that is not marked, but not about stock or sauce', () => {
    const add = (item: string) => warnings(edited('core/mushroom-risotto', (r) => { r.ingredients.push({ item, qty: '1' }); }));
    expect(add('Chicken thighs').join()).toMatch(/sounds like meat/);
    expect(add('Chicken stock')).toEqual([]);
    expect(add('Fish sauce')).toEqual([]);
  });

  it('does not report an unconfirmed gate', () => {
    expect(validateRecipe(getRecipe(MARSALA)!)).toEqual([]);
  });
});

describe('lanes', () => {
  it.each<[string, (r: Recipe) => void, RegExp]>([
    ['missing start', (r) => { r.lanes[0]!.startsAfter = 'gone'; }, /no longer exists/],
    ['missing end', (r) => { r.lanes[0]!.neededBy = 'gone'; }, /no longer exists/],
    ['out of order', (r) => { r.lanes[0]!.startsAfter = 'plate'; }, /does not come after/],
    ['same split', (r) => { r.lanes[0]!.startsAfter = r.lanes[0]!.neededBy; }, /does not come after/],
  ])('%s', (_name, change, message) => {
    expect(errors(edited(MARSALA, change)).join()).toMatch(message);
  });

  it('warns when the cook would be left waiting', () => {
    expect(warnings(edited(MARSALA, (r) => { r.lanes[1]!.duration = 1200; })).join()).toMatch(/waiting/);
  });
});

describe('templates', () => {
  it.each(TEMPLATES.map((t) => t.id))('%s gives a valid, editable draft', (id) => {
    const draft = draftFromTemplate(id, '  Friday Dinner ');
    expect(validateRecipe(draft)).toEqual([]);
    expect(draft).toMatchObject({ title: 'Friday Dinner', splitsMadeBy: 'template', source: { kind: 'custom' } });
    expect(draft.id).toMatch(/^custom\/friday-dinner-/);
    expect(gateOf(draft).gate).toEqual({ type: 'temperature', minF: 165, minC: 74, confirmedByCook: false });

    draft.splits[0]!.name = 'Changed';
    expect(draftFromTemplate(id, 'x').splits[0]!.name).not.toBe('Changed');
  });
});
