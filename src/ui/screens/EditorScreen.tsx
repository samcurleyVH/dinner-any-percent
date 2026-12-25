import { useMemo, useState } from 'react';
import { formatTime } from '../../core/format';
import { splitsKey } from '../../core/run';
import type { Ingredient, Lane, Recipe, Split } from '../../core/types';
import { MAX_NAME_LENGTH, validateRecipe, type Problem } from '../../recipes/validate';
import { useAppState, useStore } from '../hooks';
import { formatDuration, parseDuration } from '../logic/duration';
import {
  addGate, canMerge, canMove, canRemoveGate, mergeWithNext, moveSplit, removeGate, setGateTemperature, splitInTwo,
  updateIngredient, updateSplit,
} from '../logic/editRecipe';
import { parMs } from '../logic/history';
import { Confirm } from '../parts/Confirm';
import { Missing, Page } from '../parts/Page';
import { go, href } from '../router';

const SAFETY: [NonNullable<Ingredient['safety']>, string][] = [
  ['poultry', 'Poultry'],
  ['ground-meat', 'Ground meat'],
  ['whole-cut', 'Steak, chop, roast'],
  ['fish', 'Fish'],
  ['egg', 'Egg'],
];

/** From the safety table in research/recipes.md. */
const TEMPERATURES = [
  { minF: 165, minC: 74, label: '165F / 74C: poultry, or anything' },
  { minF: 160, minC: 71, label: '160F / 71C: ground meat, sausage, egg' },
  { minF: 145, minC: 63, label: '145F / 63C: fish, or steaks and chops with a 3 min rest' },
];

export function EditorScreen({ id }: { id: string }) {
  const recipe = useAppState().recipes.find((r) => r.id === id);
  return recipe ? <Editor recipe={recipe} /> : <Missing what="recipe" />;
}

function Editor({ recipe }: { recipe: Recipe }) {
  const store = useStore();
  const { runs } = useAppState();
  const [original] = useState(recipe);
  const [deleting, setDeleting] = useState(false);
  const problems = useMemo(() => validateRecipe(recipe), [recipe]);
  const errors = problems.filter((p) => p.level === 'error');
  const save = (next: Recipe) => next !== recipe && store.saveRecipe(next);
  const set = (change: Partial<Recipe>) => save({ ...recipe, ...change });

  const originalKey = splitsKey(original);
  const newBoard =
    originalKey !== splitsKey(recipe) && runs.some((r) => r.splitsKey === originalKey && r.status === 'finished');
  const general = problems.filter((p) => !recipe.splits.some((s) => s.id === p.splitId));

  return (
    <Page here="recipes">
      <p className="crumb">
        <a href={href({ name: 'recipes' })}>All recipes</a>
      </p>
      <h1 className="sr-only">Edit {recipe.title}</h1>
      <label className="field title-field">
        <span>Recipe name</span>
        <input value={recipe.title} onChange={(e) => set({ title: e.target.value })} />
      </label>

      <div className="editor-bar">
        <p>
          <strong>{formatTime(parMs(recipe))}</strong> par · {recipe.splits.length} splits · saved as you type
        </p>
        <div className="actions">
          <button type="button" className="btn quiet" disabled={recipe === original} onClick={() => store.saveRecipe(original)}>
            Put it back how it was
          </button>
          <button
            type="button"
            className="btn primary"
            disabled={errors.length > 0}
            onClick={() => go({ name: 'plan', id: store.addSetSeedPlan(recipe).id })}
          >
            Run it
          </button>
        </div>
      </div>

      {newBoard && (
        <p className="problem warning">
          New splits or a new “done when” start a fresh PB for this recipe. Names and times don’t.
        </p>
      )}
      <Problems problems={general} />
      {!recipe.splits.some((s) => s.kind === 'gate') && general.some((p) => /temperature|sounds like/.test(p.message)) && (
        <button type="button" className="btn" onClick={() => save(addGate(recipe))}>
          Add a temperature check
        </button>
      )}

      <section>
        <h2>Splits</h2>
        <ol className="editor-splits">
          {recipe.splits.map((split, i) => (
            <SplitEditor
              key={split.id}
              recipe={recipe}
              split={split}
              index={i}
              problems={problems.filter((p) => p.splitId === split.id)}
              save={save}
            />
          ))}
        </ol>
      </section>

      <LaneEditor recipe={recipe} set={set} />

      <section>
        <h2>Ingredients</h2>
        <ul className="editor-rows">
          {recipe.ingredients.map((ingredient, i) => (
            <li key={i} className="ingredient-row">
              <input
                aria-label={`Ingredient ${i + 1}`}
                value={ingredient.item}
                onChange={(e) => save(updateIngredient(recipe, i, { item: e.target.value }))}
              />
              <input
                aria-label={`Amount of ${ingredient.item}`}
                value={ingredient.qty}
                placeholder="How much"
                onChange={(e) => save(updateIngredient(recipe, i, { qty: e.target.value }))}
              />
              <select
                aria-label={`Food safety type of ${ingredient.item}`}
                value={ingredient.safety ?? ''}
                onChange={(e) => {
                  const { safety: _old, ...rest } = ingredient;
                  const safety = SAFETY.find(([value]) => value === e.target.value)?.[0];
                  set({ ingredients: recipe.ingredients.with(i, safety ? { ...rest, safety } : rest) });
                }}
              >
                <option value="">Not meat or fish</option>
                {SAFETY.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="btn small quiet"
                aria-label={`Remove ${ingredient.item}`}
                onClick={() => set({ ingredients: recipe.ingredients.toSpliced(i, 1) })}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
        <button type="button" className="btn" onClick={() => set({ ingredients: [...recipe.ingredients, { item: '', qty: '' }] })}>
          Add an ingredient
        </button>
      </section>

      <section>
        <h2>The rest</h2>
        <label className="field">
          <span>Clock starts when</span>
          <input value={recipe.startWhen} onChange={(e) => set({ startWhen: e.target.value })} />
        </label>
        <label className="field narrow">
          <span>Serves</span>
          <input
            type="number"
            min={1}
            max={99}
            value={recipe.serves || ''}
            onChange={(e) => set({ serves: Math.max(0, Math.floor(Number(e.target.value))) })}
          />
        </label>
        <button type="button" className="btn quiet" onClick={() => setDeleting(true)}>
          Delete this recipe
        </button>
      </section>

      {deleting && (
        <Confirm
          title={`Delete ${recipe.title}?`}
          confirmLabel="Delete it"
          cancelLabel="Keep it"
          onCancel={() => setDeleting(false)}
          onConfirm={() => {
            store.removeRecipe(recipe.id);
            go({ name: 'recipes' }, { replace: true });
          }}
        >
          <p>Past runs keep their own copy, so their times and videos are safe. The recipe itself can’t be brought back.</p>
        </Confirm>
      )}
    </Page>
  );
}

function Problems({ problems }: { problems: Problem[] }) {
  if (problems.length === 0) return null;
  return (
    <ul className="problems">
      {problems.map((p) => (
        <li key={p.message} className={`problem ${p.level}`}>
          <span className="sr-only">{p.level === 'error' ? 'Must fix: ' : 'Tip: '}</span>
          {p.message}
        </li>
      ))}
    </ul>
  );
}

interface SplitEditorProps {
  recipe: Recipe;
  split: Split;
  index: number;
  problems: Problem[];
  save: (next: Recipe) => void;
}

function SplitEditor({ recipe, split, index, problems, save }: SplitEditorProps) {
  const update = (change: Partial<Split>) => save(updateSplit(recipe, index, change));
  const name = split.name || `split ${index + 1}`;
  const isGate = split.kind === 'gate';
  const hasMethod = recipe.method.length === recipe.splits.length;
  return (
    <li className={isGate ? 'gate' : ''}>
      <div className="split-fields">
        <label className="field">
          <span>
            {isGate ? 'Safety check' : `Split ${index + 1}`}
            <small className={split.name.trim().length > MAX_NAME_LENGTH ? 'role-behindLosing' : ''}>
              {split.name.trim().length}/{MAX_NAME_LENGTH}
            </small>
          </span>
          <input value={split.name} placeholder="Chicken Seared" onChange={(e) => update({ name: e.target.value })} />
        </label>
        <DurationField label="Target" seconds={split.target} onChange={(target) => update({ target })} />
        <label className="field wide">
          <span>Done when</span>
          <textarea
            rows={1}
            value={split.doneWhen}
            placeholder="Last piece is out of the pan"
            onChange={(e) => update({ doneWhen: e.target.value.replaceAll('\n', ' ') })}
          />
        </label>
        {hasMethod && (
          <label className="field wide">
            <span>How to get there</span>
            <textarea
              rows={2}
              value={recipe.method[index]}
              onChange={(e) => save({ ...recipe, method: recipe.method.with(index, e.target.value) })}
            />
          </label>
        )}
        {split.gate && (
          <label className="field wide">
            <span>Safe temperature</span>
            <select
              value={split.gate.minF}
              onChange={(e) => {
                const temp = TEMPERATURES.find((t) => t.minF === Number(e.target.value));
                if (temp) save(setGateTemperature(recipe, index, { minF: temp.minF, minC: temp.minC }));
              }}
            >
              {TEMPERATURES.map((t) => (
                <option key={t.minF} value={t.minF}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      <Problems problems={problems} />

      {isGate ? (
        <p className="note">
          Safety checks stay put.{' '}
          {canRemoveGate(recipe, index) && (
            <button type="button" className="link" onClick={() => save(removeGate(recipe, index))}>
              Remove it: no meat, fish or egg here
            </button>
          )}
        </p>
      ) : (
        <div className="split-tools">
          <button type="button" className="btn small" aria-label={`Move ${name} up`} disabled={!canMove(recipe, index, -1)} onClick={() => save(moveSplit(recipe, index, -1))}>
            ↑
          </button>
          <button type="button" className="btn small" aria-label={`Move ${name} down`} disabled={!canMove(recipe, index, 1)} onClick={() => save(moveSplit(recipe, index, 1))}>
            ↓
          </button>
          <button type="button" className="btn small" disabled={!canMerge(recipe, index)} onClick={() => save(mergeWithNext(recipe, index))}>
            Merge with next
          </button>
          <button type="button" className="btn small" onClick={() => save(splitInTwo(recipe, index))}>
            Split in two
          </button>
          <label className="check">
            <input
              type="checkbox"
              checked={split.noGold ?? false}
              onChange={(e) => {
                const { noGold: _old, ...rest } = split;
                save({ ...recipe, splits: recipe.splits.with(index, e.target.checked ? { ...rest, noGold: true } : rest) });
              }}
            />
            Raw meat here (no gold)
          </label>
          <DurationField
            label="Minimum"
            inline
            seconds={split.minSeconds ?? null}
            onChange={(minSeconds) => update({ minSeconds })}
            onClear={() => {
              const { minSeconds: _old, ...rest } = split;
              save({ ...recipe, splits: recipe.splits.with(index, rest) });
            }}
          />
        </div>
      )}
    </li>
  );
}

interface DurationFieldProps {
  label: string;
  seconds: number | null;
  onChange: (seconds: number) => void;
  /** Given when the field may be left empty. */
  onClear?: () => void;
  inline?: boolean;
}

function DurationField({ label, seconds, onChange, onClear, inline }: DurationFieldProps) {
  const shown = seconds === null ? '' : formatDuration(seconds);
  const [draft, setDraft] = useState<string | null>(null);
  const invalid = draft !== null && parseDuration(draft) === null && !(onClear && draft.trim() === '');
  return (
    <label className={`field time ${inline ? 'inline' : ''}`}>
      <span>{label}</span>
      <input
        value={draft ?? shown}
        placeholder={onClear ? 'none' : 'm:ss'}
        inputMode="numeric"
        aria-invalid={invalid}
        title="Minutes and seconds, like 4:30"
        onFocus={(e) => e.target.select()}
        onChange={(e) => {
          setDraft(e.target.value);
          const parsed = parseDuration(e.target.value);
          if (parsed !== null) onChange(parsed);
          else if (onClear && e.target.value.trim() === '') onClear();
        }}
        onBlur={() => setDraft(null)}
      />
    </label>
  );
}

function LaneEditor({ recipe, set }: { recipe: Recipe; set: (change: Partial<Recipe>) => void }) {
  const { lanes, splits } = recipe;
  const update = (i: number, change: Partial<Lane>) => set({ lanes: lanes.with(i, { ...lanes[i]!, ...change }) });
  const options = splits.map((s, i) => (
    <option key={s.id} value={s.id}>
      {s.name || `Split ${i + 1}`}
    </option>
  ));
  const add = () => {
    let n = lanes.length + 1;
    while (lanes.some((l) => l.id === `timer-${n}`)) n += 1;
    set({
      lanes: [
        ...lanes,
        { id: `timer-${n}`, name: 'Rice', startsAfter: splits[0]?.id ?? '', neededBy: splits.at(-1)?.id ?? '', duration: 600 },
      ],
    });
  };
  return (
    <section>
      <h2>Background timers</h2>
      <p className="note">For things that cook on their own. Each one starts itself when a split lands, and rings when it’s due.</p>
      <ul className="editor-rows">
        {lanes.map((lane, i) => (
          <li key={lane.id} className="lane-row">
            <label className="field">
              <span>Timer</span>
              <input value={lane.name} onChange={(e) => update(i, { name: e.target.value })} />
            </label>
            <DurationField label="Length" seconds={lane.duration} onChange={(duration) => update(i, { duration })} />
            <label className="field">
              <span>Starts after</span>
              <select value={lane.startsAfter} onChange={(e) => update(i, { startsAfter: e.target.value })}>
                {options}
              </select>
            </label>
            <label className="field">
              <span>Needed by</span>
              <select value={lane.neededBy} onChange={(e) => update(i, { neededBy: e.target.value })}>
                {options}
              </select>
            </label>
            <button type="button" className="btn small quiet" aria-label={`Remove ${lane.name}`} onClick={() => set({ lanes: lanes.toSpliced(i, 1) })}>
              Remove
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className="btn" onClick={add} disabled={splits.length < 2}>
        Add a timer
      </button>
    </section>
  );
}
