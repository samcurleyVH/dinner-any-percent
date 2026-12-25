import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { split, startRun, createRun } from '../core/run';
import { gate, makeRecipe, makeRun, makeSplit, plain, seed, T0 } from '../core/testHelpers';
import type { Recipe, Run } from '../core/types';
import { RECIPES } from '../recipes/library';
import { AppStore } from './appStore';
import { memoryBackend } from './backend';
import { makeBackup, parseBackup, planRestore, restoreWrites, type Backup } from './backup';

const custom = (recipe: Recipe): Recipe => ({ ...recipe, id: 'custom/mine', source: { kind: 'custom', name: 'Me', url: null } });
const gated = custom(makeRecipe([makeSplit('a', 60), gate('temp', 30, false), makeSplit('plate', 60)]));

async function open(backend = memoryBackend()) {
  const store = new AppStore(backend);
  await store.load();
  return store;
}

describe('AppStore', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('has every split after the app is closed and opened again', async () => {
    const backend = memoryBackend();
    const store = await open(backend);
    const plan = store.addPlan(seed, plain, T0);
    let run = startRun(createRun({ recipe: plan.recipe, seed, pastRuns: [], now: T0 }), T0);
    store.startRun(plan.id, run);
    run = split(run, T0 + 5000);
    store.saveRun(run);
    // No waiting in between: the write has already been handed over when saveRun returns.
    const reopened = await open(backend);
    expect(reopened.getState().runs).toEqual([run]);
    expect(reopened.getState().plans).toEqual([]);
  });

  it('keeps going when saving fails, says so, and catches up', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const backend = memoryBackend();
    const store = await open(backend);
    const run = makeRun(plain, [10, 20]);
    backend.failing = true;
    store.saveRun(run);
    await vi.advanceTimersByTimeAsync(0);
    expect(store.getState()).toMatchObject({ unsaved: true, runs: [run] });

    // A reload from another tab must not drop what is still waiting to be written.
    await store.load();
    expect(store.getState().runs).toEqual([run]);

    backend.failing = false;
    await vi.advanceTimersByTimeAsync(3000);
    expect(store.getState().unsaved).toBe(false);
    expect((await open(backend)).getState().runs).toEqual([run]);
  });

  it('lists a seed once, and starts its temperature check unconfirmed', async () => {
    const store = await open();
    const confirmed = structuredClone(gated);
    confirmed.splits[1]!.gate!.confirmedByCook = true;
    const plan = store.addPlan(seed, confirmed, T0);
    expect(plan.recipe.splits[1]!.gate!.confirmedByCook).toBe(false);
    expect(store.addPlan(seed, confirmed, T0 + 1)).toBe(plan);
    expect(store.getState().plans).toHaveLength(1);
  });

  it('brings "up next" up to date when its recipe is edited', async () => {
    const store = await open();
    const plan = store.addPlan(seed, gated, T0);
    const ready = structuredClone({ ...plan, have: [0] });
    ready.recipe.splits[1]!.gate!.confirmedByCook = true;
    store.savePlan(ready);

    store.saveRecipe({ ...gated, title: 'New name' });
    const renamed = store.getState().plans[0]!;
    expect(renamed.recipe.title).toBe('New name');
    expect(renamed.recipe.splits[1]!.gate!.confirmedByCook).toBe(true);
    expect(renamed.have).toEqual([0]);

    const hotter = structuredClone(gated);
    hotter.splits[1]!.gate!.minF = 170;
    hotter.ingredients = [{ item: 'Duck', qty: '1' }];
    store.saveRecipe(hotter);
    const changed = store.getState().plans[0]!;
    expect(changed.recipe.splits[1]!.gate!.confirmedByCook).toBe(false);
    expect(changed.have).toEqual([]);
  });

  it('can save a frozen bundled recipe as a plan', async () => {
    const store = await open();
    expect(() => store.addPlan(seed, RECIPES[0]!, T0)).not.toThrow();
  });

  it('drops the video edit with its run', async () => {
    const store = await open();
    const run = makeRun(plain, [1, 2, 3, 4]);
    store.saveRun(run);
    store.saveVideoEdit({ schemaVersion: 1, runId: run.id, updatedAt: 1, layout: 'wide' });
    expect(store.getVideoEdit(run.id)?.layout).toBe('wide');
    store.removeRun(run.id);
    expect(store.getVideoEdit(run.id)).toBeNull();
  });
});

describe('backup', () => {
  async function filled() {
    const store = await open();
    store.saveRun(makeRun(plain, [10, null, 30, 40]));
    store.saveRun(makeRun(plain, [10, 20]));
    store.saveRecipe(gated);
    store.addPlan(seed, RECIPES[0]!, Date.now());
    store.saveSettings({ showName: 'Hot Pans' });
    store.saveVideoEdit({
      schemaVersion: 1,
      runId: store.getState().runs[0]!.id,
      updatedAt: 1,
      sync: { anchors: [{ videoMs: 0, runMs: 0 }, { videoMs: 9, runMs: 40_000 }] },
    });
    return store;
  }
  const exported = (store: AppStore) => JSON.stringify(makeBackup(store.getState(), new Date(T0)));
  const parsed = (json: string): Backup => {
    const result = parseBackup(json);
    if (!result.backup) throw new Error(result.error);
    return result.backup;
  };

  it('restores everything into an empty app', async () => {
    const source = await filled();
    const target = await open();
    const plan = planRestore(parsed(exported(source)), target.getState());
    await target.write(...restoreWrites(plan, target.getState(), false));
    expect(target.getState()).toEqual(source.getState());
  });

  it('changes nothing when restored twice', async () => {
    const store = await filled();
    const plan = planRestore(parsed(exported(store)), store.getState());
    expect(plan.alreadyHere).toBe(5);
    expect(restoreWrites(plan, store.getState(), true)).toEqual([]);
  });

  it('never overwrites a different run unless asked', async () => {
    const store = await filled();
    const old = parsed(exported(store));
    const mine: Run = { ...store.getState().runs[0]!, attempt: 99 };
    store.saveRun(mine);
    const plan = planRestore(old, store.getState());
    expect(plan.different.runs).toHaveLength(1);
    expect(restoreWrites(plan, store.getState(), false)).toEqual([]);
    expect(restoreWrites(plan, store.getState(), true)).toHaveLength(1);
  });

  it('keeps a show name the cook has set', async () => {
    const old = parsed(exported(await filled()));
    const store = await open();
    store.saveSettings({ showName: 'Mine' });
    expect(planRestore(old, store.getState()).showName).toBeNull();
  });

  it('does not bring back a dinner that has been cooked since, but keeps a later one', async () => {
    const store = await open();
    const plan = store.addPlan(seed, plain, T0);
    const backup = parsed(exported(store));
    const cookedAt = (ms: number) => ({ ...store.getState(), plans: [], runs: [{ ...makeRun(plain, [1]), startedAt: ms }] });
    expect(planRestore(backup, cookedAt(T0 + 1)).added.plans).toEqual([]);
    expect(planRestore(backup, cookedAt(T0 - 1)).added.plans).toMatchObject([{ key: plan.id }]);
  });

  it.each<[string, (b: Backup) => void, RegExp]>([
    ['another app', (b) => { (b as { app: string }).app = 'x'; }, /not a Dinner Speedrun backup/],
    ['another version', (b) => { (b as { backupVersion: number }).backupVersion = 2; }, /different version/],
    ['a missing list', (b) => { delete (b as Partial<Backup>).recipes; }, /recipes should be a list/],
    ['times out of order', (b) => { b.runs[1]!.times[2]!.atMs = 1; }, /earlier than the split before/],
    ['a time that is text', (b) => { (b.runs[1]!.times[0] as { atMs: unknown }).atMs = '9'; }, /runs\[2\]\.times\[1\]\.atMs/],
    ['a changed recipe', (b) => { b.runs[0]!.recipe.splits[0]!.doneWhen = 'x'; }, /does not match its own recipe/],
    ['a false finish', (b) => { b.runs[0]!.status = 'finished'; }, /times disagree/],
    ['a gate with no temperature', (b) => { delete b.recipes[0]!.splits[1]!.gate; }, /without a temperature/],
  ])('refuses a file with %s', async (_name, damage, message) => {
    const backup = JSON.parse(exported(await filled())) as Backup;
    damage(backup);
    expect(parseBackup(JSON.stringify(backup)).error).toMatch(message);
  });

  it('refuses a file that was cut short, or is not an object', async () => {
    expect(parseBackup(exported(await filled()).slice(0, -20)).error).toMatch(/not readable/);
    expect(parseBackup('null').error).toMatch(/not a Dinner/);
  });
});
