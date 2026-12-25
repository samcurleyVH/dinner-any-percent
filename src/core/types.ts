/**
 * Shared contract. Every module builds against this file.
 * Clock rules: `runMs` is real cooking time since the run started.
 * `videoMs` is a position in the source footage. `outMs` is a position in the exported video.
 */

// ---------- Recipes ----------

export type SplitKind = 'active' | 'passive' | 'gate';

export interface Gate {
  type: 'temperature';
  minF: number;
  minC: number;
  /** False until the cook has confirmed the temperature. A run cannot start while false. */
  confirmedByCook: boolean;
}

export interface Split {
  id: string;
  /** At most 18 characters, unique in the recipe. */
  name: string;
  /** One physical event a camera could see. */
  doneWhen: string;
  /** Target length of this segment, in seconds. */
  target: number;
  kind: SplitKind;
  /** Never award a gold here (gates, raw-meat handling). */
  noGold?: boolean;
  /** Enforced minimum segment length, such as a simmer or a rest. */
  minSeconds?: number;
  /** Required when kind is 'gate'. */
  gate?: Gate;
}

/** A background job with its own countdown. Lanes are not splits. */
export interface Lane {
  id: string;
  name: string;
  startsAfter: string; // split id
  neededBy: string; // split id
  duration: number; // seconds
}

export interface Ingredient {
  item: string;
  qty: string;
  safety?: 'poultry' | 'ground-meat' | 'whole-cut' | 'fish' | 'egg';
}

export interface Recipe {
  schemaVersion: 1;
  id: string; // "core/chicken-marsala"
  title: string;
  serves: number;
  tags: string[];
  source: { kind: 'bundled' | 'custom'; name: string; url: string | null };
  ingredients: Ingredient[];
  startWhen: string;
  method: string[];
  splits: Split[];
  lanes: Lane[];
  splitsMadeBy: 'hand' | 'template';
}

// ---------- Seeds ----------

export type ModeId = 'random-recipe' | 'set-seed' | 'daily-seed';

export interface Mode {
  id: ModeId;
  name: string; // "Random Recipe"
  blurb: string;
}

export interface Seed {
  /** "RR-C1-7F3K9Q". Set seeds have a code too, but kind is 'set'. */
  code: string;
  mode: ModeId;
  pool: string; // "core-1"
  kind: 'random' | 'set' | 'daily';
  rerolls: number;
}

// ---------- Runs ----------

export interface SplitTime {
  splitId: string;
  /** Null when the split was skipped. Gates and the last split can never be skipped. */
  atMs: number | null;
}

export type RunStatus = 'ready' | 'running' | 'finished' | 'reset';

export interface Run {
  schemaVersion: 1;
  id: string;
  seed: Seed;
  /** Full copy, so old runs survive recipe edits. */
  recipe: Recipe;
  /** Runs are only comparable when this matches. See splitsKey() in core/run.ts. */
  splitsKey: string;
  attempt: number; // 1-based, per splitsKey
  status: RunStatus;
  /** Epoch ms from the wall clock. Survives a page reload mid-run. */
  startedAt: number | null;
  /** One per completed or skipped split, in recipe order. */
  times: SplitTime[];
}

// ---------- Comparison ----------

export interface Comparison {
  /** PAR = recipe targets, used until a finished run exists. */
  label: 'PAR' | 'PB';
  /** Cumulative times by split index. Null where the PB run skipped a split. */
  splitMs: (number | null)[];
  /** Best segment by split index, null when unknown or noGold. */
  bestSegmentMs: (number | null)[];
  finishedRuns: number;
}

// ---------- Video sync ----------

/** Pairs a moment in the footage with a moment in the run. */
export interface Anchor {
  videoMs: number;
  runMs: number;
}

export interface SyncMap {
  /** Sorted, at least two (run start and run finish). Linear in between. */
  anchors: Anchor[];
}

// ---------- Overlay ----------

/** The overlay renderer maps each role to a colour. Logic code never names colours. */
export type TimeRole =
  | 'aheadGaining'
  | 'aheadLosing'
  | 'behindGaining'
  | 'behindLosing'
  | 'gold'
  | 'pb'
  | 'neutral'
  | 'notRunning';

export interface OverlayRow {
  name: string;
  state: 'done' | 'skipped' | 'current' | 'upcoming';
  kind: SplitKind;
  /** Done rows: this run's cumulative time. Others: the comparison time. */
  timeMs: number | null;
  deltaMs: number | null;
  deltaRole: TimeRole;
  /** Gate passed: draw a tick, never a delta or gold. */
  tick: boolean;
}

/** Everything needed to draw one frame. Pure data: same view in, same pixels out. */
export interface OverlayView {
  showName: string;
  category: string; // "Random Recipe"
  recipeTitle: string;
  seedCode: string;
  seedKind: Seed['kind'];
  attempt: number;
  comparisonLabel: 'PAR' | 'PB';
  comparisonFinalMs: number | null;
  phase: 'before' | 'running' | 'finished';
  timerMs: number;
  timerRole: TimeRole;
  rows: OverlayRow[];
  currentIndex: number; // -1 before the start, rows.length after the finish
  /** Row to highlight because it was just completed, else null. */
  flashIndex: number | null;
  liveDeltaMs: number | null;
  previousSegment: { deltaMs: number; role: TimeRole } | null;
  /** Null on a first run: hide the field, do not draw a dash. */
  sumOfBestMs: number | null;
  bestPossibleMs: number | null;
  possibleTimeSaveMs: number | null;
  /** Footage speed-up at this moment, such as 30 for "30x". Null in the live timer. */
  speed: number | null;
}

export type LayoutId = 'wide' | 'vertical-full' | 'vertical-boxed';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LayoutInfo {
  id: LayoutId;
  width: number;
  height: number;
  /** Where the footage goes. The caller draws the footage, then the overlay on top. */
  footage: Rect;
  footageFit: 'cover' | 'contain';
}
