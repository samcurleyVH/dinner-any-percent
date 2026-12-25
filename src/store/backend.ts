export const TABLES = ['runs', 'recipes', 'plans', 'videoEdits', 'meta'] as const;
export type TableName = (typeof TABLES)[number];
export type Tables = Record<TableName, Map<string, unknown>>;

export interface Write {
  table: TableName;
  key: string;
  /** Undefined deletes the entry. */
  value: unknown;
}

/** All the app needs from a database. */
export interface Backend {
  readAll(): Promise<Tables>;
  /** Applies every write, or none of them. */
  write(writes: readonly Write[]): Promise<void>;
  /** Calls back when another tab has changed the data. */
  onOutsideChange?(callback: () => void): void;
}

export function emptyTables(): Tables {
  return { runs: new Map(), recipes: new Map(), plans: new Map(), videoEdits: new Map(), meta: new Map() };
}

export function applyWrites(tables: Tables, writes: readonly Write[]): void {
  for (const { table, key, value } of writes) {
    if (value === undefined) tables[table].delete(key);
    else tables[table].set(key, value);
  }
}

/** For tests. Copies on the way in and out, as a real database does. */
export function memoryBackend(tables: Tables = emptyTables()): Backend & { failing: boolean } {
  return {
    failing: false,
    async readAll() {
      return structuredClone(tables);
    },
    async write(writes) {
      if (this.failing) throw new Error('Disk full');
      applyWrites(tables, structuredClone(writes));
    },
  };
}
