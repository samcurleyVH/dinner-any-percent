import { useCallback, useEffect, useState } from 'react';
import { allRuns, deleteRun, saveRun } from '../integrations/db';
import type { Look, Run } from '../core/types';
import { ClipScreen } from './ClipScreen';
import { Home } from './Home';
import { RecipeScreen } from './RecipeScreen';
import { RecordScreen } from './RecordScreen';

export const go = (path: string) => { location.hash = path; };

export interface Shared {
  runs: Run[];
  save: (run: Run) => Promise<void>;
  remove: (run: Run) => Promise<void>;
  look: Look;
  setLook: (look: Look) => void;
}

export function App() {
  const [path, setPath] = useState(location.hash.slice(1));
  const [runs, setRuns] = useState<Run[] | null>(null);
  const [problem, setProblem] = useState('');
  const [look, setLookState] = useState<Look>(localStorage.getItem('look') === 'hype' ? 'hype' : 'splits');

  useEffect(() => {
    const onHash = () => { setPath(location.hash.slice(1)); scrollTo(0, 0); };
    addEventListener('hashchange', onHash);
    allRuns().then(setRuns, () => setProblem('Chrome won’t open its storage, so nothing can be saved. Use a normal window (not a private one) and reload.'));
    return () => removeEventListener('hashchange', onHash);
  }, []);

  const save = useCallback(async (run: Run) => {
    setRuns((all) => [...(all ?? []).filter((r) => r.id !== run.id), run]);
    await saveRun(run);
  }, []);
  const remove = useCallback(async (run: Run) => {
    await deleteRun(run.id);
    setRuns((all) => (all ?? []).filter((r) => r.id !== run.id));
  }, []);
  const setLook = useCallback((next: Look) => { localStorage.setItem('look', next); setLookState(next); }, []);

  if (problem) return <main><p className="problem">{problem}</p></main>;
  if (!runs) return null;
  const shared: Shared = { runs, save, remove, look, setLook };
  const [, page, id = '', seed] = path.split('/');
  const run = runs.find((r) => r.id === id);
  if (page === 'recipe') return <RecipeScreen key={path} id={id} seed={seed} {...shared} />;
  if (page === 'record' && run) return <RecordScreen key={id} run={run} {...shared} />;
  if (page === 'clip' && run) return <ClipScreen key={id} run={run} {...shared} />;
  return <Home {...shared} />;
}

export function LookToggle({ look, setLook, disabled }: Pick<Shared, 'look' | 'setLook'> & { disabled?: boolean }) {
  return (
    <div className="toggle" role="group" aria-label="Overlay">
      {([['splits', 'Splits'], ['hype', 'So over / so back']] as const).map(([id, name]) => (
        <button key={id} type="button" aria-pressed={look === id} disabled={disabled} onClick={(e) => { setLook(id); e.currentTarget.blur(); }}>{name}</button>
      ))}
    </div>
  );
}
