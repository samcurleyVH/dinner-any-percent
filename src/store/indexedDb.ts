import { emptyTables, TABLES, type Backend } from './backend';

const DB_NAME = 'dinner-speedrun';
const DB_VERSION = 1;

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const table of TABLES) {
        if (!db.objectStoreNames.contains(table)) db.createObjectStore(table);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('The database did not open'));
  });
}

function finished(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error('The save was cancelled'));
  });
}

export async function indexedDbBackend(): Promise<Backend> {
  const channel = new BroadcastChannel(DB_NAME);
  let db: IDBDatabase | null = null;

  const connect = async (): Promise<IDBDatabase> => {
    const opened = await open();
    const forget = () => {
      opened.close();
      if (db === opened) db = null;
    };
    opened.onclose = forget;
    opened.onversionchange = forget;
    db = opened;
    return opened;
  };
  await connect();

  return {
    async readAll() {
      const tx = (db ?? (await connect())).transaction(TABLES, 'readonly');
      const tables = emptyTables();
      for (const name of TABLES) {
        tx.objectStore(name).openCursor().onsuccess = (event) => {
          const cursor = (event.target as IDBRequest<IDBCursorWithValue | null>).result;
          if (!cursor) return;
          tables[name].set(String(cursor.key), cursor.value);
          cursor.continue();
        };
      }
      await finished(tx);
      return tables;
    },

    async write(writes) {
      // With a connection open, everything up to commit() runs before this function first waits.
      // That is what lets a split survive the page closing right after the tap.
      const connection = db ?? (await connect());
      const tx = connection.transaction(TABLES, 'readwrite', { durability: 'strict' });
      for (const { table, key, value } of writes) {
        if (value === undefined) tx.objectStore(table).delete(key);
        else tx.objectStore(table).put(value, key);
      }
      const done = finished(tx);
      tx.commit();
      await done;
      channel.postMessage('changed');
    },

    onOutsideChange(callback) {
      channel.onmessage = callback;
    },
  };
}
