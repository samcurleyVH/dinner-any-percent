import { useMemo, useState } from 'react';
import { formatDelta, formatTime } from '../../core/format';
import { elapsedMs, undoSplit } from '../../core/run';
import type { Run } from '../../core/types';
import { viewAt } from '../../core/view';
import { useAppState, useIsBefore, useStore } from '../hooks';
import { comparisonFor, finalMs } from '../logic/history';
import { resultRows, withTargetsFrom, type ResultRow } from '../logic/results';
import { Clock } from '../parts/Clock';
import { Confirm } from '../parts/Confirm';
import { Page } from '../parts/Page';
import { go, href } from '../router';
import { modeName, plural, roleClass, seedLine, when } from '../words';

/** Undoing a finish restarts a clock that never really stopped, so it only makes sense for a while. */
const UNDO_FINISH_MS = 10 * 60_000;

export function Results({ run }: { run: Run }) {
  const store = useStore();
  const { runs, recipes, settings } = useAppState();
  const [deleting, setDeleting] = useState(false);
  const finish = finalMs(run);
  const canUndo = useIsBefore(finish === null ? 0 : (run.startedAt ?? 0) + finish + UNDO_FINISH_MS);

  const { comparison, view, rows } = useMemo(() => {
    const comparison = comparisonFor(run, runs);
    const runMs = Math.max(1, elapsedMs(run, Date.now()));
    const view = viewAt({ run, comparison, runMs, showName: settings.showName, speed: null, flashIndex: null });
    return { comparison, view, rows: resultRows(run, comparison, view.rows) };
  }, [run, runs, settings.showName]);

  const golds = rows.filter((r) => r.gold).length;
  const mine = recipes.find((r) => r.id === run.recipe.id);
  const retimed = mine && finish !== null ? withTargetsFrom(mine, run) : null;
  const alreadyRetimed = retimed !== null && JSON.stringify(retimed) === JSON.stringify(mine);
  const versus = comparison.splitMs.at(-1) ?? null;

  let headline: string;
  if (finish === null) headline = `Reset after ${plural(run.times.length, 'split')}`;
  else if (comparison.label === 'PAR') headline = 'First finish, so it’s your PB';
  else if (view.timerRole === 'pb') headline = 'New personal best';
  else headline = 'Dinner’s done. The PB stands';

  return (
    <Page>
      <header className="title-block result">
        <p className="category">
          {modeName(run.seed.mode)} · attempt {run.attempt} · {when(run.startedAt ?? 0)}
        </p>
        <h1>{run.recipe.title}</h1>
        {finish !== null && (
          <Clock text={formatTime(finish, { tenths: true })} className={`final ${roleClass(view.timerRole)}`} />
        )}
        <p className="headline">{headline}</p>
        {finish !== null && versus !== null && (
          <p className="lead">
            <strong>{formatDelta(finish - versus)}</strong> against {comparison.label} {formatTime(versus)}
            {golds > 0 && (
              <>
                {' '}
                · <span className="role-gold">{plural(golds, 'gold')}</span>
              </>
            )}
          </p>
        )}
      </header>

      <div className="actions">
        {finish !== null && (
          <a className="btn primary big" href={href({ name: 'studio', id: run.id })}>
            Edit video
          </a>
        )}
        {retimed && (
          <button type="button" className="btn big" disabled={alreadyRetimed} onClick={() => store.saveRecipe(retimed)}>
            {alreadyRetimed ? 'Targets match this run' : 'Use my times as new targets'}
          </button>
        )}
        <button
          type="button"
          className="btn big"
          onClick={() => go({ name: 'plan', id: store.addSetSeedPlan(mine ?? run.recipe).id })}
        >
          Run it again
        </button>
        {canUndo && (
          <button type="button" className="btn big quiet" onClick={() => store.saveRun(undoSplit(run, Date.now()))}>
            Not finished? Undo
          </button>
        )}
      </div>

      <SegmentTable rows={rows} label={comparison.label} />

      <p className="note">
        Seed <span className="code">{seedLine(run.seed)}</span>
        {view.sumOfBestMs !== null && <> · Sum of best before this run {formatTime(view.sumOfBestMs)}</>}
      </p>
      <button type="button" className="btn quiet" onClick={() => setDeleting(true)}>
        Delete this run
      </button>

      {deleting && (
        <Confirm
          title="Delete this run?"
          confirmLabel="Delete it"
          cancelLabel="Keep it"
          onCancel={() => setDeleting(false)}
          onConfirm={() => {
            store.removeRun(run.id);
            go({ name: 'home' }, { replace: true });
          }}
        >
          <p>Its times, golds and any PB go with it. This can’t be undone.</p>
        </Confirm>
      )}
    </Page>
  );
}

function SegmentTable({ rows, label }: { rows: ResultRow[]; label: string }) {
  return (
    <table className="segments">
      <thead>
        <tr>
          <th scope="col">Split</th>
          <th scope="col">Segment</th>
          <th scope="col">vs {label}</th>
          <th scope="col">Clock</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row, i) => (
          <tr key={i} className={row.gold ? 'gold' : ''}>
            <th scope="row">
              {row.name}
              {row.gold && <span className="medal">Gold</span>}
              {row.covers > 0 && <small> with {plural(row.covers, 'skipped split')}</small>}
            </th>
            {row.state === 'done' ? (
              <>
                <td>{formatTime(row.segmentMs)}</td>
                <td className={segmentClass(row)}>
                  {row.kind === 'gate' ? '✓ safe' : row.segmentDeltaMs === null ? '' : formatDelta(row.segmentDeltaMs)}
                </td>
                <td>{formatTime(row.clockMs)}</td>
              </>
            ) : (
              <td colSpan={3} className="muted">
                {row.state === 'skipped' ? 'skipped' : 'not reached'}
              </td>
            )}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function segmentClass(row: ResultRow): string {
  if (row.gold) return 'role-gold';
  if (row.kind === 'gate' || row.segmentDeltaMs === null) return 'muted';
  return row.segmentDeltaMs <= 0 ? 'role-aheadGaining' : 'role-behindLosing';
}
