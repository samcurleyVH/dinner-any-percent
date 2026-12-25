import type { LayoutId, Recipe, Seed, SyncMap } from '../core/types';

export interface Settings {
  /** Shown at the top of the video overlay. */
  showName: string;
}

export const DEFAULT_SETTINGS: Settings = { showName: 'Dinner Speedrun' };

/** A drawn dinner that has not been cooked yet ("up next"). It becomes a Run when the clock starts. */
export interface Plan {
  schemaVersion: 1;
  id: string;
  seed: Seed;
  /** The cook's copy. Gate confirmations are stored here, never in the library. */
  recipe: Recipe;
  createdAt: number;
  /** Indexes of the ingredients already ticked off. */
  have: number[];
}

/** The roll on the home screen. Kept so a page reload can't be used as a free reroll. */
export interface Draw {
  seed: Seed;
}

/**
 * Video edit settings for one run, written by the studio. Settings only: the footage itself is
 * never stored, so `footage` just helps recognise the same file when it is picked again.
 */
export interface VideoEdit {
  schemaVersion: 1;
  runId: string;
  updatedAt: number;
  footage?: { name: string; size: number; lastModified: number; durationMs: number };
  sync?: SyncMap;
  layout?: LayoutId;
  /** Positions in the footage. See TimelineInput in core/sync.ts. */
  trimStartMs?: number;
  trimEndMs?: number;
  playbackRate?: number;
  /** Results card over the end of the video. Vertical layouts only. */
  finalCard?: boolean;
  keepSound?: boolean;
  /** Marks in `sync` that the app guessed and the user has not set yet. */
  guessed?: { start: boolean; finish: boolean };
}
