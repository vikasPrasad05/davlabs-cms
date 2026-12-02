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
    const db = getDb();
    const res = db
      .prepare(
        `
        INSERT INTO amc_contracts (client_id, plan_name, status, start_date, expiry_date, annual_fee, covered_services, notes)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `
      )
      .run(d.client_id, d.plan_name, d.status, d.start_date, d.expiry_date, d.annual_fee, d.covered_services, d.notes);

    db.prepare("UPDATE clients SET updated_at = datetime('now') WHERE id = ?").run(d.client_id);
    processAutoRenewAmcs(db);
    return jsonResponse({ id: Number(res.lastInsertRowid) }, 201);
  } catch {
    return errorResponse('Failed to add AMC contract', 500);
  }
};

