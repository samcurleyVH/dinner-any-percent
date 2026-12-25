import type { Recipe, Run } from '../core/types';
import type { AppState } from './appStore';
import type { TableName, Write } from './backend';
import { checkPlan, checkRecipe, checkRun, checkSettings, checkVideoEdit, list, shape } from './check';
import { DEFAULT_SETTINGS, type Plan, type Settings, type VideoEdit } from './types';

const APP = 'dinner-speedrun';
const VERSION = 1;

export interface Backup {
  app: typeof APP;
  backupVersion: typeof VERSION;
  exportedAt: string;
  settings: Settings;
  runs: Run[];
  recipes: Recipe[];
  plans: Plan[];
  videoEdits: VideoEdit[];
}

export function makeBackup(state: AppState, now: Date): Backup {
  return {
    app: APP,
    backupVersion: VERSION,
    exportedAt: now.toISOString(),
    settings: state.settings,
    runs: state.runs,
    recipes: state.recipes,
    plans: state.plans,
    videoEdits: [...state.videoEdits.values()],
  };
}

const checkContents = shape({
  settings: checkSettings,
  runs: list(checkRun),
  recipes: list(checkRecipe),
  plans: list(checkPlan),
  videoEdits: list(checkVideoEdit),
});

export type ParsedBackup = { backup: Backup; error: null } | { backup: null; error: string };

/** Refuses the whole file if any part is damaged, so a restore is never half right. */
export function parseBackup(json: string): ParsedBackup {
  const fail = (error: string): ParsedBackup => ({ backup: null, error });
  let data: { app?: unknown; backupVersion?: unknown } | null;
  try {
    data = JSON.parse(json);
  } catch {
    return fail('This file is not readable JSON. It may be cut short, or not a backup.');
  }
  if (data?.app !== APP) return fail('This is not a Dinner Speedrun backup.');
  if (data.backupVersion !== VERSION) return fail('This backup was made by a different version of the app.');
  const problem = checkContents(data, 'backup');
  if (problem) return fail(`The backup is damaged: ${problem.replace('backup.', '')}.`);
  return { backup: data as Backup, error: null };
}

export type RestoreTable = Exclude<TableName, 'meta'>;

export interface RestorePlan {
  /** In the backup but not here. */
  added: Record<RestoreTable, Write[]>;
  /** Here and in the backup, but not the same. Left alone unless the cook says otherwise. */
  different: Record<RestoreTable, Write[]>;
  alreadyHere: number;
  /** Set only when the name here is still the default. */
  showName: string | null;
}

/** Same content, whatever order the keys are in. */
function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) =>
    typeof v === 'object' && v !== null && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)))
      : v,
  );
}

/** Works out what a restore would do, without doing it. */
export function planRestore(backup: Backup, state: AppState): RestorePlan {
  const plan: RestorePlan = {
    added: { runs: [], recipes: [], plans: [], videoEdits: [] },
    different: { runs: [], recipes: [], plans: [], videoEdits: [] },
    alreadyHere: 0,
    showName:
      state.settings.showName === DEFAULT_SETTINGS.showName && backup.settings.showName !== DEFAULT_SETTINGS.showName
        ? backup.settings.showName
        : null,
  };
  const compare = <T>(table: RestoreTable, incoming: readonly T[], here: readonly T[], keyOf: (item: T) => string) => {
    const existing = new Map(here.map((item) => [keyOf(item), item]));
    for (const value of incoming) {
      const key = keyOf(value);
      const mine = existing.get(key);
      if (mine === undefined) plan.added[table].push({ table, key, value });
      else if (canonical(mine) === canonical(value)) plan.alreadyHere += 1;
      else plan.different[table].push({ table, key, value });
    }
  };
  compare('runs', backup.runs, state.runs, (r) => r.id);
  compare('recipes', backup.recipes, state.recipes, (r) => r.id);
  // A dinner that was up next in the backup may have been cooked since. Set seeds reuse their
  // code, so only a run started after the plan was made counts.
  const cooked = (p: Plan) =>
    state.runs.some(
      (r) => r.seed.code === p.seed.code && r.recipe.id === p.recipe.id && (r.startedAt ?? 0) >= p.createdAt,
    );
  compare(
    'plans',
    backup.plans.filter((p) => !cooked(p)),
    state.plans,
    (p) => p.id,
  );
  compare('videoEdits', backup.videoEdits, [...state.videoEdits.values()], (e) => e.runId);
  return plan;
}

export function restoreWrites(plan: RestorePlan, state: AppState, useBackupWhereDifferent: boolean): Write[] {
  return [
    ...Object.values(plan.added).flat(),
    ...(useBackupWhereDifferent ? Object.values(plan.different).flat() : []),
    ...(plan.showName === null
      ? []
      : [{ table: 'meta' as const, key: 'settings', value: { ...state.settings, showName: plan.showName } }]),
  ];
}
