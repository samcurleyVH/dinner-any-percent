import type { Recipe, Step } from '../../types';

type Entry = [step: Omit<Step, 'how'>, how: string];

export const step = (id: string, name: string, doneWhen: string, target: number): Omit<Step, 'how'> => ({ id, name, doneWhen, target });

export function recipe({ slug, steps, ...rest }: Omit<Recipe, 'id' | 'steps'> & { slug: string; steps: Entry[] }): Recipe {
  return { id: slug, ...rest, steps: steps.map(([s, how]) => ({ ...s, how })) };
}
