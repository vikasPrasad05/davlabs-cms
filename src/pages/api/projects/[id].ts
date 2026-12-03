import type { APIRoute } from 'astro';
import { getDb } from '../../../lib/db';
import { errorResponse, jsonResponse, projectSchema } from '../../../lib/validation';

export const PATCH: APIRoute = async ({ params, request }) => {
  const id = Number(params.id);
  if (!Number.isInteger(id) || id <= 0) return errorResponse('Invalid project ID', 400);

  try {
    const body = await request.json();
    const parsed = projectSchema.safeParse(body);
    if (!parsed.success) {
      return errorResponse(parsed.error.issues[0]?.message ?? 'Invalid project data', 400);
    }
    const d = parsed.data;
    const finalProgress = d.status === 'Completed' ? 100 : d.progress;
    const db = await getDb();
    const res = await db
      .prepare(
        `
        UPDATE projects
        SET name = ?, description = ?, status = ?, progress = ?, cost = ?, start_date = ?, deadline = ?
        WHERE id = ?
      `
      )
      .bind(d.name, d.description, d.status, finalProgress, d.cost, d.start_date, d.deadline, id)
      .run();

    if (res.meta.changes === 0) return errorResponse('Project not found', 404);

    if (d.status === 'In Progress' || d.status === 'Review') {
      await db
        .prepare("UPDATE clients SET status = 'Active', updated_at = datetime('now') WHERE id = ? AND status IN ('Completed', 'On Hold')")
        .bind(d.client_id)
        .run();
    } else {
      await db.prepare("UPDATE clients SET updated_at = datetime('now') WHERE id = ?").bind(d.client_id).run();
    }
    return jsonResponse({ ok: true });
  } catch {
    return errorResponse('Failed to update project', 500);
  }
};

export const DELETE: APIRoute = async ({ params }) => {
  const id = Number(params.id);
  if (!Number.isInteger(id) || id <= 0) return errorResponse('Invalid project ID', 400);

  const db = await getDb();
  const res = await db.prepare('DELETE FROM projects WHERE id = ?').bind(id).run();
  if (res.meta.changes === 0) return errorResponse('Project not found', 404);
  return jsonResponse({ ok: true });
};
