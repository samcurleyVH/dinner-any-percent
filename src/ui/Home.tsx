import { RECIPES, recipeForSeed, rollSeed } from '../core/recipes/library';
import { clock, finalMs, isFinished } from '../core/run';
import { go, type Shared } from './App';

export function Home({ runs, remove }: Shared) {
  const started = runs.filter((r) => r.startedAt !== null).sort((a, b) => b.startedAt! - a.startedAt!);
  const roll = () => { const seed = rollSeed(); go(`/recipe/${recipeForSeed(seed).id}/${seed}`); };
  const pb = (id: string) => Math.min(...started.filter((r) => r.recipe.id === id).map((r) => finalMs(r) ?? Infinity));
  return (
    <main>
      <h1>Dinner Speedrun</h1>
      <button type="button" className="big" onClick={roll}>Random recipe</button>
      <ul className="recipes">
        {RECIPES.map((r) => (
          <li key={r.id}>
            <a href={`#/recipe/${r.id}`}>
              <b>{r.title}</b>
              <span>{Number.isFinite(pb(r.id)) ? `PB ${clock(pb(r.id))}` : `~${Math.round(r.steps.reduce((a, s) => a + s.target, 0) / 60)} min`}</span>
            </a>
          </li>
        ))}
      </ul>
      {started.length > 0 && (
        <>
          <h2>Your runs</h2>
          <ul className="runs">
            {started.map((r) => (
              <li key={r.id}>
                <a href={`#/${isFinished(r) ? 'clip' : 'record'}/${r.id}`}>
                  <b>{r.recipe.title}</b>
                  <span>{isFinished(r) ? clock(finalMs(r)!) : 'not finished, go back to it'}</span>
                  <span>{new Date(r.startedAt!).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>
                </a>
                <button type="button" onClick={() => { if (confirm(`Delete this ${r.recipe.title} run and its footage?`)) void remove(r); }}>Delete</button>
              </li>
            ))}
          </ul>
        </>
      )}
    </main>
  );
}
