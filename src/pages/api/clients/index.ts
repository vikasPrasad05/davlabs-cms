import type { APIRoute } from 'astro';
import { getDb, listClientsWithStats } from '../../../lib/db';
import { todayIso } from '../../../lib/format';
import { clientSchema, errorResponse, jsonResponse } from '../../../lib/validation';

export const GET: APIRoute = async ({ url }) => {
  const q = url.searchParams.get('q') ?? undefined;
  const status = url.searchParams.get('status') ?? undefined;
  const amc = url.searchParams.get('amc') ?? undefined;
  const duesOnly = url.searchParams.get('dues') === '1';

  const clients = await listClientsWithStats({ q, status, amc, duesOnly });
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
    const db = await getDb();
    const result = await db
      .prepare(
        `
        INSERT INTO clients (name, company, email, phone, whatsapp, address, status, services_summary, notes)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `
      )
      .bind(d.name, d.company, d.email, d.phone, d.whatsapp, d.address, d.status, d.services_summary, d.notes)
      .run();

    const clientId = Number(result.meta.last_row_id);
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
          `
          INSERT INTO projects (client_id, name, description, status, progress, cost, start_date, deadline)
          VALUES (?, ?, ?, ?, ?, ?, ?, '')
        `
        )
        .bind(
          clientId,
          d.services_summary ? d.services_summary.split(',')[0].trim() : 'Initial Project / Service',
          'Created during client onboarding',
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
          `
          INSERT INTO payments (client_id, project_id, amount, payment_date, due_date, status, is_standalone_due, method, reference, notes)
          VALUES (?, ?, ?, ?, '', 'Received', 0, ?, '', 'Initial payment on onboarding')
        `
        )
        .bind(clientId, projectId, d.initial_paid_amount, today, d.initial_payment_method)
        .run();
    }

    return jsonResponse({ id: clientId }, 201);
  } catch {
    return errorResponse('Failed to create client', 500);
  }
};
