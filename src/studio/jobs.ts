import type { ExportDone, ExportJob, FromWorker, Guess, Job, SearchJob, ToWorker } from './messages';

export class CancelledError extends Error {}

export interface RunningJob<T> {
  /** Rejects with CancelledError after cancel(), or with a message for the user. */
  result: Promise<T>;
  cancel: () => void;
}

function run<T>(job: Job, onProgress: (done: number, total: number) => void): RunningJob<T> {
  const worker = new Worker(new URL('./studio.worker.ts', import.meta.url), { type: 'module' });
  const send = (message: ToWorker) => worker.postMessage(message);
  const result = new Promise<T>((resolve, reject) => {
    worker.onmessage = ({ data }: MessageEvent<FromWorker>) => {
      if (data.kind === 'progress') return onProgress(data.done, data.total);
      worker.terminate();
      if (data.kind === 'done') resolve(data.result as T);
      else reject(data.kind === 'cancelled' ? new CancelledError('Cancelled') : new Error(data.message));
    };
    worker.onerror = () => {
      worker.terminate();
      reject(new Error('The video tool stopped working. Reload the page and try again.'));
    };
  });
  send(job);
  return { result, cancel: () => send({ kind: 'cancel' }) };
}

export const startExport = (job: Omit<ExportJob, 'kind'>, onProgress: (done: number, total: number) => void) =>
  run<ExportDone>({ kind: 'export', ...job }, onProgress);

export const startSearch = (job: Omit<SearchJob, 'kind'>, onProgress: (done: number, total: number) => void) =>
  run<Guess>({ kind: 'search', ...job }, onProgress);
