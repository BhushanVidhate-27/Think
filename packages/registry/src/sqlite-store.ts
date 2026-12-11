import type { McpRecord, SkillHit, SkillRecord, Storage } from '@think/core';
import { errors } from '@think/core';
import { SkillSearchIndex } from '@think/skills';

/**
 * SQLite storage. Written now, activated with THINK_STORE=sqlite.
 *
 * better-sqlite3 is an optionalDependency so a machine without build tools
 * can still run the JSON path. If the driver is missing we throw a specific,
 * actionable error rather than a module-not-found.
 */
export class SqliteStore implements Storage {
  readonly kind = 'sqlite' as const;
  private db: any = null;

  constructor(private readonly dbPath: string) {}

  async init(): Promise<void> {
    let BetterSqlite: any;
    try {
      const mod = await import('better-sqlite3');
      BetterSqlite = (mod as any).default ?? mod;
    } catch {
      throw errors.store(
        'better-sqlite3 is not installed. Run `pnpm add better-sqlite3 -w` or set THINK_STORE=json.',
      );
    }

    this.db = new BetterSqlite(this.dbPath);
    this.db.pragma('journal_mode = WAL');
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS skills (
        name        TEXT PRIMARY KEY,
        description TEXT NOT NULL,
        version     TEXT,
        tags        TEXT NOT NULL DEFAULT '[]',
        triggers    TEXT NOT NULL DEFAULT '[]',
        path        TEXT,
        installedIn TEXT NOT NULL DEFAULT '[]',
        origin      TEXT NOT NULL,
        addedAt     TEXT NOT NULL,
        updatedAt   TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS mcps (
        name        TEXT PRIMARY KEY,
        description TEXT NOT NULL,
        def         TEXT NOT NULL,
        tags        TEXT NOT NULL DEFAULT '[]',
        addedAt     TEXT NOT NULL,
        updatedAt   TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_skills_name ON skills(name);
      CREATE INDEX IF NOT EXISTS idx_mcps_name ON mcps(name);
    `);
  }

  private get handle(): any {
    if (!this.db) throw errors.store('SqliteStore.init() was not awaited.');
    return this.db;
  }

  async listSkills(): Promise<SkillRecord[]> {
    const rows = this.handle.prepare('SELECT * FROM skills ORDER BY name').all() as any[];
    return rows.map(rowToSkill);
  }

  async getSkill(name: string): Promise<SkillRecord | null> {
    const row = this.handle.prepare('SELECT * FROM skills WHERE name = ?').get(name) as
      | any
      | undefined;
    return row ? rowToSkill(row) : null;
  }

  async deleteSkill(name: string): Promise<boolean> {
    const info = this.handle.prepare('DELETE FROM skills WHERE name = ?').run(name);
    return info.changes > 0;
  }

  async searchSkills(query: string, limit = 10): Promise<SkillHit[]> {
    const all = await this.listSkills();
    if (all.length === 0) return [];
    // Search stays in memory — at skill counts measured in hundreds, a SQL
    // full-text index is more machinery than the workload justifies.
    return new SkillSearchIndex(all).search(query, limit);
  }

  async getMcp(name: string): Promise<McpRecord | null> {
    const row = this.handle.prepare('SELECT * FROM mcps WHERE name = ?').get(name) as
      | any
      | undefined;
    return row ? rowToMcp(row) : null;
  }

  async listMcps(): Promise<McpRecord[]> {
    const rows = this.handle.prepare('SELECT * FROM mcps ORDER BY name').all() as any[];
    return rows.map(rowToMcp);
  }

  async deleteMcp(name: string): Promise<boolean> {
    const info = this.handle.prepare('DELETE FROM mcps WHERE name = ?').run(name);
    return info.changes > 0;
  }

  async putSkill(record: SkillRecord): Promise<void> {
    const now = new Date().toISOString();
    const existing = await this.getSkill(record.name);
    this.handle
      .prepare(
        `INSERT INTO skills (name, description, version, tags, triggers, path, installedIn, origin, addedAt, updatedAt)
         VALUES (@name, @description, @version, @tags, @triggers, @path, @installedIn, @origin, @addedAt, @updatedAt)
         ON CONFLICT(name) DO UPDATE SET
           description = excluded.description,
           version     = excluded.version,
           tags        = excluded.tags,
           triggers    = excluded.triggers,
           path        = excluded.path,
           installedIn = excluded.installedIn,
           origin      = excluded.origin,
           updatedAt   = excluded.updatedAt`,
      )
      .run({
        name: record.name,
        description: record.description,
        version: record.version ?? null,
        tags: JSON.stringify(record.tags ?? []),
        triggers: JSON.stringify(record.triggers ?? []),
        path: record.path ?? null,
        installedIn: JSON.stringify(record.installedIn ?? []),
        origin: record.origin,
        addedAt: existing?.addedAt ?? record.addedAt ?? now,
        updatedAt: now,
      });
  }

  async putMcp(record: McpRecord): Promise<void> {
    const now = new Date().toISOString();
    const existing = await this.getMcp(record.name);
    this.handle
      .prepare(
        `INSERT INTO mcps (name, description, def, tags, addedAt, updatedAt)
         VALUES (@name, @description, @def, @tags, @addedAt, @updatedAt)
         ON CONFLICT(name) DO UPDATE SET
           description = excluded.description,
           def         = excluded.def,
           tags        = excluded.tags,
           updatedAt   = excluded.updatedAt`,
      )
      .run({
        name: record.name,
        description: record.description,
        def: JSON.stringify(record.def),
        tags: JSON.stringify(record.tags ?? []),
        addedAt: existing?.addedAt ?? record.addedAt ?? now,
        updatedAt: now,
      });
  }

  async close(): Promise<void> {
    this.db?.close();
    this.db = null;
  }
}

function rowToSkill(row: any): SkillRecord {
  return {
    name: row.name,
    description: row.description,
    version: row.version ?? undefined,
    tags: safeParse(row.tags, []),
    triggers: safeParse(row.triggers, []),
    path: row.path ?? undefined,
    installedIn: safeParse(row.installedIn, []),
    origin: row.origin,
    addedAt: row.addedAt,
    updatedAt: row.updatedAt,
  };
}

function rowToMcp(row: any): McpRecord {
  const def = safeParse<McpRecord['def'] | null>(row.def, null);
  return {
    name: row.name,
    description: row.description,
    // A stored record always carries a def; a corrupted row yields an empty
    // stdio placeholder rather than crashing the list.
    def: def ?? { name: row.name, transport: { type: 'stdio', command: '' } },
    tags: safeParse<string[]>(row.tags, []),
    addedAt: row.addedAt,
    updatedAt: row.updatedAt,
  };
}

function safeParse<T>(value: string | null, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}