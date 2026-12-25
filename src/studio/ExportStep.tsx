import { useEffect, useRef, useState } from 'react';
import type { Run } from '../core/types';
import { useWakeLock } from '../ui/hooks';
import { suggestFilename } from './edit';
import { cleanUpExports, reserveExportFile, type ExportFile } from './exportFiles';
import type { FilmInput } from './film';
import { CancelledError, startExport, type RunningJob } from './jobs';
import type { ExportDone } from './messages';

interface Props {
  run: Run;
  footage: File;
  film: FilmInput;
  sound: boolean;
  /** A mark is still a guess, so ask for a look first. */
  guessed: boolean;
  exporting: boolean;
  onExporting: (exporting: boolean) => void;
}

type Status =
  | { state: 'idle' }
  | { state: 'working'; done: number; total: number; startedAt: number; cancelling: boolean }
  | { state: 'saved'; name: string; bytes: number }
  | { state: 'cancelled' }
  | { state: 'failed'; message: string };

/** An ordinary download: Chrome copies the file to Downloads, and adds a number if the name is taken. */
async function download(file: ExportFile, name: string): Promise<void> {
  const url = URL.createObjectURL(await file.read());
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function ExportStep({ run, footage, film, sound, guessed, exporting, onExporting }: Props) {
  const [status, setStatus] = useState<Status>({ state: 'idle' });
  const job = useRef<RunningJob<ExportDone> | null>(null);

  /** The last finished video, while it can still be downloaded again. */
  const finished = useRef<ExportFile | null>(null);
  const gone = useRef(false);
  /** Set by Cancel, which can come before there is a job to stop. */
  const stopped = useRef(false);

  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
      job.current?.cancel();
      finished.current?.release();
      finished.current = null;
    };
  }, []);
  useEffect(() => {
    if (!exporting) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  }, [exporting]);

  const start = async () => {
    stopped.current = false;
    onExporting(true);
    setStatus({ state: 'working', done: 0, total: 0, startedAt: performance.now(), cancelling: false });
    let file: ExportFile | null = null;
    try {
      finished.current?.release();
      finished.current = null;
      await cleanUpExports();
      file = await reserveExportFile();
      if (gone.current || stopped.current) throw new CancelledError('Cancelled');
      const running = startExport({ file: footage, film, sound, saveAs: file.name }, (done, total) =>
        setStatus((s) => (s.state === 'working' ? { ...s, done, total } : s)),
      );
      job.current = running;
      const { bytes } = await running.result;
      // The studio was closed just as the export finished.
      if (gone.current) throw new CancelledError('Cancelled');
      const name = suggestFilename(run);
      await download(file, name);
      finished.current = file;
      setStatus({ state: 'saved', name, bytes });
    } catch (error) {
      await file?.remove().catch(() => {});
      setStatus(
        error instanceof CancelledError
          ? { state: 'cancelled' }
          : { state: 'failed', message: `No video was saved. ${error instanceof Error ? error.message : 'Something went wrong.'}` },
      );
    } finally {
      job.current = null;
      onExporting(false);
    }
  };

  const downloadAgain = async (name: string) => {
    try {
      if (finished.current) await download(finished.current, name);
    } catch {
      setStatus({ state: 'failed', message: 'Chrome no longer has that copy. Export it again.' });
    }
  };

  const cancel = () => {
    setStatus((s) => (s.state === 'working' ? { ...s, cancelling: true } : s));
    stopped.current = true;
    job.current?.cancel();
  };

  if (status.state === 'working') return <Progress {...status} onCancel={cancel} />;
  return (
    <div className="export">
      {status.state === 'saved' && (
        <>
          <p className="problem good" role="status">
            <strong>Your video is in Downloads:</strong> {status.name} ({(status.bytes / 1e6).toFixed(0)} MB). If you had
            one with that name already, Chrome added a number to this one.
          </p>
          <button type="button" className="btn" onClick={() => void downloadAgain(status.name)}>
            Download again
          </button>
        </>
      )}
      {status.state === 'cancelled' && (
        <p className="problem warning" role="status">
          Export cancelled. No video was saved.
        </p>
      )}
      {status.state === 'failed' && (
        <p className="problem error" role="alert">
          {status.message}
        </p>
      )}
      <button type="button" className="btn primary huge" onClick={() => void start()}>
        {status.state === 'saved' ? 'Export again' : 'Export video'}
      </button>
      {guessed && <p className="note">The start or finish is still a guess. Check them above, or the timer may be off.</p>}
    </div>
  );
}

interface ProgressProps {
  done: number;
  total: number;
  startedAt: number;
  cancelling: boolean;
  onCancel: () => void;
}

function Progress({ done, total, startedAt, cancelling, onCancel }: ProgressProps) {
  useWakeLock();
  const elapsed = performance.now() - startedAt;
  const share = total > 0 ? done / total : 0;
  // The first moments are spent opening files, so they say little about the speed.
  const left = elapsed > 1500 && share > 0.02 ? (elapsed / share) * (1 - share) : null;
  return (
    <div className="export working">
      <p>
        <strong>{cancelling ? 'Cancelling…' : share >= 1 ? 'Finishing the file…' : `Exporting, ${Math.floor(share * 100)}%`}</strong>
        {!cancelling && share < 1 && <span className="muted"> {left === null ? 'Working out the time left' : timeLeft(left)}</span>}
      </p>
      <progress value={share} max={1} aria-label="Export progress" />
      <button type="button" className="btn" disabled={cancelling} onClick={onCancel}>
        Cancel export
      </button>
    </div>
  );
}

function timeLeft(ms: number): string {
  const seconds = Math.ceil(ms / 1000);
  return seconds < 60 ? `about ${seconds} s left` : `about ${Math.ceil(seconds / 60)} min left`;
}
