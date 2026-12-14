import { addDaysIso, daysUntil } from '../src/lib/format';
import type {
  AmcContract,
  Client,
  ClientCredential,
  ClientWithStats,
  DomainHosting,
  Expense,
  Payment,
  Project,
  QuoteBillRecord,
  Reminder,
  RenewalItem,
  ServiceRecord,
} from '../src/lib/types';

let seededChecked = false;

export async function ensureSeeded(db: D1Database): Promise<void> {
  if ((db as unknown as { __skipSeed?: boolean }).__skipSeed) return;
  if (seededChecked) return;
  seededChecked = true;

  const row = await db.prepare('SELECT COUNT(*) as cnt FROM clients').first<{ cnt: number }>();
  if ((row?.cnt ?? 0) > 0) return;

  const insertClient = db.prepare(`
    INSERT INTO clients (name, company, email, phone, whatsapp, address, status, services_summary, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const c1 = Number(
    (
      await insertClient
        .bind(
          'Rohan Mehta',
          'Mehta Organic Foods',
          'rohan@mehtaorganics.in',
          '+91 98201 44120',
          '+91 98201 44120',
          'Andheri West, Mumbai',
          'Active',
          'E-Commerce Website, SEO, AMC',
          'Prefers WhatsApp updates before 6 PM. Expanding to B2B wholesale portal next quarter.'
        )
        .run()
    ).meta.last_row_id
  );

  const c2 = Number(
    (
      await insertClient
        .bind(
          'Ananya Sharma',
          'Verdant Architecture Studio',
          'ananya@verdantstudio.co',
          '+91 99102 77310',
          '+91 99102 77310',
          'Hauz Khas, New Delhi',
          'Active',
          'Portfolio Website, Hosting, Maintenance',
          'Very particular about minimalist typography and fast image loading.'
        )
        .run()
    ).meta.last_row_id
  );

  const c3 = Number(
    (
      await insertClient
        .bind(
          'Vikram Kulkarni',
          'Kulkarni Precision Tools',
          'accounts@kulkarnitools.com',
          '+91 97654 22190',
          '+91 97654 22190',
          'Bhosari MIDC, Pune',
          'Onboarding',
          'B2B Catalog Site, Domain & Email',
          'Waiting on final product PDF catalog from their sales team.'
        )
        .run()
    ).meta.last_row_id
  );

  const c4 = Number(
    (
      await insertClient
        .bind(
          'Priya Nair',
          'Nila Wellness & Ayurveda',
          'priya@nilawellness.in',
          '+91 94471 55802',
          '+91 94471 55802',
          'Panampilly Nagar, Kochi',
          'Active',
          'Booking Website, AMC, Domain',
          'Needs seasonal banner updates every 2 months under AMC.'
        )
        .run()
    ).meta.last_row_id
  );

  const c5 = Number(
    (
      await insertClient
        .bind(
          'Arjun Patel',
          'Solis Solar Systems',
          'arjun@solissolar.in',
          '+91 98980 31450',
          '+91 98980 31450',
          'SG Highway, Ahmedabad',
          'On Hold',
          'Lead Gen Landing Page, CRM Setup',
          'Paused briefly while they finalize regional dealership pricing.'
        )
        .run()
    ).meta.last_row_id
  );

  const c6 = Number(
    (
      await insertClient
        .bind(
          'Deepak Verma',
          'Verma Dental Care',
          'dr.verma@vermadental.in',
          '+91 98114 90234',
          '+91 98114 90234',
          'Indiranagar, Bengaluru',
          'Completed',
          'Clinic Website, Local SEO',
          'Initial build delivered smoothly. Follow up for annual AMC.'
        )
        .run()
    ).meta.last_row_id
  );

  const insertProject = db.prepare(`
    INSERT INTO projects (client_id, name, description, status, progress, cost, start_date, deadline)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const p1 = Number(
    (
      await insertProject
        .bind(
          c1,
          'Online Storefront & Checkout',
          'Full e-commerce build with Razorpay integration and inventory sync.',
          'In Progress',
          75,
          85000,
          addDaysIso(-45),
          addDaysIso(12)
        )
        .run()
    ).meta.last_row_id
  );

  const p2 = Number(
    (
      await insertProject
        .bind(
          c2,
          'Architectural Portfolio v2',
          'Custom gallery layout with project case studies and inquiry form.',
          'Completed',
          100,
          55000,
          addDaysIso(-90),
          addDaysIso(-15)
        )
        .run()
    ).meta.last_row_id
  );

  const p3 = Number(
    (
      await insertProject
        .bind(
          c3,
          'Industrial Product Catalog',
          'Searchable spec-sheet website for 120+ CNC components.',
          'In Progress',
          35,
          65000,
          addDaysIso(-14),
          addDaysIso(28)
        )
        .run()
    ).meta.last_row_id
  );

  const p4 = Number(
    (
      await insertProject
        .bind(
          c4,
          'Therapy Booking Portal',
          'Appointment scheduler with WhatsApp confirmation alerts.',
          'Review',
          90,
          48000,
          addDaysIso(-40),
          addDaysIso(5)
        )
        .run()
    ).meta.last_row_id
  );

  const p5 = Number(
    (
      await insertProject
        .bind(
          c5,
          'Solar ROI Calculator & Landing Page',
          'Lead capture funnel with rooftop savings estimator.',
          'On Hold',
          45,
          35000,
          addDaysIso(-30),
          addDaysIso(40)
        )
        .run()
    ).meta.last_row_id
  );

  const p6 = Number(
    (
      await insertProject
        .bind(
          c6,
          'Dental Clinic Website & GMB Setup',
          'Responsive 6-page clinic site with Google Maps optimization.',
          'Completed',
          100,
          30000,
          addDaysIso(-120),
          addDaysIso(-60)
        )
        .run()
    ).meta.last_row_id
  );

  const insertService = db.prepare(`
    INSERT INTO service_history (client_id, service_name, category, service_date, status, notes)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const insertAmc = db.prepare(`
    INSERT INTO amc_contracts (client_id, plan_name, status, start_date, expiry_date, annual_fee, covered_services, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertDomain = db.prepare(`
    INSERT INTO domains_hosting (client_id, type, domain_name, provider, plan_details, expiry_date, renewal_cost, auto_renew, notes)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertPayment = db.prepare(`
    INSERT INTO payments (client_id, project_id, amount, payment_date, due_date, status, is_standalone_due, method, reference, notes)
    VALUES (?, ?, ?, ?, '', 'Received', 0, ?, ?, ?)
  `);
  const insertReminder = db.prepare(`
    INSERT INTO reminders (client_id, title, due_date, priority, is_done, notes)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  await db.batch([
    insertService.bind(c1, 'Initial Storefront Architecture & UI', 'Design', addDaysIso(-40), 'Completed', 'Approved in first review.'),
    insertService.bind(c1, 'Payment Gateway & GST Invoice Setup', 'Development', addDaysIso(-15), 'Completed', 'Tested live with Rs.10 transaction.'),
    insertService.bind(c1, 'On-Page SEO & Product Schema', 'SEO & Marketing', addDaysIso(2), 'Scheduled', 'Scheduled right after final catalog upload.'),
    insertService.bind(c2, 'Portfolio Launch & Speed Optimization', 'Development', addDaysIso(-15), 'Completed', 'Achieved 98 Lighthouse score.'),
    insertService.bind(c2, 'Quarterly Image Compression & Backup', 'Maintenance', addDaysIso(-2), 'Completed', 'All 14 project galleries backed up.'),
    insertService.bind(c3, 'Domain & Google Workspace Setup', 'Hosting & Domain', addDaysIso(-10), 'Completed', 'Configured 5 company email accounts.'),
    insertService.bind(c4, 'Booking Calendar Integration', 'Development', addDaysIso(-8), 'Completed', 'Synced with clinic reception calendar.'),
    insertService.bind(c6, 'Local SEO & Clinic Launch', 'SEO & Marketing', addDaysIso(-60), 'Completed', 'Ranking top 3 for local keywords.'),

    insertAmc.bind(c1, 'Care Plus Annual AMC', 'Active', addDaysIso(-340), addDaysIso(25), 18000, 'Weekly Cloud Backups\nSecurity & Plugin Updates\nUp to 4 Content Edits / Month\n24/7 Uptime Monitoring', 'Renewal reminder to be sent 2 weeks prior.'),
    insertAmc.bind(c2, 'Essential Maintenance AMC', 'Active', addDaysIso(-180), addDaysIso(185), 12000, 'Monthly Offsite Backups\nSSL & Security Checks\n2 Gallery Updates / Month', ''),
    insertAmc.bind(c4, 'Standard Wellness AMC', 'Expired', addDaysIso(-370), addDaysIso(-5), 14000, 'Monthly Backups\nSeasonal Banner Updates\nBooking Form Monitoring', 'Client requested renewal invoice this week.'),

    insertDomain.bind(c1, 'Domain', 'mehtaorganics.in', 'GoDaddy', '.in Domain Registration', addDaysIso(6), 1200, 0, 'Manual renewal required.'),
    insertDomain.bind(c1, 'Hosting', 'mehtaorganics.in', 'Hostinger', 'Cloud Startup Plan', addDaysIso(95), 8500, 1, 'Auto-renew enabled on DAVLABS card.'),
    insertDomain.bind(c2, 'Domain & Hosting', 'verdantstudio.co', 'Cloudflare / Vercel', 'Pro Hosting + .co Domain', addDaysIso(22), 5400, 0, 'Send renewal quote to Ananya.'),
    insertDomain.bind(c3, 'Domain', 'kulkarnitools.com', 'Namecheap', '.com Domain + Privacy', addDaysIso(350), 1450, 1, ''),
    insertDomain.bind(c4, 'Hosting', 'nilawellness.in', 'DigitalOcean', 'Managed Droplet 2GB', addDaysIso(14), 6800, 0, 'Due in 2 weeks.'),
    insertDomain.bind(c6, 'Domain', 'vermadental.in', 'GoDaddy', '.in Domain', addDaysIso(240), 1100, 0, ''),

    insertPayment.bind(c1, p1, 45000, addDaysIso(-42), 'Bank Transfer', 'NEFT-882104', '50% advance for storefront'),
    insertPayment.bind(c1, p1, 20000, addDaysIso(-12), 'UPI', 'UPI-441902', 'Milestone 2 payment'),
    insertPayment.bind(c2, p2, 55000, addDaysIso(-14), 'Bank Transfer', 'IMPS-330192', 'Full project settlement'),
    insertPayment.bind(c3, p3, 25000, addDaysIso(-14), 'Bank Transfer', 'NEFT-771209', 'Onboarding advance'),
    insertPayment.bind(c4, p4, 30000, addDaysIso(-38), 'UPI', 'UPI-910234', 'Initial booking portal advance'),
    insertPayment.bind(c5, p5, 15000, addDaysIso(-28), 'Cheque', 'CHQ-00419', 'Initial deposit'),
    insertPayment.bind(c6, p6, 30000, addDaysIso(-58), 'UPI', 'UPI-552190', 'Final payment received'),

    insertReminder.bind(c1, 'Renew mehtaorganics.in domain before expiry', addDaysIso(4), 'High', 0, 'Confirm with Rohan if he wants 2-year renewal.'),
    insertReminder.bind(c4, 'Send AMC renewal invoice to Nila Wellness', addDaysIso(1), 'High', 0, 'AMC expired 5 days ago; send renewal quote.'),
    insertReminder.bind(c4, 'Final review call for Therapy Booking Portal', addDaysIso(3), 'Normal', 0, 'Walk reception staff through dashboard.'),
    insertReminder.bind(c3, 'Follow up for CNC product catalog PDF', addDaysIso(2), 'Normal', 0, 'Call Vikram if not received by noon.'),
    insertReminder.bind(c6, 'Pitch Annual Maintenance Plan (AMC) to Dr. Verma', addDaysIso(10), 'Normal', 0, ''),
  ]);
}

function addMonthsIso(dateStr: string, months: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const target = new Date(y, m - 1 + months, d);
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

function nextAmcCycle(
  startStr: string,
  expiryStr: string,
  billingCycle?: string
): { nextStart: string; nextExpiry: string } {
  if (billingCycle === 'Monthly') {
    return { nextStart: expiryStr, nextExpiry: addMonthsIso(expiryStr, 1) };
  }
  if (billingCycle === 'Quarterly') {
    return { nextStart: expiryStr, nextExpiry: addMonthsIso(expiryStr, 3) };
  }
  if (billingCycle === 'Yearly') {
    return { nextStart: expiryStr, nextExpiry: addMonthsIso(expiryStr, 12) };
  }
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

export async function processAutoRenewAmcs(db: D1Database, companyId: number): Promise<void> {
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

  const { results: activeAmcs } = await db
    .prepare("SELECT * FROM amc_contracts WHERE company_id = ? AND status = 'Active' AND expiry_date != '' AND expiry_date <= ?")
    .bind(companyId, today)
    .all<AmcContract>();

  const checkExisting = db.prepare('SELECT id FROM payments WHERE company_id = ? AND reference = ? LIMIT 1');
  const insertDue = db.prepare(`
    INSERT INTO payments (company_id, client_id, project_id, amount, payment_date, due_date, status, is_standalone_due, method, reference, notes)
    VALUES (?, ?, NULL, ?, '', ?, 'Pending', 1, 'Bank Transfer', ?, ?)
  `);
  const updateAmc = db.prepare('UPDATE amc_contracts SET start_date = ?, expiry_date = ? WHERE id = ? AND company_id = ?');

  for (const amc of activeAmcs) {
    let curStart = amc.start_date;
    let curExpiry = amc.expiry_date;
    let guard = 0;

    while (curExpiry && curExpiry <= today && guard < 36) {
      guard += 1;
      const refKey = `AMC-${amc.id}-${curExpiry}`;
      const existing = await checkExisting.bind(companyId, refKey).first();
      if (amc.annual_fee > 0 && !existing) {
        const periodLabel = curStart ? `${curStart} to ${curExpiry}` : `ended ${curExpiry}`;
        await insertDue
          .bind(
            companyId,
            amc.client_id,
            amc.annual_fee,
            curExpiry,
            refKey,
            `AMC Cycle: ${amc.plan_name} (${periodLabel})`
          )
          .run();
      }
      const next = nextAmcCycle(curStart, curExpiry, amc.billing_cycle);
      curStart = next.nextStart;
      curExpiry = next.nextExpiry;
    }

    await updateAmc.bind(curStart, curExpiry, amc.id, companyId).run();
  }
}

export async function listClientsWithStats(
  db: D1Database,
  companyId: number,
  filters?: { q?: string; status?: string; amc?: string; duesOnly?: boolean }
): Promise<ClientWithStats[]> {
  await ensureSeeded(db);
  await processAutoRenewAmcs(db, companyId);

  type ClientRow = Client & {
    total_project_cost: number;
    amount_received: number;
    total_expenses: number;
    amc_outstanding: number;
    active_projects_count: number;
    amc_status: string | null;
    amc_expiry_date: string | null;
    next_domain_expiry: string | null;
    next_domain_name: string | null;
    overdue_count: number;
    due_soon_count: number;
  };

  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const weekEnd = addDaysToIso(today, 7);

  const { results: rows } = await db
    .prepare(
      `
      SELECT
        c.*,
        (
          COALESCE((SELECT SUM(p.cost) FROM projects p WHERE p.client_id = c.id), 0) +
          COALESCE((SELECT SUM(pay.amount) FROM payments pay WHERE pay.client_id = c.id AND pay.is_standalone_due = 1 AND pay.reference NOT LIKE 'AMC-%'), 0)
        ) AS total_project_cost,
        COALESCE((SELECT SUM(pay.amount) FROM payments pay WHERE pay.client_id = c.id AND pay.status = 'Received' AND pay.reference NOT LIKE 'AMC-%'), 0) AS amount_received,
        COALESCE((SELECT SUM(e.amount) FROM expenses e WHERE e.client_id = c.id AND e.company_id = c.company_id), 0) AS total_expenses,
        (
          COALESCE((SELECT SUM(pay.amount) FROM payments pay WHERE pay.client_id = c.id AND pay.status = 'Pending' AND pay.reference LIKE 'AMC-%'), 0) +
          COALESCE((SELECT SUM(a.annual_fee) FROM amc_contracts a WHERE a.client_id = c.id AND a.status = 'Expired'), 0)
        ) AS amc_outstanding,
        COALESCE((SELECT COUNT(*) FROM projects p WHERE p.client_id = c.id AND p.status != 'Completed'), 0) AS active_projects_count,
        (SELECT a.status FROM amc_contracts a WHERE a.client_id = c.id ORDER BY a.expiry_date DESC LIMIT 1) AS amc_status,
        (SELECT a.expiry_date FROM amc_contracts a WHERE a.client_id = c.id ORDER BY a.expiry_date DESC LIMIT 1) AS amc_expiry_date,
        (SELECT d.expiry_date FROM domains_hosting d WHERE d.client_id = c.id ORDER BY d.expiry_date ASC LIMIT 1) AS next_domain_expiry,
        (SELECT d.domain_name FROM domains_hosting d WHERE d.client_id = c.id ORDER BY d.expiry_date ASC LIMIT 1) AS next_domain_name,
        (
          COALESCE((SELECT COUNT(*) FROM domains_hosting d WHERE d.client_id = c.id AND d.expiry_date != '' AND d.expiry_date < ?), 0) +
          COALESCE((SELECT COUNT(*) FROM amc_contracts a WHERE a.client_id = c.id AND (a.status = 'Expired' OR (a.status = 'Active' AND a.expiry_date != '' AND a.expiry_date < ?))), 0) +
          COALESCE((SELECT COUNT(*) FROM payments pay WHERE pay.client_id = c.id AND pay.status = 'Pending' AND pay.reference LIKE 'AMC-%' AND pay.due_date != '' AND pay.due_date <= ?), 0)
        ) AS overdue_count,
        (
          COALESCE((SELECT COUNT(*) FROM domains_hosting d WHERE d.client_id = c.id AND d.expiry_date >= ? AND d.expiry_date <= ?), 0) +
          COALESCE((SELECT COUNT(*) FROM amc_contracts a WHERE a.client_id = c.id AND a.status = 'Active' AND a.expiry_date >= ? AND a.expiry_date <= ?), 0)
        ) AS due_soon_count
      FROM clients c
      WHERE c.company_id = ?
      ORDER BY c.updated_at DESC, c.id DESC
    `
    )
    .bind(today, today, today, today, weekEnd, today, weekEnd, companyId)
    .all<ClientRow>();

  let results: ClientWithStats[] = rows.map((r) => {
    const billOutstanding = Math.max(0, r.total_project_cost - r.amount_received);
    const totalExpenses = Number(r.total_expenses ?? 0);
    const netProfit = Number(r.amount_received ?? 0) - totalExpenses;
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
      total_expenses: totalExpenses,
      net_profit: netProfit,
      bill_outstanding: billOutstanding,
      amc_outstanding: amcOutstanding,
      pending_dues: pending,
      amc_status: r.amc_status ?? 'Not Subscribed',
      next_renewal_date: nextDate,
      next_renewal_label: nextLabel,
      overdue_count: Number(r.overdue_count ?? 0),
      due_soon_count: Number(r.due_soon_count ?? 0),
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

export async function getClientProfile(db: D1Database, companyId: number, id: number) {
  const all = await listClientsWithStats(db, companyId);
  const client = all.find((c) => c.id === id);
  if (!client) return null;

  const [projectsRes, servicesRes, amcsRes, domainsRes, paymentsRes, remindersRes, expensesRes, quotesRes, credsRes] = await Promise.all([
    db.prepare('SELECT * FROM projects WHERE client_id = ? AND company_id = ? ORDER BY deadline ASC, id DESC').bind(id, companyId).all<Project>(),
    db.prepare('SELECT * FROM service_history WHERE client_id = ? AND company_id = ? ORDER BY service_date DESC, id DESC').bind(id, companyId).all<ServiceRecord>(),
    db.prepare('SELECT * FROM amc_contracts WHERE client_id = ? AND company_id = ? ORDER BY expiry_date DESC, id DESC').bind(id, companyId).all<AmcContract>(),
    db.prepare('SELECT * FROM domains_hosting WHERE client_id = ? AND company_id = ? ORDER BY expiry_date ASC, id DESC').bind(id, companyId).all<DomainHosting>(),
    db
      .prepare(
        `
        SELECT pay.*, p.name AS project_name
        FROM payments pay
        LEFT JOIN projects p ON p.id = pay.project_id
        WHERE pay.client_id = ? AND pay.company_id = ?
        ORDER BY pay.payment_date DESC, pay.id DESC
      `
      )
      .bind(id, companyId)
      .all<Payment>(),
    db.prepare('SELECT * FROM reminders WHERE client_id = ? AND company_id = ? ORDER BY is_done ASC, due_date ASC, id DESC').bind(id, companyId).all<Reminder>(),
    db
      .prepare(
        `
        SELECT e.*, p.name AS project_name
        FROM expenses e
        LEFT JOIN projects p ON p.id = e.project_id
        WHERE e.client_id = ? AND e.company_id = ?
        ORDER BY e.expense_date DESC, e.id DESC
      `
      )
      .bind(id, companyId)
      .all<Expense>(),
    db.prepare('SELECT * FROM quotes_bills WHERE client_id = ? AND company_id = ? ORDER BY doc_date DESC, id DESC').bind(id, companyId).all<QuoteBillRecord>(),
    db.prepare('SELECT * FROM client_credentials WHERE client_id = ? AND company_id = ? ORDER BY id DESC').bind(id, companyId).all<ClientCredential>(),
  ]);

  return {
    client,
    projects: projectsRes.results,
    services: servicesRes.results,
    amcs: amcsRes.results,
    domains: domainsRes.results,
    payments: paymentsRes.results,
    reminders: remindersRes.results,
    expenses: expensesRes.results,
    quotesBills: quotesRes.results,
    credentials: credsRes.results,
  };
}

export async function listAllRenewals(db: D1Database, companyId: number): Promise<RenewalItem[]> {
  await ensureSeeded(db);
  const items: RenewalItem[] = [];

  const [domainsRes, amcsRes, projectsRes] = await Promise.all([
    db
      .prepare(
        `
        SELECT d.*, c.name AS client_name, c.company AS client_company, c.status AS client_status
        FROM domains_hosting d
        JOIN clients c ON c.id = d.client_id
        WHERE d.company_id = ?
      `
      )
      .bind(companyId)
      .all<DomainHosting & { client_name: string; client_company: string; client_status: string }>(),
    db
      .prepare(
        `
        SELECT a.*, c.name AS client_name, c.company AS client_company, c.status AS client_status
        FROM amc_contracts a
        JOIN clients c ON c.id = a.client_id
        WHERE a.company_id = ? AND a.expiry_date != ''
      `
      )
      .bind(companyId)
      .all<AmcContract & { client_name: string; client_company: string; client_status: string }>(),
    db
      .prepare(
        `
        SELECT p.*, c.name AS client_name, c.company AS client_company, c.status AS client_status
        FROM projects p
        JOIN clients c ON c.id = p.client_id
        WHERE p.company_id = ? AND p.status != 'Completed' AND p.deadline != ''
      `
      )
      .bind(companyId)
      .all<Project & { client_name: string; client_company: string; client_status: string }>(),
  ]);

  for (const d of domainsRes.results) {
    items.push({
      kind: 'domain',
      id: d.id,
      client_id: d.client_id,
      client_name: d.client_name,
      client_company: d.client_company,
      client_status: d.client_status,
      title: d.domain_name,
      subtitle: `${d.type} (${d.duration_years || 1} Yr${(d.duration_years || 1) > 1 ? 's' : ''}) • ${d.provider || 'Provider not set'}`,
      due_date: d.expiry_date,
      days_remaining: daysUntil(d.expiry_date),
      cost: d.renewal_cost,
      auto_renew: Boolean(d.auto_renew),
    });
  }

  for (const a of amcsRes.results) {
    items.push({
      kind: 'amc',
      id: a.id,
      client_id: a.client_id,
      client_name: a.client_name,
      client_company: a.client_company,
      client_status: a.client_status,
      title: a.plan_name,
      subtitle: `${a.billing_cycle || 'Yearly'} AMC • ${a.status}`,
      due_date: a.expiry_date,
      days_remaining: daysUntil(a.expiry_date),
      cost: a.annual_fee,
    });
  }

  for (const p of projectsRes.results) {
    items.push({
      kind: 'project',
      id: p.id,
      client_id: p.client_id,
      client_name: p.client_name,
      client_company: p.client_company,
      client_status: p.client_status,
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

export async function listAllPayments(db: D1Database, companyId: number): Promise<Payment[]> {
  await ensureSeeded(db);
  const { results } = await db
    .prepare(
      `
      SELECT pay.*, c.name AS client_name, c.company AS client_company, p.name AS project_name
      FROM payments pay
      JOIN clients c ON c.id = pay.client_id
      LEFT JOIN projects p ON p.id = pay.project_id
      WHERE pay.company_id = ?
      ORDER BY CASE WHEN pay.status = 'Pending' THEN 0 ELSE 1 END,
               COALESCE(NULLIF(pay.payment_date, ''), pay.due_date) DESC,
               pay.id DESC
    `
    )
    .bind(companyId)
    .all<Payment>();
  return results;
}

export async function listPendingPayments(db: D1Database, companyId: number): Promise<Payment[]> {
  const { results } = await db
    .prepare(
      `
      SELECT pay.*, c.name AS client_name, c.company AS client_company, p.name AS project_name
      FROM payments pay
      JOIN clients c ON c.id = pay.client_id
      LEFT JOIN projects p ON p.id = pay.project_id
      WHERE pay.company_id = ? AND pay.status = 'Pending'
      ORDER BY pay.due_date ASC, pay.id DESC
    `
    )
    .bind(companyId)
    .all<Payment>();
  return results;
}

export async function listDueAmcContracts(db: D1Database, companyId: number) {
  const { results } = await db
    .prepare(
      `
      SELECT a.*, c.name AS client_name, c.company AS client_company
      FROM amc_contracts a
      JOIN clients c ON c.id = a.client_id
      WHERE a.company_id = ?
        AND a.status != 'Not Subscribed'
        AND (a.status = 'Expired' OR (a.expiry_date != '' AND date(a.expiry_date) <= date('now', 'localtime')))
      ORDER BY a.expiry_date ASC
    `
    )
    .bind(companyId)
    .all<AmcContract & { client_name: string; client_company: string }>();
  return results;
}

export async function listReminders(db: D1Database, companyId: number, includeDone = false): Promise<Reminder[]> {
  await ensureSeeded(db);
  const where = includeDone ? 'WHERE r.company_id = ?' : 'WHERE r.company_id = ? AND r.is_done = 0';
  const { results } = await db
    .prepare(
      `
      SELECT r.*, c.name AS client_name, c.company AS client_company
      FROM reminders r
      LEFT JOIN clients c ON c.id = r.client_id
      ${where}
      ORDER BY r.is_done ASC, r.due_date ASC, r.id DESC
    `
    )
    .bind(companyId)
    .all<Reminder>();
  return results;
}

export async function listAllExpenses(db: D1Database, companyId: number): Promise<Expense[]> {
  await ensureSeeded(db);
  const { results } = await db
    .prepare(
      `
      SELECT e.*, c.name AS client_name, c.company AS client_company, p.name AS project_name
      FROM expenses e
      LEFT JOIN clients c ON c.id = e.client_id
      LEFT JOIN projects p ON p.id = e.project_id
      WHERE e.company_id = ?
      ORDER BY e.expense_date DESC, e.id DESC
    `
    )
    .bind(companyId)
    .all<Expense>();
  return results;
}

export async function getDashboardSummary(db: D1Database, companyId: number) {
  const [clients, renewals, reminders, payments, expenses] = await Promise.all([
    listClientsWithStats(db, companyId),
    listAllRenewals(db, companyId),
    listReminders(db, companyId, false),
    listAllPayments(db, companyId),
    listAllExpenses(db, companyId),
  ]);

  const totalClients = clients.length;
  const activeClients = clients.filter((c) => c.status === 'Active').length;
  const activeProjects = clients.reduce((sum, c) => sum + c.active_projects_count, 0);
  const totalProjectCost = clients.reduce((sum, c) => sum + c.total_project_cost, 0);
  const totalReceived = payments.filter((p) => p.status === 'Received').reduce((sum, p) => sum + p.amount, 0);
  const totalExpenses = expenses.reduce((sum, e) => sum + e.amount, 0);
  const netProfit = totalReceived - totalExpenses;
  const totalPendingDues = clients.reduce((sum, c) => sum + c.pending_dues, 0);

  const urgentRenewals = renewals.filter((r) => r.days_remaining <= 30);
  const oneWeekAlerts = renewals.filter((r) => r.days_remaining <= 7);
  const overdueCount = renewals.filter((r) => r.days_remaining < 0).length;
  const clientsWithAlerts = clients.filter((c) => c.overdue_count > 0 || c.due_soon_count > 0);

  return {
    totalClients,
    activeClients,
    activeProjects,
    totalProjectCost,
    totalReceived,
    totalExpenses,
    netProfit,
    totalPendingDues,
    urgentRenewals: urgentRenewals.slice(0, 6),
    urgentRenewalsCount: urgentRenewals.length,
    oneWeekAlerts: oneWeekAlerts.slice(0, 8),
    oneWeekAlertsCount: oneWeekAlerts.length,
    overdueCount,
    clientsWithAlerts: clientsWithAlerts.slice(0, 8),
    openReminders: reminders.slice(0, 6),
    openRemindersCount: reminders.length,
    recentPayments: payments.filter((p) => p.status === 'Received').slice(0, 5),
    clientsWithDues: clients.filter((c) => c.pending_dues > 0).slice(0, 5),
    recentExpenses: expenses.slice(0, 5),
  };
}

