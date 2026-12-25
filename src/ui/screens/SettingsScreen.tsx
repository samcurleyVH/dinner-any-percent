import { useEffect, useState } from 'react';
import { makeBackup, parseBackup, planRestore, restoreWrites, type Backup, type RestorePlan } from '../../store/backup';
import { useAppState, useStore } from '../hooks';
import { Page } from '../parts/Page';
import { plural } from '../words';

export function SettingsScreen() {
  const store = useStore();
  const { settings } = useAppState();
  return (
    <Page here="settings">
      <h1>Settings</h1>
      <section>
        <h2>Show name</h2>
        <label className="field">
          <span>Sits at the top of the video overlay</span>
          <input value={settings.showName} maxLength={60} onChange={(e) => store.saveSettings({ ...settings, showName: e.target.value })} />
        </label>
      </section>
      <BackUp />
      <Restore />
    </Page>
  );
}

function BackUp() {
  const store = useStore();
  const { runs, recipes } = useAppState();
  const [protectedByChrome, setProtected] = useState<boolean | null>(null);
  useEffect(() => {
    navigator.storage?.persisted?.().then(setProtected, () => setProtected(null));
  }, []);

  const download = () => {
    const now = new Date();
    const file = new Blob([JSON.stringify(makeBackup(store.getState(), now), null, 1)], { type: 'application/json' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(file);
    const day = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
    link.download = `dinner-speedrun-backup-${day}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
  };

  return (
    <section>
      <h2>Back up</h2>
      <p>
        {plural(runs.length, 'run')} and {plural(recipes.length, 'recipe')} of your own live in Chrome on this Mac, and nowhere
        else. Videos aren’t included.
        {protectedByChrome === false && ' Chrome may clear them if the disk gets very full, so back up now and then.'}
        {protectedByChrome && ' Chrome has agreed not to clear them on its own.'}
      </p>
      <button type="button" className="btn primary" onClick={download}>
        Save a backup file
      </button>
    </section>
  );
}

type Stage =
  | { name: 'idle' }
  | { name: 'problem'; text: string }
  | { name: 'ready'; backup: Backup; file: string }
  | { name: 'done'; count: number };

function Restore() {
  const store = useStore();
  const state = useAppState();
  const [stage, setStage] = useState<Stage>({ name: 'idle' });
  const [replace, setReplace] = useState(false);

  const read = async (file: File) => {
    setReplace(false);
    try {
      const result = parseBackup(await file.text());
      setStage(result.backup ? { name: 'ready', backup: result.backup, file: file.name } : { name: 'problem', text: `${result.error} Nothing was changed.` });
    } catch {
      setStage({ name: 'problem', text: 'Chrome couldn’t read that file.' });
    }
  };

  const plan = stage.name === 'ready' ? planRestore(stage.backup, state) : null;
  const writes = plan ? restoreWrites(plan, state, replace) : [];
  const different = plan ? describe(plan.different) : '';

  const restore = async () => {
    const saved = await store.write(...writes);
    setStage(saved ? { name: 'done', count: writes.length } : { name: 'problem', text: 'The restore couldn’t be saved yet. Keep this tab open.' });
  };

  return (
    <section>
      <h2>Restore</h2>
      <p>Adds what’s in a backup to what’s already here. You’ll see what changes before anything does.</p>
      <label className="btn file">
        Choose a backup file
        <input
          type="file"
          accept=".json,application/json"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void read(file);
            e.target.value = '';
          }}
        />
      </label>

      <div aria-live="polite">
        {stage.name === 'problem' && <p className="problem error">{stage.text}</p>}
        {stage.name === 'done' && <p className="problem good">Restored {plural(stage.count, 'item')}.</p>}
        {plan && stage.name === 'ready' && (
          <div className="restore">
            <p>
              <strong>{stage.file}</strong>, saved {new Date(stage.backup.exportedAt).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}
            </p>
            <ul>
              <li>New here: {describe(plan.added) || 'nothing'}</li>
              {plan.alreadyHere > 0 && <li>Already here, unchanged: {plural(plan.alreadyHere, 'item')}</li>}
              {plan.showName !== null && <li>Show name becomes “{plan.showName}”</li>}
              {different && <li>Different here and in the backup: {different}</li>}
            </ul>
            {different && (
              <label className="check">
                <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} />
                Replace mine with the backup’s version where they differ
              </label>
            )}
            <div className="actions">
              <button type="button" className="btn primary" disabled={writes.length === 0} onClick={restore}>
                {writes.length === 0 ? 'Nothing to restore' : `Restore ${plural(writes.length, 'item')}`}
              </button>
              <button type="button" className="btn quiet" onClick={() => setStage({ name: 'idle' })}>
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

function describe(tables: RestorePlan['added']): string {
  const parts: [number, string, string?][] = [
    [tables.runs.length, 'run'],
    [tables.recipes.length, 'recipe'],
    [tables.plans.length, 'dinner up next', 'dinners up next'],
    [tables.videoEdits.length, 'video edit'],
  ];
  return parts
    .filter(([n]) => n > 0)
    .map(([n, one, many]) => plural(n, one, many))
    .join(', ');
}
