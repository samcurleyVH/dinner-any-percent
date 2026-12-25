import { splitsKey } from '../core/run';
import type { Recipe, Run, Seed } from '../core/types';
import { setSeed } from '../recipes/seed';
import { applyWrites, emptyTables, type Backend, type TableName, type Tables, type Write } from './backend';
import { DEFAULT_SETTINGS, type Draw, type Plan, type Settings, type VideoEdit } from './types';

export interface AppState {
  /** Newest first. */
  runs: Run[];
  /** The cook's own recipes, by title. Bundled ones are in src/recipes. */
  recipes: Recipe[];
  /** Newest first. */
  plans: Plan[];
  videoEdits: ReadonlyMap<string, VideoEdit>;
  settings: Settings;
  draw: Draw | null;
  /** True while something could not be written. The store keeps trying. */
  unsaved: boolean;
}

const RETRY_MS = 3000;

const put = (table: TableName, key: string, value: unknown): Write => ({ table, key, value });
const remove = (table: TableName, key: string): Write => ({ table, key, value: undefined });

function withoutConfirmations(recipe: Recipe): Recipe {
  const copy = structuredClone(recipe);
  for (const split of copy.splits) if (split.gate) split.gate.confirmedByCook = false;
  return copy;
}

/**
 * Everything the app remembers. Changes show at once and are written straight away; a failed
 * write is kept and retried, so a storage problem never stops a run.
 */
export class AppStore {
  private tables: Tables = emptyTables();
  private state: AppState = this.snapshot(false);
  private listeners = new Set<() => void>();
  private pending = new Map<string, Write>();
  private retry: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly backend: Backend) {
    backend.onOutsideChange?.(() => void this.load().catch(() => {}));
  }

  async load(): Promise<void> {
    const tables = await this.backend.readAll();
    // Anything not yet written is newer than what the database holds.
    applyWrites(tables, [...this.pending.values()]);
    this.tables = tables;
    this.changed();
  }

  // Arrow functions, so React's useSyncExternalStore can take them directly.
  getState = (): AppState => this.state;
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  // ---------- Dinners not cooked yet ----------

  /** Saves a dinner as "up next". The same seed is never listed twice. */
  addPlan(seed: Seed, recipe: Recipe, now = Date.now()): Plan {
    const existing = this.state.plans.find((p) => p.seed.code === seed.code && p.recipe.id === recipe.id);
    if (existing) return existing;
    const plan: Plan = {
      schemaVersion: 1,
      id: `${now.toString(36)}-${seed.code}`,
      seed: { ...seed },
      recipe: withoutConfirmations(recipe),
      createdAt: now,
      have: [],
    };
    void this.write(put('plans', plan.id, plan));
    return plan;
  }

  /** A hand-picked dinner: the same recipe always gets the same seed. */
  addSetSeedPlan(recipe: Recipe): Plan {
    return this.addPlan(setSeed(recipe.id), recipe);
  }

  savePlan(plan: Plan): void {
    void this.write(put('plans', plan.id, plan));
  }

  removePlan(id: string): void {
    void this.write(remove('plans', id));
  }

  setDraw(draw: Draw | null): void {
    void this.write(draw ? put('meta', 'draw', draw) : remove('meta', 'draw'));
  }

  // ---------- Runs ----------

  /** Swaps the plan for its started run in one step, so a crash leaves one or the other. */
  startRun(planId: string, run: Run): void {
    void this.write(put('runs', run.id, run), remove('plans', planId));
  }

  saveRun(run: Run): void {
    void this.write(put('runs', run.id, run));
  }

  removeRun(id: string): void {
    void this.write(remove('runs', id), remove('videoEdits', id));
  }

  // ---------- Recipes ----------

  /** Saves one of the cook's recipes, and brings any "up next" copy of it up to date. */
  saveRecipe(recipe: Recipe): void {
    const plans = this.state.plans
      .filter((p) => p.recipe.id === recipe.id)
      .map((plan) => {
        const sameFood = JSON.stringify(plan.recipe.ingredients) === JSON.stringify(recipe.ingredients);
        const sameSplits = splitsKey(plan.recipe) === splitsKey(recipe);
        const fresh = withoutConfirmations(recipe);
        if (sameSplits) {
          fresh.splits.forEach((s, i) => {
            if (s.gate) s.gate.confirmedByCook = plan.recipe.splits[i]?.gate?.confirmedByCook ?? false;
          });
        }
        return put('plans', plan.id, { ...plan, recipe: fresh, have: sameFood ? plan.have : [] });
      });
    void this.write(put('recipes', recipe.id, recipe), ...plans);
  }

  removeRecipe(id: string): void {
    void this.write(remove('recipes', id));
  }

  // ---------- Video edits and settings ----------

  getVideoEdit(runId: string): VideoEdit | null {
    return this.state.videoEdits.get(runId) ?? null;
  }

  saveVideoEdit(edit: VideoEdit): void {
    void this.write(put('videoEdits', edit.runId, edit));
  }

  saveSettings(settings: Settings): void {
    void this.write(put('meta', 'settings', settings));
  }

  // ---------- Writing ----------

  /** Several changes as one step. Resolves true once they are safely stored. */
  write(...writes: Write[]): Promise<boolean> {
    applyWrites(this.tables, writes);
    for (const w of writes) this.pending.set(`${w.table}/${w.key}`, w);
    const saved = this.flush();
    this.changed();
    return saved;
  }

  private async flush(): Promise<boolean> {
    if (this.retry !== null) clearTimeout(this.retry);
    this.retry = null;
    const batch = [...this.pending];
    let failed = false;
    try {
      await this.backend.write(batch.map(([, w]) => w));
      // A newer write to the same key may have been queued meanwhile. Leave that one alone.
      for (const [key, w] of batch) if (this.pending.get(key) === w) this.pending.delete(key);
    } catch (error) {
      failed = true;
      console.error('Could not save', error);
      this.retry ??= setTimeout(() => void this.flush(), RETRY_MS);
    }
    const unsaved = this.pending.size > 0 && (failed || this.state.unsaved);
    if (unsaved !== this.state.unsaved) this.changed(unsaved);
    return !failed;
  }

  private changed(unsaved = this.state.unsaved): void {
    this.state = this.snapshot(unsaved);
    for (const listener of this.listeners) listener();
  }

  private snapshot(unsaved: boolean): AppState {
    const { runs, recipes, plans, videoEdits, meta } = this.tables;
    return {
      runs: ([...runs.values()] as Run[]).sort((a, b) => (b.startedAt ?? 0) - (a.startedAt ?? 0)),
      recipes: ([...recipes.values()] as Recipe[]).sort((a, b) => a.title.localeCompare(b.title)),
      plans: ([...plans.values()] as Plan[]).sort((a, b) => b.createdAt - a.createdAt),
      videoEdits: new Map(videoEdits as Map<string, VideoEdit>),
      settings: { ...DEFAULT_SETTINGS, ...(meta.get('settings') as Partial<Settings> | undefined) },
      draw: (meta.get('draw') as Draw | undefined) ?? null,
      unsaved,
    };
  }
}
