/**
 * Finished videos wait in the browser's private storage until Chrome has copied them to Downloads.
 * The page can't see when that copy is done, so each one stays until the next export or visit.
 */

const FOLDER = 'studio-exports';
const lockName = (name: string) => `studio-export/${name}`;

export async function exportFolder(): Promise<FileSystemDirectoryHandle> {
  return (await navigator.storage.getDirectory()).getDirectoryHandle(FOLDER, { create: true });
}

/** One export's file. While it is held, no other tab will clean it up. */
export interface ExportFile {
  name: string;
  /** Still on disk, not in memory. */
  read: () => Promise<File>;
  /** Leaves the file for a later clean-up. */
  release: () => void;
  remove: () => Promise<void>;
}

export async function reserveExportFile(): Promise<ExportFile> {
  const name = `${crypto.randomUUID()}.mp4`;
  let release = () => {};
  const released = new Promise<void>((resolve) => (release = resolve));
  await new Promise<void>((held, failed) => {
    navigator.locks
      .request(lockName(name), () => {
        held();
        return released;
      })
      .catch(failed);
  });
  return {
    name,
    read: async () => (await (await exportFolder()).getFileHandle(name)).getFile(),
    release,
    async remove() {
      const folder = await exportFolder();
      // A worker that was just stopped can keep its file open for a moment longer.
      for (let tries = 0; tries < 10; tries += 1) {
        try {
          await folder.removeEntry(name);
          break;
        } catch (error) {
          if (error instanceof DOMException && error.name === 'NotFoundError') break;
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
      }
      release();
    },
  };
}

/** Deletes earlier exports, except any that a tab is still writing or offering. Returns how many those are. */
export async function cleanUpExports(): Promise<number> {
  const folder = (await exportFolder()) as FileSystemDirectoryHandle & { keys: () => AsyncIterable<string> };
  const names: string[] = [];
  for await (const name of folder.keys()) names.push(name);
  let inUse = 0;
  for (const name of names) {
    await navigator.locks.request(lockName(name), { ifAvailable: true }, async (lock) => {
      if (lock) await folder.removeEntry(name).catch(() => {});
      else inUse += 1;
    });
  }
  return inUse;
}

const size = (bytes: number) => (bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(bytes / 1e6))} MB`);

/** What to say when the video won't fit, or null when it should. */
export function spaceProblem(videoBytes: number, estimate: StorageEstimate): string | null {
  if (estimate.quota === undefined) return null;
  const free = Math.max(0, estimate.quota - (estimate.usage ?? 0));
  // The working copy and the one in Downloads exist side by side for a while.
  const needed = videoBytes * 2;
  if (needed <= free) return null;
  return `There isn’t enough free space. This video needs about ${size(needed)} while it’s being saved, and Chrome has ${size(free)}. Free some space on this Mac or speed up the footage, then export again.`;
}
