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
    const db = await getDb();
    const res = await db
      .prepare(
        `
        INSERT INTO projects (client_id, name, description, status, progress, cost, start_date, deadline)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `
      )
      .bind(d.client_id, d.name, d.description, d.status, d.progress, d.cost, d.start_date, d.deadline)
      .run();

    await db.prepare("UPDATE clients SET updated_at = datetime('now') WHERE id = ?").bind(d.client_id).run();
    return jsonResponse({ id: Number(res.meta.last_row_id) }, 201);
  } catch {
    return errorResponse('Failed to create project', 500);
  }
};
