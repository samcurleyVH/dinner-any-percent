import type { FilmInput } from './film';

/** What the page and the worker say to each other. */

export interface ExportJob {
  kind: 'export';
  file: File;
  film: FilmInput;
  sound: boolean;
  /** Name of the file to write in the export folder. See exportFiles.ts. */
  saveAs: string;
}

export interface SearchJob {
  kind: 'search';
  file: File;
  runMs: number;
  colors: { start: string; finish: string };
}

export type Job = ExportJob | SearchJob;

export interface ExportDone {
  bytes: number;
}

export type Guess = { startMs: number; finishMs: number } | null;

export type ToWorker = Job | { kind: 'cancel' };

export type FromWorker =
  | { kind: 'progress'; done: number; total: number }
  | { kind: 'done'; result: ExportDone | Guess }
  | { kind: 'cancelled' }
  | { kind: 'failed'; message: string };
