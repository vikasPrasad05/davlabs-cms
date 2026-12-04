import type { AuthUser } from '../src/lib/types';

const AUTH_SALT = 'davlabs-erp-2026-v1';

export async function hashPassword(password: string): Promise<string> {
  const data = new TextEncoder().encode(`${AUTH_SALT}:${password}`);
  const hashBuf = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function verifyPassword(password: string, expectedHash: string): Promise<boolean> {
  const actual = await hashPassword(password);
  return actual === expectedHash;
}

export function generateSessionToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

let authSchemaChecked = false;

const DATA_TABLES = [
  'clients',
  'projects',
  'service_history',
  'amc_contracts',
  'domains_hosting',
  'payments',
  'reminders',
];

export async function ensureAuthSchema(db: D1Database, skipSeed = false): Promise<void> {
  if (!authSchemaChecked) {
    authSchemaChecked = true;

    await db
      .prepare(
        `CREATE TABLE IF NOT EXISTS companies (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          code TEXT NOT NULL UNIQUE,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`
      )
      .run();

    await db
      .prepare(
        `CREATE TABLE IF NOT EXISTS users (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
          username TEXT NOT NULL UNIQUE,
          password_hash TEXT NOT NULL,
          role TEXT NOT NULL DEFAULT 'Admin',
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`
      )
      .run();

    await db
      .prepare(
        `CREATE TABLE IF NOT EXISTS sessions (
          token TEXT PRIMARY KEY,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
          expires_at TEXT NOT NULL,
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`
      )
      .run();

    for (const table of DATA_TABLES) {
      const cols = await db.prepare(`PRAGMA table_info(${table})`).all<{ name: string }>();
      const hasCompanyId = cols.results.some((c) => c.name === 'company_id');
      if (!hasCompanyId) {
        await db.prepare(`ALTER TABLE ${table} ADD COLUMN company_id INTEGER NOT NULL DEFAULT 1`).run();
      }
    }
  }

  if (!skipSeed) {
    await db
      .prepare("INSERT OR IGNORE INTO companies (id, name, code) VALUES (1, 'DAVLABS SOLUTIONS', 'DAVLABS')")
      .run();

    const adminHash = await hashPassword('d@vl@bs2026');
    await db
      .prepare(
        `INSERT INTO users (company_id, username, password_hash, role)
         VALUES (1, 'davadmin', ?, 'Admin')
         ON CONFLICT(username) DO UPDATE SET password_hash = excluded.password_hash`
      )
      .bind(adminHash)
      .run();
  }
}

export async function getSessionUser(db: D1Database, token: string | undefined): Promise<AuthUser | null> {
  if (!token) return null;
  const row = await db
    .prepare(
      `
      SELECT u.id, u.username, u.role, u.company_id, c.name AS company_name, c.code AS company_code
      FROM sessions s
      JOIN users u ON u.id = s.user_id
      JOIN companies c ON c.id = s.company_id
      WHERE s.token = ? AND s.expires_at > datetime('now')
      LIMIT 1
    `
    )
    .bind(token)
    .first<AuthUser>();
  return row ?? null;
}

export async function createSession(db: D1Database, userId: number, companyId: number): Promise<string> {
  const token = generateSessionToken();
  await db
    .prepare("INSERT INTO sessions (token, user_id, company_id, expires_at) VALUES (?, ?, ?, datetime('now', '+30 days'))")
    .bind(token, userId, companyId)
    .run();
  return token;
}
