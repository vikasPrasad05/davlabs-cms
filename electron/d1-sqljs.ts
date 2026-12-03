import fs from 'node:fs';
import path from 'node:path';
import initSqlJs, { type Database, type SqlValue } from 'sql.js';

function toSqlParams(params: unknown[]): SqlValue[] {
  return params.map((p) => {
    if (p === undefined) return null;
    if (typeof p === 'boolean') return p ? 1 : 0;
    return p as SqlValue;
  });
}

class SqlJsPreparedStatement {
  private sql: string;
  private params: SqlValue[];
  private db: Database;
  private persist: () => void;

  constructor(db: Database, sql: string, persist: () => void, params: SqlValue[] = []) {
    this.db = db;
    this.sql = sql;
    this.persist = persist;
    this.params = params;
  }

  bind(...values: unknown[]): SqlJsPreparedStatement {
    return new SqlJsPreparedStatement(this.db, this.sql, this.persist, toSqlParams(values));
  }

  async first<T = Record<string, unknown>>(colName?: string): Promise<T | null> {
    const stmt = this.db.prepare(this.sql);
    try {
      if (this.params.length > 0) stmt.bind(this.params);
      if (!stmt.step()) return null;
      const row = stmt.getAsObject() as Record<string, unknown>;
      if (colName) return (row[colName] as T) ?? null;
      return row as T;
    } finally {
      stmt.free();
    }
  }

  async all<T = Record<string, unknown>>(): Promise<{ results: T[]; success: boolean; meta: Record<string, unknown> }> {
    const stmt = this.db.prepare(this.sql);
    const results: T[] = [];
    try {
      if (this.params.length > 0) stmt.bind(this.params);
      while (stmt.step()) {
        results.push(stmt.getAsObject() as T);
      }
      return { results, success: true, meta: {} };
    } finally {
      stmt.free();
    }
  }

  runSync(skipPersist = false): { success: boolean; meta: { last_row_id: number; changes: number } } {
    const stmt = this.db.prepare(this.sql);
    try {
      if (this.params.length > 0) stmt.bind(this.params);
      stmt.step();
    } finally {
      stmt.free();
    }
    const changes = this.db.getRowsModified();
    const lastIdRes = this.db.exec('SELECT last_insert_rowid()');
    const last_row_id = Number(lastIdRes[0]?.values?.[0]?.[0] ?? 0);
    if (!skipPersist) this.persist();
    return { success: true, meta: { last_row_id, changes } };
  }

  async run(): Promise<{ success: boolean; meta: { last_row_id: number; changes: number } }> {
    return this.runSync(false);
  }
}

export async function createLocalD1Database(dbFilePath: string, schemaSql: string, wasmPath?: string): Promise<D1Database> {
  const SQL = await initSqlJs(
    wasmPath
      ? { locateFile: () => wasmPath }
      : undefined
  );

  fs.mkdirSync(path.dirname(dbFilePath), { recursive: true });
  const existing = fs.existsSync(dbFilePath) ? fs.readFileSync(dbFilePath) : null;
  const db = existing ? new SQL.Database(existing) : new SQL.Database();

  const persist = () => {
    const data = db.export();
    fs.writeFileSync(dbFilePath, Buffer.from(data));
  };

  db.exec('PRAGMA foreign_keys = ON;');
  db.exec(schemaSql);
  if (!existing) {
    persist();
  }

  const d1 = {
    prepare(sql: string) {
      return new SqlJsPreparedStatement(db, sql, persist);
    },
    async batch(statements: SqlJsPreparedStatement[]) {
      db.exec('BEGIN TRANSACTION;');
      try {
        const results = statements.map((s) => s.runSync(true));
        db.exec('COMMIT;');
        persist();
        return results;
      } catch (err) {
        db.exec('ROLLBACK;');
        throw err;
      }
    },
    async exec(sql: string) {
      db.exec(sql);
      persist();
      return { count: 1, duration: 0 };
    },
    async dump() {
      return db.export().buffer;
    },
  };

  return d1 as unknown as D1Database;
}

