import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { addDaysIso, daysUntil } from './format';
import type {
  AmcContract,
  Client,
  ClientWithStats,
  DomainHosting,
  Payment,
  Project,
  Reminder,
  RenewalItem,
  ServiceRecord,
} from './types';

let dbInstance: DatabaseSync | null = null;

function getDbPath(): string {
  const dataDir = path.resolve(process.cwd(), 'data');
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  return path.join(dataDir, 'davlabs.db');
}

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;

  const db = new DatabaseSync(getDbPath());
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');

  db.exec(`
    CREATE TABLE IF NOT EXISTS clients (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      company TEXT NOT NULL,
      email TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      whatsapp TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Active',
      services_summary TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS projects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      client_id INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'In Progress',
      progress INTEGER NOT NULL DEFAULT 0,
      cost REAL NOT NULL DEFAULT 0,
      start_date TEXT NOT NULL DEFAULT '',
      deadline TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS service_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      client_id INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
      service_name TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Development',
      service_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Completed',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS amc_contracts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      client_id INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
      plan_name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Active',
      start_date TEXT NOT NULL DEFAULT '',
      expiry_date TEXT NOT NULL DEFAULT '',
      annual_fee REAL NOT NULL DEFAULT 0,
      covered_services TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS domains_hosting (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      client_id INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
      type TEXT NOT NULL DEFAULT 'Domain',
      domain_name TEXT NOT NULL,
      provider TEXT NOT NULL DEFAULT '',
      plan_details TEXT NOT NULL DEFAULT '',
      expiry_date TEXT NOT NULL,
      renewal_cost REAL NOT NULL DEFAULT 0,
      auto_renew INTEGER NOT NULL DEFAULT 0,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS payments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      client_id INTEGER NOT NULL REFERENCES clients(id) ON DELETE CASCADE,
      project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL,
      amount REAL NOT NULL,
      payment_date TEXT NOT NULL DEFAULT '',
      due_date TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Received',
      is_standalone_due INTEGER NOT NULL DEFAULT 0,
      method TEXT NOT NULL DEFAULT 'Bank Transfer',
      reference TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS reminders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      client_id INTEGER REFERENCES clients(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      due_date TEXT NOT NULL,
      priority TEXT NOT NULL DEFAULT 'Normal',
      is_done INTEGER NOT NULL DEFAULT 0,
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  // Safe migrations for existing databases
  const payCols = db.prepare('PRAGMA table_info(payments)').all() as Array<{ name: string }>;
  const colNames = new Set(payCols.map((c) => c.name));
  if (!colNames.has('status')) {
    db.exec("ALTER TABLE payments ADD COLUMN status TEXT NOT NULL DEFAULT 'Received';");
  }
  if (!colNames.has('due_date')) {
    db.exec("ALTER TABLE payments ADD COLUMN due_date TEXT NOT NULL DEFAULT '';");
  }
  if (!colNames.has('is_standalone_due')) {
    db.exec('ALTER TABLE payments ADD COLUMN is_standalone_due INTEGER NOT NULL DEFAULT 0;');
  }

  seedIfEmpty(db);
  dbInstance = db;
  processAutoRenewAmcs(db);
  return db;
}

function addMonthsIso(dateStr: string, months: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const target = new Date(y, m - 1 + months, d);
  // Clamp month overflow (e.g. Jan 31 + 1 mo -> Feb 28)
  if (target.getMonth() !== ((m - 1 + months) % 12 + 12) % 12) {
    target.setDate(0);
  }
  const yy = target.getFullYear();
  const mm = String(target.getMonth() + 1).padStart(2, '0');
  const dd = String(target.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function addDaysToIso(dateStr: string, days: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d + days);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function nextAmcCycle(startStr: string, expiryStr: string): { nextStart: string; nextExpiry: string } {
  if (!startStr) {
    return { nextStart: expiryStr, nextExpiry: addMonthsIso(expiryStr, 1) };
  }
  const [sy, sm, sd] = startStr.split('-').map(Number);
  const [ey, em, ed] = expiryStr.split('-').map(Number);
  const monthsDiff = (ey - sy) * 12 + (em - sm);
  if (monthsDiff >= 1 && Math.abs(ed - sd) <= 3) {
    return { nextStart: expiryStr, nextExpiry: addMonthsIso(expiryStr, monthsDiff) };
  }
  const startMs = new Date(sy, sm - 1, sd).getTime();
  const endMs = new Date(ey, em - 1, ed).getTime();
  const days = Math.max(1, Math.round((endMs - startMs) / (1000 * 60 * 60 * 24)));
  return { nextStart: expiryStr, nextExpiry: addDaysToIso(expiryStr, days) };
}

export function processAutoRenewAmcs(db: DatabaseSync = getDb()): void {
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

  const activeAmcs = db
    .prepare("SELECT * FROM amc_contracts WHERE status = 'Active' AND expiry_date != '' AND expiry_date <= ?")
    .all(today) as unknown as AmcContract[];

  const checkExisting = db.prepare('SELECT id FROM payments WHERE reference = ? LIMIT 1');
  const insertDue = db.prepare(`
    INSERT INTO payments (client_id, project_id, amount, payment_date, due_date, status, is_standalone_due, method, reference, notes)
    VALUES (?, NULL, ?, '', ?, 'Pending', 1, 'Bank Transfer', ?, ?)
  `);
  const updateAmc = db.prepare('UPDATE amc_contracts SET start_date = ?, expiry_date = ? WHERE id = ?');

  for (const amc of activeAmcs) {
    let curStart = amc.start_date;
    let curExpiry = amc.expiry_date;
    let guard = 0;

    while (curExpiry && curExpiry <= today && guard < 36) {
      guard += 1;
      const refKey = `AMC-${amc.id}-${curExpiry}`;
      if (amc.annual_fee > 0 && !checkExisting.get(refKey)) {
        const periodLabel = curStart ? `${curStart} to ${curExpiry}` : `ended ${curExpiry}`;
        insertDue.run(
          amc.client_id,
          amc.annual_fee,
          curExpiry,
          refKey,
          `AMC Cycle: ${amc.plan_name} (${periodLabel})`
        );
      }
      const next = nextAmcCycle(curStart, curExpiry);
      curStart = next.nextStart;
      curExpiry = next.nextExpiry;
    }

    updateAmc.run(curStart, curExpiry, amc.id);
  }
}

function seedIfEmpty(db: DatabaseSync): void {
  const row = db.prepare('SELECT COUNT(*) as cnt FROM clients').get() as { cnt: number };
  if (row.cnt > 0) return;

  const insertClient = db.prepare(`
    INSERT INTO clients (name, company, email, phone, whatsapp, address, status, services_summary, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const c1 = Number(
    insertClient.run(
      'Rohan Mehta',
      'Mehta Organic Foods',
      'rohan@mehtaorganics.in',
      '+91 98201 44120',
      '+91 98201 44120',
      'Andheri West, Mumbai',
      'Active',
      'E-Commerce Website, SEO, AMC',
      'Prefers WhatsApp updates before 6 PM. Expanding to B2B wholesale portal next quarter.'
    ).lastInsertRowid
  );

  const c2 = Number(
    insertClient.run(
      'Ananya Sharma',
      'Verdant Architecture Studio',
      'ananya@verdantstudio.co',
      '+91 99102 77310',
      '+91 99102 77310',
      'Hauz Khas, New Delhi',
      'Active',
      'Portfolio Website, Hosting, Maintenance',
      'Very particular about minimalist typography and fast image loading.'
    ).lastInsertRowid
  );

  const c3 = Number(
    insertClient.run(
      'Vikram Kulkarni',
      'Kulkarni Precision Tools',
      'accounts@kulkarnitools.com',
      '+91 97654 22190',
      '+91 97654 22190',
      'Bhosari MIDC, Pune',
      'Onboarding',
      'B2B Catalog Site, Domain & Email',
      'Waiting on final product PDF catalog from their sales team.'
    ).lastInsertRowid
  );

  const c4 = Number(
    insertClient.run(
      'Priya Nair',
      'Nila Wellness & Ayurveda',
      'priya@nilawellness.in',
      '+91 94471 55802',
      '+91 94471 55802',
      'Panampilly Nagar, Kochi',
      'Active',
      'Booking Website, AMC, Domain',
      'Needs seasonal banner updates every 2 months under AMC.'
    ).lastInsertRowid
  );

  const c5 = Number(
    insertClient.run(
      'Arjun Patel',
      'Solis Solar Systems',
      'arjun@solissolar.in',
      '+91 98980 31450',
      '+91 98980 31450',
      'SG Highway, Ahmedabad',
      'On Hold',
      'Lead Gen Landing Page, CRM Setup',
      'Paused briefly while they finalize regional dealership pricing.'
    ).lastInsertRowid
  );

  const c6 = Number(
    insertClient.run(
      'Deepak Verma',
      'Verma Dental Care',
      'dr.verma@vermadental.in',
      '+91 98114 90234',
      '+91 98114 90234',
      'Indiranagar, Bengaluru',
      'Completed',
      'Clinic Website, Local SEO',
      'Initial build delivered smoothly. Follow up for annual AMC.'
    ).lastInsertRowid
  );

  // Projects
  const insertProject = db.prepare(`
    INSERT INTO projects (client_id, name, description, status, progress, cost, start_date, deadline)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const p1 = Number(
    insertProject.run(
      c1,
      'Online Storefront & Checkout',
      'Full e-commerce build with Razorpay integration and inventory sync.',
      'In Progress',
      75,
      85000,
      addDaysIso(-45),
      addDaysIso(12)
    ).lastInsertRowid
  );

  const p2 = Number(
    insertProject.run(
      c2,
      'Architectural Portfolio v2',
      'Custom gallery layout with project case studies and inquiry form.',
      'Completed',
      100,
      55000,
      addDaysIso(-90),
      addDaysIso(-15)
    ).lastInsertRowid
  );

  const p3 = Number(
    insertProject.run(
      c3,
      'Industrial Product Catalog',
      'Searchable spec-sheet website for 120+ CNC components.',
      'In Progress',
      35,
      65000,
      addDaysIso(-14),
      addDaysIso(28)
    ).lastInsertRowid
  );

  const p4 = Number(
    insertProject.run(
      c4,
      'Therapy Booking Portal',
      'Appointment scheduler with WhatsApp confirmation alerts.',
      'Review',
      90,
      48000,
      addDaysIso(-40),
      addDaysIso(5)
    ).lastInsertRowid
  );

  const p5 = Number(
    insertProject.run(
      c5,
      'Solar ROI Calculator & Landing Page',
      'Lead capture funnel with rooftop savings estimator.',
      'On Hold',
      45,
      35000,
      addDaysIso(-30),
      addDaysIso(40)
    ).lastInsertRowid
  );

  const p6 = Number(
    insertProject.run(
      c6,
      'Dental Clinic Website & GMB Setup',
      'Responsive 6-page clinic site with Google Maps optimization.',
      'Completed',
      100,
      30000,
      addDaysIso(-120),
      addDaysIso(-60)
    ).lastInsertRowid
  );

  // Service History
  const insertService = db.prepare(`
    INSERT INTO service_history (client_id, service_name, category, service_date, status, notes)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  insertService.run(c1, 'Initial Storefront Architecture & UI', 'Design', addDaysIso(-40), 'Completed', 'Approved in first review.');
  insertService.run(c1, 'Payment Gateway & GST Invoice Setup', 'Development', addDaysIso(-15), 'Completed', 'Tested live with ₹10 transaction.');
  insertService.run(c1, 'On-Page SEO & Product Schema', 'SEO & Marketing', addDaysIso(2), 'Scheduled', 'Scheduled right after final catalog upload.');
  insertService.run(c2, 'Portfolio Launch & Speed Optimization', 'Development', addDaysIso(-15), 'Completed', 'Achieved 98 Lighthouse score.');
  insertService.run(c2, 'Quarterly Image Compression & Backup', 'Maintenance', addDaysIso(-2), 'Completed', 'All 14 project galleries backed up.');
  insertService.run(c3, 'Domain & Google Workspace Setup', 'Hosting & Domain', addDaysIso(-10), 'Completed', 'Configured 5 company email accounts.');
  insertService.run(c4, 'Booking Calendar Integration', 'Development', addDaysIso(-8), 'Completed', 'Synced with clinic reception calendar.');
  insertService.run(c6, 'Local SEO & Clinic Launch', 'SEO & Marketing', addDaysIso(-60), 'Completed', 'Ranking top 3 for local keywords.');

  // AMC Contracts
  const insertAmc = db.prepare(`
    INSERT INTO amc_contracts (client_id, plan_name, status, start_date, expiry_date, annual_fee, covered_services, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertAmc.run(
    c1,
    'Care Plus Annual AMC',
    'Active',
    addDaysIso(-340),
    addDaysIso(25),
    18000,
    'Weekly Cloud Backups\nSecurity & Plugin Updates\nUp to 4 Content Edits / Month\n24/7 Uptime Monitoring',
    'Renewal reminder to be sent 2 weeks prior.'
  );
  insertAmc.run(
    c2,
    'Essential Maintenance AMC',
    'Active',
    addDaysIso(-180),
    addDaysIso(185),
    12000,
    'Monthly Offsite Backups\nSSL & Security Checks\n2 Gallery Updates / Month',
    ''
  );
  insertAmc.run(
    c4,
    'Standard Wellness AMC',
    'Expired',
    addDaysIso(-370),
    addDaysIso(-5),
    14000,
    'Monthly Backups\nSeasonal Banner Updates\nBooking Form Monitoring',
    'Client requested renewal invoice this week.'
  );

  // Domains & Hosting
  const insertDomain = db.prepare(`
    INSERT INTO domains_hosting (client_id, type, domain_name, provider, plan_details, expiry_date, renewal_cost, auto_renew, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertDomain.run(c1, 'Domain', 'mehtaorganics.in', 'GoDaddy', '.in Domain Registration', addDaysIso(6), 1200, 0, 'Manual renewal required.');
  insertDomain.run(c1, 'Hosting', 'mehtaorganics.in', 'Hostinger', 'Cloud Startup Plan', addDaysIso(95), 8500, 1, 'Auto-renew enabled on DAVLABS card.');
  insertDomain.run(c2, 'Domain & Hosting', 'verdantstudio.co', 'Cloudflare / Vercel', 'Pro Hosting + .co Domain', addDaysIso(22), 5400, 0, 'Send renewal quote to Ananya.');
  insertDomain.run(c3, 'Domain', 'kulkarnitools.com', 'Namecheap', '.com Domain + Privacy', addDaysIso(350), 1450, 1, '');
  insertDomain.run(c4, 'Hosting', 'nilawellness.in', 'DigitalOcean', 'Managed Droplet 2GB', addDaysIso(14), 6800, 0, 'Due in 2 weeks.');
  insertDomain.run(c6, 'Domain', 'vermadental.in', 'GoDaddy', '.in Domain', addDaysIso(240), 1100, 0, '');

  // Payments
  const insertPayment = db.prepare(`
    INSERT INTO payments (client_id, project_id, amount, payment_date, method, reference, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  insertPayment.run(c1, p1, 45000, addDaysIso(-42), 'Bank Transfer', 'NEFT-882104', '50% advance for storefront');
  insertPayment.run(c1, p1, 20000, addDaysIso(-12), 'UPI', 'UPI-441902', 'Milestone 2 payment');
  insertPayment.run(c2, p2, 55000, addDaysIso(-14), 'Bank Transfer', 'IMPS-330192', 'Full project settlement');
  insertPayment.run(c3, p3, 25000, addDaysIso(-14), 'Bank Transfer', 'NEFT-771209', 'Onboarding advance');
  insertPayment.run(c4, p4, 30000, addDaysIso(-38), 'UPI', 'UPI-910234', 'Initial booking portal advance');
  insertPayment.run(c5, p5, 15000, addDaysIso(-28), 'Cheque', 'CHQ-00419', 'Initial deposit');
  insertPayment.run(c6, p6, 30000, addDaysIso(-58), 'UPI', 'UPI-552190', 'Final payment received');

  // Reminders
  const insertReminder = db.prepare(`
    INSERT INTO reminders (client_id, title, due_date, priority, is_done, notes)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  insertReminder.run(c1, 'Renew mehtaorganics.in domain before expiry', addDaysIso(4), 'High', 0, 'Confirm with Rohan if he wants 2-year renewal.');
  insertReminder.run(c4, 'Send AMC renewal invoice to Nila Wellness', addDaysIso(1), 'High', 0, 'AMC expired 5 days ago; send ₹14,000 renewal quote.');
  insertReminder.run(c4, 'Final review call for Therapy Booking Portal', addDaysIso(3), 'Normal', 0, 'Walk reception staff through dashboard.');
  insertReminder.run(c3, 'Follow up for CNC product catalog PDF', addDaysIso(2), 'Normal', 0, 'Call Vikram if not received by noon.');
  insertReminder.run(c6, 'Pitch Annual Maintenance Plan (AMC) to Dr. Verma', addDaysIso(10), 'Normal', 0, '');
}

// ---------- Query Helpers ----------

export function listClientsWithStats(filters?: {
  q?: string;
  status?: string;
  amc?: string;
  duesOnly?: boolean;
}): ClientWithStats[] {
  const db = getDb();
  processAutoRenewAmcs(db);
  const rows = db
    .prepare(
      `
      SELECT
        c.*,
        (
          COALESCE((SELECT SUM(p.cost) FROM projects p WHERE p.client_id = c.id), 0) +
          COALESCE((SELECT SUM(pay.amount) FROM payments pay WHERE pay.client_id = c.id AND pay.is_standalone_due = 1 AND pay.reference NOT LIKE 'AMC-%'), 0)
        ) AS total_project_cost,
        COALESCE((SELECT SUM(pay.amount) FROM payments pay WHERE pay.client_id = c.id AND pay.status = 'Received' AND pay.reference NOT LIKE 'AMC-%'), 0) AS amount_received,
        (
          COALESCE((SELECT SUM(pay.amount) FROM payments pay WHERE pay.client_id = c.id AND pay.status = 'Pending' AND pay.reference LIKE 'AMC-%'), 0) +
          COALESCE((SELECT SUM(a.annual_fee) FROM amc_contracts a WHERE a.client_id = c.id AND a.status = 'Expired'), 0)
        ) AS amc_outstanding,
        COALESCE((SELECT COUNT(*) FROM projects p WHERE p.client_id = c.id AND p.status != 'Completed'), 0) AS active_projects_count,
        (SELECT a.status FROM amc_contracts a WHERE a.client_id = c.id ORDER BY a.expiry_date DESC LIMIT 1) AS amc_status,
        (SELECT a.expiry_date FROM amc_contracts a WHERE a.client_id = c.id ORDER BY a.expiry_date DESC LIMIT 1) AS amc_expiry_date,
        (SELECT d.expiry_date FROM domains_hosting d WHERE d.client_id = c.id ORDER BY d.expiry_date ASC LIMIT 1) AS next_domain_expiry,
        (SELECT d.domain_name FROM domains_hosting d WHERE d.client_id = c.id ORDER BY d.expiry_date ASC LIMIT 1) AS next_domain_name
      FROM clients c
      ORDER BY c.updated_at DESC, c.id DESC
    `
    )
    .all() as Array<
    Client & {
      total_project_cost: number;
      amount_received: number;
      amc_outstanding: number;
      active_projects_count: number;
      amc_status: string | null;
      amc_expiry_date: string | null;
      next_domain_expiry: string | null;
      next_domain_name: string | null;
    }
  >;

  let results: ClientWithStats[] = rows.map((r) => {
    const billOutstanding = Math.max(0, r.total_project_cost - r.amount_received);
    const amcOutstanding = r.amc_outstanding ?? 0;
    const pending = billOutstanding + amcOutstanding;
    let nextDate: string | null = r.next_domain_expiry;
    let nextLabel: string | null = r.next_domain_name ? `${r.next_domain_name}` : null;

    if (r.amc_expiry_date && (!nextDate || r.amc_expiry_date < nextDate)) {
      nextDate = r.amc_expiry_date;
      nextLabel = 'AMC Renewal';
    }

    return {
      ...r,
      bill_outstanding: billOutstanding,
      amc_outstanding: amcOutstanding,
      pending_dues: pending,
      amc_status: r.amc_status ?? 'Not Subscribed',
      next_renewal_date: nextDate,
      next_renewal_label: nextLabel,
    };
  });

  if (filters?.q) {
    const term = filters.q.trim().toLowerCase();
    if (term) {
      results = results.filter(
        (c) =>
          c.name.toLowerCase().includes(term) ||
          c.company.toLowerCase().includes(term) ||
          c.email.toLowerCase().includes(term) ||
          c.phone.toLowerCase().includes(term) ||
          c.services_summary.toLowerCase().includes(term)
      );
    }
  }

  if (filters?.status && filters.status !== 'All') {
    results = results.filter((c) => c.status === filters.status);
  }

  if (filters?.amc && filters.amc !== 'All') {
    results = results.filter((c) => c.amc_status === filters.amc);
  }

  if (filters?.duesOnly) {
    results = results.filter((c) => c.pending_dues > 0);
  }

  return results;
}

export function getClientProfile(id: number): {
  client: ClientWithStats;
  projects: Project[];
  services: ServiceRecord[];
  amcs: AmcContract[];
  domains: DomainHosting[];
  payments: Payment[];
  reminders: Reminder[];
} | null {
  const db = getDb();
  const all = listClientsWithStats();
  const client = all.find((c) => c.id === id);
  if (!client) return null;

  const projects = db
    .prepare('SELECT * FROM projects WHERE client_id = ? ORDER BY deadline ASC, id DESC')
    .all(id) as unknown as Project[];

  const services = db
    .prepare('SELECT * FROM service_history WHERE client_id = ? ORDER BY service_date DESC, id DESC')
    .all(id) as unknown as ServiceRecord[];

  const amcs = db
    .prepare('SELECT * FROM amc_contracts WHERE client_id = ? ORDER BY expiry_date DESC, id DESC')
    .all(id) as unknown as AmcContract[];

  const domains = db
    .prepare('SELECT * FROM domains_hosting WHERE client_id = ? ORDER BY expiry_date ASC, id DESC')
    .all(id) as unknown as DomainHosting[];

  const payments = db
    .prepare(
      `
      SELECT pay.*, p.name AS project_name
      FROM payments pay
      LEFT JOIN projects p ON p.id = pay.project_id
      WHERE pay.client_id = ?
      ORDER BY pay.payment_date DESC, pay.id DESC
    `
    )
    .all(id) as unknown as Payment[];

  const reminders = db
    .prepare('SELECT * FROM reminders WHERE client_id = ? ORDER BY is_done ASC, due_date ASC, id DESC')
    .all(id) as unknown as Reminder[];

  return { client, projects, services, amcs, domains, payments, reminders };
}

export function listAllRenewals(): RenewalItem[] {
  const db = getDb();
  const items: RenewalItem[] = [];

  const domains = db
    .prepare(
      `
      SELECT d.*, c.name AS client_name, c.company AS client_company
      FROM domains_hosting d
      JOIN clients c ON c.id = d.client_id
    `
    )
    .all() as Array<DomainHosting & { client_name: string; client_company: string }>;

  for (const d of domains) {
    items.push({
      kind: 'domain',
      id: d.id,
      client_id: d.client_id,
      client_name: d.client_name,
      client_company: d.client_company,
      title: d.domain_name,
      subtitle: `${d.type} • ${d.provider || 'Provider not set'}`,
      due_date: d.expiry_date,
      days_remaining: daysUntil(d.expiry_date),
      cost: d.renewal_cost,
      auto_renew: Boolean(d.auto_renew),
    });
  }

  const amcs = db
    .prepare(
      `
      SELECT a.*, c.name AS client_name, c.company AS client_company
      FROM amc_contracts a
      JOIN clients c ON c.id = a.client_id
      WHERE a.expiry_date != ''
    `
    )
    .all() as Array<AmcContract & { client_name: string; client_company: string }>;

  for (const a of amcs) {
    items.push({
      kind: 'amc',
      id: a.id,
      client_id: a.client_id,
      client_name: a.client_name,
      client_company: a.client_company,
      title: a.plan_name,
      subtitle: `AMC Contract • ${a.status}`,
      due_date: a.expiry_date,
      days_remaining: daysUntil(a.expiry_date),
      cost: a.annual_fee,
    });
  }

  const projects = db
    .prepare(
      `
      SELECT p.*, c.name AS client_name, c.company AS client_company
      FROM projects p
      JOIN clients c ON c.id = p.client_id
      WHERE p.status != 'Completed' AND p.deadline != ''
    `
    )
    .all() as Array<Project & { client_name: string; client_company: string }>;

  for (const p of projects) {
    items.push({
      kind: 'project',
      id: p.id,
      client_id: p.client_id,
      client_name: p.client_name,
      client_company: p.client_company,
      title: p.name,
      subtitle: `Project Deadline • ${p.progress}% complete`,
      due_date: p.deadline,
      days_remaining: daysUntil(p.deadline),
      cost: p.cost,
    });
  }

  items.sort((a, b) => a.days_remaining - b.days_remaining);
  return items;
}

export function listAllPayments(): Payment[] {
  const db = getDb();
  return db
    .prepare(
      `
      SELECT pay.*, c.name AS client_name, c.company AS client_company, p.name AS project_name
      FROM payments pay
      JOIN clients c ON c.id = pay.client_id
      LEFT JOIN projects p ON p.id = pay.project_id
      ORDER BY CASE WHEN pay.status = 'Pending' THEN 0 ELSE 1 END,
               COALESCE(NULLIF(pay.payment_date, ''), pay.due_date) DESC,
               pay.id DESC
    `
    )
    .all() as unknown as Payment[];
}

export function listPendingPayments(): Payment[] {
  const db = getDb();
  return db
    .prepare(
      `
      SELECT pay.*, c.name AS client_name, c.company AS client_company, p.name AS project_name
      FROM payments pay
      JOIN clients c ON c.id = pay.client_id
      LEFT JOIN projects p ON p.id = pay.project_id
      WHERE pay.status = 'Pending'
      ORDER BY pay.due_date ASC, pay.id DESC
    `
    )
    .all() as unknown as Payment[];
}

export function listDueAmcContracts(): Array<AmcContract & { client_name: string; client_company: string }> {
  const db = getDb();
  return db
    .prepare(
      `
      SELECT a.*, c.name AS client_name, c.company AS client_company
      FROM amc_contracts a
      JOIN clients c ON c.id = a.client_id
      WHERE a.status != 'Not Subscribed'
        AND (a.status = 'Expired' OR (a.expiry_date != '' AND date(a.expiry_date) <= date('now', 'localtime')))
      ORDER BY a.expiry_date ASC
    `
    )
    .all() as unknown as Array<AmcContract & { client_name: string; client_company: string }>;
}

export function listReminders(includeDone = false): Reminder[] {
  const db = getDb();
  const where = includeDone ? '' : 'WHERE r.is_done = 0';
  return db
    .prepare(
      `
      SELECT r.*, c.name AS client_name, c.company AS client_company
      FROM reminders r
      LEFT JOIN clients c ON c.id = r.client_id
      ${where}
      ORDER BY r.is_done ASC, r.due_date ASC, r.id DESC
    `
    )
    .all() as unknown as Reminder[];
}

export function getDashboardSummary() {
  const clients = listClientsWithStats();
  const renewals = listAllRenewals();
  const reminders = listReminders(false);
  const payments = listAllPayments();

  const totalClients = clients.length;
  const activeClients = clients.filter((c) => c.status === 'Active').length;
  const activeProjects = clients.reduce((sum, c) => sum + c.active_projects_count, 0);
  const totalProjectCost = clients.reduce((sum, c) => sum + c.total_project_cost, 0);
  const totalReceived = clients.reduce((sum, c) => sum + c.amount_received, 0);
  const totalPendingDues = clients.reduce((sum, c) => sum + c.pending_dues, 0);

  const urgentRenewals = renewals.filter((r) => r.days_remaining <= 30);
  const overdueOrTodayCount =
    urgentRenewals.filter((r) => r.days_remaining <= 0).length +
    reminders.filter((rem) => daysUntil(rem.due_date) <= 0).length;

  return {
    totalClients,
    activeClients,
    activeProjects,
    totalProjectCost,
    totalReceived,
    totalPendingDues,
    urgentRenewals: urgentRenewals.slice(0, 6),
    urgentRenewalsCount: urgentRenewals.length,
    openReminders: reminders.slice(0, 6),
    openRemindersCount: reminders.length,
    overdueOrTodayCount,
    recentPayments: payments.filter((p) => p.status === 'Received').slice(0, 5),
    clientsWithDues: clients.filter((c) => c.pending_dues > 0).slice(0, 5),
  };
}

