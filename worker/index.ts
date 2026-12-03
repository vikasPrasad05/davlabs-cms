import { Hono } from 'hono';
import { todayIso } from '../src/lib/format';
import {
  amcSchema,
  clientSchema,
  domainSchema,
  paymentSchema,
  projectSchema,
  reminderSchema,
  serviceSchema,
} from '../src/lib/validation';
import {
  ensureSeeded,
  getClientProfile,
  getDashboardSummary,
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
};

const app = new Hono<{ Bindings: Bindings }>();

app.use('/api/*', async (c, next) => {
  if (c.env.SKIP_SEED === '1') {
    (c.env.DB as unknown as { __skipSeed?: boolean }).__skipSeed = true;
  }
  await next();
  c.header('Cache-Control', 'no-store, no-cache, must-revalidate');
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('X-Frame-Options', 'SAMEORIGIN');
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
});

app.get('/api/dashboard', async (c) => {
  const [summary, clients] = await Promise.all([
    getDashboardSummary(c.env.DB),
    listClientsWithStats(c.env.DB),
  ]);
  return c.json({ summary, clients });
});

app.get('/api/renewals', async (c) => {
  const items = await listAllRenewals(c.env.DB);
  return c.json({ items });
});

// Clients
app.get('/api/clients', async (c) => {
  const q = c.req.query('q');
  const status = c.req.query('status');
  const amc = c.req.query('amc');
  const duesOnly = c.req.query('dues') === '1';
  const clients = await listClientsWithStats(c.env.DB, { q, status, amc, duesOnly });
  return c.json({ clients });
});

app.post('/api/clients', async (c) => {
  const body = await c.req.json();
  const parsed = clientSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid client data' }, 400);

  const d = parsed.data;
  const db = c.env.DB;
  if (c.env.SKIP_SEED !== '1') await ensureSeeded(db);
  const res = await db
    .prepare(
      'INSERT INTO clients (name, company, email, phone, whatsapp, address, status, services_summary, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    )
    .bind(d.name, d.company, d.email, d.phone, d.whatsapp, d.address, d.status, d.services_summary, d.notes)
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
        "INSERT INTO projects (client_id, name, description, status, progress, cost, start_date, deadline) VALUES (?, ?, 'Created during client onboarding', ?, ?, ?, ?, '')"
      )
      .bind(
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
        "INSERT INTO payments (client_id, project_id, amount, payment_date, due_date, status, is_standalone_due, method, reference, notes) VALUES (?, ?, ?, ?, '', 'Received', 0, ?, '', 'Initial payment on onboarding')"
      )
      .bind(clientId, projectId, d.initial_paid_amount, today, d.initial_payment_method)
      .run();
  }

  return c.json({ id: clientId }, 201);
});

app.get('/api/clients/:id', async (c) => {
  const id = Number(c.req.param('id'));
  if (!Number.isInteger(id) || id <= 0) return c.json({ error: 'Invalid client ID' }, 400);
  const profile = await getClientProfile(c.env.DB, id);
  if (!profile) return c.json({ error: 'Client not found' }, 404);
  return c.json(profile);
});

app.patch('/api/clients/:id', async (c) => {
  const id = Number(c.req.param('id'));
  if (!Number.isInteger(id) || id <= 0) return c.json({ error: 'Invalid client ID' }, 400);

  const body = await c.req.json();
  const parsed = clientSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid client data' }, 400);

  const d = parsed.data;
  const db = c.env.DB;
  const res = await db
    .prepare(
      "UPDATE clients SET name = ?, company = ?, email = ?, phone = ?, whatsapp = ?, address = ?, status = ?, services_summary = ?, notes = ?, updated_at = datetime('now') WHERE id = ?"
    )
    .bind(d.name, d.company, d.email, d.phone, d.whatsapp, d.address, d.status, d.services_summary, d.notes, id)
    .run();

  if (res.meta.changes === 0) return c.json({ error: 'Client not found' }, 404);

  if (d.services_summary) {
    const firstService = d.services_summary.split(',')[0].trim();
    if (firstService) {
      await db
        .prepare("UPDATE projects SET name = ? WHERE client_id = ? AND description = 'Created during client onboarding'")
        .bind(firstService, id)
        .run();
    }
  }

  if (d.status === 'Completed') {
    await db.prepare("UPDATE projects SET status = 'Completed', progress = 100 WHERE client_id = ?").bind(id).run();
  } else if (d.status === 'On Hold') {
    await db.prepare("UPDATE projects SET status = 'On Hold' WHERE client_id = ? AND status != 'Completed'").bind(id).run();
  } else if (d.status === 'Onboarding') {
    await db.prepare("UPDATE projects SET status = 'Planning' WHERE client_id = ? AND description = 'Created during client onboarding'").bind(id).run();
  } else if (d.status === 'Active') {
    await db
      .prepare(
        "UPDATE projects SET status = 'In Progress', progress = CASE WHEN progress = 0 OR progress = 100 THEN 30 ELSE progress END WHERE client_id = ? AND description = 'Created during client onboarding' AND status IN ('Planning', 'On Hold', 'Completed')"
      )
      .bind(id)
      .run();
  }

  return c.json({ ok: true });
});

app.delete('/api/clients/:id', async (c) => {
  const id = Number(c.req.param('id'));
  if (!Number.isInteger(id) || id <= 0) return c.json({ error: 'Invalid client ID' }, 400);
  const res = await c.env.DB.prepare('DELETE FROM clients WHERE id = ?').bind(id).run();
  if (res.meta.changes === 0) return c.json({ error: 'Client not found' }, 404);
  return c.json({ ok: true });
});

// Projects
app.post('/api/projects', async (c) => {
  const body = await c.req.json();
  const parsed = projectSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid project data' }, 400);
  const d = parsed.data;
  const finalProgress = d.status === 'Completed' ? 100 : d.progress;
  const db = c.env.DB;
  const res = await db
    .prepare('INSERT INTO projects (client_id, name, description, status, progress, cost, start_date, deadline) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(d.client_id, d.name, d.description, d.status, finalProgress, d.cost, d.start_date, d.deadline)
    .run();
  await db.prepare("UPDATE clients SET updated_at = datetime('now') WHERE id = ?").bind(d.client_id).run();
  return c.json({ id: Number(res.meta.last_row_id) }, 201);
});

app.patch('/api/projects/:id', async (c) => {
  const id = Number(c.req.param('id'));
  const body = await c.req.json();
  const parsed = projectSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid project data' }, 400);
  const d = parsed.data;
  const finalProgress = d.status === 'Completed' ? 100 : d.progress;
  const db = c.env.DB;
  const res = await db
    .prepare('UPDATE projects SET name = ?, description = ?, status = ?, progress = ?, cost = ?, start_date = ?, deadline = ? WHERE id = ?')
    .bind(d.name, d.description, d.status, finalProgress, d.cost, d.start_date, d.deadline, id)
    .run();
  if (res.meta.changes === 0) return c.json({ error: 'Project not found' }, 404);
  if (d.status === 'In Progress' || d.status === 'Review') {
    await db.prepare("UPDATE clients SET status = 'Active', updated_at = datetime('now') WHERE id = ? AND status IN ('Completed', 'On Hold')").bind(d.client_id).run();
  } else {
    await db.prepare("UPDATE clients SET updated_at = datetime('now') WHERE id = ?").bind(d.client_id).run();
  }
  return c.json({ ok: true });
});

app.delete('/api/projects/:id', async (c) => {
  const id = Number(c.req.param('id'));
  const res = await c.env.DB.prepare('DELETE FROM projects WHERE id = ?').bind(id).run();
  if (res.meta.changes === 0) return c.json({ error: 'Project not found' }, 404);
  return c.json({ ok: true });
});

// Services
app.post('/api/services', async (c) => {
  const body = await c.req.json();
  const parsed = serviceSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid service' }, 400);
  const d = parsed.data;
  const db = c.env.DB;
  const res = await db
    .prepare('INSERT INTO service_history (client_id, service_name, category, service_date, status, notes) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(d.client_id, d.service_name, d.category, d.service_date, d.status, d.notes)
    .run();
  await db.prepare("UPDATE clients SET updated_at = datetime('now') WHERE id = ?").bind(d.client_id).run();
  return c.json({ id: Number(res.meta.last_row_id) }, 201);
});

app.patch('/api/services/:id', async (c) => {
  const id = Number(c.req.param('id'));
  const body = await c.req.json();
  const parsed = serviceSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid service' }, 400);
  const d = parsed.data;
  const res = await c.env.DB
    .prepare('UPDATE service_history SET service_name = ?, category = ?, service_date = ?, status = ?, notes = ? WHERE id = ?')
    .bind(d.service_name, d.category, d.service_date, d.status, d.notes, id)
    .run();
  if (res.meta.changes === 0) return c.json({ error: 'Service not found' }, 404);
  return c.json({ ok: true });
});

app.delete('/api/services/:id', async (c) => {
  const id = Number(c.req.param('id'));
  const res = await c.env.DB.prepare('DELETE FROM service_history WHERE id = ?').bind(id).run();
  if (res.meta.changes === 0) return c.json({ error: 'Service not found' }, 404);
  return c.json({ ok: true });
});

// AMC
app.post('/api/amc', async (c) => {
  const body = await c.req.json();
  const parsed = amcSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid AMC' }, 400);
  const d = parsed.data;
  const db = c.env.DB;
  const res = await db
    .prepare('INSERT INTO amc_contracts (client_id, plan_name, status, start_date, expiry_date, annual_fee, covered_services, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(d.client_id, d.plan_name, d.status, d.start_date, d.expiry_date, d.annual_fee, d.covered_services, d.notes)
    .run();
  await db.prepare("UPDATE clients SET updated_at = datetime('now') WHERE id = ?").bind(d.client_id).run();
  await processAutoRenewAmcs(db);
  return c.json({ id: Number(res.meta.last_row_id) }, 201);
});

app.patch('/api/amc/:id', async (c) => {
  const id = Number(c.req.param('id'));
  const body = await c.req.json();
  const parsed = amcSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid AMC' }, 400);
  const d = parsed.data;
  const db = c.env.DB;
  const res = await db
    .prepare('UPDATE amc_contracts SET plan_name = ?, status = ?, start_date = ?, expiry_date = ?, annual_fee = ?, covered_services = ?, notes = ? WHERE id = ?')
    .bind(d.plan_name, d.status, d.start_date, d.expiry_date, d.annual_fee, d.covered_services, d.notes, id)
    .run();
  if (res.meta.changes === 0) return c.json({ error: 'AMC not found' }, 404);
  await processAutoRenewAmcs(db);
  return c.json({ ok: true });
});

app.delete('/api/amc/:id', async (c) => {
  const id = Number(c.req.param('id'));
  const res = await c.env.DB.prepare('DELETE FROM amc_contracts WHERE id = ?').bind(id).run();
  if (res.meta.changes === 0) return c.json({ error: 'AMC not found' }, 404);
  return c.json({ ok: true });
});

// Domains
app.post('/api/domains', async (c) => {
  const body = await c.req.json();
  const parsed = domainSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid domain' }, 400);
  const d = parsed.data;
  const db = c.env.DB;
  const res = await db
    .prepare('INSERT INTO domains_hosting (client_id, type, domain_name, provider, plan_details, expiry_date, renewal_cost, auto_renew, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(d.client_id, d.type, d.domain_name, d.provider, d.plan_details, d.expiry_date, d.renewal_cost, d.auto_renew, d.notes)
    .run();
  await db.prepare("UPDATE clients SET updated_at = datetime('now') WHERE id = ?").bind(d.client_id).run();
  return c.json({ id: Number(res.meta.last_row_id) }, 201);
});

app.patch('/api/domains/:id', async (c) => {
  const id = Number(c.req.param('id'));
  const body = await c.req.json();
  const parsed = domainSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid domain' }, 400);
  const d = parsed.data;
  const res = await c.env.DB
    .prepare('UPDATE domains_hosting SET type = ?, domain_name = ?, provider = ?, plan_details = ?, expiry_date = ?, renewal_cost = ?, auto_renew = ?, notes = ? WHERE id = ?')
    .bind(d.type, d.domain_name, d.provider, d.plan_details, d.expiry_date, d.renewal_cost, d.auto_renew, d.notes, id)
    .run();
  if (res.meta.changes === 0) return c.json({ error: 'Record not found' }, 404);
  return c.json({ ok: true });
});

app.delete('/api/domains/:id', async (c) => {
  const id = Number(c.req.param('id'));
  const res = await c.env.DB.prepare('DELETE FROM domains_hosting WHERE id = ?').bind(id).run();
  if (res.meta.changes === 0) return c.json({ error: 'Record not found' }, 404);
  return c.json({ ok: true });
});

// Payments
async function syncClientTotalCost(db: D1Database, clientId: number, newTotalCost: number, today: string) {
  const row = await db.prepare('SELECT COALESCE(SUM(cost), 0) AS total FROM projects WHERE client_id = ?').bind(clientId).first<{ total: number }>();
  const currentTotal = Number(row?.total ?? 0);
  if (Math.abs(newTotalCost - currentTotal) < 0.01) return;

  const firstProj = await db.prepare('SELECT id, cost FROM projects WHERE client_id = ? ORDER BY id ASC LIMIT 1').bind(clientId).first<{ id: number; cost: number }>();
  if (!firstProj) {
    if (newTotalCost > 0) {
      await db
        .prepare("INSERT INTO projects (client_id, name, description, status, progress, cost, start_date, deadline) VALUES (?, 'Project / Service', 'Created from payment entry', 'In Progress', 30, ?, ?, '')")
        .bind(clientId, newTotalCost, today)
        .run();
    }
  } else {
    const updatedCost = Math.max(0, Number(firstProj.cost) + (newTotalCost - currentTotal));
    await db.prepare('UPDATE projects SET cost = ? WHERE id = ?').bind(updatedCost, firstProj.id).run();
  }
}

app.get('/api/payments', async (c) => {
  const db = c.env.DB;
  const [clients, payments, pending, dueAmcs] = await Promise.all([
    listClientsWithStats(db),
    listAllPayments(db),
    listPendingPayments(db),
    listDueAmcContracts(db),
  ]);
  return c.json({ clients, payments, pending, dueAmcs });
});

app.post('/api/payments', async (c) => {
  const body = await c.req.json();
  const parsed = paymentSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid payment' }, 400);
  const d = parsed.data;
  const today = todayIso();
  const db = c.env.DB;

  if (typeof d.total_cost === 'number') {
    await syncClientTotalCost(db, d.client_id, d.total_cost, today);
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
      .prepare('INSERT INTO payments (client_id, project_id, amount, payment_date, due_date, status, is_standalone_due, method, reference, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(d.client_id, d.project_id, d.amount, paymentDate, dueDate, d.status, isStandaloneDue, d.method, d.reference, d.notes)
      .run();
    insertedId = Number(res.meta.last_row_id);
  }

  await db.prepare("UPDATE clients SET updated_at = datetime('now') WHERE id = ?").bind(d.client_id).run();
  return c.json({ id: insertedId }, 201);
});

app.patch('/api/payments/:id', async (c) => {
  const id = Number(c.req.param('id'));
  const body = await c.req.json();
  const db = c.env.DB;

  if (body.mark_paid === true) {
    const paymentDate = typeof body.payment_date === 'string' && body.payment_date ? body.payment_date : todayIso();
    const method = typeof body.method === 'string' && body.method ? body.method : 'UPI';
    const reference = typeof body.reference === 'string' ? body.reference : '';
    const res = await db
      .prepare("UPDATE payments SET status = 'Received', payment_date = ?, method = ?, reference = CASE WHEN ? != '' THEN ? ELSE reference END WHERE id = ?")
      .bind(paymentDate, method, reference, reference, id)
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
    await syncClientTotalCost(db, d.client_id, d.total_cost, today);
  }

  const res = await db
    .prepare('UPDATE payments SET project_id = ?, amount = ?, payment_date = ?, due_date = ?, status = ?, method = ?, reference = ?, notes = ? WHERE id = ?')
    .bind(d.project_id, d.amount, d.payment_date || today, d.due_date, d.status, d.method, d.reference, d.notes, id)
    .run();
  if (res.meta.changes === 0) return c.json({ error: 'Payment not found' }, 404);
  await db.prepare("UPDATE clients SET updated_at = datetime('now') WHERE id = ?").bind(d.client_id).run();
  return c.json({ ok: true });
});

app.delete('/api/payments/:id', async (c) => {
  const id = Number(c.req.param('id'));
  const res = await c.env.DB.prepare('DELETE FROM payments WHERE id = ?').bind(id).run();
  if (res.meta.changes === 0) return c.json({ error: 'Payment not found' }, 404);
  return c.json({ ok: true });
});

// Reminders
app.get('/api/reminders', async (c) => {
  const includeDone = c.req.query('all') === '1';
  return c.json({ reminders: await listReminders(c.env.DB, includeDone) });
});

app.post('/api/reminders', async (c) => {
  const body = await c.req.json();
  const parsed = reminderSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid reminder' }, 400);
  const d = parsed.data;
  const res = await c.env.DB
    .prepare('INSERT INTO reminders (client_id, title, due_date, priority, is_done, notes) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(d.client_id, d.title, d.due_date, d.priority, d.is_done, d.notes)
    .run();
  return c.json({ id: Number(res.meta.last_row_id) }, 201);
});

app.patch('/api/reminders/:id', async (c) => {
  const id = Number(c.req.param('id'));
  const body = await c.req.json();
  const db = c.env.DB;
  if (typeof body.is_done === 'number' && Object.keys(body).length === 1) {
    const res = await db.prepare('UPDATE reminders SET is_done = ? WHERE id = ?').bind(body.is_done ? 1 : 0, id).run();
    if (res.meta.changes === 0) return c.json({ error: 'Reminder not found' }, 404);
    return c.json({ ok: true });
  }
  const parsed = reminderSchema.safeParse(body);
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? 'Invalid reminder' }, 400);
  const d = parsed.data;
  const res = await db
    .prepare('UPDATE reminders SET client_id = ?, title = ?, due_date = ?, priority = ?, is_done = ?, notes = ? WHERE id = ?')
    .bind(d.client_id, d.title, d.due_date, d.priority, d.is_done, d.notes, id)
    .run();
  if (res.meta.changes === 0) return c.json({ error: 'Reminder not found' }, 404);
  return c.json({ ok: true });
});

app.delete('/api/reminders/:id', async (c) => {
  const id = Number(c.req.param('id'));
  const res = await c.env.DB.prepare('DELETE FROM reminders WHERE id = ?').bind(id).run();
  if (res.meta.changes === 0) return c.json({ error: 'Reminder not found' }, 404);
  return c.json({ ok: true });
});

// SPA fallback to Cloudflare Static Assets
app.all('*', async (c) => {
  return c.env.ASSETS.fetch(c.req.raw);
});

export default app;

