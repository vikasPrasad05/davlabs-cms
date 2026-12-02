import type { APIRoute } from 'astro';
import { getDb, listClientsWithStats } from '../../../lib/db';
import { todayIso } from '../../../lib/format';
import { clientSchema, errorResponse, jsonResponse } from '../../../lib/validation';

export const GET: APIRoute = async ({ url }) => {
  const q = url.searchParams.get('q') ?? undefined;
  const status = url.searchParams.get('status') ?? undefined;
  const amc = url.searchParams.get('amc') ?? undefined;
  const duesOnly = url.searchParams.get('dues') === '1';

  const clients = listClientsWithStats({ q, status, amc, duesOnly });
  return jsonResponse({ clients });
};

export const POST: APIRoute = async ({ request }) => {
  try {
    const body = await request.json();
    const parsed = clientSchema.safeParse(body);
    if (!parsed.success) {
      return errorResponse(parsed.error.issues[0]?.message ?? 'Invalid client data', 400);
    }

    const d = parsed.data;
    const db = getDb();
    const result = db
      .prepare(
        `
        INSERT INTO clients (name, company, email, phone, whatsapp, address, status, services_summary, notes)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `
      )
      .run(d.name, d.company, d.email, d.phone, d.whatsapp, d.address, d.status, d.services_summary, d.notes);

    const clientId = Number(result.lastInsertRowid);
    const today = todayIso();

    let projectId: number | null = null;
    if (d.initial_total_cost > 0) {
      const projRes = db
        .prepare(
          `
          INSERT INTO projects (client_id, name, description, status, progress, cost, start_date, deadline)
          VALUES (?, ?, ?, 'In Progress', 0, ?, ?, '')
        `
        )
        .run(
          clientId,
          d.services_summary ? d.services_summary.split(',')[0].trim() : 'Initial Project / Service',
          'Created during client onboarding',
          d.initial_total_cost,
          today
        );
      projectId = Number(projRes.lastInsertRowid);
    }

    if (d.initial_paid_amount > 0) {
      db.prepare(
        `
        INSERT INTO payments (client_id, project_id, amount, payment_date, due_date, status, is_standalone_due, method, reference, notes)
        VALUES (?, ?, ?, ?, '', 'Received', 0, ?, '', 'Initial payment on onboarding')
      `
      ).run(clientId, projectId, d.initial_paid_amount, today, d.initial_payment_method);
    }

    return jsonResponse({ id: clientId }, 201);
  } catch {
    return errorResponse('Failed to create client', 500);
  }
};
