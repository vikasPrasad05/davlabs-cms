import type { APIRoute } from 'astro';
import { getDb, processAutoRenewAmcs } from '../../../lib/db';
import { amcSchema, errorResponse, jsonResponse } from '../../../lib/validation';

export const PATCH: APIRoute = async ({ params, request }) => {
  const id = Number(params.id);
  if (!Number.isInteger(id) || id <= 0) return errorResponse('Invalid AMC ID', 400);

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
        UPDATE amc_contracts
        SET plan_name = ?, status = ?, start_date = ?, expiry_date = ?, annual_fee = ?, covered_services = ?, notes = ?
        WHERE id = ?
      `
      )
      .run(d.plan_name, d.status, d.start_date, d.expiry_date, d.annual_fee, d.covered_services, d.notes, id);

    if (res.changes === 0) return errorResponse('AMC contract not found', 404);
    processAutoRenewAmcs(db);
    return jsonResponse({ ok: true });
  } catch {
    return errorResponse('Failed to update AMC contract', 500);
  }
};

export const DELETE: APIRoute = async ({ params }) => {
  const id = Number(params.id);
  if (!Number.isInteger(id) || id <= 0) return errorResponse('Invalid AMC ID', 400);

  const db = getDb();
  const res = db.prepare('DELETE FROM amc_contracts WHERE id = ?').run(id);
  if (res.changes === 0) return errorResponse('AMC contract not found', 404);
  return jsonResponse({ ok: true });
};

