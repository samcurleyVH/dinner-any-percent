import { useAppState, useIsBefore } from '../hooks';
import { finalMs } from '../logic/history';
import { Missing } from '../parts/Page';
import { LiveRun, FLASH_MS } from './LiveRun';
import { Results } from './Results';

/** One address for a run's whole life: the clock, the finish colour, then the results. */
export function RunScreen({ id }: { id: string }) {
  const run = useAppState().runs.find((r) => r.id === id);
  const finish = run ? finalMs(run) : null;
  const justFinished = useIsBefore(run && finish !== null ? (run.startedAt ?? 0) + finish + FLASH_MS : 0);
  if (!run) return <Missing what="run" />;
  if (run.status === 'running' || justFinished) return <LiveRun run={run} />;
  return <Results run={run} />;
}
