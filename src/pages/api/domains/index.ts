import type { APIRoute } from 'astro';
import { getDb } from '../../../lib/db';
import { domainSchema, errorResponse, jsonResponse } from '../../../lib/validation';

export const POST: APIRoute = async ({ request }) => {
  try {
    const body = await request.json();
    const parsed = domainSchema.safeParse(body);
    if (!parsed.success) {
      return errorResponse(parsed.error.issues[0]?.message ?? 'Invalid domain/hosting data', 400);
    }
    const d = parsed.data;
    const db = getDb();
    const res = db
      .prepare(
        `
        INSERT INTO domains_hosting (client_id, type, domain_name, provider, plan_details, expiry_date, renewal_cost, auto_renew, notes)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `
      )
      .run(d.client_id, d.type, d.domain_name, d.provider, d.plan_details, d.expiry_date, d.renewal_cost, d.auto_renew, d.notes);

    db.prepare("UPDATE clients SET updated_at = datetime('now') WHERE id = ?").run(d.client_id);
    return jsonResponse({ id: Number(res.lastInsertRowid) }, 201);
  } catch {
    return errorResponse('Failed to add domain/hosting record', 500);
  }
};

