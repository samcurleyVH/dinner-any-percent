import { useState } from 'react';
import { getRecipe, recipeForSeed, rollSeed } from '../core/recipes/library';
import { createRun } from '../core/run';
import { go, type Shared } from './App';

export function RecipeScreen({ id, seed, runs, save }: Shared & { id: string; seed?: string }) {
  const recipe = getRecipe(id);
  const store = `groceries/${id}`;
  const [got, setGot] = useState<number[]>(() => JSON.parse(localStorage.getItem(store) ?? '[]') as number[]);
  const [copied, setCopied] = useState(false);
  if (!recipe) return <main><a href="#/">Back</a><p>That recipe doesn’t exist.</p></main>;

  const tick = (i: number) => {
    const next = got.includes(i) ? got.filter((n) => n !== i) : [...got, i];
    localStorage.setItem(store, JSON.stringify(next));
    setGot(next);
  };
  const copy = async () => {
    await navigator.clipboard.writeText([recipe.title, ...recipe.ingredients.map((x) => `- ${x.item}, ${x.qty}`)].join('\n'));
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  const record = async () => {
    const run = createRun(recipe, seed ?? `SS-${recipe.id.toUpperCase()}`, seed !== undefined, runs, Date.now());
    await save(run);
    localStorage.removeItem(store);
    go(`/record/${run.id}`);
  };
  const reroll = () => { const next = rollSeed(); go(`/recipe/${recipeForSeed(next).id}/${next}`); };

  return (
    <main>
      <nav><a href="#/">All recipes</a>{seed && <button type="button" onClick={reroll}>Reroll</button>}</nav>
      <h1>{recipe.title}</h1>
      {seed && <p className="dim">seed {seed}</p>}
      <div className="row"><h2>Groceries</h2><button type="button" onClick={() => void copy()}>{copied ? 'Copied' : 'Copy list'}</button></div>
      <ul className="groceries">
        {recipe.ingredients.map((x, i) => (
          <li key={x.item}><label><input type="checkbox" checked={got.includes(i)} onChange={() => tick(i)} /><b>{x.item}</b><span>{x.qty}</span></label></li>
        ))}
      </ul>
      <h2>Splits</h2>
      <ol className="steps">{recipe.steps.map((s) => <li key={s.id}><b>{s.name}</b><p>{s.how}</p></li>)}</ol>
      <div className="dock"><button type="button" className="big rec" onClick={() => void record()}>Record</button></div>
    </main>
  );
}
