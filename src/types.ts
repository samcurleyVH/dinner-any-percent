export interface Step {
  id: string;
  /** Short name shown in the splitter. */
  name: string;
  /** When to hit the split. */
  doneWhen: string;
  /** Target length in seconds. An estimate until there is a PB. */
  target: number;
  how: string;
}

export interface Recipe {
  id: string;
  title: string;
  serves: number;
  tags: string[];
  ingredients: { item: string; qty: string }[];
  steps: Step[];
}

export type Look = 'splits' | 'hype';

export interface Run {
  id: string;
  /** A full copy, so old clips survive recipe edits. */
  recipe: Recipe;
  seed: string;
  random: boolean;
  attempt: number;
  /** Wall clock, so a page reload mid-dinner loses nothing. Null until the clock starts. */
  startedAt: number | null;
  /** Run time at each split so far, in ms. */
  splits: number[];
}
