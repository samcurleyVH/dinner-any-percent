import type { Run } from '../core/types';

/** Runs, and one small JPEG per camera tick. Written as they happen, so a crash loses half a second. */
let opening: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  return (opening ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('dinner-speedrun-clips', 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('runs', { keyPath: 'id' });
      request.result.createObjectStore('frames');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }));
}

async function transact<T>(stores: string | string[], mode: IDBTransactionMode, action: (tx: IDBTransaction) => IDBRequest<T> | void): Promise<T> {
  const tx = (await open()).transaction(stores, mode);
  const request = action(tx);
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve(request ? request.result : (undefined as T));
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}

const framesOf = (runId: string) => IDBKeyRange.bound([runId], [runId, []]);

export const allRuns = () => transact<Run[]>('runs', 'readonly', (tx) => tx.objectStore('runs').getAll());
export const saveRun = (run: Run) => transact('runs', 'readwrite', (tx) => void tx.objectStore('runs').put(run));
export const saveFrame = (runId: string, ms: number, jpeg: Blob) => transact('frames', 'readwrite', (tx) => void tx.objectStore('frames').put(jpeg, [runId, ms]));
export const readFrame = (runId: string, ms: number) => transact<Blob>('frames', 'readonly', (tx) => tx.objectStore('frames').get([runId, ms]));

export const deleteRun = (runId: string) =>
  transact(['runs', 'frames'], 'readwrite', (tx) => {
    tx.objectStore('runs').delete(runId);
    tx.objectStore('frames').delete(framesOf(runId));
  });

export async function frameTimes(runId: string): Promise<number[]> {
  const keys = await transact<IDBValidKey[]>('frames', 'readonly', (tx) => tx.objectStore('frames').getAllKeys(framesOf(runId)));
  return keys.map((key) => (key as [string, number])[1]);
}
