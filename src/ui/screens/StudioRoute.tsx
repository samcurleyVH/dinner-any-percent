import { Studio } from '../../studio/Studio';
import { useAppState, useStore } from '../hooks';
import { pastRunsFor } from '../logic/history';
import { Missing } from '../parts/Page';
import { go } from '../router';

export function StudioRoute({ runId }: { runId: string }) {
  const store = useStore();
  const { runs, videoEdits, settings } = useAppState();
  const run = runs.find((r) => r.id === runId);
  if (!run || run.status !== 'finished') return <Missing what="finished run" />;
  return (
    <Studio
      run={run}
      pastRuns={pastRunsFor(run, runs)}
      showName={settings.showName}
      videoEdit={videoEdits.get(run.id) ?? null}
      onSaveVideoEdit={(edit) => store.saveVideoEdit(edit)}
      onClose={() => go({ name: 'run', id: run.id })}
    />
  );
}
