import type { APIRoute } from 'astro';
import { getDb } from '../../../lib/db';
import { errorResponse, jsonResponse, reminderSchema } from '../../../lib/validation';

export const PATCH: APIRoute = async ({ params, request }) => {
  const id = Number(params.id);
  if (!Number.isInteger(id) || id <= 0) return errorResponse('Invalid reminder ID', 400);

  try {
    const body = await request.json();
    const db = await getDb();

    if (typeof body.is_done === 'number' && Object.keys(body).length === 1) {
      const res = await db
        .prepare('UPDATE reminders SET is_done = ? WHERE id = ?')
        .bind(body.is_done ? 1 : 0, id)
        .run();
      if (res.meta.changes === 0) return errorResponse('Reminder not found', 404);
      return jsonResponse({ ok: true });
    }

    const parsed = reminderSchema.safeParse(body);
    if (!parsed.success) {
      return errorResponse(parsed.error.issues[0]?.message ?? 'Invalid reminder data', 400);
    }
    const d = parsed.data;
    const res = await db
      .prepare(
        `
        UPDATE reminders
        SET client_id = ?, title = ?, due_date = ?, priority = ?, is_done = ?, notes = ?
        WHERE id = ?
      `
      )
      .bind(d.client_id, d.title, d.due_date, d.priority, d.is_done, d.notes, id)
      .run();

    if (res.meta.changes === 0) return errorResponse('Reminder not found', 404);
    return jsonResponse({ ok: true });
  } catch {
    return errorResponse('Failed to update reminder', 500);
  }
};

export const DELETE: APIRoute = async ({ params }) => {
  const id = Number(params.id);
  if (!Number.isInteger(id) || id <= 0) return errorResponse('Invalid reminder ID', 400);

  const db = await getDb();
  const res = await db.prepare('DELETE FROM reminders WHERE id = ?').bind(id).run();
  if (res.meta.changes === 0) return errorResponse('Reminder not found', 404);
  return jsonResponse({ ok: true });
};
