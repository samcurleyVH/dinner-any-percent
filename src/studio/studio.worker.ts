import { loadOverlayFonts } from '../overlay/fonts';
import { estimateBytes, exportFilm } from './exportFilm';
import { exportFolder, spaceProblem } from './exportFiles';
import { buildFilm } from './film';
import { findFlashes } from './flashes';
import { footageProblem, openFootage } from './footage';
import type { ExportDone, ExportJob, FromWorker, Guess, SearchJob, ToWorker } from './messages';

/** Does one job, then the page throws the worker away. */

const tell = (message: FromWorker) => self.postMessage(message);

const stop = new AbortController();

/** Not every failure is about the footage, and the user can fix some of them. */
class ExportError extends Error {}

/** Only workers have this, so it is missing from the page's types. */
interface DiskFile {
  write: (data: Uint8Array<ArrayBuffer>, options: { at: number }) => number;
  flush: () => void;
  getSize: () => number;
  close: () => void;
}

const DISK_FULL = 'This Mac ran out of free space partway through. Free some space and export again.';

/** Runs one disk operation and turns its errors into words. */
function onDisk<T>(action: () => T): T {
  try {
    return action();
  } catch (error) {
    if (error instanceof Error && error.name === 'QuotaExceededError') throw new ExportError(DISK_FULL);
    throw new ExportError('Chrome couldn’t write the video to its storage. Reload the page and export again.');
  }
}

async function openDiskFile(name: string): Promise<DiskFile> {
  const handle = await (await exportFolder()).getFileHandle(name, { create: true });
  return (handle as unknown as { createSyncAccessHandle: () => Promise<DiskFile> }).createSyncAccessHandle();
}

/** The page deletes the file if this fails. */
async function runExport({ file, film: input, sound, saveAs }: ExportJob): Promise<ExportDone> {
  const [footage] = await Promise.all([openFootage(file), loadOverlayFonts()]);
  const film = buildFilm(input);
  const noSpace = spaceProblem(estimateBytes(film.frameCount), await navigator.storage.estimate());
  if (noSpace) throw new ExportError(noSpace);

  const disk = await openDiskFile(saveAs);
  try {
    const total = film.frameCount;
    let told = 0;
    await exportFilm({
      footage,
      film,
      sound,
      write({ data, position }) {
        // A full disk can also show up as a write that stops short.
        const written = onDisk(() => disk.write(data, { at: position }));
        if (written < data.byteLength) throw new ExportError(DISK_FULL);
      },
      signal: stop.signal,
      onProgress(done) {
        const now = performance.now();
        if (now - told < 100 && done < total) return;
        told = now;
        tell({ kind: 'progress', done, total });
      },
    });
    onDisk(() => disk.flush());
    return { bytes: disk.getSize() };
  } finally {
    disk.close();
  }
}

async function runSearch({ file, runMs, colors }: SearchJob): Promise<Guess> {
  const footage = await openFootage(file);
  return findFlashes({
    footage,
    runMs,
    colors,
    onProgress: (share) => {
      stop.signal.throwIfAborted();
      tell({ kind: 'progress', done: share, total: 1 });
    },
  });
}

self.onmessage = async ({ data }: MessageEvent<ToWorker>) => {
  if (data.kind === 'cancel') {
    stop.abort();
    return;
  }
  try {
    if (data.kind === 'export') {
      tell({ kind: 'done', result: await runExport(data) });
    } else {
      tell({ kind: 'done', result: await runSearch(data) });
    }
  } catch (error) {
    if (stop.signal.aborted) return tell({ kind: 'cancelled' });
    console.error(error);
    tell({ kind: 'failed', message: error instanceof ExportError ? error.message : footageProblem(error) });
  }
};
