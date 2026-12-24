import type { AuthUser } from '../src/lib/types';

const PBKDF2_ITERATIONS = 100000;
const LEGACY_SALT = 'davlabs-erp-2026-v1';

// Pre-computed salted PBKDF2-SHA256 hash for initial davadmin bootstrap (no plaintext password stored)
const INITIAL_ADMIN_HASH =
  'pbkdf2$100000$14634b5a139b3476f397e63336987ed3$d1cd07693f5bf2e3094c01ffca50a18ab9841c3bc8b6b80cc98ee2d84a7c1b47';

function toHex(buf: ArrayBuffer | Uint8Array): string {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function derivePbkdf2(password: string, salt: string, iterations: number): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: enc.encode(salt),
      iterations,
      hash: 'SHA-256',
    },
    key,
    256
  );
  return toHex(bits);
}

export async function hashPassword(password: string): Promise<string> {
  const saltBytes = new Uint8Array(16);
  crypto.getRandomValues(saltBytes);
  const salt = toHex(saltBytes);
  const derived = await derivePbkdf2(password, salt, PBKDF2_ITERATIONS);
  return `pbkdf2$${PBKDF2_ITERATIONS}$${salt}$${derived}`;
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  if (storedHash.startsWith('pbkdf2$')) {
    const parts = storedHash.split('$');
    if (parts.length !== 4) return false;
    const iterations = Number(parts[1]);
    const salt = parts[2];
    const expected = parts[3];
    if (!iterations || !salt || !expected) return false;
    const actual = await derivePbkdf2(password, salt, iterations);
    return actual === expected;
  }

  // Legacy fallback
  const data = new TextEncoder().encode(`${LEGACY_SALT}:${password}`);
  const hashBuf = await crypto.subtle.digest('SHA-256', data);
  return toHex(hashBuf) === storedHash;
}

function generateSessionToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return toHex(bytes);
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
  'expenses',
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

    await db
      .prepare(
        `CREATE TABLE IF NOT EXISTS reminders (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          company_id INTEGER NOT NULL DEFAULT 1,
          client_id INTEGER REFERENCES clients(id) ON DELETE CASCADE,
          title TEXT NOT NULL,
          due_date TEXT NOT NULL,
          priority TEXT NOT NULL DEFAULT 'Normal',
          is_done INTEGER NOT NULL DEFAULT 0,
          notes TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`
      )
      .run();

    await db
      .prepare(
        `CREATE TABLE IF NOT EXISTS expenses (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          company_id INTEGER NOT NULL DEFAULT 1,
          client_id INTEGER REFERENCES clients(id) ON DELETE CASCADE,
          project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL,
          category TEXT NOT NULL DEFAULT 'Other',
          title TEXT NOT NULL,
          amount REAL NOT NULL DEFAULT 0,
          expense_date TEXT NOT NULL DEFAULT '',
          notes TEXT NOT NULL DEFAULT '',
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

    const amcCols = await db.prepare('PRAGMA table_info(amc_contracts)').all<{ name: string }>();
    if (amcCols.results.length > 0 && !amcCols.results.some((c) => c.name === 'billing_cycle')) {
      await db.prepare("ALTER TABLE amc_contracts ADD COLUMN billing_cycle TEXT NOT NULL DEFAULT 'Yearly'").run();
    }

    const domCols = await db.prepare('PRAGMA table_info(domains_hosting)').all<{ name: string }>();
    if (domCols.results.length > 0 && !domCols.results.some((c) => c.name === 'duration_years')) {
      await db.prepare('ALTER TABLE domains_hosting ADD COLUMN duration_years INTEGER NOT NULL DEFAULT 1').run();
    }
    if (domCols.results.length > 0 && !domCols.results.some((c) => c.name === 'start_date')) {
      await db.prepare("ALTER TABLE domains_hosting ADD COLUMN start_date TEXT NOT NULL DEFAULT ''").run();
    }

    await db
      .prepare(
        `CREATE TABLE IF NOT EXISTS quotes_bills (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          company_id INTEGER NOT NULL DEFAULT 1,
          client_id INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
          project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL,
          amc_id INTEGER REFERENCES amc_contracts(id) ON DELETE SET NULL,
          doc_type TEXT NOT NULL DEFAULT 'quote',
          doc_no TEXT NOT NULL,
          doc_date TEXT NOT NULL DEFAULT '',
          due_date TEXT NOT NULL DEFAULT '',
          subject TEXT NOT NULL DEFAULT '',
          items_json TEXT NOT NULL DEFAULT '[]',
          discount REAL NOT NULL DEFAULT 0,
          tax_percent REAL NOT NULL DEFAULT 0,
          grand_total REAL NOT NULL DEFAULT 0,
          status TEXT NOT NULL DEFAULT 'Draft',
          terms TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`
      )
      .run();

    await db
      .prepare(
        `CREATE TABLE IF NOT EXISTS client_credentials (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          company_id INTEGER NOT NULL DEFAULT 1,
          client_id INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
          label TEXT NOT NULL,
          category TEXT NOT NULL DEFAULT 'Hosting',
          url TEXT NOT NULL DEFAULT '',
          username TEXT NOT NULL DEFAULT '',
          password TEXT NOT NULL DEFAULT '',
          notes TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`
      )
      .run();

    await db
      .prepare(
        `CREATE TABLE IF NOT EXISTS audit_logs (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          company_id INTEGER NOT NULL DEFAULT 1,
          user_id INTEGER,
          username TEXT NOT NULL DEFAULT '',
          action TEXT NOT NULL,
          entity_type TEXT NOT NULL,
          entity_id INTEGER,
          details TEXT NOT NULL DEFAULT '',
          created_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`
      )
      .run();

    await db
      .prepare(
        `CREATE TABLE IF NOT EXISTS backup_settings (
          company_id INTEGER PRIMARY KEY REFERENCES companies(id) ON DELETE CASCADE,
          backup_email TEXT NOT NULL DEFAULT '',
          auto_monthly_enabled INTEGER NOT NULL DEFAULT 1,
          resend_api_key TEXT NOT NULL DEFAULT '',
          from_email TEXT NOT NULL DEFAULT '',
          last_backup_month TEXT NOT NULL DEFAULT '',
          last_backup_status TEXT NOT NULL DEFAULT '',
          last_backup_at TEXT NOT NULL DEFAULT ''
        )`
      )
      .run();
  }

  if (!skipSeed) {
    await db
      .prepare("INSERT OR IGNORE INTO companies (id, name, code) VALUES (1, 'DAVLABS SOLUTIONS', 'DAVLABS')")
      .run();

    await db
      .prepare(
        `INSERT OR IGNORE INTO users (company_id, username, password_hash, role)
         VALUES (1, 'davadmin', ?, 'Admin')`
      )
      .bind(INITIAL_ADMIN_HASH)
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
