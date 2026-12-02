import type { APIRoute } from 'astro';
import { getDb } from '../../../lib/db';
import { errorResponse, jsonResponse, projectSchema } from '../../../lib/validation';

export const POST: APIRoute = async ({ request }) => {
  try {
    const body = await request.json();
    const parsed = projectSchema.safeParse(body);
    if (!parsed.success) {
      return errorResponse(parsed.error.issues[0]?.message ?? 'Invalid project data', 400);
    }
    const d = parsed.data;
    const db = getDb();
    const res = db
      .prepare(
        `
        INSERT INTO projects (client_id, name, description, status, progress, cost, start_date, deadline)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `
      )
      .run(d.client_id, d.name, d.description, d.status, d.progress, d.cost, d.start_date, d.deadline);

    db.prepare("UPDATE clients SET updated_at = datetime('now') WHERE id = ?").run(d.client_id);
    return jsonResponse({ id: Number(res.lastInsertRowid) }, 201);
  } catch {
    return errorResponse('Failed to create project', 500);
  }
};

