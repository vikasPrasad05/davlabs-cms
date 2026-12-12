import { Hono } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { z } from 'zod';
import { todayIso } from '../src/lib/format';
import type { AuthUser } from '../src/lib/types';
import {
  amcSchema,
  clientSchema,
  domainSchema,
  expenseSchema,
  paymentSchema,
  projectSchema,
  reminderSchema,
  serviceSchema,
} from '../src/lib/validation';
import { createSession, ensureAuthSchema, getSessionUser, hashPassword, verifyPassword } from './auth';
import {
  ensureSeeded,
  getClientProfile,
  getDashboardSummary,
  listAllExpenses,
  listAllPayments,
  listAllRenewals,
  listClientsWithStats,
  listDueAmcContracts,
  listPendingPayments,
  listReminders,
  processAutoRenewAmcs,
} from './db';

type Bindings = {
  DB: D1Database;
  ASSETS: Fetcher;
  SKIP_SEED?: string;
  ALERT_WEBHOOK_URL?: string;
};

type Variables = {
  authUser: AuthUser;
};

const SESSION_COOKIE = 'davlabs_session';

const loginSchema = z.object({
  username: z.string().trim().min(1, 'User ID is required'),
  password: z.string().min(1, 'Password is required'),
});

const registerCompanySchema = z.object({
  company_name: z.string().trim().min(2, 'Company name is required'),
  username: z
    .string()
    .trim()
    .min(3, 'User ID must be at least 3 characters')
    .regex(/^[a-zA-Z0-9_.-]+$/, 'User ID may only contain letters, numbers, _, ., -'),
  password: z.string().min(4, 'Password must be at least 4 characters'),
});

const app = new Hono<{ Bindings: Bindings; Variables: Variables }>();

app.use('/api/*', async (c, next) => {
  const skipSeed = c.env.SKIP_SEED === '1';
  if (skipSeed) {
    (c.env.DB as unknown as { __skipSeed?: boolean }).__skipSeed = true;
  }

  await ensureAuthSchema(c.env.DB, skipSeed);

  const path = c.req.path;
  const isPublicAuth =
    path === '/api/auth/me' ||
    path === '/api/auth/login' ||
    path === '/api/auth/register-company' ||
    path === '/api/auth/logout';

  if (!isPublicAuth) {
    const token = getCookie(c, SESSION_COOKIE);
    const user = await getSessionUser(c.env.DB, token);
    if (!user) {
      return c.json({ error: 'Authentication required' }, 401);
    }
    c.set('authUser', user);
  }

  await next();
  c.header('Cache-Control', 'no-store, no-cache, must-revalidate');
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('X-Frame-Options', 'SAMEORIGIN');
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
});

// Auth Endpoints
app.get('/api/auth/me', async (c) => {
  const token = getCookie(c, SESSION_COOKIE);
  const user = await getSessionUser(c.env.DB, token);
  return c.json({ user });
});

app.post('/api/auth/login', async (c) => {
  const body = await c.req.json();
  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid credentials' }, 400);

  const { username, password } = parsed.data;
  const db = c.env.DB;

  const userRow = await db
    .prepare(
      `
      SELECT u.id, u.username, u.password_hash, u.role, u.company_id, c.name AS company_name, c.code AS company_code
      FROM users u
      JOIN companies c ON c.id = u.company_id
      WHERE lower(u.username) = lower(?)
      LIMIT 1
    `
    )
    .bind(username)
    .first<AuthUser & { password_hash: string }>();

  if (!userRow || !(await verifyPassword(password, userRow.password_hash))) {
    return c.json({ error: 'Invalid User ID or Password' }, 401);
  }

  const token = await createSession(db, userRow.id, userRow.company_id);
  setCookie(c, SESSION_COOKIE, token, {
    path: '/',
    httpOnly: true,
    sameSite: 'Lax',
    maxAge: 60 * 60 * 24 * 30,
  });

  const user: AuthUser = {
    id: userRow.id,
    username: userRow.username,
    role: userRow.role,
    company_id: userRow.company_id,
    company_name: userRow.company_name,
    company_code: userRow.company_code,
  };
  return c.json({ user });
});

app.post('/api/auth/register-company', async (c) => {
  const body = await c.req.json();
  const parsed = registerCompanySchema.safeParse(body);
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid company details' }, 400);

  const { company_name, username, password } = parsed.data;
  const db = c.env.DB;

  const existingUser = await db
    .prepare('SELECT id FROM users WHERE lower(username) = lower(?) LIMIT 1')
    .bind(username)
    .first();
  if (existingUser) {
    return c.json({ error: 'This User ID is already taken. Please choose another.' }, 409);
  }

  const baseCode = company_name
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '')
    .slice(0, 8) || 'COMP';
  const code = `${baseCode}-${Math.floor(1000 + Math.random() * 9000)}`;

  const compRes = await db
    .prepare('INSERT INTO companies (name, code) VALUES (?, ?)')
    .bind(company_name, code)
    .run();
  const companyId = Number(compRes.meta.last_row_id);

  const passwordHash = await hashPassword(password);
  const userRes = await db
    .prepare("INSERT INTO users (company_id, username, password_hash, role) VALUES (?, ?, ?, 'Admin')")
    .bind(companyId, username, passwordHash)
    .run();
  const userId = Number(userRes.meta.last_row_id);

  const token = await createSession(db, userId, companyId);
  setCookie(c, SESSION_COOKIE, token, {
    path: '/',
    httpOnly: true,
    sameSite: 'Lax',
    maxAge: 60 * 60 * 24 * 30,
  });

  const user: AuthUser = {
    id: userId,
    username,
    role: 'Admin',
    company_id: companyId,
    company_name,
    company_code: code,
  };
  return c.json({ user }, 201);
});

app.post('/api/auth/logout', async (c) => {
  const token = getCookie(c, SESSION_COOKIE);
  if (token) {
    await c.env.DB.prepare('DELETE FROM sessions WHERE token = ?').bind(token).run();
  }
  deleteCookie(c, SESSION_COOKIE, { path: '/' });
  return c.json({ ok: true });
});

app.post('/api/auth/change-password', async (c) => {
  const authUser = c.get('authUser');
  const body = await c.req.json();
  const currentPassword = typeof body.current_password === 'string' ? body.current_password : '';
  const newPassword = typeof body.new_password === 'string' ? body.new_password : '';
  if (!currentPassword || newPassword.length < 4) {
    return c.json({ error: 'New password must be at least 4 characters' }, 400);
  }
  const db = c.env.DB;
  const row = await db
    .prepare('SELECT password_hash FROM users WHERE id = ? AND company_id = ?')
    .bind(authUser.id, authUser.company_id)
    .first<{ password_hash: string }>();
  if (!row || !(await verifyPassword(currentPassword, row.password_hash))) {
    return c.json({ error: 'Current password is incorrect' }, 401);
  }
  const newHash = await hashPassword(newPassword);
  await db.prepare('UPDATE users SET password_hash = ? WHERE id = ? AND company_id = ?').bind(newHash, authUser.id, authUser.company_id).run();
  return c.json({ ok: true });
});

app.get('/api/dashboard', async (c) => {
  const companyId = c.get('authUser').company_id;
  const [summary, clients] = await Promise.all([
    getDashboardSummary(c.env.DB, companyId),
    listClientsWithStats(c.env.DB, companyId),
  ]);
  return c.json({ summary, clients });
});

app.get('/api/renewals', async (c) => {
  const companyId = c.get('authUser').company_id;
  const items = await listAllRenewals(c.env.DB, companyId);
  return c.json({ items });
});

// Clients
app.get('/api/clients', async (c) => {
  const companyId = c.get('authUser').company_id;
  const q = c.req.query('q');
  const status = c.req.query('status');
  const amc = c.req.query('amc');
  const duesOnly = c.req.query('dues') === '1';
  const clients = await listClientsWithStats(c.env.DB, companyId, { q, status, amc, duesOnly });
  return c.json({ clients });
});

app.post('/api/clients', async (c) => {
  const companyId = c.get('authUser').company_id;
  const body = await c.req.json();
  const parsed = clientSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid client data' }, 400);

  const d = parsed.data;
  const db = c.env.DB;
  if (c.env.SKIP_SEED !== '1') await ensureSeeded(db);
  const res = await db
    .prepare(
      'INSERT INTO clients (company_id, name, company, email, phone, whatsapp, address, status, services_summary, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    )
    .bind(companyId, d.name, d.company, d.email, d.phone, d.whatsapp, d.address, d.status, d.services_summary, d.notes)
    .run();

  const clientId = Number(res.meta.last_row_id);
  const today = todayIso();

  let projectId: number | null = null;
  if (d.initial_total_cost > 0) {
    const initProjStatus =
      d.status === 'Completed'
        ? 'Completed'
        : d.status === 'On Hold'
          ? 'On Hold'
          : d.status === 'Onboarding'
            ? 'Planning'
            : 'In Progress';
    const initProgress =
      d.status === 'Completed'
        ? 100
        : d.status === 'Active'
          ? 30
          : d.status === 'Onboarding'
            ? 10
            : 0;

    const projRes = await db
      .prepare(
        "INSERT INTO projects (company_id, client_id, name, description, status, progress, cost, start_date, deadline) VALUES (?, ?, ?, 'Created during client onboarding', ?, ?, ?, ?, '')"
      )
      .bind(
        companyId,
        clientId,
        d.services_summary ? d.services_summary.split(',')[0].trim() : 'Initial Project / Service',
        initProjStatus,
        initProgress,
        d.initial_total_cost,
        today
      )
      .run();
    projectId = Number(projRes.meta.last_row_id);
  }

  if (d.initial_paid_amount > 0) {
    await db
      .prepare(
        "INSERT INTO payments (company_id, client_id, project_id, amount, payment_date, due_date, status, is_standalone_due, method, reference, notes) VALUES (?, ?, ?, ?, ?, '', 'Received', 0, ?, '', 'Initial payment on onboarding')"
      )
      .bind(companyId, clientId, projectId, d.initial_paid_amount, today, d.initial_payment_method)
      .run();
  }

  if (d.initial_domain_name) {
    await db
      .prepare(
        "INSERT INTO domains_hosting (company_id, client_id, type, domain_name, provider, plan_details, start_date, expiry_date, duration_years, renewal_cost, auto_renew, notes) VALUES (?, ?, 'Domain', ?, ?, '', ?, ?, ?, ?, 0, 'Added during client onboarding')"
      )
      .bind(
        companyId,
        clientId,
        d.initial_domain_name,
        d.initial_domain_provider,
        d.initial_domain_start_date || today,
        d.initial_domain_expiry,
        d.initial_domain_years,
        d.initial_domain_cost
      )
      .run();
  }

  if (d.initial_amc_enabled && d.initial_amc_plan_name) {
    await db
      .prepare(
        'INSERT INTO amc_contracts (company_id, client_id, plan_name, billing_cycle, status, start_date, expiry_date, annual_fee, covered_services, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
      )
      .bind(
        companyId,
        clientId,
        d.initial_amc_plan_name,
        d.initial_amc_billing_cycle,
        d.initial_amc_status,
        d.initial_amc_start_date || today,
        d.initial_amc_expiry_date,
        d.initial_amc_annual_fee,
        d.initial_amc_covered_services,
        d.initial_amc_notes
      )
      .run();
    await processAutoRenewAmcs(db, companyId);
  }

  return c.json({ id: clientId }, 201);
});

app.get('/api/clients/:id', async (c) => {
  const companyId = c.get('authUser').company_id;
  const id = Number(c.req.param('id'));
  if (!Number.isInteger(id) || id <= 0) return c.json({ error: 'Invalid client ID' }, 400);
  const profile = await getClientProfile(c.env.DB, companyId, id);
  if (!profile) return c.json({ error: 'Client not found' }, 404);
  return c.json(profile);
});

app.patch('/api/clients/:id', async (c) => {
  const companyId = c.get('authUser').company_id;
  const id = Number(c.req.param('id'));
  if (!Number.isInteger(id) || id <= 0) return c.json({ error: 'Invalid client ID' }, 400);

  const body = await c.req.json();
  const parsed = clientSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid client data' }, 400);

  const d = parsed.data;
  const db = c.env.DB;
  const res = await db
    .prepare(
      "UPDATE clients SET name = ?, company = ?, email = ?, phone = ?, whatsapp = ?, address = ?, status = ?, services_summary = ?, notes = ?, updated_at = datetime('now') WHERE id = ? AND company_id = ?"
    )
    .bind(d.name, d.company, d.email, d.phone, d.whatsapp, d.address, d.status, d.services_summary, d.notes, id, companyId)
    .run();

  if (res.meta.changes === 0) return c.json({ error: 'Client not found' }, 404);

  if (d.services_summary) {
    const firstService = d.services_summary.split(',')[0].trim();
    if (firstService) {
      await db
        .prepare("UPDATE projects SET name = ? WHERE client_id = ? AND company_id = ? AND description = 'Created during client onboarding'")
        .bind(firstService, id, companyId)
        .run();
    }
  }

  if (d.status === 'Completed') {
    await db.prepare("UPDATE projects SET status = 'Completed', progress = 100 WHERE client_id = ? AND company_id = ?").bind(id, companyId).run();
  } else if (d.status === 'On Hold') {
    await db.prepare("UPDATE projects SET status = 'On Hold' WHERE client_id = ? AND company_id = ? AND status != 'Completed'").bind(id, companyId).run();
  } else if (d.status === 'Onboarding') {
    await db.prepare("UPDATE projects SET status = 'Planning' WHERE client_id = ? AND company_id = ? AND description = 'Created during client onboarding'").bind(id, companyId).run();
  } else if (d.status === 'Active') {
    await db
      .prepare(
        "UPDATE projects SET status = 'In Progress', progress = CASE WHEN progress = 0 OR progress = 100 THEN 30 ELSE progress END WHERE client_id = ? AND company_id = ? AND description = 'Created during client onboarding' AND status IN ('Planning', 'On Hold', 'Completed')"
      )
      .bind(id, companyId)
      .run();
  }

  return c.json({ ok: true });
});

app.delete('/api/clients/:id', async (c) => {
  const companyId = c.get('authUser').company_id;
  const id = Number(c.req.param('id'));
  if (!Number.isInteger(id) || id <= 0) return c.json({ error: 'Invalid client ID' }, 400);
  const res = await c.env.DB.prepare('DELETE FROM clients WHERE id = ? AND company_id = ?').bind(id, companyId).run();
  if (res.meta.changes === 0) return c.json({ error: 'Client not found' }, 404);
  return c.json({ ok: true });
});

// Projects
app.post('/api/projects', async (c) => {
  const companyId = c.get('authUser').company_id;
  const body = await c.req.json();
  const parsed = projectSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid project data' }, 400);
  const d = parsed.data;
  const finalProgress = d.status === 'Completed' ? 100 : d.progress;
  const db = c.env.DB;
  const res = await db
    .prepare('INSERT INTO projects (company_id, client_id, name, description, status, progress, cost, start_date, deadline) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(companyId, d.client_id, d.name, d.description, d.status, finalProgress, d.cost, d.start_date, d.deadline)
    .run();
  await db.prepare("UPDATE clients SET updated_at = datetime('now') WHERE id = ? AND company_id = ?").bind(d.client_id, companyId).run();
  return c.json({ id: Number(res.meta.last_row_id) }, 201);
});

app.patch('/api/projects/:id', async (c) => {
  const companyId = c.get('authUser').company_id;
  const id = Number(c.req.param('id'));
  const body = await c.req.json();
  const parsed = projectSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid project data' }, 400);
  const d = parsed.data;
  const finalProgress = d.status === 'Completed' ? 100 : d.progress;
  const db = c.env.DB;
  const res = await db
    .prepare('UPDATE projects SET name = ?, description = ?, status = ?, progress = ?, cost = ?, start_date = ?, deadline = ? WHERE id = ? AND company_id = ?')
    .bind(d.name, d.description, d.status, finalProgress, d.cost, d.start_date, d.deadline, id, companyId)
    .run();
  if (res.meta.changes === 0) return c.json({ error: 'Project not found' }, 404);
  if (d.status === 'In Progress' || d.status === 'Review') {
    await db.prepare("UPDATE clients SET status = 'Active', updated_at = datetime('now') WHERE id = ? AND company_id = ? AND status IN ('Completed', 'On Hold')").bind(d.client_id, companyId).run();
  } else {
    await db.prepare("UPDATE clients SET updated_at = datetime('now') WHERE id = ? AND company_id = ?").bind(d.client_id, companyId).run();
  }
  return c.json({ ok: true });
});

app.delete('/api/projects/:id', async (c) => {
  const companyId = c.get('authUser').company_id;
  const id = Number(c.req.param('id'));
  const res = await c.env.DB.prepare('DELETE FROM projects WHERE id = ? AND company_id = ?').bind(id, companyId).run();
  if (res.meta.changes === 0) return c.json({ error: 'Project not found' }, 404);
  return c.json({ ok: true });
});

// Services
app.post('/api/services', async (c) => {
  const companyId = c.get('authUser').company_id;
  const body = await c.req.json();
  const parsed = serviceSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid service' }, 400);
  const d = parsed.data;
  const db = c.env.DB;
  const res = await db
    .prepare('INSERT INTO service_history (company_id, client_id, service_name, category, service_date, status, notes) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(companyId, d.client_id, d.service_name, d.category, d.service_date, d.status, d.notes)
    .run();
  await db.prepare("UPDATE clients SET updated_at = datetime('now') WHERE id = ? AND company_id = ?").bind(d.client_id, companyId).run();
  return c.json({ id: Number(res.meta.last_row_id) }, 201);
});

app.patch('/api/services/:id', async (c) => {
  const companyId = c.get('authUser').company_id;
  const id = Number(c.req.param('id'));
  const body = await c.req.json();
  const parsed = serviceSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid service' }, 400);
  const d = parsed.data;
  const res = await c.env.DB
    .prepare('UPDATE service_history SET service_name = ?, category = ?, service_date = ?, status = ?, notes = ? WHERE id = ? AND company_id = ?')
    .bind(d.service_name, d.category, d.service_date, d.status, d.notes, id, companyId)
    .run();
  if (res.meta.changes === 0) return c.json({ error: 'Service not found' }, 404);
  return c.json({ ok: true });
});

app.delete('/api/services/:id', async (c) => {
  const companyId = c.get('authUser').company_id;
  const id = Number(c.req.param('id'));
  const res = await c.env.DB.prepare('DELETE FROM service_history WHERE id = ? AND company_id = ?').bind(id, companyId).run();
  if (res.meta.changes === 0) return c.json({ error: 'Service not found' }, 404);
  return c.json({ ok: true });
});

// AMC
app.post('/api/amc', async (c) => {
  const companyId = c.get('authUser').company_id;
  const body = await c.req.json();
  const parsed = amcSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid AMC' }, 400);
  const d = parsed.data;
  const db = c.env.DB;
  const res = await db
    .prepare('INSERT INTO amc_contracts (company_id, client_id, plan_name, billing_cycle, status, start_date, expiry_date, annual_fee, covered_services, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(companyId, d.client_id, d.plan_name, d.billing_cycle, d.status, d.start_date, d.expiry_date, d.annual_fee, d.covered_services, d.notes)
    .run();
  await db.prepare("UPDATE clients SET updated_at = datetime('now') WHERE id = ? AND company_id = ?").bind(d.client_id, companyId).run();
  await processAutoRenewAmcs(db, companyId);
  return c.json({ id: Number(res.meta.last_row_id) }, 201);
});

app.patch('/api/amc/:id', async (c) => {
  const companyId = c.get('authUser').company_id;
  const id = Number(c.req.param('id'));
  const body = await c.req.json();
  const parsed = amcSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid AMC' }, 400);
  const d = parsed.data;
  const db = c.env.DB;
  const res = await db
    .prepare('UPDATE amc_contracts SET plan_name = ?, billing_cycle = ?, status = ?, start_date = ?, expiry_date = ?, annual_fee = ?, covered_services = ?, notes = ? WHERE id = ? AND company_id = ?')
    .bind(d.plan_name, d.billing_cycle, d.status, d.start_date, d.expiry_date, d.annual_fee, d.covered_services, d.notes, id, companyId)
    .run();
  if (res.meta.changes === 0) return c.json({ error: 'AMC not found' }, 404);
  await processAutoRenewAmcs(db, companyId);
  return c.json({ ok: true });
});

app.delete('/api/amc/:id', async (c) => {
  const companyId = c.get('authUser').company_id;
  const id = Number(c.req.param('id'));
  const res = await c.env.DB.prepare('DELETE FROM amc_contracts WHERE id = ? AND company_id = ?').bind(id, companyId).run();
  if (res.meta.changes === 0) return c.json({ error: 'AMC not found' }, 404);
  return c.json({ ok: true });
});

// Domains
app.post('/api/domains', async (c) => {
  const companyId = c.get('authUser').company_id;
  const body = await c.req.json();
  const parsed = domainSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid domain' }, 400);
  const d = parsed.data;
  const db = c.env.DB;
  const res = await db
    .prepare('INSERT INTO domains_hosting (company_id, client_id, type, domain_name, provider, plan_details, start_date, expiry_date, duration_years, renewal_cost, auto_renew, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(companyId, d.client_id, d.type, d.domain_name, d.provider, d.plan_details, d.start_date, d.expiry_date, d.duration_years, d.renewal_cost, d.auto_renew, d.notes)
    .run();
  await db.prepare("UPDATE clients SET updated_at = datetime('now') WHERE id = ? AND company_id = ?").bind(d.client_id, companyId).run();
  return c.json({ id: Number(res.meta.last_row_id) }, 201);
});

app.patch('/api/domains/:id', async (c) => {
  const companyId = c.get('authUser').company_id;
  const id = Number(c.req.param('id'));
  const body = await c.req.json();
  const parsed = domainSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid domain' }, 400);
  const d = parsed.data;
  const res = await c.env.DB
    .prepare('UPDATE domains_hosting SET type = ?, domain_name = ?, provider = ?, plan_details = ?, start_date = ?, expiry_date = ?, duration_years = ?, renewal_cost = ?, auto_renew = ?, notes = ? WHERE id = ? AND company_id = ?')
    .bind(d.type, d.domain_name, d.provider, d.plan_details, d.start_date, d.expiry_date, d.duration_years, d.renewal_cost, d.auto_renew, d.notes, id, companyId)
    .run();
  if (res.meta.changes === 0) return c.json({ error: 'Record not found' }, 404);
  return c.json({ ok: true });
});

app.delete('/api/domains/:id', async (c) => {
  const companyId = c.get('authUser').company_id;
  const id = Number(c.req.param('id'));
  const res = await c.env.DB.prepare('DELETE FROM domains_hosting WHERE id = ? AND company_id = ?').bind(id, companyId).run();
  if (res.meta.changes === 0) return c.json({ error: 'Record not found' }, 404);
  return c.json({ ok: true });
});

// Payments
async function syncClientTotalCost(db: D1Database, companyId: number, clientId: number, newTotalCost: number, today: string) {
  const row = await db
    .prepare('SELECT COALESCE(SUM(cost), 0) AS total FROM projects WHERE client_id = ? AND company_id = ?')
    .bind(clientId, companyId)
    .first<{ total: number }>();
  const currentTotal = Number(row?.total ?? 0);
  if (Math.abs(newTotalCost - currentTotal) < 0.01) return;

  const firstProj = await db
    .prepare('SELECT id, cost FROM projects WHERE client_id = ? AND company_id = ? ORDER BY id ASC LIMIT 1')
    .bind(clientId, companyId)
    .first<{ id: number; cost: number }>();
  if (!firstProj) {
    if (newTotalCost > 0) {
      await db
        .prepare("INSERT INTO projects (company_id, client_id, name, description, status, progress, cost, start_date, deadline) VALUES (?, ?, 'Project / Service', 'Created from payment entry', 'In Progress', 30, ?, ?, '')")
        .bind(companyId, clientId, newTotalCost, today)
        .run();
    }
  } else {
    const updatedCost = Math.max(0, Number(firstProj.cost) + (newTotalCost - currentTotal));
    await db.prepare('UPDATE projects SET cost = ? WHERE id = ? AND company_id = ?').bind(updatedCost, firstProj.id, companyId).run();
  }
}

app.get('/api/payments', async (c) => {
  const companyId = c.get('authUser').company_id;
  const db = c.env.DB;
  const [clients, payments, pending, dueAmcs, expenses] = await Promise.all([
    listClientsWithStats(db, companyId),
    listAllPayments(db, companyId),
    listPendingPayments(db, companyId),
    listDueAmcContracts(db, companyId),
    listAllExpenses(db, companyId),
  ]);
  const totalReceived = payments.filter((p) => p.status === 'Received').reduce((sum, p) => sum + p.amount, 0);
  const totalExpenses = expenses.reduce((sum, e) => sum + e.amount, 0);
  const netProfit = totalReceived - totalExpenses;
  return c.json({ clients, payments, pending, dueAmcs, totalExpenses, netProfit });
});

app.post('/api/payments', async (c) => {
  const companyId = c.get('authUser').company_id;
  const body = await c.req.json();
  const parsed = paymentSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid payment' }, 400);
  const d = parsed.data;
  const today = todayIso();
  const db = c.env.DB;

  if (typeof d.total_cost === 'number') {
    await syncClientTotalCost(db, companyId, d.client_id, d.total_cost, today);
  }
  if (d.amount <= 0 && typeof d.total_cost !== 'number') {
    return c.json({ error: 'Amount must be greater than 0' }, 400);
  }

  let insertedId = 0;
  if (d.amount > 0) {
    const isPending = d.status === 'Pending';
    const paymentDate = isPending ? '' : d.payment_date || today;
    const dueDate = isPending ? d.due_date || today : d.due_date || '';
    const isStandaloneDue = isPending && !d.project_id ? 1 : 0;
    const res = await db
      .prepare('INSERT INTO payments (company_id, client_id, project_id, amount, payment_date, due_date, status, is_standalone_due, method, reference, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(companyId, d.client_id, d.project_id, d.amount, paymentDate, dueDate, d.status, isStandaloneDue, d.method, d.reference, d.notes)
      .run();
    insertedId = Number(res.meta.last_row_id);
  }

  await db.prepare("UPDATE clients SET updated_at = datetime('now') WHERE id = ? AND company_id = ?").bind(d.client_id, companyId).run();
  return c.json({ id: insertedId }, 201);
});

app.patch('/api/payments/:id', async (c) => {
  const companyId = c.get('authUser').company_id;
  const id = Number(c.req.param('id'));
  const body = await c.req.json();
  const db = c.env.DB;

  if (body.mark_paid === true) {
    const paymentDate = typeof body.payment_date === 'string' && body.payment_date ? body.payment_date : todayIso();
    const method = typeof body.method === 'string' && body.method ? body.method : 'UPI';
    const reference = typeof body.reference === 'string' ? body.reference : '';
    const res = await db
      .prepare("UPDATE payments SET status = 'Received', payment_date = ?, method = ?, reference = CASE WHEN ? != '' THEN ? ELSE reference END WHERE id = ? AND company_id = ?")
      .bind(paymentDate, method, reference, reference, id, companyId)
      .run();
    if (res.meta.changes === 0) return c.json({ error: 'Payment not found' }, 404);
    return c.json({ ok: true });
  }

  const parsed = paymentSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid payment' }, 400);
  const d = parsed.data;
  if (d.amount <= 0) return c.json({ error: 'Amount must be greater than 0' }, 400);

  const today = todayIso();
  if (typeof d.total_cost === 'number') {
    await syncClientTotalCost(db, companyId, d.client_id, d.total_cost, today);
  }

  const res = await db
    .prepare('UPDATE payments SET project_id = ?, amount = ?, payment_date = ?, due_date = ?, status = ?, method = ?, reference = ?, notes = ? WHERE id = ? AND company_id = ?')
    .bind(d.project_id, d.amount, d.payment_date || today, d.due_date, d.status, d.method, d.reference, d.notes, id, companyId)
    .run();
  if (res.meta.changes === 0) return c.json({ error: 'Payment not found' }, 404);
  await db.prepare("UPDATE clients SET updated_at = datetime('now') WHERE id = ? AND company_id = ?").bind(d.client_id, companyId).run();
  return c.json({ ok: true });
});

app.delete('/api/payments/:id', async (c) => {
  const companyId = c.get('authUser').company_id;
  const id = Number(c.req.param('id'));
  const res = await c.env.DB.prepare('DELETE FROM payments WHERE id = ? AND company_id = ?').bind(id, companyId).run();
  if (res.meta.changes === 0) return c.json({ error: 'Payment not found' }, 404);
  return c.json({ ok: true });
});

// Expenses
app.get('/api/expenses', async (c) => {
  const companyId = c.get('authUser').company_id;
  const db = c.env.DB;
  const [expenses, clients, payments] = await Promise.all([
    listAllExpenses(db, companyId),
    listClientsWithStats(db, companyId),
    listAllPayments(db, companyId),
  ]);
  const totalExpenses = expenses.reduce((sum, e) => sum + e.amount, 0);
  const totalReceived = payments.filter((p) => p.status === 'Received').reduce((sum, p) => sum + p.amount, 0);
  const netProfit = totalReceived - totalExpenses;
  return c.json({ expenses, clients, summary: { totalExpenses, totalReceived, netProfit } });
});

app.post('/api/expenses', async (c) => {
  const companyId = c.get('authUser').company_id;
  const body = await c.req.json();
  const parsed = expenseSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid expense' }, 400);
  const d = parsed.data;
  const expDate = d.expense_date || todayIso();
  const db = c.env.DB;
  const res = await db
    .prepare('INSERT INTO expenses (company_id, client_id, project_id, category, title, amount, expense_date, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(companyId, d.client_id, d.project_id, d.category, d.title, d.amount, expDate, d.notes)
    .run();
  if (d.client_id) {
    await db.prepare("UPDATE clients SET updated_at = datetime('now') WHERE id = ? AND company_id = ?").bind(d.client_id, companyId).run();
  }
  return c.json({ id: Number(res.meta.last_row_id) }, 201);
});

app.patch('/api/expenses/:id', async (c) => {
  const companyId = c.get('authUser').company_id;
  const id = Number(c.req.param('id'));
  const body = await c.req.json();
  const parsed = expenseSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid expense' }, 400);
  const d = parsed.data;
  const expDate = d.expense_date || todayIso();
  const db = c.env.DB;
  const res = await db
    .prepare('UPDATE expenses SET client_id = ?, project_id = ?, category = ?, title = ?, amount = ?, expense_date = ?, notes = ? WHERE id = ? AND company_id = ?')
    .bind(d.client_id, d.project_id, d.category, d.title, d.amount, expDate, d.notes, id, companyId)
    .run();
  if (res.meta.changes === 0) return c.json({ error: 'Expense not found' }, 404);
  if (d.client_id) {
    await db.prepare("UPDATE clients SET updated_at = datetime('now') WHERE id = ? AND company_id = ?").bind(d.client_id, companyId).run();
  }
  return c.json({ ok: true });
});

app.delete('/api/expenses/:id', async (c) => {
  const companyId = c.get('authUser').company_id;
  const id = Number(c.req.param('id'));
  const res = await c.env.DB.prepare('DELETE FROM expenses WHERE id = ? AND company_id = ?').bind(id, companyId).run();
  if (res.meta.changes === 0) return c.json({ error: 'Expense not found' }, 404);
  return c.json({ ok: true });
});

// Reminders
app.get('/api/reminders', async (c) => {
  const companyId = c.get('authUser').company_id;
  const includeDone = c.req.query('all') === '1';
  return c.json({ reminders: await listReminders(c.env.DB, companyId, includeDone) });
});

app.post('/api/reminders', async (c) => {
  const companyId = c.get('authUser').company_id;
  const body = await c.req.json();
  const parsed = reminderSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid reminder' }, 400);
  const d = parsed.data;
  const res = await c.env.DB
    .prepare('INSERT INTO reminders (company_id, client_id, title, due_date, priority, is_done, notes) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(companyId, d.client_id, d.title, d.due_date, d.priority, d.is_done, d.notes)
    .run();
  return c.json({ id: Number(res.meta.last_row_id) }, 201);
});

app.patch('/api/reminders/:id', async (c) => {
  const companyId = c.get('authUser').company_id;
  const id = Number(c.req.param('id'));
  const body = await c.req.json();
  const db = c.env.DB;
  if (typeof body.is_done === 'number' && Object.keys(body).length === 1) {
    const res = await db.prepare('UPDATE reminders SET is_done = ? WHERE id = ? AND company_id = ?').bind(body.is_done ? 1 : 0, id, companyId).run();
    if (res.meta.changes === 0) return c.json({ error: 'Reminder not found' }, 404);
    return c.json({ ok: true });
  }
  const parsed = reminderSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid reminder' }, 400);
  const d = parsed.data;
  const res = await db
    .prepare('UPDATE reminders SET client_id = ?, title = ?, due_date = ?, priority = ?, is_done = ?, notes = ? WHERE id = ? AND company_id = ?')
    .bind(d.client_id, d.title, d.due_date, d.priority, d.is_done, d.notes, id, companyId)
    .run();
  if (res.meta.changes === 0) return c.json({ error: 'Reminder not found' }, 404);
  return c.json({ ok: true });
});

app.delete('/api/reminders/:id', async (c) => {
  const companyId = c.get('authUser').company_id;
  const id = Number(c.req.param('id'));
  const res = await c.env.DB.prepare('DELETE FROM reminders WHERE id = ? AND company_id = ?').bind(id, companyId).run();
  if (res.meta.changes === 0) return c.json({ error: 'Reminder not found' }, 404);
  return c.json({ ok: true });
});

// Export all company data for Excel / PDF reports
app.get('/api/export', async (c) => {
  const companyId = c.get('authUser').company_id;
  const db = c.env.DB;
  const [clients, projects, amcs, domains, payments, expenses, services, reminders] = await Promise.all([
    listClientsWithStats(db, companyId),
    db
      .prepare(
        `SELECT p.id, p.client_id, c.company AS client_company, c.name AS client_name,
                p.name, p.description, p.status, p.progress, p.cost, p.start_date, p.deadline
         FROM projects p JOIN clients c ON c.id = p.client_id
         WHERE p.company_id = ? ORDER BY p.id DESC`
      )
      .bind(companyId)
      .all(),
    db
      .prepare(
        `SELECT a.id, a.client_id, c.company AS client_company, c.name AS client_name,
                a.plan_name, a.billing_cycle, a.status, a.start_date, a.expiry_date,
                a.annual_fee, a.covered_services, a.notes
         FROM amc_contracts a JOIN clients c ON c.id = a.client_id
         WHERE a.company_id = ? ORDER BY a.id DESC`
      )
      .bind(companyId)
      .all(),
    db
      .prepare(
        `SELECT d.id, d.client_id, c.company AS client_company, c.name AS client_name,
                d.type, d.domain_name, d.provider, d.plan_details, d.start_date,
                d.expiry_date, d.duration_years, d.renewal_cost, d.auto_renew, d.notes
         FROM domains_hosting d JOIN clients c ON c.id = d.client_id
         WHERE d.company_id = ? ORDER BY d.id DESC`
      )
      .bind(companyId)
      .all(),
    listAllPayments(db, companyId),
    listAllExpenses(db, companyId),
    db
      .prepare(
        `SELECT s.id, s.client_id, c.company AS client_company, c.name AS client_name,
                s.service_name, s.category, s.service_date, s.status, s.notes
         FROM service_history s JOIN clients c ON c.id = s.client_id
         WHERE s.company_id = ? ORDER BY s.id DESC`
      )
      .bind(companyId)
      .all(),
    listReminders(db, companyId, true),
  ]);

  return c.json({
    exported_at: new Date().toISOString(),
    company_name: c.get('authUser').company_name,
    clients,
    projects: projects.results,
    amcs: amcs.results,
    domains: domains.results,
    payments,
    expenses,
    services: services.results,
    reminders,
  });
});

// Import structured rows (from Excel / CSV / PDF) into company database
app.post('/api/import', async (c) => {
  const companyId = c.get('authUser').company_id;
  const db = c.env.DB;
  const body = (await c.req.json()) as {
    type?: string;
    rows?: Record<string, unknown>[];
  };

  const type = String(body?.type || '').toLowerCase();
  const rows = Array.isArray(body?.rows) ? body.rows : [];
  if (rows.length === 0) {
    return c.json({ error: 'No rows provided to import.' }, 400);
  }
  if (rows.length > 2000) {
    return c.json({ error: 'Maximum 2000 rows can be imported at once.' }, 400);
  }

  const pick = (r: Record<string, unknown>, ...keys: string[]): string => {
    for (const k of keys) {
      for (const [rk, rv] of Object.entries(r)) {
        if (rk.trim().toLowerCase().replace(/[^a-z0-9]/g, '') === k.toLowerCase().replace(/[^a-z0-9]/g, '')) {
          if (rv !== undefined && rv !== null && String(rv).trim() !== '') {
            return String(rv).trim();
          }
        }
      }
    }
    return '';
  };

  const pickNum = (r: Record<string, unknown>, ...keys: string[]): number => {
    const raw = pick(r, ...keys).replace(/[^0-9.-]/g, '');
    const n = Number(raw);
    return Number.isFinite(n) ? n : 0;
  };

  // Preload clients map for fast lookup
  const existingClients = await db
    .prepare('SELECT id, company, name FROM clients WHERE company_id = ?')
    .bind(companyId)
    .all<{ id: number; company: string; name: string }>();

  const byId = new Set(existingClients.results.map((x) => x.id));
  const byKey = new Map<string, number>();
  for (const cl of existingClients.results) {
    if (cl.company) byKey.set(cl.company.trim().toLowerCase(), cl.id);
    if (cl.name) byKey.set(cl.name.trim().toLowerCase(), cl.id);
  }

  const resolveClientId = (r: Record<string, unknown>): number | null => {
    const idRaw = pickNum(r, 'client_id', 'clientid');
    if (idRaw > 0 && byId.has(idRaw)) return idRaw;
    const comp = pick(r, 'client_company', 'clientcompany', 'company', 'client').toLowerCase();
    if (comp && byKey.has(comp)) return byKey.get(comp)!;
    const cname = pick(r, 'client_name', 'clientname', 'name').toLowerCase();
    if (cname && byKey.has(cname)) return byKey.get(cname)!;
    return null;
  };

  let inserted = 0;
  let skipped = 0;
  const errors: string[] = [];

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i] || {};
    const rowNum = i + 2;
    try {
      if (type === 'clients') {
        const company = pick(r, 'company', 'company_name', 'client_company', 'client');
        const name = pick(r, 'name', 'contact_name', 'contact', 'client_name') || company;
        if (!company && !name) {
          skipped++;
          errors.push(`Row ${rowNum}: Missing Company / Name`);
          continue;
        }
        const finalCompany = company || name;
        const email = pick(r, 'email', 'mail');
        const phone = pick(r, 'phone', 'mobile', 'contact_no', 'number');
        const whatsapp = pick(r, 'whatsapp', 'wa') || phone;
        const address = pick(r, 'address', 'city', 'location');
        const statusRaw = pick(r, 'status');
        const status = ['Active', 'Onboarding', 'On Hold', 'Completed', 'Inactive'].includes(statusRaw)
          ? statusRaw
          : 'Active';
        const services = pick(r, 'services_summary', 'services', 'service');
        const notes = pick(r, 'notes', 'remarks', 'note');

        const res = await db
          .prepare(
            `INSERT INTO clients (company_id, name, company, email, phone, whatsapp, address, status, services_summary, notes)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(companyId, name, finalCompany, email, phone, whatsapp, address, status, services, notes)
          .run();
        const newId = Number(res.meta.last_row_id);
        byId.add(newId);
        byKey.set(finalCompany.toLowerCase(), newId);
        byKey.set(name.toLowerCase(), newId);
        inserted++;
      } else if (type === 'projects') {
        const clientId = resolveClientId(r);
        const name = pick(r, 'name', 'project_name', 'project', 'title');
        if (!clientId || !name) {
          skipped++;
          errors.push(`Row ${rowNum}: ${!clientId ? 'Client not found' : 'Missing Project Name'}`);
          continue;
        }
        const desc = pick(r, 'description', 'details', 'desc');
        const statusRaw = pick(r, 'status');
        const status = ['Planned', 'In Progress', 'On Hold', 'Completed'].includes(statusRaw)
          ? statusRaw
          : 'In Progress';
        const progress = Math.min(100, Math.max(0, Math.round(pickNum(r, 'progress'))));
        const cost = Math.max(0, pickNum(r, 'cost', 'amount', 'price', 'fee', 'budget'));
        const startDate = pick(r, 'start_date', 'startdate');
        const deadline = pick(r, 'deadline', 'due_date', 'end_date');

        await db
          .prepare(
            `INSERT INTO projects (company_id, client_id, name, description, status, progress, cost, start_date, deadline)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(companyId, clientId, name, desc, status, progress, cost, startDate, deadline)
          .run();
        inserted++;
      } else if (type === 'amcs') {
        const clientId = resolveClientId(r);
        const plan = pick(r, 'plan_name', 'plan', 'amc_plan', 'name');
        if (!clientId || !plan) {
          skipped++;
          errors.push(`Row ${rowNum}: ${!clientId ? 'Client not found' : 'Missing Plan Name'}`);
          continue;
        }
        const cycleRaw = pick(r, 'billing_cycle', 'cycle');
        const cycle = ['Monthly', 'Quarterly', 'Yearly'].includes(cycleRaw) ? cycleRaw : 'Yearly';
        const statusRaw = pick(r, 'status');
        const status = ['Active', 'Expiring Soon', 'Expired', 'Renewed', 'Cancelled'].includes(statusRaw)
          ? statusRaw
          : 'Active';
        const startDate = pick(r, 'start_date', 'startdate');
        const expiryDate = pick(r, 'expiry_date', 'expiry', 'due_date', 'next_cycle');
        const fee = Math.max(0, pickNum(r, 'annual_fee', 'fee', 'amount', 'price'));
        const covered = pick(r, 'covered_services', 'services', 'covered');
        const notes = pick(r, 'notes', 'remarks');

        await db
          .prepare(
            `INSERT INTO amc_contracts (company_id, client_id, plan_name, billing_cycle, status, start_date, expiry_date, annual_fee, covered_services, notes)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(companyId, clientId, plan, cycle, status, startDate, expiryDate, fee, covered, notes)
          .run();
        inserted++;
      } else if (type === 'domains') {
        const clientId = resolveClientId(r);
        const domainName = pick(r, 'domain_name', 'domain', 'name', 'asset');
        const expiryDate = pick(r, 'expiry_date', 'expiry', 'renewal_date') || todayIso();
        if (!clientId || !domainName) {
          skipped++;
          errors.push(`Row ${rowNum}: ${!clientId ? 'Client not found' : 'Missing Domain Name'}`);
          continue;
        }
        const dtypeRaw = pick(r, 'type', 'asset_type');
        const dtype = ['Domain', 'Hosting', 'SSL', 'Email'].includes(dtypeRaw) ? dtypeRaw : 'Domain';
        const provider = pick(r, 'provider', 'registrar');
        const planDetails = pick(r, 'plan_details', 'plan', 'details');
        const startDate = pick(r, 'start_date', 'startdate');
        const durationYears = Math.max(1, Math.round(pickNum(r, 'duration_years', 'years', 'duration')) || 1);
        const renewalCost = Math.max(0, pickNum(r, 'renewal_cost', 'cost', 'amount', 'price'));
        const autoRenewRaw = pick(r, 'auto_renew', 'autorenew').toLowerCase();
        const autoRenew = autoRenewRaw === '1' || autoRenewRaw === 'true' || autoRenewRaw === 'yes' ? 1 : 0;
        const notes = pick(r, 'notes', 'remarks');

        await db
          .prepare(
            `INSERT INTO domains_hosting (company_id, client_id, type, domain_name, provider, plan_details, start_date, expiry_date, duration_years, renewal_cost, auto_renew, notes)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(companyId, clientId, dtype, domainName, provider, planDetails, startDate, expiryDate, durationYears, renewalCost, autoRenew, notes)
          .run();
        inserted++;
      } else if (type === 'payments') {
        const clientId = resolveClientId(r);
        const amount = pickNum(r, 'amount', 'paid', 'fee', 'total');
        if (!clientId || amount <= 0) {
          skipped++;
          errors.push(`Row ${rowNum}: ${!clientId ? 'Client not found' : 'Invalid Amount'}`);
          continue;
        }
        const statusRaw = pick(r, 'status');
        const status = statusRaw === 'Pending' ? 'Pending' : 'Received';
        const paymentDate = pick(r, 'payment_date', 'date') || (status === 'Received' ? todayIso() : '');
        const dueDate = pick(r, 'due_date', 'duedate');
        const methodRaw = pick(r, 'method', 'payment_method', 'mode');
        const method = ['UPI', 'Bank Transfer', 'Cash', 'Card', 'Cheque', 'Other'].includes(methodRaw)
          ? methodRaw
          : 'Bank Transfer';
        const reference = pick(r, 'reference', 'ref', 'utr', 'txn');
        const notes = pick(r, 'notes', 'remarks');

        await db
          .prepare(
            `INSERT INTO payments (company_id, client_id, amount, payment_date, due_date, status, is_standalone_due, method, reference, notes)
             VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`
          )
          .bind(companyId, clientId, amount, paymentDate, dueDate, status, method, reference, notes)
          .run();
        inserted++;
      } else if (type === 'expenses') {
        const title = pick(r, 'title', 'expense', 'description', 'name');
        const amount = pickNum(r, 'amount', 'cost', 'price');
        if (!title || amount <= 0) {
          skipped++;
          errors.push(`Row ${rowNum}: ${!title ? 'Missing Title' : 'Invalid Amount'}`);
          continue;
        }
        const clientId = resolveClientId(r);
        const category = pick(r, 'category', 'type') || 'Other';
        const expenseDate = pick(r, 'expense_date', 'date') || todayIso();
        const notes = pick(r, 'notes', 'remarks');

        await db
          .prepare(
            `INSERT INTO expenses (company_id, client_id, category, title, amount, expense_date, notes)
             VALUES (?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(companyId, clientId, category, title, amount, expenseDate, notes)
          .run();
        inserted++;
      } else if (type === 'services') {
        const clientId = resolveClientId(r);
        const serviceName = pick(r, 'service_name', 'service', 'name');
        if (!clientId || !serviceName) {
          skipped++;
          errors.push(`Row ${rowNum}: ${!clientId ? 'Client not found' : 'Missing Service Name'}`);
          continue;
        }
        const category = pick(r, 'category') || 'Development';
        const serviceDate = pick(r, 'service_date', 'date') || todayIso();
        const status = pick(r, 'status') || 'Completed';
        const notes = pick(r, 'notes', 'remarks');

        await db
          .prepare(
            `INSERT INTO service_history (company_id, client_id, service_name, category, service_date, status, notes)
             VALUES (?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(companyId, clientId, serviceName, category, serviceDate, status, notes)
          .run();
        inserted++;
      } else if (type === 'reminders') {
        const title = pick(r, 'title', 'reminder', 'task', 'name');
        if (!title) {
          skipped++;
          errors.push(`Row ${rowNum}: Missing Title`);
          continue;
        }
        const clientId = resolveClientId(r);
        const dueDate = pick(r, 'due_date', 'date') || todayIso();
        const priorityRaw = pick(r, 'priority');
        const priority = ['Low', 'Normal', 'High'].includes(priorityRaw) ? priorityRaw : 'Normal';
        const doneRaw = pick(r, 'is_done', 'done', 'status').toLowerCase();
        const isDone = doneRaw === '1' || doneRaw === 'true' || doneRaw === 'yes' || doneRaw === 'done' ? 1 : 0;
        const notes = pick(r, 'notes', 'remarks');

        await db
          .prepare(
            `INSERT INTO reminders (company_id, client_id, title, due_date, priority, is_done, notes)
             VALUES (?, ?, ?, ?, ?, ?, ?)`
          )
          .bind(companyId, clientId, title, dueDate, priority, isDone, notes)
          .run();
        inserted++;
      } else {
        return c.json({ error: `Unsupported import type: ${type}` }, 400);
      }
    } catch (err) {
      skipped++;
      errors.push(`Row ${rowNum}: ${err instanceof Error ? err.message : 'Insert failed'}`);
    }
  }

  return c.json({ inserted, skipped, errors: errors.slice(0, 20) });
});

// SPA fallback to Cloudflare Static Assets
app.all('*', async (c) => {
  return c.env.ASSETS.fetch(c.req.raw);
});

export default {
  fetch: app.fetch,
  async scheduled(_event: ScheduledEvent, env: Bindings): Promise<void> {
    if (!env.ALERT_WEBHOOK_URL) return;
    const { results: companies } = await env.DB.prepare('SELECT id FROM companies').all<{ id: number }>();
    for (const comp of companies) {
      const renewals = await listAllRenewals(env.DB, comp.id);
      const dueSoon = renewals.filter((r) => r.days_remaining <= 7);
      if (dueSoon.length === 0) continue;
      await fetch(env.ALERT_WEBHOOK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: '917383149649',
          company_id: comp.id,
          alerts: dueSoon.map((r) => ({
            client: r.client_company,
            item: r.title,
            kind: r.kind,
            due_date: r.due_date,
            days_remaining: r.days_remaining,
          })),
        }),
      });
    }
  },
};
