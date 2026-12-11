declare module 'better-sqlite3' {
  interface Database {
    pragma(source: string): unknown;
    exec(source: string): this;
    prepare(source: string): Statement;
    close(): this;
  }
  interface Statement {
    run(params?: unknown): { changes: number; lastInsertRowid: number | bigint };
    get(params?: unknown): unknown;
    all(params?: unknown): unknown[];
  }
  interface DatabaseConstructor {
    new (filename?: string, options?: Record<string, unknown>): Database;
    (filename?: string, options?: Record<string, unknown>): Database;
  }
  const Database: DatabaseConstructor;
  export default Database;
}