import type { APIRoute } from 'astro';
import { getDb, processAutoRenewAmcs } from '../../../lib/db';
import { amcSchema, errorResponse, jsonResponse } from '../../../lib/validation';

export const POST: APIRoute = async ({ request }) => {
  try {
    const body = await request.json();
    const parsed = amcSchema.safeParse(body);
    if (!parsed.success) {
      return errorResponse(parsed.error.issues[0]?.message ?? 'Invalid AMC data', 400);
    }
    const d = parsed.data;
    const db = await getDb();
    const res = await db
      .prepare(
        `
        INSERT INTO amc_contracts (client_id, plan_name, status, start_date, expiry_date, annual_fee, covered_services, notes)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `
      )
      .bind(d.client_id, d.plan_name, d.status, d.start_date, d.expiry_date, d.annual_fee, d.covered_services, d.notes)
      .run();

    await db.prepare("UPDATE clients SET updated_at = datetime('now') WHERE id = ?").bind(d.client_id).run();
    await processAutoRenewAmcs(db);
    return jsonResponse({ id: Number(res.meta.last_row_id) }, 201);
  } catch {
    return errorResponse('Failed to add AMC contract', 500);
  }
};
