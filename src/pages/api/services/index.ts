import type { APIRoute } from 'astro';
import { getDb } from '../../../lib/db';
import { errorResponse, jsonResponse, serviceSchema } from '../../../lib/validation';

export const POST: APIRoute = async ({ request }) => {
  try {
    const body = await request.json();
    const parsed = serviceSchema.safeParse(body);
    if (!parsed.success) {
      return errorResponse(parsed.error.issues[0]?.message ?? 'Invalid service record', 400);
    }
    const d = parsed.data;
    const db = getDb();
    const res = db
      .prepare(
        `
        INSERT INTO service_history (client_id, service_name, category, service_date, status, notes)
        VALUES (?, ?, ?, ?, ?, ?)
      `
      )
      .run(d.client_id, d.service_name, d.category, d.service_date, d.status, d.notes);

    db.prepare("UPDATE clients SET updated_at = datetime('now') WHERE id = ?").run(d.client_id);
    return jsonResponse({ id: Number(res.lastInsertRowid) }, 201);
  } catch {
    return errorResponse('Failed to add service record', 500);
  }
};

