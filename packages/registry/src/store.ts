import { resolve, join } from 'node:path';
import type { Storage } from '@think/core';
import { JsonStore } from './json-store.js';
import { SqliteStore } from './sqlite-store.js';

export interface StoreConfig {
  /** json | sqlite. Defaults to THINK_STORE or 'json'. */
  kind?: 'json' | 'sqlite';
  /** Directory holding skills.json / mcps.json. Defaults to THINK_DATA_DIR or ./registry-data */
  dataDir?: string;
  /** SQLite file. Defaults to THINK_DB_PATH or <dataDir>/think.db */
  dbPath?: string;
}

/**
 * Single place that decides which backend is live. Everything else in the
 * system talks to the returned `Storage` and never knows the difference.
 */
export async function createStore(config: StoreConfig = {}): Promise<Storage> {
  const kind = config.kind ?? (process.env['THINK_STORE'] as 'json' | 'sqlite' | undefined) ?? 'json';
  const dataDir = resolve(
    config.dataDir ?? process.env['THINK_DATA_DIR'] ?? join(process.cwd(), 'registry-data'),
  );

  let store: Storage;
  if (kind === 'sqlite') {
    const dbPath = resolve(config.dbPath ?? process.env['THINK_DB_PATH'] ?? join(dataDir, 'think.db'));
    store = new SqliteStore(dbPath);
  } else {
    store = new JsonStore(dataDir);
  }

  await store.init();
  return store;
}

export { JsonStore } from './json-store.js';
export { SqliteStore } from './sqlite-store.js';
export { readJsonOr, writeJsonAtomic } from './fs.js';