import { useState } from 'react';
import { formatTime } from '../../core/format';
import type { Recipe } from '../../core/types';
import { RECIPES } from '../../recipes/library';
import { draftFromTemplate, TEMPLATES, type TemplateId } from '../../recipes/templates';
import { validateRecipe } from '../../recipes/validate';
import { useAppState, useStore } from '../hooks';
import { copyRecipe } from '../logic/editRecipe';
import { bestMs, parMs } from '../logic/history';
import { Page } from '../parts/Page';
import { go, href } from '../router';
import { minutes } from '../words';

export function RecipesScreen() {
  const { recipes } = useAppState();
  const [query, setQuery] = useState('');
  const wanted = query.trim().toLowerCase();
  const matches = (r: Recipe) => [r.title, ...r.tags].join(' ').toLowerCase().includes(wanted);
  const mine = recipes.filter(matches);
  const bundled = RECIPES.filter(matches);

  return (
    <Page here="recipes">
      <h1>Pick a recipe, chase your best</h1>
      <p className="lead">A hand-picked dinner is a Set Seed run, with its own PB.</p>

      <NewRecipe />

      <label className="search">
        <span>Find a recipe</span>
        <input type="search" value={query} placeholder="chicken, pasta, vegetarian…" onChange={(e) => setQuery(e.target.value)} />
      </label>

      {mine.length > 0 && (
        <section>
          <h2>Yours</h2>
          <RecipeList recipes={mine} />
        </section>
      )}
      <section>
        <h2>Library</h2>
        {bundled.length > 0 ? <RecipeList recipes={bundled} /> : <p className="empty">Nothing in the library matches “{query}”.</p>}
      </section>
    </Page>
  );
}

function RecipeList({ recipes }: { recipes: Recipe[] }) {
  const store = useStore();
  const { runs } = useAppState();
  return (
    <ul className="recipes">
      {recipes.map((recipe) => {
        const pb = bestMs(recipe, 'set-seed', runs);
        const custom = recipe.source.kind === 'custom';
        const broken = custom && validateRecipe(recipe).some((p) => p.level === 'error');
        const edit = () => {
          if (custom) return go({ name: 'edit', id: recipe.id });
          const copy = copyRecipe(recipe, Date.now());
          store.saveRecipe(copy);
          go({ name: 'edit', id: copy.id });
        };
        return (
          <li key={recipe.id}>
            <div>
              <h3>{recipe.title || 'Untitled'}</h3>
              <p className="muted">
                {minutes(parMs(recipe))} · {recipe.tags.join(', ') || 'no tags'}
              </p>
            </div>
            {pb !== null && <span className="role-pb pb">PB {formatTime(pb)}</span>}
            <div className="actions">
              <button type="button" className="btn quiet" onClick={edit}>
                {custom ? 'Edit' : 'Edit a copy'}
              </button>
              {broken ? (
                <a className="btn" href={href({ name: 'edit', id: recipe.id })}>
                  Needs fixing
                </a>
              ) : (
                <button type="button" className="btn" onClick={() => go({ name: 'plan', id: store.addSetSeedPlan(recipe).id })}>
                  Run it
                </button>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function NewRecipe() {
  const store = useStore();
  const [title, setTitle] = useState('');
  const [template, setTemplate] = useState<TemplateId>(TEMPLATES[0]!.id);
  return (
    <details className="new-recipe">
      <summary>Add your own from a template</summary>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const draft = draftFromTemplate(template, title);
          store.saveRecipe(draft);
          go({ name: 'edit', id: draft.id });
        }}
      >
        <label className="field">
          <span>What’s it called?</span>
          <input required value={title} placeholder="Friday tacos" onChange={(e) => setTitle(e.target.value)} />
        </label>
        <fieldset className="templates">
          <legend>Closest style of cooking</legend>
          {TEMPLATES.map((t) => (
            <label key={t.id}>
              <input type="radio" name="template" checked={t.id === template} onChange={() => setTemplate(t.id)} />
              <span>
                <strong>{t.name}</strong>
                <small>{t.blurb}</small>
              </span>
            </label>
          ))}
        </fieldset>
        <button type="submit" className="btn primary">
          Create and edit
        </button>
      </form>
    </details>
  );
}
